/**
 * Phone job card — design C, split view.
 *
 * The summary collapses to a slim sticky header. The diary fills the screen
 * under it and scrolls in the card body (one scrollport, so Android can pan).
 * Note / Photo / Voice stay pinned, and every other section opens from a
 * single Job info sheet.
 */
import { useState, useMemo, useEffect, useRef } from "react";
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
import { ListOrdered, X as XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { useRoleChecklistFeature } from "@/hooks/useRoleChecklistFeature";
import { JobDiarySection } from "@/components/JobDiarySection";
import { PhotoCaptureModal } from "@/components/PhotoCaptureModal";
import { SMSComposerModal } from "@/components/SMSComposerModal";
import { OnMyWayDialog } from "@/components/OnMyWayDialog";
import { ProgressRecapDialog } from "@/components/ProgressRecapDialog";
import { ShareTimelineDialog } from "@/components/ShareTimelineDialog";
import { openPhotoReport } from "@/lib/openPhotoReport";
import { EmailComposerModal } from "@/components/EmailComposerModal";
import {
  DiaryComposerBar,
  JobSectionNav,
  JobSectionPane,
  JobSplitSummary,
  sectionFromCardTab,
  type JobCardSection,
} from "@/components/jobCardSplitView";
import type { DiaryComposerActions } from "@/components/JobDiarySection";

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
  /** Deep-link tab. Defaults to the diary, which fills the screen. */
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
  initialTab = "diary",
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
  const [section, setSection] = useState<JobCardSection | null>(() => sectionFromCardTab(initialTab));
  const [infoOpen, setInfoOpen] = useState(() => sectionFromCardTab(initialTab) != null);
  const composerRef = useRef<DiaryComposerActions | null>(null);

  // initialTab is only read by useState on the first mount. A later
  // notification updates the prop (and DispatchBoard fires
  // job-card-switch-tab) but this card stays mounted, so without this the
  // phone stays on the summary and the requested section never appears.
  useEffect(() => {
    const next = sectionFromCardTab(initialTab);
    setSection(next);
    if (initialTab === "diary") setInfoOpen(false);
    else if (next) setInfoOpen(true);
  }, [initialTab]);

  // When a notification arrives for the job that's already open, DispatchBoard
  // fires `job-card-switch-tab`. Diary stays on screen; any other tab opens
  // that section in the Job info sheet.
  useEffect(() => {
    const handler = (event: Event) => {
      const requested = (event as CustomEvent<string>).detail;
      if (!requested) return;
      const next = sectionFromCardTab(requested);
      setSection(next);
      setInfoOpen(requested !== "diary" && next != null);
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

  const headerName =
    (typeof customer?.name === "string" && customer.name.trim()) ||
    `Job ${jobNumber ?? ""}`;
  const headerMeta = `${badge.label} · ${showPaidBadge ? "PAID" : formatNzd(jobValue)}`;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background" data-testid="job-card-mobile">
      <div
        className="flex items-center justify-between gap-3 bg-background px-4 py-3"
        style={{ paddingTop: "max(12px, env(safe-area-inset-top))" }}
      >
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold tracking-tight text-foreground">{headerName}</h1>
          <p className="truncate text-base text-muted-foreground">
            <span data-testid="job-card-mobile-price">{headerMeta}</span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            onClick={onSave}
            disabled={isSaving || !onSave}
            className="text-base"
            data-testid="btn-save-job"
          >
            {isSaving ? "Saving..." : "Save"}
          </Button>
          <Button type="button" variant="ghost" size="icon" onClick={handleClose} aria-label="Close">
            <XIcon className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto bg-muted" data-testid="job-card-mobile-body">
        <JobDiarySection
          jobId={jobId}
          customerId={customerId}
          customerEmail={customer?.email as string | undefined}
          customerPhone={customer?.phone as string | undefined}
          embedded
          pinComposer
          composerActionsRef={composerRef}
          className="min-h-full"
          onQuoteClick={onQuoteClick}
          onInvoiceClick={onInvoiceClick}
          onProposalClick={onProposalClick}
        />
      </div>

      <div
        className="flex items-center justify-between gap-2 bg-background px-2"
        style={{ paddingBottom: "max(8px, env(safe-area-inset-bottom))" }}
      >
        <DiaryComposerBar
          onNote={() => composerRef.current?.note()}
          onCamera={() => composerRef.current?.camera()}
          onMic={() => composerRef.current?.mic()}
        />
        <Sheet open={infoOpen} onOpenChange={setInfoOpen}>
          <SheetTrigger asChild>
            <Button type="button" variant="ghost" className="text-lg" data-testid="job-card-job-info">
              Job info
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="flex h-[88dvh] max-h-[88dvh] flex-col gap-0 overflow-hidden p-0">
            <SheetHeader className="px-5 pb-2 pt-4">
              <SheetTitle className="text-left text-lg font-semibold">Job {jobNumber ?? ""}</SheetTitle>
            </SheetHeader>
            {section == null ? (
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-10">
                <JobSplitSummary
                  job={job}
                  customer={customer}
                  priceText={formatNzd(jobValue)}
                  paid={showPaidBadge}
                  onSchedule={actions?.schedule}
                  priceTestId="job-card-mobile-summary-price"
                />
                <JobSectionNav
                  roleChecklistEnabled={roleChecklistEnabled}
                  onOpen={(next) => setSection(next)}
                />
                <div className="mt-8 flex flex-col">
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={handleCall} data-testid="job-card-mobile-action-call">Call</Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={handleSms} data-testid="job-card-mobile-action-sms">SMS</Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={handleEmail} data-testid="job-card-mobile-action-email">Email</Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={handlePhoto} data-testid="job-card-mobile-action-photo">Photo</Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={() => setShowOnMyWay(true)} data-testid="action-tile-on-my-way">On my way</Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={actions?.speechToQuote ?? actionStub("Speech to Quote")} data-testid="action-tile-speech-to-quote">Speech to quote</Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={actions?.schedule ?? actionStub("Schedule")} data-testid="action-tile-schedule">Schedule</Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={actions?.quote ?? actionStub("Quote")} data-testid="action-tile-quote">Quote</Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={actions?.invoice ?? actionStub("Invoice")} data-testid="action-tile-invoice">Invoice</Button>
                  {actions?.completeAndInvoice && (
                    <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={actions.completeAndInvoice} data-testid="action-tile-complete-and-invoice">Complete and invoice</Button>
                  )}
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={actions?.proposal ?? actionStub("Proposal")} data-testid="action-tile-proposal">Proposal</Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={actions?.profitTracker ?? actionStub("Profit Tracker")} data-testid="action-tile-profit-tracker">Profit tracker</Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={() => setShowProgressRecap(true)} data-testid="action-tile-progress-recap">Progress recap</Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={() => setShowShareTimeline(true)} data-testid="action-tile-share-timeline">Share timeline</Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={() => openPhotoReport(jobId)} data-testid="action-tile-photo-report">Photo report</Button>
                  {printableInvoice && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-auto justify-start px-0 py-3 text-lg"
                      disabled={printingId === printableInvoice.id}
                      onClick={() => { void printInvoiceById(printableInvoice.id, printableInvoice.invoiceNumber); }}
                      data-testid="action-tile-print-invoice"
                    >
                      {printingId === printableInvoice.id ? "Preparing..." : "Print invoice"}
                    </Button>
                  )}
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={actions?.queueJob ?? onQueueTile} disabled={queueJob.isPending} data-testid="action-tile-queue-job">
                    {jobInQueue ? "Remove from queue" : "Queue job"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto justify-start px-0 py-3 text-lg"
                    disabled={!actions?.sendToXero || actions?.sendToXeroPending}
                    onClick={actions?.sendToXero ?? actionStub("Send to Xero")}
                    data-testid="action-tile-send-to-xero"
                  >
                    {actions?.sendToXeroPending ? "Sending..." : xeroAlreadySent ? "Sent to Xero" : "Send to Xero"}
                  </Button>
                  {actions?.resetXeroSync && xeroAlreadySent && (
                    <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" disabled={actions.resetXeroSyncPending} onClick={actions.resetXeroSync} data-testid="action-tile-reset-xero-sync">
                      Reset Xero sync
                    </Button>
                  )}
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={onMarkComplete} disabled={markComplete.isPending || job?.status === "completed"}>
                    {job?.status === "completed" ? "Already complete" : "Mark job as complete"}
                  </Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={onDuplicate} disabled={duplicateJob.isPending} data-testid="btn-duplicate-job">
                    {duplicateJob.isPending ? "Duplicating..." : "Duplicate job"}
                  </Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg text-destructive" onClick={onDelete} disabled={deleteJob.isPending}>
                    Delete job
                  </Button>
                  <Button type="button" variant="ghost" className="h-auto justify-start px-0 py-3 text-lg" onClick={onOpenFull}>
                    Open dispatch
                  </Button>
                </div>
              </div>
            ) : (
              <JobSectionPane
                section={section}
                onBack={() => setSection(null)}
                jobId={jobId}
                roleChecklistEnabled={roleChecklistEnabled}
                job={job}
                onOpenChecklist={() => setSection("checklists")}
                onQuote={actions?.quote}
                onInvoice={actions?.invoice}
                onProposal={actions?.proposal}
                onCompleteAndInvoice={actions?.completeAndInvoice}
                onPhoto={handlePhoto}
                onPhotoReport={() => openPhotoReport(jobId)}
                showBackCosting={status !== "lead" && status !== "quote"}
                onOpenInvoice={actions?.invoice}
                riskTestId="job-card-mobile-risk"
              />
            )}
          </SheetContent>
        </Sheet>
      </div>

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
    </div>
  );
}
