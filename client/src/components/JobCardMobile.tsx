/**
 * Phone job card — calm single column.
 *
 * Same chrome as the desktop card: customer header, three primary actions,
 * a tall diary with the note field pinned, and accordion rows for the
 * panels that used to be tabs. Everything else stays in the More sheet.
 */
import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useOverlayHistory } from "@/hooks/useOverlayHistory";
import { useJobActions } from "@/hooks/useJobActions";
import { useToast } from "@/hooks/use-toast";
import { getJobStatusBadge } from "@/lib/jobStatusColors";
import { invoicedJobValueExGst } from "@/lib/invoicedJobValue";
import { invoicePrintTarget } from "@/lib/printInvoice";
import { usePrintInvoice } from "@/hooks/usePrintInvoice";
import { jobAlreadySentToXero, jobShowsPaidBadge } from "@shared/jobPaymentDisplay";
import { PaidStatusBadge } from "@/components/PaidStatusBadge";
import { EmailJobReceivedLine, emailJobClockFromRecord } from "@/components/EmailJobReceivedLine";
import {
  Camera,
  Phone,
  MessageSquare,
  Mail,
  MoreHorizontal,
  CheckCircle,
  Copy,
  Trash2,
  Mic,
  Calendar,
  FileText,
  CreditCard,
  FilePen,
  TrendingUp,
  ListOrdered,
  Send,
  Loader2,
  Navigation,
  ScrollText,
  Link2,
  FileImage,
  Printer,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { JobRiskAssessmentBar, riskStatusFromUnknown } from "@/components/JobRiskStatusChip";
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { JobChecklistPanel } from "@/components/JobChecklistPanel";
import { useRoleChecklistFeature } from "@/hooks/useRoleChecklistFeature";
import { JobQuotingPanel } from "@/components/JobQuotingPanel";
import { BackCostingPanel } from "@/components/BackCostingPanel";
import { JobDiarySection } from "@/components/JobDiarySection";
import { JobVideos } from "@/components/JobVideos";
import { JobDetailsPanel } from "@/components/JobDetailsPanel";
import { JobBillingPanel } from "@/components/JobBillingPanel";
import { PhotoCaptureModal } from "@/components/PhotoCaptureModal";
import { SMSComposerModal } from "@/components/SMSComposerModal";
import { OnMyWayDialog } from "@/components/OnMyWayDialog";
import { ProgressRecapDialog } from "@/components/ProgressRecapDialog";
import { ShareTimelineDialog } from "@/components/ShareTimelineDialog";
import { openPhotoReport } from "@/lib/openPhotoReport";
import { EmailComposerModal } from "@/components/EmailComposerModal";
import { JobCardCalmLayout, type JobCardCalmSection } from "@/components/JobCardCalmLayout";

export type JobCardMobileTab =
  | "details"
  | "billing"
  | "backcosting"
  | "checklist"
  | "quoting"
  | "diary";

export interface JobCardMobileProps {
  /** Job ID — required for all data fetching + panel routing. */
  jobId: string;
  /** Initial tab when the modal opens. Defaults to "details". */
  initialTab?: JobCardMobileTab;
  /** Called when the user taps the close (✕) button. */
  onClose: () => void;
  /** Called when the user taps Save. */
  onSave?: () => void;
  isSaving?: boolean;
  /** Bottom-bar action handlers — Phase A uses no-op fallbacks when undefined. */
  onPhoto?: () => void;
  onCall?: () => void;
  onSms?: () => void;
  onEmail?: () => void;
  onMore?: () => void;
  /** Diary callbacks — passed straight through to JobDiarySection. */
  onQuoteClick?: () => void;
  onInvoiceClick?: () => void;
  onProposalClick?: (proposalNumber: string) => void;
  /**
   * Called after Duplicate Job succeeds. Parent (GlobalJobCard) typically
   * wires this to swap the open modal over to the newly created job so the
   * user is dropped straight into editing the duplicate. If omitted,
   * JobCardMobile just closes itself — the duplicate still appears in the
   * jobs list, the user finds it from there.
   */
  onDuplicated?: (newJobId: string) => void;
  /**
   * Handlers for the 9 tiles in the bottom Actions sheet. Parent
   * (GlobalJobCard) supplies these so the new mobile UI opens the same
   * modals its desktop counterpart does. Any missing handler renders a
   * "coming soon" toast — keeps the preview route functional too.
   */
  actions?: {
    speechToQuote?: () => void;
    schedule?: () => void;
    quote?: () => void;
    invoice?: () => void;
    proposal?: () => void;
    timeTracking?: () => void;
    profitTracker?: () => void;
    queueJob?: () => void;
    /** One-button complete → invoice → email → "send to Xero too?" flow. */
    completeAndInvoice?: () => void;
    sendToXero?: () => void;
    /** True while the send-to-Xero request is in flight — drives the
     *  tile's "Sending…" state so a tap gives visible feedback. */
    sendToXeroPending?: boolean;
    /** Opens the parent's void-first confirmation dialog; only rendered
     *  when the job is already in Xero (sent, paid, or any other
     *  already-sent status, or a stored Xero invoice id). */
    resetXeroSync?: () => void;
    resetXeroSyncPending?: boolean;
  };
}

// Mirrors DispatchBoard's QUEUE_REASONS so the two surfaces stay aligned.
// If you add/rename a reason, update both lists (a future refactor could
// hoist this into shared/ — for now duplication is the smaller change).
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

export function JobCardMobile({
  jobId,
  initialTab = "details",
  onClose,
  onSave,
  isSaving,
  onPhoto,
  onCall,
  onSms,
  onEmail,
  onMore,
  onQuoteClick,
  onInvoiceClick,
  onProposalClick,
  onDuplicated,
  actions,
}: JobCardMobileProps) {
  const sectionForTab = (tab: JobCardMobileTab): string | undefined =>
    tab === "diary" || tab === "details" ? undefined : tab;

  const [openSection, setOpenSection] = useState<string | undefined>(() => sectionForTab(initialTab));

  // initialTab is only read by useState on the first mount. A later
  // notification updates the prop (and DispatchBoard fires
  // job-card-switch-tab) but this card stays mounted, so without this the
  // phone never opens the panel the notification asked for.
  useEffect(() => {
    setOpenSection(sectionForTab(initialTab));
  }, [initialTab]);

  // When a notification arrives for the job that's already open, DispatchBoard
  // fires `job-card-switch-tab` so the card opens the matching accordion
  // (diary stays the body, so a diary request just closes the rows).
  useEffect(() => {
    const handler = (event: Event) => {
      const requested = (event as CustomEvent<JobCardMobileTab>).detail;
      if (!requested) return;
      setOpenSection(sectionForTab(requested));
    };
    window.addEventListener("job-card-switch-tab", handler);
    return () => window.removeEventListener("job-card-switch-tab", handler);
  }, []);

  // Role checklist (Kaitiaki / Kaiwhangai / Kaitirotiro) is Treemarkables-only.
  const roleChecklistEnabled = useRoleChecklistFeature();

  // Fetch job — uses the same query key GlobalJobCard does so cache is shared.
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

  const jobNumber = (job?.jobNumber as number | undefined) ?? undefined;
  const status = (job?.status as string | undefined) ?? "lead";
  const badge = getJobStatusBadge(status);
  // Header price — mirrors the desktop GlobalJobCard header (lines 4582-4613)
  // so the same number appears in both UIs. Previously read three made-up
  // field names (jobPrice / totalValue / estimatedValue) that don't exist
  // on the jobs row, so it always displayed $0.00.
  //
  // Line items are stored GST-EXCLUSIVE (item.total = ex-GST per
  // priceIncludesTax: false default — see GlobalJobCard line 4583).
  // Desktop header displays the ex-GST total, so we do too.
  //
  // Fallback chain: counted invoices (see invoicedJobValueExGst) → line
  // items → job.subtotal (already ex-GST) → job.totalIncludingGst / 1.15 →
  // job.totalAmount / 1.15 (both stored inc-GST). The totalIncludingGst step
  // matters: jobs whose value lives only in total_including_gst otherwise
  // render as $0.00 here while the roster (StaffSchedule.getJobPrice) shows
  // the real figure.
  //
  // The invoice step (ex-GST, like the rest of the header) makes
  // invoicing-time adjustments — e.g. a discount applied in the invoice
  // builder before sending — show on the job card. Same query key +
  // envelope shape as GlobalJobCard so the cache is shared and
  // InvoiceBuilder's ["/api/invoices"] invalidations refresh this too.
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

  const jobValue = useMemo(() => {
    if (invoicedValue != null) return invoicedValue;
    const toNum = (v: unknown): number => {
      if (v == null) return 0;
      const n = typeof v === "string" ? parseFloat(v) : (v as number);
      return Number.isFinite(n) ? n : 0;
    };
    const lineItems = (job?.lineItems as Array<Record<string, unknown>> | undefined) ?? [];
    const lineItemsTotal = lineItems.reduce((sum, li) => {
      // Prefer explicit ex-GST fields; fall back to .total (also ex-GST by default).
      const exGst =
        toNum(li.totalExGst) ||
        (li.priceExGst != null ? toNum(li.priceExGst) * toNum(li.quantity || 1) : 0);
      return sum + (exGst || toNum(li.total));
    }, 0);
    if (lineItemsTotal > 0) return lineItemsTotal;
    const jobSubtotal = toNum(job?.subtotal);
    if (jobSubtotal > 0) return jobSubtotal;
    const incGst = toNum(job?.totalIncludingGst);
    if (incGst > 0) return incGst / 1.15;
    const totalAmount = toNum(job?.totalAmount);
    return totalAmount > 0 ? totalAmount / 1.15 : undefined;
  }, [job, invoicedValue]);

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

  // Modal state for the three composer modals reused from GlobalJobCard.
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [showSmsModal, setShowSmsModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [showOnMyWay, setShowOnMyWay] = useState(false);
  const [showProgressRecap, setShowProgressRecap] = useState(false);
  const [showShareTimeline, setShowShareTimeline] = useState(false);

  // Pick the best phone for native dialer: job-level mobile → customer mobile →
  // job-level phone → customer phone. Strips spaces so tel: parses cleanly.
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

  // Resolve handler precedence: parent-provided prop wins, else our default.
  const handlePhoto = onPhoto ?? (() => setShowPhotoModal(true));
  const handleSms = onSms ?? (() => setShowSmsModal(true));
  const handleEmail = onEmail ?? (() => setShowEmailModal(true));
  const handleCall = onCall ?? (() => {
    if (phoneForCall) {
      window.location.href = `tel:${phoneForCall}`;
    } else {
      // eslint-disable-next-line no-console
      console.warn("[JobCardMobile] Call — no phone number on this job or customer");
    }
  });

  const { toast } = useToast();
  const { printInvoiceById, printingId } = usePrintInvoice();
  const [, navigate] = useLocation();

  // ── Shared job-action mutations + handlers ─────────────────────────────
  // Mark Complete / Duplicate / Delete / Queue and the empty-draft delete
  // prompt all live in useJobActions so this card and JobCardDesktop share
  // a single implementation.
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
    onQueueMenuClick: onQueueTile,
    handleClose,
  } = jobActions;

  // Android hardware back closes the card (history entry) instead of leaving
  // the app. The X button still goes through the empty-draft prompt.
  useOverlayHistory(true, handleClose);

  // Mobile-only: tap "Open Full Dispatch" in the More sheet to bail out of
  // the modal and land on the full dispatch board. No desktop equivalent.
  const onOpenFull = () => {
    onClose();
    navigate("/dispatch");
  };

  // Each action in the Actions sheet currently surfaces a "coming soon" toast
  // until we wire it through to the right modal/flow in GlobalJobCard.
  const actionStub = (which: string) => () => {
    toast({
      title: `${which} — coming soon`,
      description: "We'll wire this up to the existing flow in a follow-up phase.",
    });
  };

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

  const sections: JobCardCalmSection[] = [
    {
      id: "details",
      label: "Details",
      testId: "job-card-mobile-tab-details",
      content: <JobDetailsPanel jobId={jobId} />,
    },
    {
      id: "quoting",
      label: "Quoting",
      testId: "job-card-mobile-tab-quoting",
      content: (
        <div className="bg-background">
          <JobQuotingPanel jobId={jobId} />
        </div>
      ),
    },
    {
      id: "billing",
      label: "Billing",
      testId: "job-card-mobile-tab-billing",
      content: <JobBillingPanel jobId={jobId} onOpenInvoice={actions?.invoice} />,
    },
  ];
  if (roleChecklistEnabled) {
    sections.push({
      id: "checklist",
      label: "Checklist",
      testId: "job-card-mobile-tab-checklist",
      content: (
        <div className="bg-background">
          <JobChecklistPanel jobId={jobId} />
        </div>
      ),
    });
  }
  sections.push({
    id: "safety",
    label: "Safety",
    testId: "job-card-mobile-tab-safety",
    content: job ? (
      <div className="px-4 pb-4" data-testid="job-card-mobile-risk">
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
    testId: "job-card-mobile-tab-photos",
    content: (
      <div className="space-y-3 bg-background px-3 pb-4">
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
      testId: "job-card-mobile-tab-backcosting",
      content: (
        <div className="bg-background">
          <BackCostingPanel jobId={jobId} />
        </div>
      ),
    });
  }

  return (
    <>
      <JobCardCalmLayout
        testId="job-card-mobile"
        bodyTestId="job-card-mobile-body"
        presentation="fullscreen"
        customerName={customerName}
        subtitle={subtitle}
        statusLabel={badge.label}
        statusColor={badge.bg}
        priceLabel={formatNzd(jobValue)}
        priceTestId="job-card-mobile-price"
        showPaid={showPaidBadge}
        meta={
          <EmailJobReceivedLine
            job={emailJobClockFromRecord(job)}
            className="mt-1 text-sm text-muted-foreground"
          />
        }
        onClose={handleClose}
        onSave={onSave}
        isSaving={isSaving}
        openSection={openSection}
        onOpenSection={setOpenSection}
        primaryActions={[
          {
            label: "Call",
            icon: Phone,
            onClick: handleCall,
            testId: "job-card-mobile-action-call",
          },
          {
            label: "Message",
            icon: MessageSquare,
            onClick: handleSms,
            testId: "job-card-mobile-action-sms",
          },
          {
            label: "Photo",
            icon: Camera,
            onClick: handlePhoto,
            testId: "job-card-mobile-action-photo",
          },
        ]}
        more={
        <Sheet>
          <SheetTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="h-11 px-2.5 text-[14px] font-medium sm:px-4 sm:text-[15px]"
              data-testid="job-card-mobile-action-more"
              onClick={() => onMore?.()}
            >
              <MoreHorizontal className="h-4 w-4" />
              More
            </Button>
          </SheetTrigger>
          <SheetContent
            side="bottom"
            className="rounded-t-3xl border-t border-border p-0 max-h-[90vh] flex flex-col"
          >
            <SheetHeader className="px-6 pt-3 pb-4 border-b border-border/60 flex-shrink-0">
              <div className="mx-auto w-10 h-1 rounded-full bg-border mb-3" />
              <SheetTitle className="text-center text-lg font-extrabold tracking-tight text-foreground">
                Actions
              </SheetTitle>
            </SheetHeader>

            <div className="overflow-y-auto px-5 py-5">
              <div className="grid grid-cols-4 gap-x-3 gap-y-4">
                <ActionTile label="Email" icon={Mail} colour="blue" onClick={handleEmail} testId="job-card-mobile-action-email" />
                <ActionTile label="Speech to Quote" icon={Mic} colour="purple" onClick={actions?.speechToQuote ?? actionStub("Speech to Quote")} />
                <ActionTile label="Schedule" icon={Calendar} colour="blue" onClick={actions?.schedule ?? actionStub("Schedule")} />
                <ActionTile label="Quote" icon={FileText} colour="amber" onClick={actions?.quote ?? actionStub("Quote")} />
                <ActionTile label="Invoice" icon={CreditCard} colour="green" onClick={actions?.invoice ?? actionStub("Invoice")} />
                {actions?.completeAndInvoice && (
                  <ActionTile
                    label="Complete & Invoice"
                    icon={CheckCircle}
                    colour="green"
                    onClick={actions.completeAndInvoice}
                    testId="action-tile-complete-and-invoice"
                  />
                )}
                <ActionTile label="Proposal" icon={FilePen} colour="red" onClick={actions?.proposal ?? actionStub("Proposal")} />
                <ActionTile label="Profit Tracker" icon={TrendingUp} colour="cyan" onClick={actions?.profitTracker ?? actionStub("Profit Tracker")} />
                <ActionTile label="On My Way" icon={Navigation} colour="orange" onClick={() => setShowOnMyWay(true)} />
                <ActionTile label="Progress Recap" icon={ScrollText} colour="purple" onClick={() => setShowProgressRecap(true)} />
                <ActionTile label="Share Timeline" icon={Link2} colour="blue" onClick={() => setShowShareTimeline(true)} />
                <ActionTile label="Photo Report" icon={FileImage} colour="slate" onClick={() => openPhotoReport(jobId)} />
                {printableInvoice && (
                  <ActionTile
                    label={printingId === printableInvoice.id ? "Preparing..." : "Print invoice"}
                    icon={printingId === printableInvoice.id ? Loader2 : Printer}
                    colour="slate"
                    iconSpin={printingId === printableInvoice.id}
                    onClick={() => {
                      if (!printableInvoice) return;
                      void printInvoiceById(printableInvoice.id, printableInvoice.invoiceNumber);
                    }}
                    testId="action-tile-print-invoice"
                  />
                )}
                <ActionTile
                  label={jobInQueue ? "In Queue" : "Queue Job"}
                  icon={ListOrdered}
                  colour="indigo"
                  onClick={actions?.queueJob ?? onQueueTile}
                />
                {/* Live state comes from this card's own fresh job query.
                    Paid, sent, and any other already-sent status all read as
                    "Sent to Xero" so a paid invoice is not offered for a
                    second send. Stays tappable when already sent so the
                    handler's "use Reset Xero Sync" toast can explain it. */}
                <ActionTile
                  label={
                    actions?.sendToXeroPending
                      ? "Sending..."
                      : xeroAlreadySent
                        ? "Sent to Xero"
                        : "Send to Xero"
                  }
                  icon={
                    actions?.sendToXeroPending
                      ? Loader2
                      : xeroAlreadySent
                        ? CheckCircle
                        : Send
                  }
                  iconSpin={actions?.sendToXeroPending}
                  colour={xeroAlreadySent ? "green" : "slate"}
                  disabled={!actions?.sendToXero || actions?.sendToXeroPending}
                  onClick={actions?.sendToXero ?? actionStub("Send to Xero")}
                  testId="action-tile-send-to-xero"
                />
                {/* The AlertDialog opens ON TOP of this Sheet deliberately —
                    closing the Sheet first races Radix's pointer-events
                    cleanup and freezes <body> (see the legacy sheet's note). */}
                {actions?.resetXeroSync && xeroAlreadySent && (
                  <ActionTile
                    label="Reset Xero Sync"
                    icon={RotateCcw}
                    colour="amber"
                    disabled={actions?.resetXeroSyncPending}
                    onClick={actions.resetXeroSync}
                    testId="action-tile-reset-xero-sync"
                  />
                )}
              </div>

              {/* Secondary admin actions — kept around because they're already wired
                  and live data deletion shouldn't be buried any further. */}
              <div className="mt-6 pt-5 border-t border-border/60 space-y-2">
                <button
                  type="button"
                  onClick={onMarkComplete}
                  disabled={markComplete.isPending || job?.status === "completed"}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left bg-muted hover:bg-secondary disabled:opacity-50"
                >
                  <span className="w-9 h-9 rounded-[10px] bg-gradient-to-b from-emerald-400 to-emerald-600 grid place-items-center flex-shrink-0 shadow-sm">
                    <CheckCircle className="w-[18px] h-[18px] text-white" strokeWidth={2.25} />
                  </span>
                  <span className="text-[15px] font-semibold text-foreground">
                    {job?.status === "completed" ? "Already complete" : "Mark job as complete"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onDuplicate}
                  disabled={duplicateJob.isPending}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left bg-muted hover:bg-secondary disabled:opacity-50"
                  data-testid="btn-duplicate-job"
                >
                  <span className="w-9 h-9 rounded-[10px] bg-gradient-to-b from-blue-400 to-blue-600 grid place-items-center flex-shrink-0 shadow-sm">
                    <Copy className="w-[18px] h-[18px] text-white" strokeWidth={2.25} />
                  </span>
                  <span className="text-[15px] font-semibold text-foreground">
                    {duplicateJob.isPending ? "Duplicating..." : "Duplicate job"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onDelete}
                  disabled={deleteJob.isPending}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left bg-red-50 hover:bg-red-100 disabled:opacity-50"
                >
                  <span className="w-9 h-9 rounded-[10px] bg-gradient-to-b from-red-400 to-red-600 grid place-items-center flex-shrink-0 shadow-sm">
                    <Trash2 className="w-[18px] h-[18px] text-white" strokeWidth={2.25} />
                  </span>
                  <span className="text-[15px] font-semibold text-red-700">Delete job</span>
                </button>
              </div>
            </div>
          </SheetContent>
        </Sheet>
        }
        diary={
          <div className="flex h-full min-h-0 flex-col bg-[#F7F6F2] dark:bg-background">
            <JobDiarySection
              jobId={jobId}
              customerId={customerId}
              customerEmail={customer?.email as string | undefined}
              customerPhone={customer?.phone as string | undefined}
              className="h-full min-h-0"
              chatComposer
              onQuoteClick={onQuoteClick}
              onInvoiceClick={onInvoiceClick}
              onProposalClick={onProposalClick}
              onSchedule={actions?.schedule}
              onCreateQuote={actions?.quote}
              onCreateInvoice={actions?.invoice}
            />
          </div>
        }
        sections={sections}
      />
      {/* ── Composer modals (reused from GlobalJobCard) ── */}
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

      {/* Queue-reason picker — opened from the Queue Job tile when the job
          isn't already in queue. Mirrors DispatchBoard's queue dialog so
          the two surfaces feel identical. */}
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

// Coloured action tile shown in the Actions sheet. iOS app-icon style:
// gradient squircle, white lucide glyph, glossy top highlight, soft
// colour-matched shadow. Label below.
type TileColour = "purple" | "blue" | "amber" | "green" | "red" | "orange" | "cyan" | "indigo" | "slate";
const TILE_COLOURS: Record<TileColour, { grad: string; shadow: string }> = {
  purple: { grad: "from-purple-400 to-purple-600",   shadow: "shadow-purple-500/30" },
  blue:   { grad: "from-blue-400 to-blue-600",       shadow: "shadow-blue-500/30" },
  amber:  { grad: "from-amber-400 to-orange-500",    shadow: "shadow-amber-500/30" },
  green:  { grad: "from-emerald-400 to-emerald-600", shadow: "shadow-emerald-500/30" },
  red:    { grad: "from-red-400 to-red-600",         shadow: "shadow-red-500/30" },
  orange: { grad: "from-orange-400 to-orange-600",   shadow: "shadow-orange-500/30" },
  cyan:   { grad: "from-cyan-400 to-cyan-600",       shadow: "shadow-cyan-500/30" },
  indigo: { grad: "from-indigo-400 to-indigo-600",   shadow: "shadow-indigo-500/30" },
  slate:  { grad: "from-slate-400 to-slate-600",     shadow: "shadow-slate-500/30" },
};

function ActionTile({
  label,
  icon: Icon,
  colour,
  onClick,
  disabled,
  iconSpin,
  testId,
}: {
  label: string;
  icon: React.ElementType;
  colour: TileColour;
  onClick: () => void;
  disabled?: boolean;
  iconSpin?: boolean;
  /** Override for tiles whose label changes with state (e.g. "Sending...")
   *  so the testid stays stable. */
  testId?: string;
}) {
  const c = TILE_COLOURS[colour];
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex flex-col items-center gap-1.5 group disabled:opacity-50"
      data-testid={testId ?? `action-tile-${label.toLowerCase().replace(/\s+/g, "-")}`}
    >
      <div
        className={`relative w-16 h-16 rounded-[1.25rem] bg-gradient-to-b ${c.grad} grid place-items-center overflow-hidden shadow-lg ${c.shadow} group-active:scale-95 transition-transform`}
      >
        {/* glossy top highlight — light falls from above, like a native app icon */}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-white/30 via-white/5 to-transparent" />
        <Icon className={`relative w-7 h-7 text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.25)] ${iconSpin ? "animate-spin" : ""}`} strokeWidth={2} />
      </div>
      <div className="text-[11.5px] font-semibold text-foreground leading-tight text-center max-w-[72px]">
        {label}
      </div>
    </button>
  );
}

