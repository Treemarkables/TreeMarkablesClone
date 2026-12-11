import { useState, useEffect, useRef } from "react";
import { resolveBillingName } from "@shared/orgOnlyBilling";
import { formatIsoCalendarDateInTimeZone, invoicePreviewDates } from "@shared/dateUtils";
import { useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Save,
  Send,
  X,
  Loader2,
  FileText,
  Plus,
  Trash2,
  MessageSquare,
  FileDown,
  Printer,
  Package,
  User,
  Camera,
  Image as ImageIcon,
  ArrowLeft,
  Mail,
} from "lucide-react";
import { BuilderToolbarButton } from "@/components/BuilderToolbarButton";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { InvoiceTemplate } from "@/components/InvoiceTemplate";
import { EmailComposerModal } from "@/components/EmailComposerModal";
import { extractInvoiceLineItems, extractInvoiceSource } from "@/lib/invoiceLineItemSources";
import {
  invoiceMoneyTotals,
  isIntentionalZeroInvoice,
  lineDiscountPercent,
  readStoredDiscount,
  storedLineFromEntered,
} from "@shared/invoiceDiscount";
import { StruckPrice } from "@/components/StruckPrice";
import {
  invoiceDescriptionFromSources,
  resolveCurrentJobDescription,
  savedInvoiceDescriptionText,
  shouldPromptJobDescriptionChange,
} from "@/lib/invoiceJobDescription";
import { SMSComposerModal } from "@/components/SMSComposerModal";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { usePrintInvoice } from "@/hooks/usePrintInvoice";
import type { DocumentTemplate, Customer, Job, InvoiceSectionConfig } from "@shared/schema";

interface InvoiceBuilderProps {
  isOpen: boolean;
  onClose: () => void;
  job: Job;
  customer: Customer;
  invoiceTemplate: DocumentTemplate;
  startFresh?: boolean; // If true, starts a new invoice instead of loading existing
}

interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  category?: string; // labor_fixed, labor_chargeout, materials, equipment, disposal, other
  materialId?: string; // Link to material for margin tracking
  serviceId?: string; // Link to service for margin tracking
  unitCost?: number; // Cost per unit for margin calculation
  discountPercent?: number; // Optional per-line percent. unitPrice stays the original rate.
}

interface CreatedInvoice {
  id: string;
  invoiceNumber: string;
  customerId: string;
  jobId: string;
  amount: string;
  status: string;
  dueDate: string;
  issueDate: string;
  items: any[];
  notes: string;
  address: string;
}

interface InvoiceSectionDraft {
  id?: string;
  title: string;
  content: string;
  images: string[];
  sortOrder: number;
  sectionType: string;
  isVisible: boolean;
}

