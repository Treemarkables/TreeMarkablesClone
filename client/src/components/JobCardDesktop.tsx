/**
 * Desktop job card — design C, split view.
 *
 * Mounted from GlobalJobCard when the viewport is ≥768px and a job is open.
 * A narrow left column holds a plain summary and a short list of sections
 * that open in that same column. The right ~70% is the diary at the full
 * height of the card: the feed scrolls inside the pane and Note / Photo /
 * Voice stay pinned at the bottom.
 *
 * Panels, mutations, and the More menu are the same ones the previous
 * layout used. This file only changes presentation.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  X as XIcon,
  Mic,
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
import { invoicedJobValueExGst } from "@/lib/invoicedJobValue";
import { jobAlreadySentToXero, jobShowsPaidBadge } from "@shared/jobPaymentDisplay";
import { Button } from "@/components/ui/button";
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
import { JobDiarySection } from "@/components/JobDiarySection";
import { JobVideoChip, JobVideos } from "@/components/JobVideos";
import { useRoleChecklistFeature } from "@/hooks/useRoleChecklistFeature";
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
import {
  JobSectionNav,
  JobSectionPane,
  JobSplitSummary,
  sectionFromCardTab,
  type JobCardSection,
} from "@/components/jobCardSplitView";

export type JobCardDesktopTab =
  | "details"
  | "billing"
  | "backcosting"
  | "checklist"
  | "quoting";

export interface JobCardDesktopProps {
  /** Job ID — required for all data fetching + panel routing. */
  jobId: string;
  /** Deep-link tab. Diary leaves the summary up; the diary is already on screen. */
  initialTab?: JobCardDesktopTab | "diary";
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
  initialTab,
  onClose,
  onSave,
  isSaving,
  actions,
  onDuplicated,
  onQuoteClick,
  onInvoiceClick,
  onProposalClick,
}: JobCardDesktopProps) {
  // Summary is home. A deep link (billing, checklist, details) opens that
  // section in the left column. The diary is always the right column.
  const [section, setSection] = useState<JobCardSection | null>(() => sectionFromCardTab(initialTab));
  useEffect(() => {
    setSection(sectionFromCardTab(initialTab));
  }, [initialTab]);
  useEffect(() => {
    const handler = (event: Event) => {
      const requested = (event as CustomEvent<string>).detail;
      if (!requested) return;
      setSection(sectionFromCardTab(requested));
    };
    window.addEventListener("job-card-switch-tab", handler);
    return () => window.removeEventListener("job-card-switch-tab", handler);
  }, []);
  // Role checklist (Kaitiaki / Kaiwhangai / Kaitirotiro) is Treemarkables-only.
  const roleChecklistEnabled = useRoleChecklistFeature();
  const [diaryWide, setDiaryWide] = useState(false);
  const [videosOpen, setVideosOpen] = useState(false);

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

  // ── Action handlers ────────────────────────────────────────────────────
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

  // Each handler: parent-supplied action wins, else local default. Quote /
  // Invoice / Proposal have no local default — they fall back to a toast
  // on the rare path where the parent doesn't supply them (e.g. a future
  // standalone usage outside GlobalJobCard). The More button is a dropdown
  // trigger so it doesn't need a handler.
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
      // Desktop web: call in-browser via the Twilio dialer (tel: mostly goes
      // nowhere on desktop). Native keeps the OS dialer.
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

  // Mark Complete / Duplicate / Delete / Queue handlers + isJobEmpty +
  // handleClose all come from useJobActions above. See the hook for the
  // shared confirm + mutation flow.

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 md:p-4"
      data-testid="job-card-desktop"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="flex h-full max-h-full w-full max-w-[1600px] flex-col overflow-hidden rounded-3xl bg-background shadow-xl">
        <div className="flex items-center justify-between gap-3 px-5 pb-1 pt-4">
          <p className="text-lg text-muted-foreground">Job {jobNumber ?? ""}</p>
          <div className="flex items-center gap-1">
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
              <XIcon className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          <div className={`flex min-h-0 w-[30%] min-w-[17rem] max-w-[26rem] flex-col ${diaryWide ? "hidden" : ""}`}>
            {section == null ? (
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
                <JobSplitSummary
                  job={job}
                  customer={customer}
                  priceText={formatNzd(jobValue)}
                  paid={showPaidBadge}
                  onSchedule={actions?.schedule}
                  priceTestId="job-card-desktop-price"
                />
                <JobSectionNav roleChecklistEnabled={roleChecklistEnabled} onOpen={setSection} />
              </div>
            ) : (
              <JobSectionPane
                section={section}
                onBack={() => setSection(null)}
                jobId={jobId}
                roleChecklistEnabled={roleChecklistEnabled}
                job={job}
                onOpenChecklist={() => setSection("checklists")}
                onQuote={handleQuote}
                onInvoice={handleInvoice}
                onProposal={handleProposal}
                onCompleteAndInvoice={actions?.completeAndInvoice}
                onPhoto={handlePhoto}
                onPhotoReport={() => openPhotoReport(jobId)}
                showBackCosting={status !== "lead" && status !== "quote"}
                onOpenInvoice={actions?.invoice}
                riskTestId="job-card-desktop-risk"
              />
            )}
            <div className="flex flex-wrap items-center gap-1 px-3 pb-3">
              <Button
                type="button"
                variant="ghost"
                className="text-base"
                onClick={handleCall}
                disabled={!phoneForCall && !actions?.call}
                data-testid="job-card-desktop-action-call"
              >
                Call
              </Button>
              <Button type="button" variant="ghost" className="text-base" onClick={handleSms} data-testid="job-card-desktop-action-sms">
                SMS
              </Button>
              <Button type="button" variant="ghost" className="text-base" onClick={handleEmail} data-testid="job-card-desktop-action-email">
                Email
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="text-base"
                onClick={() => setShowOnMyWay(true)}
                disabled={!phoneForCall}
                data-testid="job-card-desktop-action-on-way"
              >
                On my way
              </Button>

              <DropdownMenu open={moreOpen} onOpenChange={setMoreOpen}>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                className="text-base"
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
                                More
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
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
                                className="text-destructive focus:text-destructive focus:bg-destructive/10"
                                data-testid="more-delete"
                              >
                                <Trash2 className="w-4 h-4 mr-2" />
                                {deleteJob.isPending ? "Deleting…" : "Delete Job"}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
            </div>
          </div>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <JobDiarySection
              jobId={jobId}
              customerId={customerId}
              customerEmail={(customer?.email as string | undefined) ?? undefined}
              customerPhone={(customer?.phone as string | undefined) ?? undefined}
              className="min-h-0 flex-1"
              pinComposer
              onQuoteClick={onQuoteClick}
              onInvoiceClick={onInvoiceClick}
              onProposalClick={onProposalClick}
              headerSlot={<JobVideoChip jobId={jobId} onOpen={() => setVideosOpen(true)} />}
              widened={diaryWide}
              onToggleWiden={() => setDiaryWide((open) => !open)}
              onSchedule={actions?.schedule}
              onCreateQuote={actions?.quote}
              onCreateInvoice={actions?.invoice}
            />
          </div>
        </div>
      </div>

      {/* ── Composer modals ──
          Mounted at the root of the modal so they overlay everything,
          including the split-screen body. Mirrors JobCardMobile's
          placement so the two surfaces feel identical. */}
      {showPhotoModal && (
        <PhotoCaptureModal
          isOpen={showPhotoModal}
          onClose={() => setShowPhotoModal(false)}
          jobId={jobId}
        />
      )}
      <Dialog open={videosOpen} onOpenChange={setVideosOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Job videos</DialogTitle>
            <DialogDescription>Walkthroughs attached to this job.</DialogDescription>
          </DialogHeader>
          <JobVideos jobId={jobId} startOpen />
        </DialogContent>
      </Dialog>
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

      {/* Queue-reason picker — opened from the Queue Job menu item when
          the job isn't already in the queue. Mirrors JobCardMobile +
          DispatchBoard so the three surfaces feel identical. */}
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
