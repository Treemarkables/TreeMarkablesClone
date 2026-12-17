/**
 * Desktop-first job card modal.
 *
 * Replaces GlobalJobCard's legacy desktop edit-mode layout. Mounted from
 * GlobalJobCard when the viewport is ≥768px, the modal is open in edit
 * mode (`editingJob?.id` set), and we're not in renderInline (split-
 * screen panel) mode. Create-mode and the inline panel still use the
 * legacy `jobCardContent` — see the layout-gate comment in GlobalJobCard.
 *
 * Header + tab strip + split-screen body + draggable divider + bottom
 * action bar. All four tabs (Details, Billing, Checklist, Quoting) and
 * the always-visible Diary on the right reuse the same panel components
 * the mobile card mounts, so React Query cache and auto-save behaviour
 * are identical across surfaces. Bottom-bar Photo/Call/SMS/Email own
 * their composer modals locally; Quote/Invoice/Proposal/More wire into
 * GlobalJobCard's existing modal setters via the `actions` prop (the
 * same callback bag mobile receives, so the two surfaces stay aligned).
 *
 * Layout (matches the approved mockup in mockups/job-card-rounding.html):
 *
 *   ┌────────────────────────────────────────────────────────────────┐
 *   │ Header: job number · status · price · customer summary         │
 *   ├──────────────────────────────────────┬─────────────────────────┤
 *   │ Tab strip: Details/Billing/etc       │ Job Diary               │
 *   │                                      │ (always visible —       │
 *   │ Body (Details tab):                  │  not behind a tab)      │
 *   │   • Customer summary card            │                         │
 *   │   • Job Description                  │ Feed of typed entries   │
 *   │   • Internal Notes (orange)          │ with icons/timestamps.  │
 *   │   • Status/Lead/Quote (3-col)        │                         │
 *   │   • At-a-glance totals               │                         │
 *   │   • Contacts (bottom)                │ Compose row at the bot. │
 *   ├──────────────────────────────────────┴─────────────────────────┤
 *   │ Bottom action bar: Photo/Call/SMS/Email · Quote/Invoice/More   │
 *   └────────────────────────────────────────────────────────────────┘
 *
 * Default split is 60/40. The divider between the two panes is draggable
 * (clamped to 30%–80%); the chosen ratio + last-active tab persist to
 * localStorage so the layout the user settles on sticks across opens.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  X as XIcon,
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
import { PaidStatusBadge } from "@/components/PaidStatusBadge";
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
    /** Same complete + email sequence, then send to Xero without asking. */
    completeInvoiceAndXero?: () => void;
    /** True while a Xero send is in flight, so this button can't start a second one. */
    completeInvoiceAndXeroPending?: boolean;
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


const TABS: { id: JobCardDesktopTab; label: string }[] = [
  { id: "details", label: "Details" },
  { id: "billing", label: "Billing" },
  // Back Costing — consolidates time entries, all cost categories on the
  // job, and revenue into a single margin rollup. Slots between Billing and
  // Checklist so the visual flow goes "what we'll charge" → "what it cost"
  // → "did we finish everything we said we would".
  { id: "backcosting", label: "Back Costing" },
  { id: "checklist", label: "Checklist" },
  { id: "quoting", label: "Quoting" },
];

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

// localStorage keys for the two persisted preferences. Per-user, not
// per-job — most users settle on a split + tab that suits their workflow
// and want that to stick across opens. Try/catch around all reads/writes
// since private-mode Safari throws on localStorage access.
const STORAGE_KEY_SPLIT = "jobCardDesktop.splitPct";
const STORAGE_KEY_TAB = "jobCardDesktop.activeTab";
const DEFAULT_SPLIT_PCT = 60;

function readStoredSplitPct(): number {
  if (typeof window === "undefined") return DEFAULT_SPLIT_PCT;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_SPLIT);
    if (!raw) return DEFAULT_SPLIT_PCT;
    const n = parseFloat(raw);
    // Clamp to the same 30–80 range the drag handle uses — guards against
    // a malformed / out-of-range value left over from older code.
    if (!Number.isFinite(n)) return DEFAULT_SPLIT_PCT;
    return Math.max(30, Math.min(80, n));
  } catch {
    return DEFAULT_SPLIT_PCT;
  }
}