export function InvoiceBuilder({
  isOpen,
  onClose,
  job,
  customer,
  invoiceTemplate,
  startFresh = false,
}: InvoiceBuilderProps) {
  const { toast } = useToast();
  const { printInvoiceById, printingId } = usePrintInvoice();
  const [isCreating, setIsCreating] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [createdInvoice, setCreatedInvoice] = useState<CreatedInvoice | null>(
    null,
  );
  const [showEmailComposer, setShowEmailComposer] = useState(false);
  const [showSmsComposer, setShowSmsComposer] = useState(false);
  const [initializedJobId, setInitializedJobId] = useState<string | null>(null);
  const [existingInvoiceId, setExistingInvoiceId] = useState<string | null>(
    null,
  );

  // Immediate lock to prevent concurrent button clicks (doesn't rely on state updates)
  const isCreatingRef = useRef(false);

  // True when the most recent init had to use the cold-cache fallback (no
  // proposals/quotes available). Used by the init effect to decide whether
  // to re-init when proposal/quote data arrives from a slow background fetch.
  const initialisedFromFallbackRef = useRef(false);

  // Editable fields
  const [editableAddress, setEditableAddress] = useState("");
  const [editableContactName, setEditableContactName] = useState("");
  const [editableEmail, setEditableEmail] = useState("");
  const [editableDescription, setEditableDescription] = useState("");
  // Keep invoice text hides the "job description changed" banner until close.
  const [keepInvoiceText, setKeepInvoiceText] = useState(false);
  const [editableNotes, setEditableNotes] = useState("");
  const [customDueDate, setCustomDueDate] = useState<string>("");
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([]);
  // When true, entered unit prices are treated as GST-inclusive. Invoices are
  // stored ex-GST everywhere downstream (invoice.amount, item rate/amount —
  // see InvoiceView/PDF which add 15% on top), so inclusive entries are
  // divided by 1.15 at save time rather than teaching every consumer a mode.
  const [gstInclusive, setGstInclusive] = useState(false);
  // Whole-invoice discount. discountValue is what was typed (dollars, or a
  // percent). Zero means no discount and is stored as null.
  const [discountType, setDiscountType] = useState<"fixed" | "percentage">("fixed");
  const [discountValue, setDiscountValue] = useState(0);
  // Which line item is currently expanded for editing. null = all rows
  // collapsed (compact display). Click a row to expand its editor.
  const [editingInvoiceItemId, setEditingInvoiceItemId] = useState<string | null>(null);
  const [sections, setSections] = useState<InvoiceSectionDraft[]>([]);
  const [deletedSectionIds, setDeletedSectionIds] = useState<string[]>([]);
  const [photoUploadingIdx, setPhotoUploadingIdx] = useState<number | null>(null);

  // Fetch the customer fresh so invoiceCcEmail is always up-to-date,
  // even if the parent component cached stale customer data before the record was edited.
  const { data: freshCustomerData } = useQuery({
    queryKey: ["/api/customers", customer.id],
    enabled: !!customer.id,
    select: (response: any) => response.data || response,
    staleTime: 60_000,
  });
  const effectiveCustomer = (freshCustomerData as Customer | undefined) || customer;

  // staleTime on all of these: GlobalJobCard pre-fetches the same query keys
  // when the job card opens, so the data is normally already in cache by the
  // time the user clicks Invoice. Without staleTime each open refetched and
  // the init effect's "wait for all three" gate translated that refetch into
  // a visible delay.
  const PER_JOB_STALE_MS = 60_000;
  const SETTINGS_STALE_MS = 30 * 60_000;

  // Fetch proposals for this job
  const { data: proposalsResponse, isLoading: loadingProposals } = useQuery({
    queryKey: ["/api/proposals", job.id],
    queryFn: async () => {
      const response = await fetch(
        `/api/proposals?jobId=${job.id}&includeSections=true`,
      );
      if (!response.ok) throw new Error("Failed to fetch proposals");
      return response.json();
    },
    enabled: isOpen,
    staleTime: PER_JOB_STALE_MS,
  });

  // Fetch quotes for this job
  const { data: quotesResponse, isLoading: loadingQuotes } = useQuery({
    queryKey: ["/api/quotes", job.id],
    queryFn: async () => {
      const response = await fetch(`/api/quotes?jobId=${job.id}`);
      if (!response.ok) throw new Error("Failed to fetch quotes");
      return response.json();
    },
    enabled: isOpen,
    staleTime: PER_JOB_STALE_MS,
  });

  // Fetch existing invoices for this job. The payload includes the job.
  // Refetch on open: a 60s cache was still serving the description from
  // before a job-card edit, so the builder compared the invoice to the old text.
  const {
    data: invoicesResponse,
    isLoading: loadingInvoices,
    isFetchedAfterMount: invoicesFetchedAfterMount,
    refetch: refetchInvoices,
  } = useQuery({
    queryKey: ["/api/invoices", job.id],
    queryFn: async () => {
      const response = await fetch(`/api/invoices?jobId=${job.id}`);
      if (!response.ok) throw new Error("Failed to fetch invoices");
      return response.json();
    },
    enabled: isOpen && !!job.id,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const existingInvoiceForDescription = (invoicesResponse?.data ?? [])[0] ?? null;
  const savedDescription = savedInvoiceDescriptionText(existingInvoiceForDescription);
  const currentJobDescription = resolveCurrentJobDescription({
    passedDescription: job.description,
    fetchedDescription: invoicesFetchedAfterMount
      ? (existingInvoiceForDescription?.job?.description ?? null)
      : undefined,
    fetchSettled: invoicesFetchedAfterMount,
    invoiceDescription: savedDescription,
  });
  const showJobDescriptionBanner = shouldPromptJobDescriptionChange({
    hasExistingInvoice: !!existingInvoiceForDescription,
    sentDate: existingInvoiceForDescription?.sentDate,
    status: existingInvoiceForDescription?.status,
    savedDescription,
    jobDescription: currentJobDescription,
    editorDescription: editableDescription,
    dismissed: keepInvoiceText,
  });

  const refreshDescriptionFromJob = async () => {
    const result = await refetchInvoices();
    const row = result.data?.data?.[0];
    setEditableDescription(
      resolveCurrentJobDescription({
        passedDescription: job.description,
        fetchedDescription: row ? (row.job?.description ?? null) : null,
        fetchSettled: true,
        invoiceDescription: savedInvoiceDescriptionText(row),
      }),
    );
  };

  // Fetch business settings for invoice payment days
  const { data: businessSettings } = useQuery({
    queryKey: ["/api/business-settings"],
    enabled: isOpen,
    staleTime: SETTINGS_STALE_MS,
  });
  const invoicePaymentDays: number = (businessSettings as any)?.data?.invoicePaymentDays ?? 7;

  // Fetch materials/services for line item selection
  const { data: materialsData } = useQuery({
    queryKey: ["/api/materials"],
    enabled: isOpen,
    staleTime: SETTINGS_STALE_MS,
  });
  const materials = (materialsData as any)?.data || [];

  // Materials dropdown state
  const [materialsDropdownItemId, setMaterialsDropdownItemId] = useState<
    string | null
  >(null);
  const [materialSearchQuery, setMaterialSearchQuery] = useState("");

  // Reset initialization when modal closes so it reloads when reopened
  useEffect(() => {
    if (!isOpen) {
      setInitializedJobId(null);
      setExistingInvoiceId(null);
      setCreatedInvoice(null);
      setSections([]);
      setDeletedSectionIds([]);
      initialisedFromFallbackRef.current = false;
      setKeepInvoiceText(false);
    }
  }, [isOpen]);

  // Extract invoice line items from the best available source for this job, in
  // priority order: accepted/sent proposal → quote → the job's own line items.
  // Shared by the auto-init effect AND the manual "Import" button so the modal
  // pre-fills with exactly what Import would produce. Previously these two paths
  // diverged: auto-init only read proposal.sections[].lineItems and missed
  // top-level proposal.lineItems, so it fell through to the job's unpriced
  // placeholder ($0.00) and the user had to click Import to get the real price.
  const extractLineItemsFromSources = (): InvoiceLineItem[] =>
    extractInvoiceLineItems({
      proposals: proposalsResponse?.data,
      quotes: quotesResponse?.data,
      jobLineItems: job.lineItems as any[] | null,
    });

  const invoiceSource = () =>
    extractInvoiceSource({
      proposals: proposalsResponse?.data,
      quotes: quotesResponse?.data,
      jobLineItems: job.lineItems as any[] | null,
    });

  // Initialize fields when modal opens or when job changes.
  //
  // No "wait for all three queries" gate here. GlobalJobCard pre-fetches
  // proposals/quotes/invoices on the same query keys, so they're typically
  // already in cache and `loading*` is false on first render. If the cache
  // *is* cold (user clicks Invoice before the parent's fetches return), we
  // initialise from `job.lineItems` (passed live from the form) and the
  // single-line fallback, which is far better UX than an empty modal that
  // sits for 4 seconds. When the queries do return with proposal/quote
  // content, this effect re-runs (deps include the responses) — the
  // `initializedJobId` guard then prevents stomping on whatever the user
  // sees, unless we explicitly transition from "cold-cache fallback" to
  // "real proposal/quote items" via the upgrade check below.
  useEffect(() => {
    if (!isOpen) return;

    // Detect a meaningful upgrade: we initialised before any proposal/quote
    // data was available (cold cache), and now one has arrived. In that
    // case force a re-init so the modal swaps fallback rows for the real
    // proposal/quote rows the user expects.
    const proposalsAvailable =
      Array.isArray(proposalsResponse?.data) && proposalsResponse.data.length > 0;
    const quotesAvailable =
      Array.isArray(quotesResponse?.data) && quotesResponse.data.length > 0;
    const initialisedFromFallback = initialisedFromFallbackRef.current;
    if (
      initializedJobId === job.id &&
      initialisedFromFallback &&
      (proposalsAvailable || quotesAvailable)
    ) {
      // Allow the rest of the effect to run again with the upgraded data.
      initialisedFromFallbackRef.current = false;
    } else if (initializedJobId === job.id) {
      return;
    }

    console.log(
      "🔄 Initializing invoice for job:",
      job.id,
      "(previous:",
      initializedJobId,
      ")",
    );

    // Check if an invoice already exists for this job
    console.log(
      "🔍 InvoiceBuilder initialization - invoicesResponse:",
      invoicesResponse,
    );
    const existingInvoices = invoicesResponse?.data || [];
    console.log(
      "🔍 Existing invoices found:",
      existingInvoices.length,
      existingInvoices,
    );
    if (existingInvoices.length > 0) {
      const existingInvoice = existingInvoices[0]; // Use the first (most recent) invoice
      console.log(
        "📄 Found existing invoice:",
        existingInvoice.invoiceNumber,
        existingInvoice,
      );
      setCreatedInvoice({
        id: existingInvoice.id,
        invoiceNumber: existingInvoice.invoiceNumber,
        customerId: existingInvoice.customerId,
        jobId: existingInvoice.jobId,
        amount: existingInvoice.amount,
        status: existingInvoice.status,
        dueDate: existingInvoice.dueDate,
        issueDate: existingInvoice.issueDate,
        items: existingInvoice.items || [],
        notes: existingInvoice.notes || "",
        address:
          existingInvoice.address || job.address || customer.address || "",
      });
      setExistingInvoiceId(existingInvoice.id);

      // Populate line items from existing invoice
      if (existingInvoice.items && Array.isArray(existingInvoice.items)) {
        const convertedItems = existingInvoice.items.map(
          (item: any, index: number) => ({
            id: item.id || `item-${index}`,
            description: item.description || "",
            quantity: parseFloat(item.quantity || "1"),
            unitPrice: parseFloat(item.rate || item.unitPrice || "0"),
            total: parseFloat(item.amount || item.total || "0"),
            unit: item.unit || "each",
            category: item.category,
            serviceId: item.serviceId,
            materialId: item.materialId,
            unitCost: item.unitCost ? parseFloat(item.unitCost) : undefined,
            discountPercent: lineDiscountPercent(item) || undefined,
          }),
        );
        setLineItems(convertedItems);
      }

      // Populate notes and description from existing invoice (always set, even if empty)
      // description is the primary field; fall back to notes for older invoices that stored description there
      setEditableNotes(existingInvoice.notes ?? "");
      // If the saved invoice description is empty (either the user created
      // the invoice before adding a job description, or the initial copy at
      // create time was from an empty job), fall back to the current job
      // description. A non-empty saved value still wins — we don't stomp on
      // edits that were made directly inside the invoice.
      const savedInvoiceDesc =
        existingInvoice.description ?? existingInvoice.notes ?? "";
      setEditableDescription(
        invoiceDescriptionFromSources({
          existingInvoiceDescription: savedInvoiceDesc,
          hasProposal: false,
          hasQuote: false,
          jobDescription: job.description,
        }),
      );
    } else {
      console.log("⚠️ No existing invoices found for this job");
    }

    // Set address, contact name, and email
    // Billing overrides set on the job's Billing tab take priority over raw customer/contact fields
    setEditableAddress(
      job.billingAddress || job.address || customer.address || "",
    );
    // Build contact name: prefer billing name override, then the job's CURRENT
    // contact, then the name stored on the existing invoice. The invoice's
    // contactName is a point-in-time snapshot from when it was created — when
    // the user switches the job to a different saved contact (multi-contact
    // orgs like councils), reopening the invoice must follow the job, not the
    // stale snapshot. Deliberate per-invoice overrides belong on the Billing
    // tab (billingNameOverride / billingContactEmail), which still win.
    const jobContactName =
      job.jobContactFirstName && job.jobContactLastName
        ? `${job.jobContactFirstName} ${job.jobContactLastName}`
        : job.jobContactFirstName || job.jobContactLastName || "";
    const existingInvoiceContactName =
      existingInvoices.length > 0 ? existingInvoices[0]?.contactName : null;
    setEditableContactName(
      resolveBillingName(
        job.billingNameOverride ||
        jobContactName ||
        existingInvoiceContactName ||
        customer.name ||
        "",
        customer,
        job,
      ),
    );
    // Email: same ordering rationale — billing override, then the job's
    // current contact email, then the existing invoice's, then the customer's.
    setEditableEmail(
      job.billingContactEmail ||
      (job as any).jobContactEmail ||
      (existingInvoices.length > 0 ? existingInvoices[0]?.email : null) ||
      customer.email ||
      "",
    );

    // Initialise the due date: prefer existing invoice's due date, else default from settings
    const existingDue = existingInvoices.length > 0 ? existingInvoices[0]?.dueDate : null;
    if (existingDue) {
      setCustomDueDate(formatIsoCalendarDateInTimeZone(existingDue));
    } else {
      const defaultDays = (businessSettings as any)?.data?.invoicePaymentDays ?? 7;
      const d = new Date();
      d.setDate(d.getDate() + defaultDays);
      setCustomDueDate(formatIsoCalendarDateInTimeZone(d));
    }

    // Get proposals and quotes
    const proposals = proposalsResponse?.data || [];
    const quotes = quotesResponse?.data || [];

    // Find accepted proposal or most recent sent proposal
    const acceptedProposal = proposals.find(
      (p: any) => p.status === "accepted",
    );
    const sentProposal = proposals.find((p: any) => p.status === "sent");
    const proposal = acceptedProposal || sentProposal || proposals[0];

    // Find accepted or sent quote
    const acceptedQuote = quotes.find((q: any) => q.status === "accepted");
    const sentQuote = quotes.find((q: any) => q.status === "sent");
    const quote = acceptedQuote || sentQuote || quotes[0];

    // Extract line items from the best available source (proposal → quote →
    // job). Same logic the "Import" button uses, so the modal pre-fills with
    // exactly what Import would produce.
    let extractedItems: InvoiceLineItem[] = extractLineItemsFromSources();

    // No final fallback — if there's no proposal, quote, or job line items,
    // start with an empty line-items list so the user picks what goes on the
    // invoice. We used to pre-fill a single line "<job description> · $total"
    // but that forced people to delete it on every fresh invoice and was
    // bleeding job descriptions into invoices unintentionally.

    // If proposal/quote items are available, prefer them over the existing
    // invoice's items so the invoice is pre-filled with the accepted/sent
    // quote without requiring the user to click "Import from Quote/Proposal".
    const hasProposalOrQuoteItems = extractedItems.length > 0;

    const existingItemsLookLikeProposalItems =
      existingInvoices.length > 0 &&
      existingInvoices[0].items &&
      Array.isArray(existingInvoices[0].items) &&
      existingInvoices[0].items.length > 0 &&
      (proposal?.sections?.some((s: any) =>
        s.lineItems?.some((li: any) =>
          existingInvoices[0].items.some((ei: any) => ei.description === li.description)
        )
      ) || quote?.lineItems?.some((li: any) =>
        existingInvoices[0].items.some((ei: any) => ei.description === li.description)
      ));

    // Total of the saved invoice's existing items. If this is $0 the invoice
    // only holds unpriced placeholder rows (e.g. a "Tree care" category at
    // $0.00 copied from the job before pricing existed) — safe to replace with
    // the priced proposal/quote items. A non-zero total means real prices the
    // user may have set by hand, so we never stomp those.
    // A 100% discount also sums to $0 (a negative Discount line, or every line
    // at 100% off). That zero is the price, not a placeholder.
    const existingItemsTotal = (existingInvoices[0]?.items || []).reduce(
      (sum: number, it: any) =>
        sum + (parseFloat(it.amount || it.total || 0) || 0),
      0,
    );
    const extractedTotal = extractedItems.reduce(
      (sum, it) => sum + (it.total || 0),
      0,
    );
    const existingIsFullDiscount =
      existingInvoices.length > 0 && isIntentionalZeroInvoice(existingInvoices[0]);

    const replaceWithSource =
      existingInvoices.length === 0 ||
      (hasProposalOrQuoteItems &&
        (!existingItemsLookLikeProposalItems ||
          (existingItemsTotal === 0 && extractedTotal > 0 && !existingIsFullDiscount)));

    if (existingInvoices.length === 0) {
      // New invoice — always set line items from proposal/quote/fallback
      setLineItems(extractedItems);
    } else if (
      hasProposalOrQuoteItems &&
      (!existingItemsLookLikeProposalItems ||
        (existingItemsTotal === 0 && extractedTotal > 0 && !existingIsFullDiscount))
    ) {
      // Existing invoice but either its items weren't sourced from the current
      // proposal/quote, OR they're unpriced $0.00 placeholders while a priced
      // source is available — auto-import so the user doesn't have to click the
      // Import button manually. A 100% discount is left as saved.
      setLineItems(extractedItems);
    }
    // else: existing invoice already has proposal-sourced, priced items — keep them as-is.

    if (replaceWithSource) {
      const imported = invoiceSource().discount;
      setDiscountType(imported?.discountType ?? "fixed");
      setDiscountValue(imported?.discountValue ?? 0);
      setGstInclusive(false);
    } else if (existingInvoices[0]) {
      const saved = readStoredDiscount(existingInvoices[0]);
      setDiscountType(saved.type);
      setDiscountValue(saved.value);
    }

    // Set description from proposal/quote (only if no existing invoice).
    // job.description is the text on the job card at the moment Invoice was
    // clicked, including an unsaved multiline draft.
    if (!existingInvoices.length) {
      setEditableDescription(
        invoiceDescriptionFromSources({
          hasProposal: !!proposal,
          proposalIntroduction: proposal?.introduction,
          hasQuote: !!quote,
          quoteDescription: quote?.description,
          jobDescription: job.description,
        }),
      );

      // Initialize notes for new invoices (use job notes as default)
      setEditableNotes(job.notes || "");
    }

    // Mark this job as initialized to prevent overwriting user edits.
    // Record whether we initialised from real proposal/quote data or had to
    // fall back to job line items / placeholder. If it was a fallback and
    // proposal/quote data arrives later, the effect's upgrade branch above
    // will re-run and replace the fallback rows.
    initialisedFromFallbackRef.current =
      !proposalsAvailable && !quotesAvailable;
    setInitializedJobId(job.id);
  }, [
    isOpen,
    initializedJobId,
    loadingProposals,
    loadingQuotes,
    loadingInvoices,
    proposalsResponse,
    quotesResponse,
    invoicesResponse,
    job,
    customer,
  ]);

  // Reset when modal closes
  useEffect(() => {
    if (!isOpen) {
      setCreatedInvoice(null);
      setExistingInvoiceId(null);
      setIsCreating(false);
      setLineItems([]);
      setEditableNotes("");
      setEditableDescription("");
      setEditableAddress("");
      setEditableContactName("");
      setEditableEmail("");
      setCustomDueDate("");
      setInitializedJobId(null);
      setGstInclusive(false);
      setDiscountType("fixed");
      setDiscountValue(0);
      setKeepInvoiceText(false);
    }
  }, [isOpen]);

  // Entered prices may include GST. Strip that first, then apply the line
  // percent. The invoice discount is applied to the ex-GST subtotal.
  const toStoredExGst = (item: InvoiceLineItem): InvoiceLineItem => {
    const stored = storedLineFromEntered(
      {
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent,
      },
      gstInclusive,
    );
    return {
      ...item,
      quantity: stored.quantity,
      unitPrice: stored.rate,
      total: stored.amount,
      discountPercent: stored.discountPercent,
    };
  };

  // Subtotal is the lines before the invoice discount. invoice.amount is the
  // ex-GST amount after that discount. GST is 15% of the after-discount amount.
  const calculateTotals = () => {
    const stored = lineItems.map(toStoredExGst);
    return invoiceMoneyTotals({
      items: stored.map((item) => ({
        quantity: item.quantity,
        rate: item.unitPrice,
        amount: item.total,
        discountPercent: item.discountPercent,
      })),
      discountType: discountValue > 0 ? discountType : null,
      discountValue: discountValue > 0 ? discountValue : null,
    });
  };

  // Update line item
  const updateLineItem = (
    id: string,
    field: keyof InvoiceLineItem,
    value: any,
  ) => {
    setLineItems((items) =>
      items.map((item) => {
        if (item.id === id) {
          const updated = { ...item, [field]: value };
          if (field === "quantity" || field === "unitPrice" || field === "discountPercent") {
            const percent = Math.min(100, Math.max(0, Number(updated.discountPercent) || 0));
            updated.discountPercent = percent > 0 ? percent : undefined;
            updated.total = updated.quantity * updated.unitPrice * (1 - percent / 100);
          }
          return updated;
        }
        return item;
      }),
    );
  };

  // Add new line item
  const addLineItem = (category?: string) => {
    setLineItems([
      ...lineItems,
      {
        id: Math.random().toString(),
        description: "",
        quantity: 1,
        unitPrice: 0,
        total: 0,
        category: category || "other",
      },
    ]);
  };

  // Remove line item
  const removeLineItem = (id: string) => {
    const remaining = lineItems.filter((item) => item.id !== id);
    if (remaining.length === 0) {
      setLineItems([{ id: Math.random().toString(), description: "", quantity: 1, unitPrice: 0, total: 0, category: "other" }]);
    } else {
      setLineItems(remaining);
    }
  };

  // Import line items from quote or proposal. Uses the same extractor as the
  // auto-init effect so a manual click produces exactly what the modal already
  // tried to pre-fill (the two used to diverge — see extractLineItemsFromSources).
  const importFromQuoteOrProposal = () => {
    const source = invoiceSource();

    console.log("🔍 Import Debug - Extracted Items:", source.items);

    if (source.items.length > 0) {
      setLineItems(source.items);
      // Quote/proposal prices are ex-GST — reinterpreting them as inclusive
      // would silently shrink the invoice. A proposal discount fills the
      // invoice discount fields instead of a negative line.
      setGstInclusive(false);
      setDiscountType(source.discount?.discountType ?? "fixed");
      setDiscountValue(source.discount?.discountValue ?? 0);
    } else {
      toast({
        title: "No Items Found",
        description:
          "No line items found in the quote or proposal for this job.",
        variant: "destructive",
      });
    }
  };

  // Create invoice (shared logic)
  const createInvoice = async () => {
    // Immediate lock check (doesn't rely on state updates)
    if (isCreatingRef.current) {
      console.log(
        "🔒 Invoice creation already in progress (ref lock), skipping...",
      );
      return null;
    }

    // Prevent multiple simultaneous creations
    if (isCreating) {
      console.log(
        "🔒 Invoice creation already in progress (state lock), skipping...",
      );
      return null;
    }

    // Set immediate lock
    isCreatingRef.current = true;

    // Validate
    if (!editableAddress.trim()) {
      isCreatingRef.current = false;
      toast({
        title: "Address Required",
        description: "Please enter a service address for the invoice.",
        variant: "destructive",
      });
      return null;
    }

    const filledLineItems = lineItems.filter((item) => item.description.trim());

    setIsCreating(true);

    try {
      const storedForCreate = filledLineItems.map(toStoredExGst);
      const createTotals = invoiceMoneyTotals({
        items: storedForCreate.map((item) => ({
          quantity: item.quantity,
          rate: item.unitPrice,
          amount: item.total,
          discountPercent: item.discountPercent,
        })),
        discountType: discountValue > 0 ? discountType : null,
        discountValue: discountValue > 0 ? discountValue : null,
      });
      const formattedLineItems = storedForCreate.map((item) => ({
        description: item.description,
        quantity: item.quantity,
        rate: item.unitPrice,
        amount: item.total,
        discountPercent: item.discountPercent,
        category: item.category || "other",
        materialId: item.materialId,
        serviceId: item.serviceId,
        unitCost: item.unitCost,
      }));

      const res = await apiRequest(
        "POST",
        `/api/jobs/${job.id}/convert-to-invoice`,
        {
          invoiceType: "full",
          customData: {
            address: editableAddress,
            contactName: editableContactName || undefined,
            dueDate: customDueDate || formatIsoCalendarDateInTimeZone(
              Date.now() + invoicePaymentDays * 24 * 60 * 60 * 1000,
            ),
            notes: editableNotes,
            description: editableDescription,
            lineItems: formattedLineItems,
            discountType: discountValue > 0 ? discountType : null,
            discountValue: discountValue > 0 ? discountValue : null,
            discountAmount: createTotals.discountDollars > 0 ? createTotals.discountDollars : null,
          },
        },
      );

      const response = await res.json();

      // Handle 409 Conflict - invoice already exists
      if (res.status === 409 && response.invoiceId) {
        console.log(
          "📄 Invoice already exists, using existing ID:",
          response.invoiceId,
        );

        const existingInvoice = {
          id: response.invoiceId,
          invoiceNumber: response.invoiceNumber || "Unknown",
        };

        setCreatedInvoice(existingInvoice);
        setExistingInvoiceId(response.invoiceId);

        toast({
          title: "Invoice Already Exists",
          description: `Using existing invoice ${response.invoiceNumber || "for this job"}.`,
        });

        return existingInvoice;
      }

      if (response.success) {
        setCreatedInvoice(response.data);

        // Invalidate queries
        queryClient.invalidateQueries({ queryKey: ["/api/invoices"] });
        queryClient.invalidateQueries({
          queryKey: [`/api/jobs/${job.id}/invoices`],
        });
        queryClient.invalidateQueries({ queryKey: [`/api/jobs/${job.id}`] });
        queryClient.invalidateQueries({
          queryKey: ["/api/jobs", job.id, "diary-timeline"],
        });

        return response.data;
      } else {
        toast({
          title: "Error",
          description: response.message || "Failed to create invoice.",
          variant: "destructive",
        });
        return null;
      }
    } catch (error) {
      console.error("❌ Error creating invoice:", error);
      console.error("❌ Error details:", JSON.stringify(error, null, 2));
      toast({
        title: "Error",
        description: "Failed to create invoice. Please try again.",
        variant: "destructive",
      });
      return null;
    } finally {
      setIsCreating(false);
      isCreatingRef.current = false;
    }
  };

  // Update existing invoice
  const updateInvoice = async () => {
    if (!existingInvoiceId) {
      console.error("❌ No existing invoice ID to update");
      return null;
    }

    // Validate
    if (!editableAddress.trim()) {
      toast({
        title: "Address Required",
        description: "Please enter a service address for the invoice.",
        variant: "destructive",
      });
      return null;
    }

    const filledItems = lineItems.filter((item) => item.description.trim());

    setIsCreating(true);

    try {
      console.log("🔄 Updating invoice:", existingInvoiceId);

      // Format line items for database (using rate/amount instead of unitPrice/total)
      const storedItems = filledItems.map(toStoredExGst);
      const updateTotals = invoiceMoneyTotals({
        items: storedItems.map((item) => ({
          quantity: item.quantity,
          rate: item.unitPrice,
          amount: item.total,
          discountPercent: item.discountPercent,
        })),
        discountType: discountValue > 0 ? discountType : null,
        discountValue: discountValue > 0 ? discountValue : null,
      });
      const formattedLineItems = storedItems.map((item) => ({
        description: item.description,
        quantity: item.quantity.toString(),
        rate: item.unitPrice,
        amount: item.total,
        discountPercent: item.discountPercent,
      }));

      const updateData = {
        address: editableAddress,
        contactName: editableContactName || undefined,
        items: formattedLineItems,
        amount: updateTotals.afterDiscountExGst.toFixed(2),
        discountType: discountValue > 0 ? discountType : null,
        discountValue: discountValue > 0 ? discountValue.toFixed(2) : null,
        discountAmount: discountValue > 0 ? updateTotals.discountDollars.toFixed(2) : null,
        description: editableDescription,
        notes: editableNotes,
        ...(customDueDate ? { dueDate: customDueDate } : {}),
      };

      console.log("📤 Sending update with data:", updateData);

      const res = await apiRequest(
        "PATCH",
        `/api/invoices/${existingInvoiceId}`,
        updateData,
      );
      const response = await res.json();

      if (response.success) {
        console.log("✅ Invoice updated successfully");

        // Update createdInvoice state with the fresh data from server
        if (response.data) {
          setCreatedInvoice(response.data);
        }

        // Invalidate queries to refresh data
        queryClient.invalidateQueries({ queryKey: ["/api/invoices"] });
        queryClient.invalidateQueries({
          queryKey: [`/api/jobs/${job.id}/invoices`],
        });
        queryClient.invalidateQueries({ queryKey: [`/api/jobs/${job.id}`] });

        return response.data;
      } else {
        toast({
          title: "Error",
          description: response.message || "Failed to update invoice.",
          variant: "destructive",
        });
        return null;
      }
    } catch (error) {
      console.error("❌ Error updating invoice:", error);
      toast({
        title: "Error",
        description: "Failed to update invoice. Please try again.",
        variant: "destructive",
      });
      return null;
    } finally {
      setIsCreating(false);
    }
  };

  // Load sections when an existing invoice is loaded
  useEffect(() => {
    if (!existingInvoiceId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/invoices/${existingInvoiceId}/sections`, {
          credentials: "include",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        const loaded: InvoiceSectionDraft[] = (data.data || []).map((s: any) => ({
          id: s.id,
          title: s.title || "",
          content: s.content || s.description || "",
          images: Array.isArray(s.images) ? s.images : [],
          sortOrder: s.sortOrder ?? 0,
          sectionType: s.sectionType || "custom",
          isVisible: s.isVisible !== false,
        }));
        setSections(loaded);
        setDeletedSectionIds([]);
      } catch (err) {
        console.error("Failed to load invoice sections:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [existingInvoiceId]);

  // Section management
  const handleAddSection = () => {
    setSections((prev) => [
      ...prev,
      {
        title: `Section ${prev.length + 1}`,
        content: "",
        images: [],
        sortOrder: prev.length,
        sectionType: "custom",
        isVisible: true,
      },
    ]);
  };

  const handleRemoveSection = (idx: number) => {
    setSections((prev) => {
      const removed = prev[idx];
      if (removed?.id) {
        setDeletedSectionIds((d) => [...d, removed.id!]);
      }
      return prev.filter((_, i) => i !== idx).map((s, i) => ({ ...s, sortOrder: i }));
    });
  };

  const handleUpdateSection = (
    idx: number,
    patch: Partial<InvoiceSectionDraft>,
  ) => {
    setSections((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    );
  };

  const handleSectionPhotoUpload = async (
    idx: number,
    files: FileList | null,
  ) => {
    if (!files || files.length === 0) return;
    if (!job?.id) {
      toast({
        title: "Job required",
        description: "Photos can only be attached to invoices linked to a job.",
        variant: "destructive",
      });
      return;
    }
    setPhotoUploadingIdx(idx);
    try {
      const { compressImages } = await import("@/lib/imageCompression");
      const compressedFiles = await compressImages(files, {
        maxWidth: 1920,
        maxHeight: 1920,
        quality: 0.8,
      });
      const formData = new FormData();
      for (let i = 0; i < compressedFiles.length; i++) {
        formData.append("photos", compressedFiles[i]);
      }
      formData.append("type", "before");
      formData.append("category", "documentation");

      const response = await fetch(`/api/jobs/${job.id}/photos/batch`, {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!response.ok) throw new Error("Upload failed");
      const data = await response.json();
      const urls: string[] = Array.isArray(data.photos) ? data.photos : [];
      setSections((prev) =>
        prev.map((s, i) =>
          i === idx ? { ...s, images: [...s.images, ...urls] } : s,
        ),
      );
    } catch (err) {
      console.error("Photo upload error:", err);
      toast({
        title: "Photo upload failed",
        description: "Could not upload photos. Please try again.",
        variant: "destructive",
      });
    } finally {
      setPhotoUploadingIdx(null);
    }
  };

  const handleRemoveSectionPhoto = (idx: number, url: string) => {
    setSections((prev) =>
      prev.map((s, i) =>
        i === idx ? { ...s, images: s.images.filter((u) => u !== url) } : s,
      ),
    );
  };

  // Persist sections after the invoice is saved/created
  const persistSections = async (invoiceId: string) => {
    try {
      // Delete removed sections
      await Promise.all(
        deletedSectionIds.map((id) =>
          fetch(`/api/invoices/sections/${id}`, {
            method: "DELETE",
            credentials: "include",
          }),
        ),
      );

      // Upsert each section
      for (let i = 0; i < sections.length; i++) {
        const s = sections[i];
        const payload = {
          sectionType: s.sectionType || "custom",
          title: s.title || `Section ${i + 1}`,
          content: s.content || "",
          images: s.images,
          sortOrder: i,
          isVisible: s.isVisible,
        };
        if (s.id) {
          await fetch(`/api/invoices/sections/${s.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify(payload),
          });
        } else {
          await fetch(`/api/invoices/${invoiceId}/sections`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify(payload),
          });
        }
      }
      setDeletedSectionIds([]);
    } catch (err) {
      console.error("Failed to persist invoice sections:", err);
      toast({
        title: "Section save failed",
        description:
          "The invoice saved, but one or more sections didn't persist.",
        variant: "destructive",
      });
    }
  };

  // Save invoice only
  const handleSaveInvoice = async (e?: React.MouseEvent) => {
    console.log("🎯 SAVE INVOICE CLICKED");
    e?.preventDefault();
    e?.stopPropagation();

    // Immediate lock check
    if (isCreatingRef.current) {
      console.log("🔒 Save blocked: invoice creation in progress");
      return;
    }

    // Prevent execution if already creating
    if (isCreating) return;

    // If invoice already exists, update it instead of creating new one
    if (existingInvoiceId) {
      console.log(
        "📝 Existing invoice detected, updating instead of creating new",
      );
      const updated = await updateInvoice();
      if (updated) {
        await persistSections(existingInvoiceId);
        handleClose();
      }
      return;
    }

    // Otherwise create new invoice
    const invoice = await createInvoice();
    if (invoice) {
      const newId = invoice.id || invoice.invoiceId;
      if (newId) await persistSections(newId);
      handleClose();
    }
  };

  // Create and send invoice
  const handleSendInvoice = async (e?: React.MouseEvent) => {
    console.log("🎯 SEND INVOICE CLICKED");
    e?.preventDefault();
    e?.stopPropagation();

    // Immediate lock check
    if (isCreatingRef.current) {
      console.log("🔒 Send blocked: invoice creation in progress");
      return;
    }

    // Prevent execution if already creating
    if (isCreating) return;

    // If invoice already exists, update it first then open email composer
    if (existingInvoiceId) {
      console.log("📝 Existing invoice detected, updating before sending");
      const updated = await updateInvoice();
      if (updated) {
        await persistSections(existingInvoiceId);
        console.log("📧 Invoice updated successfully, opening email composer");
        setShowEmailComposer(true);
      } else {
        console.log("❌ Failed to update invoice, not opening composer");
      }
      return;
    }

    // Otherwise create new invoice
    const invoice = await createInvoice();
    if (invoice) {
      const newId = invoice.id || invoice.invoiceId;
      if (newId) await persistSections(newId);
      console.log("📧 Invoice created successfully, opening email composer");
      setShowEmailComposer(true);
    } else {
      console.log("❌ Failed to create invoice, not opening composer");
    }
  };

  // Create and send invoice via SMS
  const handleSmsInvoice = async (e?: React.MouseEvent) => {
    console.log("🎯 SMS INVOICE CLICKED");
    e?.preventDefault();
    e?.stopPropagation();

    // Immediate lock check
    if (isCreatingRef.current) {
      console.log("🔒 SMS blocked: invoice creation in progress");
      return;
    }

    // Prevent execution if already creating
    if (isCreating) return;

    // If invoice already exists, update it first then open SMS composer
    if (existingInvoiceId) {
      console.log("📝 Existing invoice detected, updating before sending SMS");
      const updated = await updateInvoice();
      if (updated) {
        setShowSmsComposer(true);
      }
      return;
    }

    // Otherwise create new invoice
    const invoice = await createInvoice();
    if (invoice) {
      setShowSmsComposer(true);
    }
  };

  const handleDeleteInvoice = async () => {
    if (!existingInvoiceId || !createdInvoice) return;

    const confirmed = window.confirm(
      `Are you sure you want to delete Invoice #${createdInvoice.invoiceNumber}? This action cannot be undone.`,
    );

    if (!confirmed) return;

    try {
      const response = await apiRequest(`/api/invoices/${existingInvoiceId}`, {
        method: "DELETE",
      });

      if (response.success) {
        // Invalidate queries to refresh data
        queryClient.invalidateQueries({ queryKey: ["/api/invoices"] });
        queryClient.invalidateQueries({
          queryKey: [`/api/jobs/${job.id}/invoices`],
        });
        queryClient.invalidateQueries({ queryKey: [`/api/jobs/${job.id}`] });

        handleClose();
      } else {
        toast({
          title: "Error",
          description: response.message || "Failed to delete invoice.",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error("Error deleting invoice:", error);
      toast({
        title: "Error",
        description: "Failed to delete invoice. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleClose = () => {
    setCreatedInvoice(null);
    setIsCreating(false);
    isCreatingRef.current = false;
    onClose();
  };

  const totals = calculateTotals();
  const showInvoiceDiscount = totals.discountDollars > 0.004;
  const isLoading = loadingProposals || loadingQuotes;
  const previewDates = invoicePreviewDates({
    storedIssueDate: createdInvoice?.issueDate,
    storedDueDate: createdInvoice?.dueDate,
    customDueDate,
    paymentDays: invoicePaymentDays,
  });

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => { if (!open) handleClose(); }}>
        <DialogContent
          className="max-w-[min(calc(100vw-1rem),56rem)] max-h-[90vh] overflow-y-auto overflow-x-hidden w-full px-4 pb-4 pt-0 sm:px-6 sm:pb-6 sm:pt-0"
          onEscapeKeyDown={(e) => e.stopPropagation()}
        >
          <DialogHeader className="sticky top-0 z-20 bg-background -mx-4 px-1.5 pt-2 pb-2 sm:-mx-6 sm:px-6 sm:pt-4 sm:pb-3 border-b space-y-2">
            {/* ── Toolbar — mirrors the proposal/quote builder ── */}
            <div className="flex items-stretch sm:items-center justify-between gap-1.5 sm:gap-2">
              <div className="flex items-stretch sm:items-center gap-1.5 sm:gap-2 min-w-0 flex-[4] sm:flex-initial">
                <BuilderToolbarButton
                  icon={ArrowLeft}
                  label="Back"
                  onClick={handleClose}
                  aria-label="Back to job card"
                  className="bg-gray-700 hover:bg-gray-800"
                />
                <BuilderToolbarButton
                  icon={Mail}
                  label="Email invoice"
                  onClick={handleSendInvoice}
                  disabled={isCreating}
                  aria-label="Email invoice"
                  data-testid="button-email-invoice-toolbar"
                  className="bg-blue-600 hover:bg-blue-700"
                />
                <BuilderToolbarButton
                  icon={MessageSquare}
                  label="SMS invoice"
                  onClick={handleSmsInvoice}
                  disabled={isCreating}
                  aria-label="SMS invoice"
                  data-testid="button-sms-invoice-toolbar"
                  className="bg-green-600 hover:bg-green-700"
                />
                <BuilderToolbarButton
                  icon={Save}
                  label="Save"
                  onClick={handleSaveInvoice}
                  loading={isCreating}
                  aria-label="Save invoice"
                  data-testid="button-save-invoice-toolbar"
                  className="bg-indigo-600 hover:bg-indigo-700"
                />
              </div>
              <div className="flex items-stretch sm:items-center gap-1.5 sm:gap-2 flex-1 sm:flex-initial min-w-0">
                <BuilderToolbarButton
                  icon={X}
                  label="Close"
                  onClick={handleClose}
                  aria-label="Close invoice"
                  data-testid="button-close-invoice"
                  className="bg-red-500 hover:bg-red-600"
                />
              </div>
            </div>
            <DialogTitle className="flex items-center gap-3 px-0.5 text-base sm:text-lg">
              {existingInvoiceId && createdInvoice ? (
                <>
                  <span>Edit Invoice</span>
                  <span className="px-3 py-1 bg-amber-100 text-amber-800 rounded-md text-sm font-semibold border border-amber-300">
                    #{createdInvoice.invoiceNumber}
                  </span>
                </>
              ) : (
                <span>Create New Invoice</span>
              )}
            </DialogTitle>
          </DialogHeader>

          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
              <span className="ml-3 text-gray-600">
                Loading invoice data...
              </span>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Status strip — one compact line instead of a banner */}
              {existingInvoiceId && createdInvoice ? (
                <div className="flex items-center gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                  <FileText className="h-4 w-4 flex-shrink-0 text-amber-600" />
                  <span>
                    Editing invoice{" "}
                    <strong>#{createdInvoice.invoiceNumber}</strong> — changes
                    update the existing invoice.
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-sm text-blue-800 bg-blue-50 border border-blue-200 rounded-md px-3 py-2">
                  <Plus className="h-4 w-4 flex-shrink-0 text-blue-600" />
                  <span>
                    New invoice{" "}
                    <strong>#{job.jobNumber || "auto-generated"}</strong> will
                    be created when you save.
                  </span>
                </div>
              )}

              {/* Billing details card */}
              <div className="bg-card border border-border rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-border bg-muted/40">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <User className="h-4 w-4 text-muted-foreground" />
                    Billing details
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Pre-filled from the Billing tab — edits here apply to this
                    invoice only.
                  </p>
                </div>
                <div className="p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-sm font-medium">
                        Billing name
                      </Label>
                      <Input
                        value={editableContactName}
                        onChange={(e) => setEditableContactName(e.target.value)}
                        placeholder="e.g., Gisborne District Council"
                        data-testid="input-invoice-contact-name"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-sm font-medium">
                        Billing email
                      </Label>
                      <Input
                        type="email"
                        value={editableEmail}
                        onChange={(e) => setEditableEmail(e.target.value)}
                        placeholder="Enter billing email address"
                        data-testid="input-invoice-email"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-sm font-medium">
                        Billing address
                      </Label>
                      <Input
                        value={editableAddress}
                        onChange={(e) => setEditableAddress(e.target.value)}
                        placeholder="Enter billing address"
                        data-testid="input-invoice-address"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-sm font-medium">Due date</Label>
                      <Input
                        type="date"
                        value={customDueDate}
                        onChange={(e) => setCustomDueDate(e.target.value)}
                        data-testid="input-invoice-due-date"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Invoice items card: description + line items + totals */}
              <div className="bg-card border border-border rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-border bg-muted/40">
                  <h3 className="text-sm font-semibold flex items-center gap-2">
                    <FileText className="h-4 w-4 text-muted-foreground" />
                    Invoice items
                  </h3>
                </div>

                <div className="p-4 space-y-1.5 border-b border-border">
                  {showJobDescriptionBanner && (
                    <div
                      className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"
                      data-testid="banner-job-description-changed"
                      role="status"
                    >
                      <p>The job description has changed since this invoice was made</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setEditableDescription(currentJobDescription)}
                          data-testid="button-use-job-description"
                        >
                          Use job description
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setKeepInvoiceText(true)}
                          data-testid="button-keep-invoice-text"
                        >
                          Keep invoice text
                        </Button>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-sm font-medium">Description</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void refreshDescriptionFromJob();
                      }}
                      data-testid="button-refresh-description-from-job"
                      className="h-7 shrink-0 text-xs"
                    >
                      Refresh from job
                    </Button>
                  </div>
                  <Textarea
                    value={editableDescription}
                    onChange={(e) => setEditableDescription(e.target.value)}
                    placeholder="Enter a general description for this invoice (optional)"
                    className="min-h-[240px]"
                    data-testid="input-invoice-description"
                  />
                </div>

                {/* Line Items — collapsed-row layout: each row shows just the
                    description + total. Click a row to expand its full editor
                    (category, qty, unit price). The "Search or add new..." row
                    at the bottom expands the editor for a brand-new item. */}
                <div>
                  <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border">
                    <Label className="text-sm font-medium">Line items</Label>
                    <div className="flex items-center gap-2">
                      <Select
                        value={gstInclusive ? "inclusive" : "exclusive"}
                        onValueChange={(v) => setGstInclusive(v === "inclusive")}
                      >
                        <SelectTrigger
                          className="h-7 w-auto gap-1 text-xs"
                          data-testid="select-gst-mode"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="exclusive">
                            Prices exclude GST
                          </SelectItem>
                          <SelectItem value="inclusive">
                            Prices include GST
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={importFromQuoteOrProposal}
                        disabled={loadingProposals || loadingQuotes}
                        data-testid="button-import-from-quote"
                        className="h-7 text-xs"
                      >
                        <FileDown className="h-3.5 w-3.5 mr-1" />
                        Import from quote
                      </Button>
                    </div>
                  </div>

                  <div>
                    {lineItems.map((item, index) => {
                      const isEditing = editingInvoiceItemId === item.id;
                      const categoryDot =
                        item.category === "labor_fixed"
                          ? "bg-blue-500"
                          : item.category === "labor_chargeout"
                            ? "bg-green-500"
                            : item.category === "materials"
                              ? "bg-orange-500"
                              : item.category === "equipment"
                                ? "bg-purple-500"
                                : item.category === "disposal"
                                  ? "bg-red-500"
                                  : "bg-gray-300";

                      // Collapsed row — clean, matches mock: bold description
                      // (with a small category dot), total on the right, × to
                      // delete. Clicking the body expands the editor.
                      if (!isEditing) {
                        return (
                          <div
                            key={item.id}
                            className={`group/row flex items-start gap-3 px-4 py-3 hover:bg-gray-50 cursor-pointer ${index === 0 ? "" : "border-t border-gray-100"}`}
                            onClick={() => setEditingInvoiceItemId(item.id)}
                            data-testid={`row-line-item-${index}`}
                          >
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 text-[15px] font-semibold text-gray-900 break-words">
                                <span className={`inline-block w-2 h-2 rounded-full ${categoryDot} flex-shrink-0`} />
                                <span className="break-words">
                                  {item.description || (
                                    <span className="font-normal text-gray-400 italic">No description</span>
                                  )}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 flex-shrink-0">
                              <span className="text-sm text-gray-500 tabular-nums">
                                Qty: {item.quantity}
                              </span>
                              <span className="text-[15px] font-semibold text-gray-900">
                                <StruckPrice
                                  original={(item.discountPercent || 0) > 0 ? item.quantity * item.unitPrice : item.total}
                                  current={item.total}
                                  format={(amount) => `$${amount.toFixed(2)}`}
                                />
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeLineItem(item.id);
                                }}
                                className="p-1 text-gray-300 hover:text-red-500 rounded opacity-0 group-hover/row:opacity-100 transition-opacity"
                                data-testid={`button-remove-item-${index}`}
                                aria-label="Remove line item"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        );
                      }

                      // Expanded editor — original always-on layout, but with
                      // a "Done" button so the user can collapse the row when
                      // finished. Same fields, same data flow as before.
                      return (
                      <div
                        key={item.id}
                        className={`bg-blue-50/40 p-3 space-y-3 ${index === 0 ? "" : "border-t border-gray-100"}`}
                      >
                        {/* Header row with category badge and delete button */}
                        <div className="flex items-center justify-between gap-2">
                          <Select
                            value={item.category || "other"}
                            onValueChange={(value) =>
                              updateLineItem(item.id, "category", value)
                            }
                          >
                            <SelectTrigger
                              className={`w-auto h-7 text-xs px-2 border-0 ${
                                item.category === "labor_fixed"
                                  ? "bg-blue-100 text-blue-700"
                                  : item.category === "labor_chargeout"
                                    ? "bg-green-100 text-green-700"
                                    : item.category === "materials"
                                      ? "bg-orange-100 text-orange-700"
                                      : item.category === "equipment"
                                        ? "bg-purple-100 text-purple-700"
                                        : item.category === "disposal"
                                          ? "bg-red-100 text-red-700"
                                          : "bg-gray-100 text-gray-700"
                              }`}
                            >
                              <SelectValue placeholder="Category" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="labor_fixed">
                                Labour (Fixed)
                              </SelectItem>
                              <SelectItem value="labor_chargeout">
                                Labour (Charge-out)
                              </SelectItem>
                              <SelectItem value="materials">
                                Materials
                              </SelectItem>
                              <SelectItem value="equipment">
                                Equipment
                              </SelectItem>
                              <SelectItem value="disposal">Disposal</SelectItem>
                              <SelectItem value="other">Other</SelectItem>
                            </SelectContent>
                          </Select>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditingInvoiceItemId(null)}
                              className="h-7 px-2 text-xs"
                              data-testid={`button-done-edit-${index}`}
                            >
                              Done
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                if (editingInvoiceItemId === item.id) {
                                  setEditingInvoiceItemId(null);
                                }
                                removeLineItem(item.id);
                              }}
                              className="h-7 w-7 p-0"
                              data-testid={`button-remove-item-${index}`}
                            >
                              <Trash2 className="h-4 w-4 text-muted-foreground hover:text-red-600" />
                            </Button>
                          </div>
                        </div>

                        {/* Description field with materials dropdown */}
                        <div className="relative">
                          <Label className="text-xs text-muted-foreground mb-1 block">
                            Description (type to search materials)
                          </Label>
                          <div className="relative">
                            <Input
                              value={item.description}
                              onChange={(e) => {
                                updateLineItem(
                                  item.id,
                                  "description",
                                  e.target.value,
                                );
                                setMaterialSearchQuery(e.target.value);
                                setMaterialsDropdownItemId(item.id);
                              }}
                              onFocus={() => {
                                setMaterialsDropdownItemId(item.id);
                                setMaterialSearchQuery(item.description);
                              }}
                              onBlur={(e) => {
                                setTimeout(() => {
                                  if (
                                    !e.relatedTarget?.closest(
                                      "[data-materials-dropdown]",
                                    )
                                  ) {
                                    setMaterialsDropdownItemId(null);
                                    setMaterialSearchQuery("");
                                  }
                                }, 150);
                              }}
                              placeholder="Type to search materials or enter custom description..."
                              className="text-sm pr-8"
                              data-testid={`input-item-description-${index}`}
                            />
                            <Package className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          </div>

                          {/* Materials dropdown */}
                          {materialsDropdownItemId === item.id && (
                            <div
                              data-materials-dropdown
                              className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-lg max-h-48 overflow-y-auto"
                            >
                              {materials.length === 0 ? (
                                <div className="p-3 text-sm text-muted-foreground text-center">
                                  No materials found. Add items in Settings &gt;
                                  Materials.
                                </div>
                              ) : (
                                <>
                                  <div className="p-2 border-b bg-muted/30">
                                    <span className="text-xs font-medium text-muted-foreground">
                                      Select from Materials & Services
                                    </span>
                                  </div>
                                  {materials
                                    .filter(
                                      (m: any) =>
                                        !materialSearchQuery ||
                                        m.name
                                          ?.toLowerCase()
                                          .includes(
                                            materialSearchQuery.toLowerCase(),
                                          ) ||
                                        m.itemNumber
                                          ?.toString()
                                          .includes(materialSearchQuery),
                                    )
                                    .slice(0, 10)
                                    .map((material: any) => (
                                      <div
                                        key={material.id}
                                        className="flex items-center justify-between p-2 hover:bg-accent cursor-pointer border-b last:border-b-0"
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          const price =
                                            typeof material.price === "string"
                                              ? parseFloat(material.price)
                                              : material.price || 0;
                                          const cost =
                                            typeof material.cost === "string"
                                              ? parseFloat(material.cost)
                                              : material.cost || 0;
                                          // Determine if this is a material or a service based on the category/type
                                          const isService =
                                            material.category === "Labour" ||
                                            material.basePrice !== undefined;
                                          // Update this line item with material data
                                          setLineItems((prev) =>
                                            prev.map((li) =>
                                              li.id === item.id
                                                ? {
                                                    ...li,
                                                    description:
                                                      material.name ||
                                                      `Item #${material.itemNumber}`,
                                                    unitPrice: price,
                                                    quantity: li.quantity || 1,
                                                    discountPercent: li.discountPercent,
                                                    total:
                                                      (li.quantity || 1) *
                                                      price *
                                                      (1 - (Math.min(100, Math.max(0, li.discountPercent || 0)) / 100)),
                                                    category:
                                                      material.category ===
                                                      "Labour"
                                                        ? "labor_chargeout"
                                                        : material.category ===
                                                            "Equipment"
                                                          ? "equipment"
                                                          : material.category ===
                                                              "Materials"
                                                            ? "materials"
                                                            : li.category,
                                                    materialId: !isService
                                                      ? material.id
                                                      : undefined,
                                                    serviceId: isService
                                                      ? material.id
                                                      : undefined,
                                                    unitCost: cost,
                                                  }
                                                : li,
                                            ),
                                          );
                                          setMaterialsDropdownItemId(null);
                                          setMaterialSearchQuery("");
                                        }}
                                        data-testid={`material-option-${material.id}`}
                                      >
                                        <div className="flex flex-col">
                                          <span className="text-sm font-medium">
                                            {material.name}
                                          </span>
                                          <span className="text-xs text-muted-foreground">
                                            #{material.itemNumber} ·{" "}
                                            {material.category ||
                                              "Uncategorized"}
                                          </span>
                                        </div>
                                        <Badge
                                          variant="secondary"
                                          className="ml-2"
                                        >
                                          $
                                          {typeof material.price === "string"
                                            ? parseFloat(
                                                material.price,
                                              ).toFixed(2)
                                            : (material.price || 0).toFixed(2)}
                                        </Badge>
                                      </div>
                                    ))}
                                  {materials.filter(
                                    (m: any) =>
                                      !materialSearchQuery ||
                                      m.name
                                        ?.toLowerCase()
                                        .includes(
                                          materialSearchQuery.toLowerCase(),
                                        ) ||
                                      m.itemNumber
                                        ?.toString()
                                        .includes(materialSearchQuery),
                                  ).length === 0 && (
                                    <div className="p-3 text-sm text-muted-foreground text-center">
                                      No matching materials. You can still type
                                      a custom description.
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Owner-facing builder: stack fields full-width so
                            descriptions and totals don't get clipped. The
                            customer-facing invoice (InvoiceTemplate) keeps
                            its row layout. */}
                        <div className="space-y-3">
                          <div>
                            <Label className="text-xs text-muted-foreground mb-1 block">
                              {item.category?.startsWith("labor")
                                ? "Hours"
                                : "Qty"}
                            </Label>
                            <Input
                              type="number"
                              value={item.quantity || ""}
                              onChange={(e) =>
                                updateLineItem(
                                  item.id,
                                  "quantity",
                                  parseFloat(e.target.value) || 0,
                                )
                              }
                              placeholder="0"
                              className="text-sm"
                              data-testid={`input-item-quantity-${index}`}
                            />
                          </div>
                          <div>
                            <Label className="text-xs text-muted-foreground mb-1 block">
                              {item.category?.startsWith("labor")
                                ? "Rate/hr"
                                : "Unit Price"}
                              {gstInclusive ? " (incl GST)" : ""}
                            </Label>
                            <Input
                              type="number"
                              step="0.01"
                              value={item.unitPrice || ""}
                              onChange={(e) =>
                                updateLineItem(
                                  item.id,
                                  "unitPrice",
                                  parseFloat(e.target.value) || 0,
                                )
                              }
                              placeholder="0.00"
                              className="text-sm"
                              data-testid={`input-item-price-${index}`}
                            />
                          </div>
                          <div>
                            <Label className="text-xs text-muted-foreground mb-1 block">
                              Disc %
                            </Label>
                            <Input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              value={item.discountPercent || ""}
                              onChange={(e) =>
                                updateLineItem(
                                  item.id,
                                  "discountPercent",
                                  parseFloat(e.target.value) || 0,
                                )
                              }
                              placeholder="0"
                              className="text-sm"
                              data-testid={`input-item-discount-${index}`}
                            />
                          </div>
                          <div>
                            <Label className="text-xs text-muted-foreground mb-1 block">
                              Total{gstInclusive ? " (incl GST)" : ""}
                            </Label>
                            <div className="h-9 flex items-center px-3 bg-muted rounded-md text-sm font-semibold">
                              <StruckPrice
                                original={(item.discountPercent || 0) > 0 ? item.quantity * item.unitPrice : item.total}
                                current={item.total}
                                format={(amount) => `$${amount.toFixed(2)}`}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                    })}

                    {/* Search or add new — collapses into a normal item row
                        once the user starts editing it. The "Add row" button
                        beside it appends blank rows fast (click N times → N rows). */}
                    <div className={`flex items-center ${lineItems.length === 0 ? "" : "border-t border-gray-100"}`}>
                      <button
                        type="button"
                        onClick={() => {
                          const newId = Math.random().toString();
                          setLineItems((prev) => [
                            ...prev,
                            { id: newId, description: "", quantity: 1, unitPrice: 0, total: 0, category: "other" },
                          ]);
                          setEditingInvoiceItemId(newId);
                        }}
                        className="flex-1 text-left text-[15px] text-gray-400 hover:text-blue-600 transition-colors px-4 py-3"
                        data-testid="button-add-line-item"
                      >
                        Search or add new...
                      </button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => addLineItem()}
                        className="mr-2 text-gray-500 flex-shrink-0"
                        data-testid="button-quick-add-line-item"
                      >
                        <Plus className="w-4 h-4 mr-1" /> Add row
                      </Button>
                    </div>

                    {/* Discount sits between Add row and Subtotal. */}
                    <div
                      className="border-t border-border bg-muted/40 px-4 py-3 space-y-2"
                      data-testid="row-invoice-discount"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-sm font-medium">Discount</span>
                        <div className="flex gap-1.5">
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={discountValue || ""}
                            onChange={(e) => setDiscountValue(parseFloat(e.target.value) || 0)}
                            placeholder="0"
                            className="h-9 w-24 text-sm"
                            data-testid="input-invoice-discount"
                          />
                          <Select
                            value={discountType}
                            onValueChange={(v) => setDiscountType(v === "percentage" ? "percentage" : "fixed")}
                          >
                            <SelectTrigger className="h-9 w-[7.5rem]" data-testid="select-invoice-discount-type">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="fixed">$ Fixed</SelectItem>
                              <SelectItem value="percentage">% Percent</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">
                          Subtotal (excl GST)
                        </span>
                        <span className="font-medium tabular-nums">${totals.subtotalExGst.toFixed(2)}</span>
                      </div>
                      {showInvoiceDiscount && (
                        <>
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">{totals.discountLabel}</span>
                            <span className="font-medium tabular-nums">{`-$${totals.discountDollars.toFixed(2)}`}</span>
                          </div>
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">Discounted subtotal</span>
                            <span className="font-medium tabular-nums">${totals.afterDiscountExGst.toFixed(2)}</span>
                          </div>
                        </>
                      )}
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">GST (15%)</span>
                        <span className="font-medium tabular-nums">${totals.gst.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-base font-bold border-t border-border pt-2 mt-2">
                        <span>Total</span>
                        <span className="tabular-nums">${totals.totalIncGst.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sections (photos + narrative) — shown on the customer-facing invoice page */}
              <div className="bg-card border border-border rounded-lg overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border bg-muted/40">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold flex items-center gap-2">
                      <ImageIcon className="h-4 w-4 text-muted-foreground" />
                      Sections & photos
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Optional — shown on the customer-facing invoice link.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddSection}
                    className="flex-shrink-0"
                    data-testid="button-add-invoice-section"
                  >
                    <Plus className="h-4 w-4 mr-1" />
                    Add Section
                  </Button>
                </div>
                <div className="p-4 space-y-3">

                {sections.length === 0 && (
                  <div className="text-sm text-muted-foreground border border-dashed rounded-md p-4 text-center">
                    No sections yet. Add one to attach photos or notes that the
                    customer will see on the invoice link.
                  </div>
                )}

                {sections.map((section, idx) => (
                  <div
                    key={section.id ?? `new-${idx}`}
                    className="border rounded-lg p-3 space-y-3 bg-gray-50"
                    data-testid={`invoice-section-${idx}`}
                  >
                    <div className="flex items-start gap-2">
                      <Input
                        value={section.title}
                        onChange={(e) =>
                          handleUpdateSection(idx, { title: e.target.value })
                        }
                        placeholder="Section title"
                        className="bg-white"
                        data-testid={`input-section-title-${idx}`}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveSection(idx)}
                        className="text-red-600 hover:text-red-700 flex-shrink-0"
                        data-testid={`button-remove-section-${idx}`}
                        aria-label="Remove section"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>

                    <Textarea
                      value={section.content}
                      onChange={(e) =>
                        handleUpdateSection(idx, { content: e.target.value })
                      }
                      placeholder="Optional description shown above the photos"
                      className="bg-white min-h-[240px]"
                      data-testid={`textarea-section-content-${idx}`}
                    />

                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <Label className="text-sm font-medium">Photos</Label>
                        <input
                          type="file"
                          multiple
                          accept="image/*"
                          capture="environment"
                          onChange={(e) =>
                            handleSectionPhotoUpload(idx, e.target.files)
                          }
                          className="hidden"
                          id={`invoice-photo-upload-${idx}`}
                        />
                        <label htmlFor={`invoice-photo-upload-${idx}`}>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={photoUploadingIdx === idx}
                            asChild
                            data-testid={`button-upload-section-photo-${idx}`}
                          >
                            <span>
                              <Camera className="h-4 w-4 mr-2" />
                              {photoUploadingIdx === idx
                                ? "Uploading..."
                                : "Add Photos"}
                            </span>
                          </Button>
                        </label>
                      </div>

                      {section.images.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          No photos yet.
                        </p>
                      ) : (
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                          {section.images.map((url) => (
                            <div
                              key={url}
                              className="relative group rounded-md overflow-hidden border bg-white aspect-square"
                            >
                              <img
                                src={url}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveSectionPhoto(idx, url)
                                }
                                className="absolute top-1 right-1 bg-black/60 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                                data-testid={`button-remove-section-photo-${idx}`}
                                aria-label="Remove photo"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 justify-between border-t border-border pt-4">
                {/* Delete button - only show when editing existing invoice */}
                {existingInvoiceId && createdInvoice && (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={handleDeleteInvoice}
                    data-testid="button-delete-invoice"
                    className="w-full sm:w-auto order-last sm:order-none"
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete Invoice
                  </Button>
                )}

                <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:ml-auto w-full sm:w-auto sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleClose}
                    data-testid="button-cancel"
                    className="w-full sm:w-auto"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    onClick={handleSaveInvoice}
                    disabled={isCreating}
                    variant="outline"
                    data-testid="button-save-invoice"
                    className="w-full sm:w-auto"
                  >
                    {isCreating ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <Save className="h-4 w-4 mr-2" />
                        Save Invoice
                      </>
                    )}
                  </Button>
                  {createdInvoice && createdInvoice.id ? (
                    <Button
                      type="button"
                      onClick={() => {
                        if (!createdInvoice?.id) return;
                        void printInvoiceById(createdInvoice.id, createdInvoice.invoiceNumber);
                      }}
                      disabled={printingId === createdInvoice.id}
                      variant="outline"
                      data-testid="button-print-invoice"
                      className="w-full sm:w-auto"
                    >
                      {printingId === createdInvoice.id ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : (
                        <Printer className="h-4 w-4 mr-2" />
                      )}
                      {printingId === createdInvoice.id ? "Preparing..." : "Print"}
                    </Button>
                  ) : null}
                  {createdInvoice?.id && (
                    <Button
                      type="button"
                      onClick={async () => {
                        setIsDownloadingPdf(true);
                        try {
                          const response = await fetch(
                            `/api/invoices/${createdInvoice.id}/pdf`,
                          );
                          if (!response.ok)
                            throw new Error("Failed to fetch PDF");
                          const blob = await response.blob();
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = `Invoice-${createdInvoice.invoiceNumber || createdInvoice.id}.pdf`;
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                          URL.revokeObjectURL(url);
                        } catch (err) {
                          toast({
                            title: "Download failed",
                            description:
                              "Could not download the PDF. Please try again.",
                            variant: "destructive",
                          });
                        } finally {
                          setIsDownloadingPdf(false);
                        }
                      }}
                      disabled={isDownloadingPdf}
                      variant="outline"
                      data-testid="button-download-pdf"
                      className="w-full sm:w-auto"
                    >
                      {isDownloadingPdf ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : (
                        <FileDown className="h-4 w-4 mr-2" />
                      )}
                      {isDownloadingPdf ? "Preparing..." : "Download PDF"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    onClick={handleSmsInvoice}
                    disabled={isCreating}
                    variant="outline"
                    data-testid="button-sms-invoice-builder"
                    className="w-full sm:w-auto"
                  >
                    {isCreating ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Creating...
                      </>
                    ) : (
                      <>
                        <MessageSquare className="h-4 w-4 mr-2" />
                        SMS Invoice
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    onClick={handleSendInvoice}
                    disabled={isCreating}
                    className="bg-blue-600 hover:bg-blue-700 w-full sm:w-auto"
                    data-testid="button-send-invoice"
                  >
                    {isCreating ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Sending...
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4 mr-2" />
                        Send Invoice
                      </>
                    )}
                  </Button>
                </div>
              </div>

              {/* Preview Section */}
              <div className="border-t border-border pt-5">
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
                  Preview
                </h3>
                <div className="border border-border rounded-lg p-0 sm:p-4 bg-white overflow-hidden">
                  <InvoiceTemplate
                    invoice={{
                      id: job.id,
                      invoiceNumber: createdInvoice?.invoiceNumber || `Preview`,
                      customerId: customer.id,
                      jobId: job.id,
                      amount: totals.afterDiscountExGst.toFixed(2),
                      discountType: discountValue > 0 ? discountType : null,
                      discountValue: discountValue > 0 ? discountValue : null,
                      discountAmount: totals.discountDollars > 0 ? totals.discountDollars.toFixed(2) : null,
                      status: "draft" as const,
                      dueDate: previewDates.dueDate,
                      issueDate: previewDates.issueDate,
                      items: lineItems.map(toStoredExGst).map((item) => ({
                        description: item.description,
                        quantity: item.quantity,
                        rate: item.unitPrice,
                        amount: item.total,
                        discountPercent: item.discountPercent,
                        category: item.category || "other",
                      })),
                      address: editableAddress,
                      customer,
                      job,
                    }}
                    customer={customer}
                    jobAddress={editableAddress}
                    jobNumber={job.jobNumber}
                    billingName={editableContactName || job.billingNameOverride || undefined}
                    contactName={editableContactName}
                    contactEmail={editableEmail}
                    template={invoiceTemplate}
                    lineItems={lineItems.map(toStoredExGst).map((item) => ({
                      ...item,
                      rate: item.unitPrice,
                      amount: item.total,
                    }))}
                    description={editableDescription}
                    sectionConfig={Array.isArray(invoiceTemplate.sectionConfig) ? invoiceTemplate.sectionConfig as InvoiceSectionConfig[] : undefined}
                  />
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Email Composer Modal */}
      {createdInvoice && (
        <EmailComposerModal
          isOpen={showEmailComposer}
          onClose={() => {
            setShowEmailComposer(false);
            handleClose();
          }}
          job={job}
          customer={effectiveCustomer}
          customEmail={editableEmail}
          invoiceData={createdInvoice}
          templateType="invoice"
          defaultCc={effectiveCustomer?.invoiceCcEmail || undefined}
        />
      )}

      {/* SMS Composer Modal */}
      {createdInvoice && (
        <SMSComposerModal
          isOpen={showSmsComposer}
          onClose={() => {
            setShowSmsComposer(false);
            handleClose();
          }}
          job={job}
          customer={customer}
          invoiceData={{
            id: createdInvoice.id,
            invoiceNumber: createdInvoice.invoiceNumber,
            amount: createdInvoice.amount,
            dueDate: createdInvoice.dueDate,
          }}
          templateType="invoice"
        />
      )}
    </>
  );
}
