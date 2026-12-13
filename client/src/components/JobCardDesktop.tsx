/**
 * Desktop job card — calm single column.
 *
 * Mounted from GlobalJobCard when the viewport is ≥768px, the modal is
 * open in edit mode, and we're not in the legacy create/inline path.
 * Header, three primary actions, a tall diary, then accordion rows for
 * the panels this card used to put behind tabs. Quote / invoice / the
 * rest of the old bottom bar live in More. Same panels and the same
 * `actions` bag as the phone card.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Camera,
  Phone,
  MessageSquare,
  Mail,
  FileText,
  CreditCard,
  FilePen,
  MoreHorizontal,
  Mic,
  Navigation,
  ScrollText,
  Link2,
  FileImage,
  Printer,
  Calendar as CalendarIcon,
  TrendingUp,
  Send,
  CheckCircle,
  Copy,
  Trash2,
  ListOrdered,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { getJobStatusBadge } from "@/lib/jobStatusColors";
import { invoicedJobValueExGst } from "@/lib/invoicedJobValue";
import { jobAlreadySentToXero, jobShowsPaidBadge } from "@shared/jobPaymentDisplay";
import { EmailJobReceivedLine, emailJobClockFromRecord } from "@/components/EmailJobReceivedLine";
import { Button } from "@/components/ui/button";
import { JobRiskAssessmentBar, riskStatusFromUnknown } from "@/components/JobRiskStatusChip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useWebCall } from "@/contexts/WebCallContext";
import { useJobActions } from "@/hooks/useJobActions";
import { JobDetailsPanel } from "@/components/JobDetailsPanel";
import { JobDiarySection } from "@/components/JobDiarySection";
import { JobVideos } from "@/components/JobVideos";
import { JobCardCalmLayout, type JobCardCalmSection } from "@/components/JobCardCalmLayout";
import { JobBillingPanel } from "@/components/JobBillingPanel";
import { JobChecklistPanel } from "@/components/JobChecklistPanel";
import { useRoleChecklistFeature } from "@/hooks/useRoleChecklistFeature";
import { JobQuotingPanel } from "@/components/JobQuotingPanel";
import { BackCostingPanel } from "@/components/BackCostingPanel";
import { PhotoCaptureModal } from "@/components/PhotoCaptureModal";
import { SMSComposerModal } from "@/components/SMSComposerModal";
import { OnMyWayDialog } from "@/components/OnMyWayDialog";
import { ProgressRecapDialog } from "@/components/ProgressRecapDialog";
import { ShareTimelineDialog } from "@/components/ShareTimelineDialog";
import { openPhotoReport } from "@/lib/openPhotoReport";
import { invoicePrintTarget } from "@/lib/printInvoice";
import { usePrintInvoice } from "@/hooks/usePrintInvoice";
import { EmailComposerModal } from "@/components/EmailComposerModal";
import { moreMenuPress } from "@/components/jobCardMoreMenu";

export type JobCardDesktopTab =
  | "details"
  | "billing"
  | "backcosting"
  | "checklist"
  | "quoting";

export interface JobCardDesktopProps {
  /** Job ID — required for all data fetching + panel routing. */
  jobId: string;
  /** Initial tab when the modal opens. Defaults to "details". */
  initialTab?: JobCardDesktopTab;
  /** Called when the user taps the close (✕) button. */
  onClose: () => void;
  /** Called when the user taps Save. */
  onSave?: () => void;
  isSaving?: boolean;
  /**
   * Overrides for the bottom action bar + items shown in the "More"
   * dropdown menu. Photo / Call / SMS / Email have local defaults (open
   * the relevant composer modal / `tel:` link). The rest have no
   * sensible default in isolation — the parent (GlobalJobCard) routes
   * them to the same modals / mutations it already owns. Mirrors the
   * shape of JobCardMobile's `actions` so the two surfaces stay in sync
   * when a new action lands; any item the parent doesn't supply is
   * simply hidden from the More menu rather than rendered as a stub.
   */
  actions?: {
    // Bottom bar
    photo?: () => void;
    call?: () => void;
    sms?: () => void;
    email?: () => void;
    quote?: () => void;
    invoice?: () => void;
    proposal?: () => void;
    // More menu (parent-supplied)
    speechToQuote?: () => void;
    schedule?: () => void;
    timeTracking?: () => void;
    profitTracker?: () => void;
    /** One-button complete → invoice → email → "send to Xero too?" flow. */
    completeAndInvoice?: () => void;
    sendToXero?: () => void;
    /** True while the send-to-Xero request is in flight — drives the
     *  menu item's "Sending…" state so a click gives visible feedback. */
    sendToXeroPending?: boolean;
    /** Opens the parent's void-first confirmation dialog; only rendered
     *  when the job is already in Xero (sent, paid, or any other
     *  already-sent status, or a stored Xero invoice id). */
    resetXeroSync?: () => void;
    resetXeroSyncPending?: boolean;
  };
  /**
   * Called after Duplicate Job succeeds. Parent (GlobalJobCard) typically
   * wires this to swap the open card over to the new duplicate so the
   * user is dropped straight into editing it. Omitting it falls back to
   * closing the card — the duplicate still appears in the jobs list, the
   * user finds it from there. Mirrors JobCardMobile's onDuplicated.
   */
  onDuplicated?: (newJobId: string) => void;
  /**
   * Forwarded straight to JobDiarySection. Fired when a diary entry that
   * references a quote / invoice / proposal is clicked. Parent supplies
   * these so clicks in the diary open the same modals desktop users get
   * from any other surface.
   */
  onQuoteClick?: (quoteNumber: string) => void;
  onInvoiceClick?: (invoiceNumber: string) => void;
  onProposalClick?: (proposalNumber: string) => void;
}