function readStoredTab(fallback: JobCardDesktopTab): JobCardDesktopTab {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_TAB);
    // Validate against the known tab ids — anything stale or hand-edited
    // falls through to the fallback rather than crashing the layout.
    if (raw === "details" || raw === "billing" || raw === "checklist" || raw === "quoting") {
      return raw;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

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
  // Persisted preferences — last-used tab + split ratio, restored across
  // opens. Caller-supplied initialTab still wins (so a future "Open the
  // Billing tab when the user clicks an invoice in the diary" flow can
  // override the stored preference for one open).
  const [activeTab, setActiveTab] = useState<JobCardDesktopTab>(
    () => readStoredTab(initialTab),
  );
  // Role checklist (Kaitiaki / Kaiwhangai / Kaitirotiro) is Treemarkables-only.
  const roleChecklistEnabled = useRoleChecklistFeature();
  // Split ratio (left pane as a percentage). 60/40 default to match the
  // approved mockup. Clamped to 30–80 during drag so neither pane disappears.
  const [splitPct, setSplitPct] = useState<number>(() => readStoredSplitPct());

  // Persist tab + split changes back to localStorage on every change. No
  // debounce on splitPct — writes are cheap and we want the new value to
  // stick the moment the user releases the drag, not 200ms later.
  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY_TAB, activeTab); } catch { /* private-mode Safari */ }
  }, [activeTab]);
  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY_SPLIT, String(splitPct)); } catch { /* private-mode Safari */ }
  }, [splitPct]);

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

  // ── Draggable divider ──────────────────────────────────────────────────
  // Track-relative dragging. We read the split track's bounding rect at
  // pointerdown and update splitPct on every move until release. Clamped to
  // 30–80 to keep both panes usable.
  const splitTrackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const onPointerDownHandle = useCallback((e: React.PointerEvent) => {
    draggingRef.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  }, []);

  const onPointerMoveHandle = useCallback((e: React.PointerEvent) => {
    if (!draggingRef.current || !splitTrackRef.current) return;
    const rect = splitTrackRef.current.getBoundingClientRect();
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    const clamped = Math.max(30, Math.min(80, pct));
    setSplitPct(clamped);
  }, []);

  const onPointerUpHandle = useCallback((e: React.PointerEvent) => {
    draggingRef.current = false;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  }, []);

  // Keyboard accessibility — arrow keys nudge the divider 2% at a time
  // when the handle has focus. Home/End jump to defaults.
  const onKeyDownHandle = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      setSplitPct((p) => Math.max(30, p - 2));
      e.preventDefault();
    } else if (e.key === "ArrowRight") {
      setSplitPct((p) => Math.min(80, p + 2));
      e.preventDefault();
    } else if (e.key === "Home") {
      setSplitPct(60);
      e.preventDefault();
    }
  }, []);

  // Cleanup: stop tracking drag if the component unmounts mid-drag.
  useEffect(() => () => { draggingRef.current = false; }, []);

  // Pill-button helper for the bottom action bar — extracts the repeated
  // {colored icon tile + label} structure.
  const actionBtn = (
    label: string,
    Icon: typeof Camera,
    tileBg: string,
    tileFg: string,
    onClick?: () => void,
    disabled?: boolean,
    testId?: string,
  ) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-secondary text-sm font-semibold text-foreground disabled:opacity-40"
      data-testid={testId ?? `job-card-desktop-action-${label.toLowerCase().replace(/\s+/g, "-")}`}
    >
      <span className={`w-8 h-8 rounded-xl ${tileBg} ${tileFg} grid place-items-center`}>
        <Icon className="w-4 h-4" />
      </span>
      {label}
    </button>
  );

  const customerSummary =
    [(customer?.name as string | undefined), (job?.address as string | undefined)]
      .filter(Boolean)
      .join(" · ");

  // ── Bottom action bar handlers ────────────────────────────────────────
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
      className="fixed inset-0 z-50 bg-muted flex items-center justify-center p-4"
      data-testid="job-card-desktop"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="bg-background rounded-2xl shadow-xl border border-border w-full max-w-[1480px] h-[92vh] flex flex-col overflow-hidden">

        {/* ── Header ── */}
        <div className="bg-card border-b border-border flex-shrink-0">
        <div className="px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="text-[22px] font-extrabold tracking-tight text-foreground truncate">
              Job {jobNumber ?? ""}
            </h2>
            <span
              className="text-[11px] font-bold px-2.5 py-0.5 rounded-full text-white flex-shrink-0"
              style={{ background: badge.bg }}
            >
              {badge.label}
            </span>
            <span className="text-[13px] font-bold bg-primary text-brand-lime px-2.5 py-1 rounded-full flex-shrink-0" data-testid="job-card-desktop-price">
              {formatNzd(jobValue)}
            </span>
            {showPaidBadge && <PaidStatusBadge />}
            {customerSummary && (
              <span className="text-[12px] text-muted-foreground truncate">· {customerSummary}</span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <Button
              size="sm"
              onClick={onSave}
              disabled={isSaving || !onSave}
              className="bg-primary text-brand-lime font-bold px-5 h-9 rounded-full"
              data-testid="btn-save-job"
            >
              {isSaving ? "Saving..." : "Save"}
            </Button>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              className="w-9 h-9 rounded-full bg-secondary text-muted-foreground grid place-items-center hover:bg-border"
            >
              <XIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
        <EmailJobReceivedLine
          job={emailJobClockFromRecord(job)}
          className="px-6 pb-2 text-sm text-muted-foreground"
        />

        {job && (
          <div className="px-6 pb-3" data-testid="job-card-desktop-risk">
            <JobRiskAssessmentBar
              jobId={jobId}
              status={riskStatusFromUnknown(job.riskAssessmentStatus)}
              assessmentId={typeof job.riskAssessmentId === "string" ? job.riskAssessmentId : null}
              onOpenChecklist={roleChecklistEnabled ? () => setActiveTab("checklist") : undefined}
            />
          </div>
        )}
        </div>

        {/* ── Split-screen body ── */}
        <div
          ref={splitTrackRef}
          className="flex-1 grid relative min-h-0"
          style={{ gridTemplateColumns: `${splitPct}% ${100 - splitPct}%` }}
        >
          {/* Drag handle — visually a thin vertical bar between the two panes. */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-valuenow={Math.round(splitPct)}
            aria-valuemin={30}
            aria-valuemax={80}
            aria-label="Resize split between main content and diary"
            tabIndex={0}
            onPointerDown={onPointerDownHandle}
            onPointerMove={onPointerMoveHandle}
            onPointerUp={onPointerUpHandle}
            onKeyDown={onKeyDownHandle}
            className="absolute top-0 bottom-0 -ml-1 w-2 cursor-col-resize z-10 hover:bg-brand-lime/30 focus:bg-brand-lime/30 outline-none group"
            style={{ left: `${splitPct}%` }}
            data-testid="split-handle"
          >
            <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-0.5 h-9 rounded-full bg-border group-hover:bg-brand-lime-border group-focus:bg-brand-lime-border" />
          </div>

          {/* LEFT — tab strip + body */}
          <div className="border-r border-border flex flex-col min-w-0 min-h-0">
            <div className="bg-card border-b border-border px-4 flex items-center gap-1.5 flex-shrink-0">
              {TABS.filter((t) => {
                // Back Costing is only meaningful once work has happened —
                // hide it on lead/quote so the tab strip stays focused on
                // the job's current stage.
                if (t.id === "backcosting" && (status === "lead" || status === "quote")) {
                  return false;
                }
                // Role checklist tab is Treemarkables-only.
                if (t.id === "checklist" && !roleChecklistEnabled) {
                  return false;
                }
                return true;
              }).map((t) => {
                const on = t.id === activeTab;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`flex items-center gap-1.5 my-2 px-3.5 py-1.5 rounded-full text-[14px] font-semibold ${on ? "bg-brand-lime text-brand-lime-foreground border border-brand-lime-border" : "text-muted-foreground hover:text-foreground"}`}
                    data-testid={`job-card-desktop-tab-${t.id}`}
                  >
                    {t.label}
                  </button>
                );
              })}
              <span className="ml-auto py-3 text-[11px] uppercase tracking-wide font-bold text-muted-foreground/70 self-center">
                Diary always visible →
              </span>
            </div>

            {/* Tab bodies. Every panel is the same component the mobile
                card mounts, so React Query cache and auto-save behaviour
                are identical between surfaces — opening a job that's
                already open in mobile / GlobalJobCard / the diary triggers
                no duplicate fetches. */}
            <div className="flex-1 overflow-y-auto min-h-0">
              {activeTab === "details" && <JobDetailsPanel jobId={jobId} />}
              {activeTab === "billing" && (
                <JobBillingPanel jobId={jobId} onOpenInvoice={actions?.invoice} />
              )}
              {activeTab === "backcosting" && <BackCostingPanel jobId={jobId} />}
              {activeTab === "checklist" && roleChecklistEnabled && <JobChecklistPanel jobId={jobId} />}
              {activeTab === "quoting" && <JobQuotingPanel jobId={jobId} />}
            </div>
          </div>

          {/* RIGHT — always-visible Job Diary.
              Reuses the same JobDiarySection the mobile card uses, so the
              feed / composer / email-threading behaviour is identical
              across surfaces and shares the React Query cache.

              JobDiarySection brings its own "Job Diary" header, quick-note
              input, and composer modals — so the outer div just constrains
              height + provides the pane background. The onQuote / Invoice /
              ProposalClick props are forwarded straight from ours so the
              parent can open its document modals when a diary entry
              referencing one is tapped. Undefined is safe — JobDiarySection
              no-ops the click. */}
          <div className="bg-card min-w-0 min-h-0 overflow-hidden flex flex-col">
            {/* Job Videos sits above the diary feed — same vertical order as
                the legacy GlobalJobCard layout. Collapsed by default; expand
                to upload a walkthrough and (post-upload) opt into the AI
                quote-description flow.

                Cap to ~half the right-column height with internal scroll —
                otherwise an expanded panel (video player + list of videos
                + retry buttons) pushes past the parent's overflow-hidden
                boundary, hiding content with no way to scroll. Collapsed
                state still uses only its natural ~40px height. */}
            <div className="p-3 flex-shrink-0 max-h-[50vh] overflow-y-auto">
              <JobVideos jobId={jobId} />
            </div>
            <JobDiarySection
              jobId={jobId}
              customerId={customerId}
              customerEmail={(customer?.email as string | undefined) ?? undefined}
              customerPhone={(customer?.phone as string | undefined) ?? undefined}
              className="flex-1 min-h-0"
              onQuoteClick={onQuoteClick}
              onInvoiceClick={onInvoiceClick}
              onProposalClick={onProposalClick}
            />
          </div>
        </div>

        {/* ── Bottom action bar ──
            Photo / Call / SMS / Email work end-to-end via local modal
            state + the native dialer. Quote / Invoice / Proposal / More
            need parent wiring (the document modals live in GlobalJobCard)
            — they fall back to a "not wired up" toast on the unusual path
            where no actions prop is supplied. */}
        <div className="bg-card border-t border-border px-6 py-3 flex items-center justify-between gap-2 flex-wrap flex-shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            {actionBtn("Photo", Camera, "bg-primary", "text-primary-foreground", handlePhoto)}
            {actionBtn("Call", Phone, "bg-primary", "text-primary-foreground", handleCall, !phoneForCall && !actions?.call)}
            {actionBtn("SMS", MessageSquare, "bg-primary", "text-primary-foreground", handleSms)}
            {actionBtn("Email", Mail, "bg-primary", "text-primary-foreground", handleEmail)}
            {actionBtn("On way", Navigation, "bg-primary", "text-primary-foreground", () => setShowOnMyWay(true), !phoneForCall)}
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {actionBtn("Quote", FileText, "bg-brand-lime", "text-brand-lime-foreground", handleQuote)}
            {actionBtn("Invoice", CreditCard, "bg-brand-lime", "text-brand-lime-foreground", handleInvoice)}
            {actionBtn("Proposal", FilePen, "bg-brand-lime", "text-brand-lime-foreground", handleProposal)}
            {/* One click when the job's done: complete → invoice → email, then
                the dialog asks whether to push it to Xero too. */}
            {actions?.completeAndInvoice &&
              actionBtn("Complete & Invoice", CheckCircle, "bg-brand-lime", "text-brand-lime-foreground", actions.completeAndInvoice)}
            {/* Same two steps, then send to Xero. Stays next to the 2-step button. */}
            {actions?.completeInvoiceAndXero &&
              actionBtn(
                "Complete, Invoice & Xero",
                Send,
                "bg-brand-lime",
                "text-brand-lime-foreground",
                actions.completeInvoiceAndXero,
                actions.completeInvoiceAndXeroPending,
                "job-card-desktop-action-complete-invoice-and-xero",
              )}

            {/* More menu — items render only if their handler is supplied,
                so the menu shrinks gracefully if the parent doesn't wire
                everything. Three blocks separated by dividers: parent-
                supplied tooling, job-lifecycle, then destructive Delete.
                Mouse opens on click, not Radix's pointerdown toggle: that
                press was closing the menu before it could be seen. Touch
                still uses Radix. */}
            <DropdownMenu open={moreOpen} onOpenChange={setMoreOpen}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-secondary text-sm font-semibold text-foreground"
                  data-testid="job-card-desktop-action-more"
                  onPointerDown={(event) => {
                    const press = moreMenuPress(event.pointerType, moreOpenRef.current);
                    moreToggleOnClickRef.current = press.toggleOnClick;
                    if (press.preventRadixToggle) event.preventDefault();
                  }}
                  onClick={(event) => {
                    const toggle = moreToggleOnClickRef.current;
                    moreToggleOnClickRef.current = false;
                    // detail 0 is a keyboard click. Enter/Space already
                    // toggled via Radix onKeyDown.
                    if (event.detail === 0 || !toggle) return;
                    setMoreOpen((open) => !open);
                  }}
                >
                  <span className="w-8 h-8 rounded-xl bg-secondary text-muted-foreground grid place-items-center">
                    <MoreHorizontal className="w-4 h-4" />
                  </span>
                  More
                </button>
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
                  className="text-red-600 focus:text-red-700 focus:bg-red-50"
                  data-testid="more-delete"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  {deleteJob.isPending ? "Deleting…" : "Delete Job"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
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