// Mirrors JobCardMobile + DispatchBoard's QUEUE_REASONS so the three
// surfaces stay aligned. If you add/rename a reason, update all three
// (or hoist into shared/ — duplication is the smaller change for now).
const QUEUE_REASONS = [
  "Weather Hold",
  "Awaiting Permit",
  "Customer Not Ready",
  "Awaiting Quote Approval",
  "Materials Needed",
  "Crew Unavailable",
  "Other",
];

function formatNzd(amount?: number | string | null): string {
  if (amount == null) return "$0.00";
  const n = typeof amount === "string" ? parseFloat(amount) : amount;
  if (!Number.isFinite(n)) return "$0.00";
  return "$" + n.toLocaleString("en-NZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function JobCardDesktop({
  jobId,
  initialTab = "details",
  onClose,
  onSave,
  isSaving,
  actions,
  onDuplicated,
  onQuoteClick,
  onInvoiceClick,
  onProposalClick,
}: JobCardDesktopProps) {
  // Accordions start closed so the diary is the body. A caller that asks
  // for a specific panel (not the default Details) opens that row.
  const [openSection, setOpenSection] = useState<string | undefined>(
    initialTab === "details" ? undefined : initialTab,
  );
  // Role checklist (Kaitiaki / Kaiwhangai / Kaitirotiro) is Treemarkables-only.
  const roleChecklistEnabled = useRoleChecklistFeature();

  useEffect(() => {
    if (initialTab === "details") return;
    setOpenSection(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const handler = (event: Event) => {
      const requested = (event as CustomEvent<string>).detail;
      if (!requested || requested === "diary" || requested === "details") {
        setOpenSection(undefined);
        return;
      }
      setOpenSection(requested);
    };
    window.addEventListener("job-card-switch-tab", handler);
    return () => window.removeEventListener("job-card-switch-tab", handler);
  }, []);

  // Composer-modal state. Same pattern JobCardMobile uses — local state for
  // Photo / SMS / Email modals keeps the bottom-bar buttons self-contained.
  // The `actions` prop can override any of these to route into the parent's
  // modal system if a deeper integration is needed later.
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [showSmsModal, setShowSmsModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [showOnMyWay, setShowOnMyWay] = useState(false);
  const [showProgressRecap, setShowProgressRecap] = useState(false);
  const [showShareTimeline, setShowShareTimeline] = useState(false);
  // More is controlled so a mouse click can open it after pointerup.
  // See moreMenuPress. The ref is read from pointerdown, which runs before
  // the click and before React re-renders.
  const [moreOpen, setMoreOpen] = useState(false);
  const moreOpenRef = useRef(false);
  moreOpenRef.current = moreOpen;
  const moreToggleOnClickRef = useRef(false);
  const { toast } = useToast();
  const { printInvoiceById, printingId } = usePrintInvoice();
  const { webCallAvailable, startCall } = useWebCall();

  // ── Shared job-action mutations + handlers ─────────────────────────────
  // Mark Complete / Duplicate / Delete / Queue and the empty-draft delete
  // prompt all live in useJobActions so this card and JobCardMobile share a
  // single implementation. The hook also exposes the queue dialog state and
  // the isJobEmpty derived used here.
  const jobActions = useJobActions(jobId, { onClose, onDuplicated });
  const {
    markComplete,
    deleteJob,
    duplicateJob,
    queueJob,
    showQueueDialog,
    setShowQueueDialog,
    queueReasonInput,
    setQueueReasonInput,
    jobInQueue,
    onMarkComplete,
    onDuplicate,
    onDelete,
    onQueueMenuClick,
    handleClose,
  } = jobActions;

  // Fetch job — shares cache with GlobalJobCard / JobCardMobile so a job
  // already open elsewhere doesn't trigger a duplicate request.
  const { data: jobResp } = useQuery<{ success?: boolean; data?: Record<string, unknown> }>({
    queryKey: ["/api/jobs", jobId],
    enabled: !!jobId,
    staleTime: 30_000,
  });
  const job = jobResp?.data as Record<string, unknown> | undefined;

  const customerId = job?.customerId as string | undefined;
  const { data: custResp } = useQuery<{ success?: boolean; data?: Record<string, unknown> }>({
    queryKey: ["/api/customers", customerId],
    enabled: !!customerId,
    staleTime: 60_000,
  });
  const customer = custResp?.data;

  const jobNumber = (job?.jobNumber as string | number | undefined) ?? undefined;
  const status = (job?.status as string | undefined) ?? "lead";
  const badge = getJobStatusBadge(status);

  // Once this job has an invoice that counts (issued, or any draft after the
  // job is won — see invoicedJobValueExGst), the header price follows the
  // invoice (ex-GST) instead of the quoted line items, so adjustments made
  // at invoicing time — e.g. a discount — show on the job card.
  // Same query key + envelope shape as GlobalJobCard so the cache is shared
  // and InvoiceBuilder's ["/api/invoices"] invalidations refresh this too.
  const { data: jobInvoicesResp } = useQuery<{ success?: boolean; data?: Array<Record<string, unknown>> }>({
    queryKey: ["/api/invoices", jobId],
    queryFn: async () => {
      const response = await fetch(`/api/invoices?jobId=${jobId}`);
      if (!response.ok) throw new Error("Failed to fetch invoices");
      return response.json();
    },
    enabled: !!jobId,
    staleTime: 30_000,
  });
  const invoicedValue = invoicedJobValueExGst(jobInvoicesResp?.data, status);
  const printableInvoice = invoicePrintTarget(jobInvoicesResp?.data?.[0]);

  // Canonical job-price hierarchy (mirrors StaffSchedule.getJobPrice / PR #24):
  // issued invoices → line items (ex-GST) → job.subtotal →
  // job.totalIncludingGst / 1.15 → job.totalAmount / 1.15. The
  // totalIncludingGst step matters: jobs whose value lives only in
  // total_including_gst (subtotal + totalAmount both 0)
  // otherwise render as $0.00 here while the roster shows the real figure.
  const jobValue = (() => {
    if (invoicedValue != null) return invoicedValue;
    const toNum = (v: unknown): number => {
      if (v == null) return 0;
      const n = typeof v === "string" ? parseFloat(v) : (v as number);
      return Number.isFinite(n) ? n : 0;
    };
    const items = (job?.lineItems as Array<Record<string, unknown>> | undefined) ?? [];
    const liTotal = items.reduce((sum, li) => {
      const exGst = toNum(li.totalExGst) || (li.priceExGst != null ? toNum(li.priceExGst) * toNum(li.quantity || 1) : 0);
      return sum + (exGst || toNum(li.total));
    }, 0);
    if (liTotal > 0) return liTotal;
    const subtotal = toNum(job?.subtotal);
    if (subtotal > 0) return subtotal;
    const incGst = toNum(job?.totalIncludingGst);
    if (incGst > 0) return incGst / 1.15;
    const total = toNum(job?.totalAmount);
    return total > 0 ? total / 1.15 : undefined;
  })();

  const moneyField = (value: unknown): string | number | null =>
    typeof value === "string" || typeof value === "number" ? value : null;
  const showPaidBadge = jobShowsPaidBadge({
    invoiceStatuses: (jobInvoicesResp?.data ?? []).map((inv) =>
      typeof inv?.status === "string" ? inv.status : null,
    ),
    xeroStatus: typeof job?.xeroStatus === "string" ? job.xeroStatus : null,
    paidAmount: moneyField(job?.paidAmount),
    totalIncludingGst: moneyField(job?.totalIncludingGst),
    totalAmount: moneyField(job?.totalAmount),
    exGstValue: invoicedValue ?? jobValue,
  });
  const xeroAlreadySent = jobAlreadySentToXero(
    typeof job?.xeroStatus === "string" ? job.xeroStatus : null,
    typeof job?.xeroInvoiceId === "string" ? job.xeroInvoiceId : null,
  );

  const contactName = [job?.jobContactFirstName, job?.jobContactLastName]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ");
  const namedCustomer = typeof customer?.name === "string" ? customer.name.trim() : "";
  const jobLabel = jobNumber != null && String(jobNumber) !== "" ? `Job ${jobNumber}` : "";
  const customerName = namedCustomer || contactName || jobLabel || "Job";
  const address =
    (typeof job?.address === "string" && job.address.trim()) ||
    (typeof customer?.address === "string" && customer.address.trim()) ||
    "";
  const subtitle = [address, customerName === jobLabel ? "" : jobLabel].filter(Boolean).join(" · ");

  // ── Action handlers ───────────────────────────────────────────────────
  // Pick the best phone for the native dialer: job-level mobile → customer
  // mobile → job-level phone → customer phone. Strip spaces so tel: parses
  // cleanly. Matches JobCardMobile's phoneForCall logic exactly.
  const phoneForCall = useMemo(() => {
    const candidates = [
      (job?.jobContactMobile as string | undefined),
      (customer?.mobile as string | undefined),
      (job?.jobContactPhone as string | undefined),
      (customer?.phone as string | undefined),
    ];
    const picked = candidates.find((p) => p && String(p).trim().length > 0);
    return picked ? String(picked).replace(/\s+/g, "") : null;
  }, [job, customer]);

  const actionStub = (label: string) => () => {
    toast({
      title: `${label} — not wired up`,
      description: "This action needs to be supplied via the actions prop.",
    });
  };
  const handlePhoto = actions?.photo ?? (() => setShowPhotoModal(true));
  const handleSms = actions?.sms ?? (() => setShowSmsModal(true));
  const handleEmail = actions?.email ?? (() => setShowEmailModal(true));
  const handleCall = actions?.call ?? (() => {
    if (phoneForCall) {
      if (webCallAvailable) {
        startCall(phoneForCall, (customer?.name as string | undefined) || undefined);
      } else {
        window.location.href = `tel:${phoneForCall}`;
      }
    } else {
      toast({
        title: "No phone number on file",
        description: "Add a job-contact or customer phone first.",
        variant: "destructive",
      });
    }
  });
  const handleQuote = actions?.quote ?? actionStub("Quote");
  const handleInvoice = actions?.invoice ?? actionStub("Invoice");
  const handleProposal = actions?.proposal ?? actionStub("Proposal");

  const sections: JobCardCalmSection[] = [
    {
      id: "details",
      label: "Details",
      testId: "job-card-desktop-tab-details",
      content: <JobDetailsPanel jobId={jobId} />,
    },
    {
      id: "quoting",
      label: "Quoting",
      testId: "job-card-desktop-tab-quoting",
      content: <JobQuotingPanel jobId={jobId} />,
    },
    {
      id: "billing",
      label: "Billing",
      testId: "job-card-desktop-tab-billing",
      content: <JobBillingPanel jobId={jobId} onOpenInvoice={actions?.invoice} />,
    },
  ];
  if (roleChecklistEnabled) {
    sections.push({
      id: "checklist",
      label: "Checklist",
      testId: "job-card-desktop-tab-checklist",
      content: <JobChecklistPanel jobId={jobId} />,
    });
  }
  sections.push({
    id: "safety",
    label: "Safety",
    testId: "job-card-desktop-tab-safety",
    content: job ? (
      <div className="px-4 pb-4" data-testid="job-card-desktop-risk">
        <JobRiskAssessmentBar
          jobId={jobId}
          status={riskStatusFromUnknown(job.riskAssessmentStatus)}
          assessmentId={typeof job.riskAssessmentId === "string" ? job.riskAssessmentId : null}
          onOpenChecklist={roleChecklistEnabled ? () => setOpenSection("checklist") : undefined}
        />
      </div>
    ) : null,
  });
  sections.push({
    id: "photos",
    label: "Photos",
    testId: "job-card-desktop-tab-photos",
    content: (
      <div className="space-y-3 px-3 pb-4">
        <Button type="button" variant="outline" onClick={handlePhoto}>
          Add photo
        </Button>
        <JobVideos jobId={jobId} />
      </div>
    ),
  });
  if (status !== "lead" && status !== "quote") {
    sections.push({
      id: "backcosting",
      label: "Back costing",
      testId: "job-card-desktop-tab-backcosting",
      content: <BackCostingPanel jobId={jobId} />,
    });
  }

  return (
    <>
      <JobCardCalmLayout
        testId="job-card-desktop"
        bodyTestId="job-card-desktop-body"
        presentation="modal"
        customerName={customerName}
        subtitle={subtitle}
        statusLabel={badge.label}
        statusColor={badge.bg}
        priceLabel={formatNzd(jobValue)}
        priceTestId="job-card-desktop-price"
        showPaid={showPaidBadge}
        meta={
          <EmailJobReceivedLine
            job={emailJobClockFromRecord(job)}
            className="mt-1 text-sm text-muted-foreground"
          />
        }
        onClose={handleClose}
        onBackdropClose={handleClose}
        onSave={onSave}
        isSaving={isSaving}
        openSection={openSection}
        onOpenSection={setOpenSection}
        primaryActions={[
          {
            label: "Call",
            icon: Phone,
            onClick: handleCall,
            disabled: !phoneForCall && !actions?.call,
            testId: "job-card-desktop-action-call",
          },
          {
            label: "Message",
            icon: MessageSquare,
            onClick: handleSms,
            testId: "job-card-desktop-action-sms",
          },
          {
            label: "Photo",
            icon: Camera,
            onClick: handlePhoto,
            testId: "job-card-desktop-action-photo",
          },
        ]}
        more={
          <DropdownMenu open={moreOpen} onOpenChange={setMoreOpen}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="h-11 px-2.5 text-[14px] font-medium sm:px-4 sm:text-[15px]"
                data-testid="job-card-desktop-action-more"
                onPointerDown={(event) => {
                  const press = moreMenuPress(event.pointerType, moreOpenRef.current);
                  moreToggleOnClickRef.current = press.toggleOnClick;
                  if (press.preventRadixToggle) event.preventDefault();
                }}
                onClick={(event) => {
                  const toggle = moreToggleOnClickRef.current;
                  moreToggleOnClickRef.current = false;
                  if (event.detail === 0 || !toggle) return;
                  setMoreOpen((open) => !open);
                }}
              >
                <MoreHorizontal className="h-4 w-4" />
                More
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={handleEmail} data-testid="job-card-desktop-action-email">
                <Mail className="w-4 h-4 mr-2 text-muted-foreground" />
                Email
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setShowOnMyWay(true)}
                disabled={!phoneForCall}
                data-testid="job-card-desktop-action-on-way"
              >
                <Navigation className="w-4 h-4 mr-2 text-muted-foreground" />
                On my way
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleQuote} data-testid="job-card-desktop-action-quote">
                <FileText className="w-4 h-4 mr-2 text-muted-foreground" />
                Quote
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleInvoice} data-testid="job-card-desktop-action-invoice">
                <CreditCard className="w-4 h-4 mr-2 text-muted-foreground" />
                Invoice
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleProposal} data-testid="job-card-desktop-action-proposal">
                <FilePen className="w-4 h-4 mr-2 text-muted-foreground" />
                Proposal
              </DropdownMenuItem>
              {actions?.completeAndInvoice && (
                <DropdownMenuItem
                  onClick={actions.completeAndInvoice}
                  data-testid="job-card-desktop-action-complete-and-invoice"
                >
                  <CheckCircle className="w-4 h-4 mr-2 text-muted-foreground" />
                  Complete & Invoice
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
        {actions?.speechToQuote && (
          <DropdownMenuItem onClick={actions.speechToQuote} data-testid="more-speech-to-quote">
            <Mic className="w-4 h-4 mr-2 text-muted-foreground" />
            Speech to Quote
          </DropdownMenuItem>
        )}
        {actions?.schedule && (
          <DropdownMenuItem onClick={actions.schedule} data-testid="more-schedule">
            <CalendarIcon className="w-4 h-4 mr-2 text-muted-foreground" />
            Schedule
          </DropdownMenuItem>
        )}
        {actions?.profitTracker && (
          <DropdownMenuItem onClick={actions.profitTracker} data-testid="more-profit-tracker">
            <TrendingUp className="w-4 h-4 mr-2 text-muted-foreground" />
            Profit Tracker
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={() => setShowProgressRecap(true)}
          data-testid="more-progress-recap"
        >
          <ScrollText className="w-4 h-4 mr-2 text-purple-600" />
          Progress Recap
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setShowShareTimeline(true)}
          data-testid="more-share-timeline"
        >
          <Link2 className="w-4 h-4 mr-2 text-muted-foreground" />
          Share Timeline
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => openPhotoReport(jobId)}
          data-testid="more-photo-report"
        >
          <FileImage className="w-4 h-4 mr-2 text-muted-foreground" />
          Photo Report
        </DropdownMenuItem>
        {printableInvoice && (
          <DropdownMenuItem
            onClick={() => {
              if (!printableInvoice) return;
              void printInvoiceById(printableInvoice.id, printableInvoice.invoiceNumber);
            }}
            disabled={printingId === printableInvoice.id}
            data-testid="more-print-invoice"
          >
            <Printer className="w-4 h-4 mr-2 text-muted-foreground" />
            Print invoice
          </DropdownMenuItem>
        )}
        {actions?.sendToXero && (
          // Sent/sending state reads this card's own fresh job query,
          // so it flips live — no close/reopen. Paid (and any other
          // already-sent status) stays on "Sent to Xero" so a paid
          // invoice is not offered for a second send. Stays clickable
          // so the handler's "use Reset Xero Sync" toast can explain
          // why nothing re-sends.
          <DropdownMenuItem
            onClick={actions.sendToXero}
            disabled={actions?.sendToXeroPending}
            data-testid="more-send-to-xero"
          >
            {actions?.sendToXeroPending ? (
              <Loader2 className="w-4 h-4 mr-2 text-muted-foreground animate-spin" />
            ) : xeroAlreadySent ? (
              <CheckCircle className="w-4 h-4 mr-2 text-muted-foreground" />
            ) : (
              <Send className="w-4 h-4 mr-2 text-muted-foreground" />
            )}
            {actions?.sendToXeroPending
              ? "Sending to Xero..."
              : xeroAlreadySent
                ? "Sent to Xero"
                : "Send to Xero"}
          </DropdownMenuItem>
        )}
        {actions?.resetXeroSync && xeroAlreadySent && (
          <DropdownMenuItem
            onClick={actions.resetXeroSync}
            disabled={actions?.resetXeroSyncPending}
            data-testid="more-reset-xero-sync"
          >
            <RotateCcw className="w-4 h-4 mr-2 text-muted-foreground" />
            Reset Xero Sync
          </DropdownMenuItem>
        )}
        {(actions?.speechToQuote || actions?.schedule || actions?.profitTracker || actions?.sendToXero) && (
          <DropdownMenuSeparator />
        )}
        <DropdownMenuItem
          onClick={onQueueMenuClick}
          disabled={queueJob.isPending}
          data-testid="more-queue-job"
        >
          <ListOrdered className="w-4 h-4 mr-2 text-muted-foreground" />
          {jobInQueue ? "Remove from Queue" : "Queue Job"}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={onMarkComplete}
          disabled={markComplete.isPending}
          data-testid="more-mark-complete"
        >
          <CheckCircle className="w-4 h-4 mr-2 text-muted-foreground" />
          {markComplete.isPending ? "Marking…" : "Mark Complete"}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={onDuplicate}
          disabled={duplicateJob.isPending}
          data-testid="more-duplicate"
        >
          <Copy className="w-4 h-4 mr-2 text-muted-foreground" />
          {duplicateJob.isPending ? "Duplicating…" : "Duplicate Job"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={onDelete}
          disabled={deleteJob.isPending}
          className="text-red-600 focus:text-red-700 focus:bg-red-50"
          data-testid="more-delete"
        >
          <Trash2 className="w-4 h-4 mr-2" />
          {deleteJob.isPending ? "Deleting…" : "Delete Job"}
        </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
        diary={
          <JobDiarySection
            jobId={jobId}
            customerId={customerId}
            customerEmail={(customer?.email as string | undefined) ?? undefined}
            customerPhone={(customer?.phone as string | undefined) ?? undefined}
            className="h-full min-h-0"
            chatComposer
            onQuoteClick={onQuoteClick}
            onInvoiceClick={onInvoiceClick}
            onProposalClick={onProposalClick}
            onSchedule={actions?.schedule}
            onCreateQuote={actions?.quote}
            onCreateInvoice={actions?.invoice}
          />
        }
        sections={sections}
      />

      {showPhotoModal && (
        <PhotoCaptureModal
          isOpen={showPhotoModal}
          onClose={() => setShowPhotoModal(false)}
          jobId={jobId}
        />
      )}
      {showSmsModal && (
        <SMSComposerModal
          isOpen={showSmsModal}
          onClose={() => setShowSmsModal(false)}
          job={job}
          customer={customer}
        />
      )}
      {showEmailModal && (
        <EmailComposerModal
          isOpen={showEmailModal}
          onClose={() => setShowEmailModal(false)}
          job={job}
          customer={customer}
        />
      )}
      {showProgressRecap && (
        <ProgressRecapDialog
          isOpen={showProgressRecap}
          onClose={() => setShowProgressRecap(false)}
          jobId={jobId}
        />
      )}
      {showOnMyWay && (
        <OnMyWayDialog
          isOpen={showOnMyWay}
          onClose={() => setShowOnMyWay(false)}
          jobId={jobId}
          phone={phoneForCall}
          customerName={
            (customer?.name as string | undefined) ||
            [job?.jobContactFirstName, job?.jobContactLastName].filter(Boolean).join(" ") ||
            undefined
          }
          address={(job?.address as string | undefined) || (customer?.address as string | undefined)}
        />
      )}
      {showShareTimeline && (
        <ShareTimelineDialog
          isOpen={showShareTimeline}
          onClose={() => setShowShareTimeline(false)}
          jobId={jobId}
        />
      )}

      <Dialog
        open={showQueueDialog}
        onOpenChange={(open) => {
          if (!open) {
            setShowQueueDialog(false);
            setQueueReasonInput("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ListOrdered className="h-5 w-5 text-muted-foreground" />
              Add to Dispatch Queue
            </DialogTitle>
            <DialogDescription>
              Job {jobNumber ?? ""} will move out of the live board until you
              pull it back. Pick a reason so dispatch knows why it's parked.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <Label className="text-sm font-medium mb-2 block">
              Reason for queuing
            </Label>
            <Select value={queueReasonInput} onValueChange={setQueueReasonInput}>
              <SelectTrigger data-testid="select-queue-reason">
                <SelectValue placeholder="Select a reason…" />
              </SelectTrigger>
              <SelectContent>
                {QUEUE_REASONS.map((reason) => (
                  <SelectItem key={reason} value={reason}>
                    {reason}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setShowQueueDialog(false);
                setQueueReasonInput("");
              }}
            >
              Cancel
            </Button>
            <Button
              disabled={!queueReasonInput || queueJob.isPending}
              onClick={() => {
                if (queueReasonInput) {
                  queueJob.mutate({ inQueue: true, queueReason: queueReasonInput });
                }
              }}
              data-testid="btn-confirm-queue"
            >
              {queueJob.isPending ? "Queuing..." : "Add to Queue"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
