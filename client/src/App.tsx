import { Switch, Route, Router as WouterRouter } from "wouter";
import { useBrowserLocation } from "wouter/use-browser-location";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { PlanGate, UpgradeGate } from "@/components/PlanGate";
import { BillingBanner } from "@/components/BillingBanner";
import { GettingStarted } from "@/components/GettingStarted";
import { PullToRefresh } from "@/components/PullToRefresh";
import { TooltipProvider, Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SidebarProvider } from "@/components/ui/sidebar";
import { LogoSidebarTrigger } from "@/components/LogoSidebarTrigger";
import { AppSidebar } from "@/components/AppSidebar";
import { AuthProvider } from "@/contexts/AuthContext";
import { BugReportProvider } from "@/contexts/BugReportContext";
import { BugReportButton } from "@/components/BugReportButton";
import { TwilioCallProvider } from "@/contexts/TwilioCallContext";
import { WebCallProvider } from "@/contexts/WebCallContext";
import { WebCallButton } from "@/components/WebCallButton";
// NOTE: useState/useEffect/useCallback are imported further down (imports are
// hoisted module-wide, so the hooks below can use them).
import { lazy, Suspense, startTransition, type ComponentType } from "react";
import { isAppBooted, watchUntilRealPagePainted } from "@/lib/nativeBootRecovery";
import { useMarkAppBooted } from "@/lib/useMarkAppBooted";
import { isTreemarkablesPublicPath } from "@shared/treemarkablesMarketingPaths";
import MetaPixelRouteTracker from "@/components/MetaPixelRouteTracker";
import { initAttribution } from "@/lib/attribution";

// ---------------------------------------------------------------------------
// Flash-free navigation. Wouter v3 reads the browser location through
// useSyncExternalStore, whose updates React must render synchronously — so the
// instant you navigate, the old page unmounts and the <Suspense> fallback
// (deliberately null, see PageSpinner) renders while the next page's lazy chunk
// downloads. That was the white flash between pages.
//
// This hook mirrors the real location into React state and updates it inside
// startTransition. Transitions may suspend without falling back: React keeps
// the OLD page on screen until the new page's chunk has loaded, then swaps.
// navigate() is passed through untouched, so pushState/replaceState semantics
// (and back/forward, which arrive via the same popstate subscription) are
// unchanged — only the moment the router *sees* the new location is deferred.
// ---------------------------------------------------------------------------
function useTransitionedLocation(): [string, ReturnType<typeof useBrowserLocation>[1]] {
  const [location, navigate] = useBrowserLocation();
  const [shownLocation, setShownLocation] = useState(location);
  useEffect(() => {
    if (location !== shownLocation) {
      startTransition(() => setShownLocation(location));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location]);
  return [shownLocation, navigate];
}

// Route targets are lazy-loaded so the initial JS bundle stays small. This is
// the biggest lever on first-paint time — previously all ~90 pages were bundled
// into one monolithic chunk that mid-range Android devices spent seconds parsing
// before anything rendered. Each page now becomes its own chunk, fetched on first
// navigation. The router is wrapped in <Suspense> boundaries (sidebar <main> and
// around <Router/>) so an as-yet-unloaded page shows a spinner, not a blank screen.
const Login = lazy(() => import("@/pages/Login"));
const Signup = lazy(() => import("@/pages/Signup"));
const Home = lazy(() => import("@/pages/Home"));
const TreeRemoval = lazy(() => import("@/pages/TreeRemoval"));
const TreePruning = lazy(() => import("@/pages/TreePruning"));
const StumpGrinding = lazy(() => import("@/pages/StumpGrinding"));
const HedgeTrimming = lazy(() => import("@/pages/HedgeTrimming"));
const TreePruningQuote = lazy(() => import("@/pages/TreePruningQuote"));
const TreeRemovalQuote = lazy(() => import("@/pages/TreeRemovalQuote"));
const StumpGrindingQuote = lazy(() => import("@/pages/StumpGrindingQuote"));
const HedgeTrimmingQuote = lazy(() => import("@/pages/HedgeTrimmingQuote"));
const Mulch = lazy(() => import("@/pages/Mulch"));
const MulchThanks = lazy(() => import("@/pages/MulchThanks"));
const Blog = lazy(() => import("@/pages/Blog"));
const BlogPost = lazy(() => import("@/pages/BlogPost"));
const EmergencyTreeRemoval = lazy(() => import("@/pages/EmergencyTreeRemoval"));
const Wairoa = lazy(() => import("@/pages/Wairoa"));
const EastCoast = lazy(() => import("@/pages/EastCoast"));
const Contact = lazy(() => import("@/pages/Contact"));
const PrivacyPolicy = lazy(() => import("@/pages/PrivacyPolicy"));
const JobDashboard = lazy(() => import("@/pages/JobDashboard"));
const TodayDashboard = lazy(() => import("@/pages/TodayDashboard"));
const JobCardPreview = lazy(() => import("@/pages/JobCardPreview"));
const MetricsDashboard = lazy(() => import("@/pages/MetricsDashboard"));
const CouncilTurnaround = lazy(() => import("@/pages/CouncilTurnaround"));
const Tasks = lazy(() => import("@/pages/Tasks"));
const Videos = lazy(() => import("@/pages/Videos"));
const Library = lazy(() => import("@/pages/Library"));
const MarketingLibrary = lazy(() => import("@/pages/MarketingLibrary"));
const Help = lazy(() => import("@/pages/Help"));
const HelpAdmin = lazy(() => import("@/pages/admin/HelpAdmin"));
const BugReportsAdmin = lazy(() => import("@/pages/admin/BugReportsAdmin"));
const Opportunities = lazy(() => import("@/pages/Opportunities"));
const ConversationDetail = lazy(() => import("@/pages/ConversationDetail"));
const Reputation = lazy(() => import("@/pages/Reputation"));
const Reviews = lazy(() => import("@/pages/Reviews"));
const Inbox = lazy(() => import("@/pages/Inbox"));
const Integrations = lazy(() => import("@/pages/Integrations"));
const Invoices = lazy(() => import("@/pages/Invoices"));
const MarketingPlanner = lazy(() => import("@/pages/MarketingPlanner"));
const NotFound = lazy(() => import("@/pages/not-found"));
const CustomerPortal = lazy(() => import("@/pages/CustomerPortal").then((m) => ({ default: m.CustomerPortal })));
const CommunicationsManagement = lazy(() => import("@/pages/CommunicationsManagement"));
const Calls = lazy(() => import("@/pages/Calls"));
const WatchVideo = lazy(() => import("@/pages/WatchVideo"));
const Dispatch = lazy(() => import("@/pages/Dispatch"));
const Crews = lazy(() => import("@/pages/Crews"));
const CrewBoardDemo = import.meta.env.DEV ? lazy(() => import("@/pages/CrewBoardDemo")) : null;
const WorkflowAutomation = lazy(() => import("@/components/WorkflowAutomation").then((m) => ({ default: m.WorkflowAutomation })));
const History = lazy(() => import("@/pages/History"));
const Clients = lazy(() => import("@/pages/Clients"));
const HazardPins = lazy(() => import("@/pages/HazardPins"));
const MaterialsServices = lazy(() => import("@/pages/MaterialsServices"));
const Settings = lazy(() => import("@/pages/Settings"));
const StaffManagement = lazy(() => import("@/pages/StaffManagement"));
const PermissionsManagement = lazy(() => import("@/pages/PermissionsManagement"));
const TemplateManagement = lazy(() => import("@/pages/TemplateManagement"));
const Equipment = lazy(() => import("@/pages/Equipment"));
const Developer = lazy(() => import("@/pages/Developer"));
const Calendar = lazy(() => import("@/pages/Calendar"));
const StaffSchedule = lazy(() => import("@/pages/StaffSchedule"));
const SettingsPreferences = lazy(() => import("@/pages/SettingsPreferences"));
const BookingReminderSettings = lazy(() => import("@/pages/BookingReminderSettings"));
const LaneSettings = lazy(() => import("@/pages/LaneSettings"));
const CommunicationTemplates = lazy(() => import("@/pages/CommunicationTemplates"));
const VehicleInspectionSettings = lazy(() => import("@/pages/VehicleInspectionSettings"));
const NotificationPreferences = lazy(() => import("@/pages/NotificationPreferences"));
const VehicleInspection = lazy(() => import("@/pages/VehicleInspection"));
const VehicleInspectionHistory = lazy(() => import("@/pages/VehicleInspectionHistory"));
const EquipmentInductionSettings = lazy(() => import("@/pages/EquipmentInductionSettings"));
const EquipmentInductionRunner = lazy(() => import("@/pages/EquipmentInductionRunner"));
const SignatureCapture = lazy(() => import("@/pages/SignatureCapture"));
const JHATemplates = lazy(() => import("@/pages/JHATemplates"));
const JHARiskControlTemplates = lazy(() => import("@/pages/JHARiskControlTemplates"));
const SmsTemplates = lazy(() => import("@/pages/SmsTemplates"));
const JHAAssessment = lazy(() => import("@/pages/JHAAssessment"));
const JHAHistory = lazy(() => import("@/pages/JHAHistory"));
const SettingsPlaceholder = lazy(() => import("@/components/SettingsPlaceholder").then((m) => ({ default: m.SettingsPlaceholder })));
const JobTemplateManagement = lazy(() => import("@/components/JobTemplateManagement"));
const ProposalViewer = lazy(() => import("@/pages/ProposalViewer"));
const ProposalAccept = lazy(() => import("@/pages/ProposalAccept"));
const QuoteViewer = lazy(() => import("@/pages/QuoteViewer"));
const InvoiceViewer = lazy(() => import("@/pages/InvoiceViewer"));
const InvoiceView = lazy(() => import("@/pages/InvoiceView"));
const PaymentComplete = lazy(() => import("@/pages/PaymentComplete"));
const PublicReview = lazy(() => import("@/pages/PublicReview"));
const PublicTimeline = lazy(() => import("@/pages/PublicTimeline"));
const MulchDrops = lazy(() => import("@/pages/MulchDrops"));
const NearMissReport = lazy(() => import("@/pages/NearMissReport"));
const NearMissHistory = lazy(() => import("@/pages/NearMissHistory"));
const SafetyHub = lazy(() => import("@/pages/SafetyHub"));
const ToolboxTalks = lazy(() => import("@/pages/ToolboxTalks"));
const PrestartChecklists = lazy(() => import("@/pages/PrestartChecklists"));
const EquipmentInspectionRegister = lazy(() => import("@/pages/EquipmentInspectionRegister"));
const CompetencyRegister = lazy(() => import("@/pages/CompetencyRegister"));
const SWMSBuilder = lazy(() => import("@/pages/SWMSBuilder"));
const NotifiableEvents = lazy(() => import("@/pages/NotifiableEvents"));
const EquipmentRegister = lazy(() => import("@/pages/EquipmentRegister"));
const ChecklistTemplatePage = lazy(() => import("@/pages/ChecklistTemplatePage"));
const RoleChecklistSettings = lazy(() => import("@/pages/RoleChecklistSettings"));
const QuotingProcessSettings = lazy(() => import("@/pages/QuotingProcessSettings"));
const DocumentBuilderPage = lazy(() => import("@/pages/DocumentBuilderPage"));
const SettingsCompany = lazy(() => import("@/pages/SettingsCompany"));
const SettingsBilling = lazy(() => import("@/pages/SettingsBilling"));
const StripePayouts = lazy(() => import("@/pages/StripePayouts"));
const SettingsAccount = lazy(() => import("@/pages/SettingsAccount"));
const SettingsSecurity = lazy(() => import("@/pages/SettingsSecurity"));
const SettingsChannels = lazy(() => import("@/pages/SettingsChannels"));
const SettingsSuppliers = lazy(() => import("@/pages/SettingsSuppliers"));
const SupplierInvoices = lazy(() => import("@/pages/SupplierInvoices"));
const SettingsSetup = lazy(() => import("@/pages/SettingsSetup"));
const SettingsImport = lazy(() => import("@/pages/SettingsImport"));
const AdminSubscribers = lazy(() => import("@/pages/AdminSubscribers"));
const SettingsQuoteFollowup = lazy(() => import("@/pages/SettingsQuoteFollowup"));
const SettingsCustomerChase = lazy(() => import("@/pages/SettingsCustomerChase"));
const SettingsInquiryAutoReply = lazy(() => import("@/pages/SettingsInquiryAutoReply"));
const SettingsUnansweredAlerts = lazy(() => import("@/pages/SettingsUnansweredAlerts"));
const SettingsVoiceAgent = lazy(() => import("@/pages/SettingsVoiceAgent"));
const SettingsAiKnowledge = lazy(() => import("@/pages/SettingsAiKnowledge"));
const FollowUpQueue = lazy(() => import("@/pages/FollowUpQueue"));
const QuoteFollowUps = lazy(() => import("@/pages/QuoteFollowUps"));
const UnlinkedCalls = lazy(() => import("@/pages/UnlinkedCalls"));
const Reconciliation = lazy(() => import("@/pages/Reconciliation"));
const ProfitabilityCalculator = lazy(() => import("@/pages/ProfitabilityCalculator"));
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Plus, ChevronDown, History as HistoryIcon, Users, Package, Settings2, Code, RefreshCw, LogOut, Calendar as CalendarIcon, ChevronLeft, ChevronRight, MessageSquare, Filter, Search, X, User, ArrowLeft, LayoutGrid } from "lucide-react";
import { useJobFilters, useLaneFilter, useCouncilOnly, DISPATCH_STATUS_FILTERS, useDispatchSearchOpen } from "@/lib/dispatchHeaderStore";
import { Link, useLocation } from "wouter";
import { useState, useEffect, useCallback } from "react";
import { useToast } from "@/hooks/use-toast";
import { useSSE } from "@/hooks/useSSE";
import { ErrorBoundary } from "@/components/ErrorBoundary";

// ScrollToTop component to reset scroll position on navigation
function ScrollToTop() {
  const [location] = useLocation();
  
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location]);
  
  return null;
}

// Auth-gate + cold-start Suspense placeholder. Must not be an empty cream/white
// (or empty near-black) full-screen — on TestFlight that is indistinguishable
// from a dead WKWebView. Match the index.html / native boot shell until
// /api/auth/me resolves (or times out) AND until the first lazy route chunk
// (Login / Dispatch) actually mounts. The outer Suspense used to fall back to
// PageSpinner→null; after #556 painted body/#webview #1a1a1a that was a pure
// black screen for the whole cold-start chunk download.
const bootShellStyle: React.CSSProperties = {
  minHeight: "100vh",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "#1a1a1a",
  color: "#f5f5f0",
};

function BootPlaceholder() {
  return (
    <div
      className="min-h-screen flex items-center justify-center bg-[#1a1a1a] text-[#f5f5f0]"
      style={bootShellStyle}
    >
      <p className="text-base font-medium" style={{ margin: 0, fontSize: "1.25rem", fontWeight: 650 }}>
        Opening Inflow
      </p>
    </div>
  );
}

// Public pages on the Treemarkables marketing host already have their copy in
// the first HTML byte. Painting "Opening Inflow" here is what Google was
// using as the homepage snippet, and it replaces that copy. Staff hosts
// (app.treemarkables.co.nz, Inflow) keep the boot shell.
function isTreemarkablesMarketingDocument(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname.split(":")[0].trim().toLowerCase().replace(/\.$/, "");
  if (host !== "www.treemarkables.co.nz" && host !== "treemarkables.co.nz") return false;
  return isTreemarkablesPublicPath(window.location.pathname);
}

function MarketingAwareBoot() {
  if (isTreemarkablesMarketingDocument()) return null;
  return <BootPlaceholder />;
}

// Inner (sidebar) Suspense fallback. After the first real page has painted,
// stay null so in-app navigations keep the chrome. Until then a null fallback
// is a black phone viewport: the sidebar is off-canvas and the Dispatch chunk
// is the thing that fills <main>. #579 only replaced the OUTER fallback, so a
// logged-in cold start never showed it.
function PageSpinner() {
  if (isAppBooted()) return null;
  return <BootPlaceholder />;
}

// Public customer and marketing routes mark booted on mount. Their first
// paint can be a video, image, canvas, PDF-less card, or a spinner with no
// text inside <main> — the text detector then leaves #inflow-boot up forever.
// Staff shells are not wrapped: an empty dispatch <main> must stay unbooted.
function withPublicBoot<P extends object>(Page: ComponentType<P>) {
  function PublicBootedPage(props: P) {
    useMarkAppBooted();
    return <Page {...props} />;
  }
  return PublicBootedPage;
}

const PublicLogin = withPublicBoot(Login);
const PublicSignup = withPublicBoot(Signup);
const PublicHome = withPublicBoot(Home);
const PublicTreeRemoval = withPublicBoot(TreeRemoval);
const PublicTreePruning = withPublicBoot(TreePruning);
const PublicStumpGrinding = withPublicBoot(StumpGrinding);
const PublicHedgeTrimming = withPublicBoot(HedgeTrimming);
const PublicTreePruningQuote = withPublicBoot(TreePruningQuote);
const PublicTreeRemovalQuote = withPublicBoot(TreeRemovalQuote);
const PublicStumpGrindingQuote = withPublicBoot(StumpGrindingQuote);
const PublicHedgeTrimmingQuote = withPublicBoot(HedgeTrimmingQuote);
const PublicMulch = withPublicBoot(Mulch);
const PublicMulchThanks = withPublicBoot(MulchThanks);
const PublicBlog = withPublicBoot(Blog);
const PublicBlogPost = withPublicBoot(BlogPost);
const PublicEmergencyTreeRemoval = withPublicBoot(EmergencyTreeRemoval);
const PublicWairoa = withPublicBoot(Wairoa);
const PublicEastCoast = withPublicBoot(EastCoast);
const PublicContact = withPublicBoot(Contact);
const PublicPrivacyPolicy = withPublicBoot(PrivacyPolicy);
const PublicCustomerPortal = withPublicBoot(CustomerPortal);
const PublicProposalAccept = withPublicBoot(ProposalAccept);
const PublicProposalViewer = withPublicBoot(ProposalViewer);
const PublicQuoteViewer = withPublicBoot(QuoteViewer);
const PublicInvoiceView = withPublicBoot(InvoiceView);
const PublicInvoiceViewer = withPublicBoot(InvoiceViewer);
const PublicPaymentComplete = withPublicBoot(PaymentComplete);
const PublicReviewPage = withPublicBoot(PublicReview);
const PublicTimelinePage = withPublicBoot(PublicTimeline);
const PublicWatchVideo = withPublicBoot(WatchVideo);
const PublicNotFound = withPublicBoot(NotFound);
import { useIsMobile } from "@/hooks/use-mobile";
import { NotificationBell } from "@/components/NotificationBell";
import { InstallPrompt } from "@/components/InstallPrompt";
import { useAuth } from "@/contexts/AuthContext";
import { Redirect } from "wouter";
import { initializeFirebase } from "@/lib/firebase";
import {
  ackNativeNotificationTap,
  peekNotificationNav,
  persistNotificationNav,
} from "@/lib/notificationNav";
import { useQuery } from "@tanstack/react-query";
import { addDays, subDays } from "date-fns";

// Protected Route wrapper - redirects unauthenticated users to login and crew users to allowed pages
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isCrew, isAuthenticated, isLoading } = useAuth();
  const [location] = useLocation();
  
  // Wait for auth check to complete before redirecting. Render a neutral
  // background (no spinner) so there's no loading ring on startup.
  if (isLoading) {
    return <BootPlaceholder />;
  }
  
  // Redirect to login if not authenticated
  if (!isAuthenticated) {
    return <Redirect to="/login" />;
  }
  
  // Redirect crew users to dispatch board (they don't have access to admin pages)
  // Preserve URL parameters when redirecting
  if (isCrew) {
    const searchParams = window.location.search;
    return <Redirect to={`/dispatch${searchParams}`} />;
  }
  
  return <>{children}</>;
}

// Authenticated Route wrapper - redirects unauthenticated users to login
function AuthenticatedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  
  // Wait for auth check to complete before redirecting. Render a neutral
  // background (no spinner) so there's no loading ring on startup.
  if (isLoading) {
    return <BootPlaceholder />;
  }
  
  // Redirect to login if not authenticated
  if (!isAuthenticated) {
    return <Redirect to="/login" />;
  }
  
  return <>{children}</>;
}

/** Dispatch used to host Daily Crews as a tab. Those links open /crews. */
function dispatchWantsCrewsPage(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.get("view") === "crews" || params.get("mode") === "crews" || params.get("tab") === "crews";
}

// Inner component that uses useSidebar hook
// Mobile header icon-button size: a 40px circle that may shrink to 36px so
// the /dispatch action row fits a 375pt phone (see the header comment below).
const MOBILE_HEADER_ICON = "h-11 w-11 min-w-11 shrink-0";

function SidebarContent({ children }: { children: React.ReactNode | ((activeTab: string, onTabChange: (tab: string) => void) => React.ReactNode) }) {
  const { isCrew, isAdmin, logout, currentUser } = useAuth();
  const [activeTab, setActiveTab] = useState("jobs");
  // Live push: invalidate queries instantly when server broadcasts a change
  useSSE();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const [location, setLocation] = useLocation();
  const [dispatchDate, setDispatchDate] = useState(new Date());

  // Sync activeTab highlight with the current URL
  useEffect(() => {
    if (location.startsWith("/settings")) {
      setActiveTab("settings");
    }
  }, [location]);
  
  // Check if we're on dispatch page
  const isDispatchPage = location === '/dispatch';
  // Daily Crews is its own full-height board, same shell treatment as Dispatch.
  const isCrewsPage = location === '/crews';
  const isFullBleedPage = isDispatchPage || isCrewsPage;
  const [dispatchFilters, setDispatchFilters] = useJobFilters();
  const [dispatchLane, setDispatchLane] = useLaneFilter();
  const [councilOnly, setCouncilOnly] = useCouncilOnly();
  const [dispatchSearchOpen, setDispatchSearchOpen] = useDispatchSearchOpen();

  // Logged-in tenant identity for the header wordmark. Shares the cache key
  // other business-settings consumers already use (envelope shape: { data }).
  const { data: bizSettingsResponse } = useQuery<{ data?: { businessName?: string } }>({
    queryKey: ['/api/business-settings'],
    staleTime: 5 * 60 * 1000,
  });
  const businessName = bizSettingsResponse?.data?.businessName?.trim() || "";

  // Lanes for the dispatch filter (only on the dispatch page).
  const { data: lanesResponse } = useQuery<{ data: { id: string; name: string; color: string }[] }>({
    queryKey: ['/api/lanes'],
    enabled: isDispatchPage,
  });
  const dispatchLanes = lanesResponse?.data || [];
  // Status and lane are mutually-exclusive views. Selecting one clears the other.
  // Status filters are multi-select: toggling a status adds/removes it from the
  // active set ([] = All), so e.g. Unscheduled + Scheduled can be viewed together.
  // A fresh session starts on Unscheduled (DEFAULT_DISPATCH_JOB_FILTERS).
  const toggleStatus = (v: string) => {
    setDispatchFilters(
      dispatchFilters.includes(v)
        ? dispatchFilters.filter((f) => f !== v)
        : [...dispatchFilters, v],
    );
    setDispatchLane("all");
  };
  const clearStatus = () => setDispatchFilters([]);
  const selectLane = (v: string) => { setDispatchLane(v); setDispatchFilters([]); };

  // Header label for the status-filter dropdown trigger.
  const statusFilterLabel =
    dispatchFilters.length === 0
      ? "All"
      : dispatchFilters.length <= 2
        ? dispatchFilters
            .map((f) => DISPATCH_STATUS_FILTERS.find((t) => t.value === f)?.label ?? f)
            .join(" + ")
        : `${dispatchFilters.length} filters`;
  const baseFilterLabel =
    dispatchLane !== "all"
      ? (dispatchLanes.find((l) => l.id === dispatchLane)?.name ?? "Lane")
      : statusFilterLabel;
  const filterButtonLabel = councilOnly
    ? baseFilterLabel === "All"
      ? "Council"
      : `${baseFilterLabel} · Council`
    : baseFilterLabel;
  const filtersActive = dispatchFilters.length > 0 || dispatchLane !== "all" || councilOnly;

  // Close search strip when leaving dispatch page
  useEffect(() => {
    if (!isDispatchPage) setDispatchSearchOpen(false);
  }, [isDispatchPage]);

  // Fetch jobs data for dispatch header
  const { data: jobsResponse } = useQuery<{ success: boolean; data: any[] }>({
    queryKey: ['/api/jobs'],
    enabled: isDispatchPage,
  });
  
  const jobs = jobsResponse?.data || [];
  const jobCount = jobs.filter((job: any) => job.status !== 'unsuccessful').slice(0, 30).length;
  
  const handleRefresh = async () => {
    setIsRefreshing(true);
    
    // Use refetchQueries to prevent Safari display issues
    // This keeps existing data visible while fetching new data
    // Refresh all key data endpoints
    await Promise.all([
      queryClient.refetchQueries({ queryKey: ['/api/jobs'] }),
      queryClient.refetchQueries({ queryKey: ['/api/customers'] }),
      queryClient.refetchQueries({ queryKey: ['/api/notifications/summary'] }),
      queryClient.refetchQueries({ queryKey: ['/api/leads'] }),
      queryClient.refetchQueries({ queryKey: ['/api/employees'] }),
      queryClient.refetchQueries({ queryKey: ['/api/equipment'] }),
      queryClient.refetchQueries({ queryKey: ['/api/staff-assignments'] }),
      queryClient.refetchQueries({ queryKey: ['/api/job-templates'] }),
    ]);
    
    setTimeout(() => setIsRefreshing(false), 500);
  };

  // Bridge for iOS Capacitor: the native Swift layer injects the FCM token
  // into the WKWebView via evaluateJavaScript dispatching 'nativeFcmToken'.
  // index.html captures it early into window.__pendingNativeFcmToken so it
  // is never lost even if React hasn't mounted yet. We drain it here once
  // the authenticated layout is ready, and keep listening for future refreshes.
  useEffect(() => {
    const registerNativeToken = async (token: string) => {
      try {
        console.log('📱 Registering native iOS FCM token with server...');
        const res = await fetch('/api/notifications/register-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ token, deviceInfo: 'iOS Capacitor' }),
        });
        const data = await res.json();
        if (data.success) {
          console.log('✅ Native iOS FCM token registered successfully');
        } else {
          console.warn('⚠️ FCM token registration failed:', data.message);
        }
      } catch (err) {
        console.error('❌ Error registering native FCM token:', err);
      }
    };

    // Drain any token captured before React mounted (window global)
    const w = window as Window & { __pendingNativeFcmToken?: string };
    const fromWindow = w.__pendingNativeFcmToken;
    if (fromWindow) {
      w.__pendingNativeFcmToken = undefined;
      registerNativeToken(fromWindow);
    } else {
      // Fallback: token stored in localStorage by the Swift bridge
      try {
        const fromStorage = localStorage.getItem('__nativeFcmToken');
        if (fromStorage) {
          localStorage.removeItem('__nativeFcmToken');
          registerNativeToken(fromStorage);
        }
      } catch (_) {}
    }

    // Keep listening for future token refreshes (Firebase rotates tokens occasionally)
    const handler = (e: Event) => {
      const token = (e as CustomEvent<string>).detail;
      if (token) registerNativeToken(token);
    };

    window.addEventListener('nativeFcmToken', handler);
    return () => window.removeEventListener('nativeFcmToken', handler);
  }, []);
  
  return (
    <div className="flex h-screen overflow-hidden w-full bg-background">
      <AppSidebar activeTab={activeTab} onTabChange={setActiveTab} />
        <div className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden md:p-2 md:gap-2">
          {/* Mobile header - sidebar toggle, logo, and actions */}
          {/* On /dispatch an admin sees nine 44px controls (logo, bug, bell,
              +, paste, filter, lanes, search, account). They wrap onto a
              second row on a 360px phone instead of shrinking under 44px or
              sliding off the right edge. */}
          <header
            className="md:hidden flex w-full min-w-0 flex-wrap items-center gap-1 px-2 py-2 border-b bg-background"
            style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.5rem)", paddingRight: "calc(env(safe-area-inset-right, 0px) + 0.5rem)" }}
          >
            <LogoSidebarTrigger size={44} />
            {/* Business name is hidden on /dispatch — the action row needs the width */}
            {businessName && !isDispatchPage && (
              <span className="min-w-0 truncate text-[15px] font-semibold tracking-tight px-1" data-testid="header-business-name-mobile">
                {businessName}
              </span>
            )}
            {/* Report a problem — every member, every screen */}
            <BugReportButton className={MOBILE_HEADER_ICON} />
            {/* Notifications Bell — standalone so flex-1 spacer gives it room from actions */}
            {isAdmin && <NotificationBell />}

            {/* Spacer: pushes action buttons to the right, away from the bell */}
            <div className="flex-1" />
            
            {/* `contents` makes the actions direct flex children of the header so
                they share its gap and shrink evenly alongside the bug/bell buttons */}
            <div className="contents">

              {/* Dispatch controls — only shown on /dispatch */}
              {isDispatchPage && (
                <>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Create new"
                        data-testid="create-new-button-mobile"
                        className={`rounded-full bg-brand-lime text-brand-lime-foreground border-brand-lime-border ${MOBILE_HEADER_ICON}`}
                      >
                        <Plus className="h-6 w-6" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() => window.dispatchEvent(new CustomEvent("dispatch-new-lead"))}
                        data-testid="create-lead-button-mobile"
                      >
                        Lead
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => window.dispatchEvent(new CustomEvent("dispatch-new-quote"))}
                        data-testid="create-quote-button-mobile"
                      >
                        Quote
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => window.dispatchEvent(new CustomEvent("dispatch-new-mulch"))}
                        data-testid="create-mulch-button-mobile"
                      >
                        Mulch
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => window.dispatchEvent(new CustomEvent("dispatch-new-job"))}
                        data-testid="create-wo-button-mobile"
                      >
                        Work Order
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => window.dispatchEvent(new CustomEvent("dispatch-new-invoice"))}
                        data-testid="create-invoice-button-mobile"
                      >
                        Invoice
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => window.dispatchEvent(new CustomEvent("dispatch-paste"))}
                    aria-label="Paste message"
                    data-testid="paste-message-button-mobile"
                    className={`rounded-full text-orange-600 border-orange-400 bg-orange-100 ${MOBILE_HEADER_ICON}`}
                  >
                    <MessageSquare className="h-6 w-6 text-orange-600" />
                  </Button>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className={`${MOBILE_HEADER_ICON} ${filtersActive ? "text-primary" : "text-muted-foreground"}`}
                        aria-label="Filter jobs"
                        aria-pressed={councilOnly}
                        data-testid="mobile-filter-dropdown-trigger"
                      >
                        <Filter className="h-6 w-6" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-64">
                      <DropdownMenuCheckboxItem
                        checked={dispatchFilters.length === 0}
                        onSelect={(e) => e.preventDefault()}
                        onCheckedChange={clearStatus}
                        data-testid="mobile-filter-all"
                      >
                        All
                      </DropdownMenuCheckboxItem>
                      {DISPATCH_STATUS_FILTERS.map(tab => (
                        <DropdownMenuCheckboxItem
                          key={tab.value}
                          checked={dispatchFilters.includes(tab.value)}
                          onSelect={(e) => e.preventDefault()}
                          onCheckedChange={() => toggleStatus(tab.value)}
                          data-testid={`mobile-filter-tab-${tab.value}`}
                        >
                          {tab.label}
                        </DropdownMenuCheckboxItem>
                      ))}
                      <DropdownMenuSeparator />
                      <DropdownMenuCheckboxItem
                        checked={councilOnly}
                        onSelect={(e) => e.preventDefault()}
                        onCheckedChange={(checked) => setCouncilOnly(checked === true)}
                        data-testid="mobile-filter-council"
                        className="whitespace-nowrap"
                      >
                        Gisborne District Council
                      </DropdownMenuCheckboxItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  {/* Dedicated Lanes filter button — mobile */}
                  {dispatchLanes.length > 0 && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className={`${MOBILE_HEADER_ICON} ${dispatchLane !== "all" ? "text-primary" : "text-muted-foreground"}`}
                          aria-label="Filter by lane"
                          data-testid="dispatch-lanes-button-mobile"
                        >
                          <LayoutGrid className="h-6 w-6" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => selectLane("all")} data-testid="mobile-lane-all">
                          All lanes
                        </DropdownMenuItem>
                        {dispatchLanes.map(lane => (
                          <DropdownMenuItem key={lane.id} onClick={() => selectLane(lane.id)} data-testid={`mobile-lane-${lane.id}`}>
                            <span className="w-2 h-2 rounded-full mr-2 flex-shrink-0" style={{ backgroundColor: lane.color }} />
                            {lane.name}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </>
              )}

              {/* Search toggle (dispatch page) — Mobile. Other pages refresh
                  via the global pull-to-refresh gesture, no header button. */}
              {isDispatchPage && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    if (dispatchSearchOpen) setDispatchSearchOpen(false);
                    else setDispatchSearchOpen(true);
                  }}
                  aria-label={dispatchSearchOpen ? "Close search" : "Search jobs"}
                  data-testid="mobile-search-toggle"
                  className={`text-muted-foreground ${MOBILE_HEADER_ICON}`}
                >
                  {dispatchSearchOpen ? <X className="h-6 w-6" /> : <Search className="h-6 w-6" />}
                </Button>
              )}
              
              {/* Logout Button - Crew Only */}
              {isCrew && (
                <Button 
                  variant="ghost" 
                  size="sm"
                  onClick={logout}
                  data-testid="button-crew-logout-mobile"
                  className="flex items-center gap-1"
                >
                  <LogOut className="h-8 w-8" />
                  Logout
                </Button>
              )}
              
              {/* Account Dropdown - Admin Only */}
              {isAdmin && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className={MOBILE_HEADER_ICON} aria-label="Account menu" data-testid="button-account-dropdown-mobile">
                      <User className="h-6 w-6" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuLabel className="font-normal" data-testid="account-identity-mobile">
                      <div className="font-medium truncate">{[currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(" ")}</div>
                      <div className="text-sm text-muted-foreground truncate">{businessName || currentUser?.email}</div>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/history" className="flex items-center w-full" data-testid="menu-history-mobile">
                        <HistoryIcon className="w-8 h-8 mr-3 text-muted-foreground" />
                        <div>
                          <div className="font-medium">History</div>
                          <div className="text-sm text-muted-foreground">Find any past job</div>
                        </div>
                      </Link>
                    </DropdownMenuItem>
                    
                    <DropdownMenuItem asChild>
                      <Link href="/clients" className="flex items-center w-full" data-testid="menu-clients-mobile">
                        <Users className="w-8 h-8 mr-3 text-muted-foreground" />
                        <div>
                          <div className="font-medium">Clients</div>
                          <div className="text-sm text-muted-foreground">Import & manage your customer list</div>
                        </div>
                      </Link>
                    </DropdownMenuItem>
                    
                    <DropdownMenuItem asChild>
                      <Link href="/materials-services" className="flex items-center w-full" data-testid="menu-materials-services-mobile">
                        <Package className="w-8 h-8 mr-3 text-muted-foreground" />
                        <div>
                          <div className="font-medium">Materials & Services</div>
                          <div className="text-sm text-muted-foreground">Import & manage items you sell</div>
                        </div>
                      </Link>
                    </DropdownMenuItem>
                    
                    <DropdownMenuItem asChild>
                      <Link href="/settings" className="flex items-center w-full" data-testid="menu-settings-mobile">
                        <Settings2 className="w-8 h-8 mr-3 text-muted-foreground" />
                        <div>
                          <div className="font-medium">Settings</div>
                          <div className="text-sm text-muted-foreground">Add staff & manage your account</div>
                        </div>
                      </Link>
                    </DropdownMenuItem>
                    
                    <DropdownMenuItem asChild>
                      <Link href="/developer" className="flex items-center w-full" data-testid="menu-developer-mobile">
                        <Code className="w-8 h-8 mr-3 text-muted-foreground" />
                        <div>
                          <div className="font-medium">Developer</div>
                          <div className="text-sm text-muted-foreground">API access and integrations</div>
                        </div>
                      </Link>
                    </DropdownMenuItem>
                    
                    <DropdownMenuItem onClick={logout} className="flex items-center" data-testid="menu-logout-mobile">
                      <LogOut className="w-8 h-8 mr-3 text-red-600" />
                      <div>
                        <div className="font-medium">Logout</div>
                        <div className="text-sm text-muted-foreground">Sign out of your account</div>
                      </div>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </header>
          
          {/* Desktop header - full menu */}
          <header className="hidden md:flex items-center justify-between px-4 py-2 inflow-chrome shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <LogoSidebarTrigger size={36} />
              {businessName && (
                <span className="min-w-0 truncate text-[15px] font-semibold tracking-tight" data-testid="header-business-name">
                  {businessName}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {/* In-browser dialer (desktop web only; part of the call-recording add-on) */}
              <PlanGate requires="addon:call_recording">
                <WebCallButton />
              </PlanGate>

              {/* Report a problem — every member, every screen */}
              <BugReportButton />

              {/* Notifications Bell */}
              <NotificationBell />
              
              {/* Dispatch action buttons (desktop) or Refresh — same slot */}
              {isDispatchPage ? (
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      const input = document.querySelector<HTMLInputElement>('[data-testid="desktop-job-search-input"]');
                      if (input) { input.focus(); input.select(); }
                      setDispatchSearchOpen(!dispatchSearchOpen);
                    }}
                    aria-label={dispatchSearchOpen ? "Close search" : "Search jobs"}
                    data-testid="desktop-search-toggle"
                    className="text-foreground"
                  >
                    <Search className="h-5 w-5" />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className={`gap-1.5 ${filtersActive ? "bg-accent text-accent-foreground" : "text-foreground"}`}
                        data-testid="desktop-filter-dropdown-trigger"
                      >
                        <Filter className="h-4 w-4" />
                        {filterButtonLabel}
                        <ChevronDown className="h-3 w-3" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-64">
                      <DropdownMenuCheckboxItem
                        checked={dispatchFilters.length === 0}
                        onSelect={(e) => e.preventDefault()}
                        onCheckedChange={clearStatus}
                        data-testid="desktop-filter-all"
                      >
                        All
                      </DropdownMenuCheckboxItem>
                      {DISPATCH_STATUS_FILTERS.map(tab => (
                        <DropdownMenuCheckboxItem
                          key={tab.value}
                          checked={dispatchFilters.includes(tab.value)}
                          onSelect={(e) => e.preventDefault()}
                          onCheckedChange={() => toggleStatus(tab.value)}
                          data-testid={`desktop-filter-tab-${tab.value}`}
                        >
                          {tab.label}
                        </DropdownMenuCheckboxItem>
                      ))}
                      <DropdownMenuSeparator />
                      <DropdownMenuCheckboxItem
                        checked={councilOnly}
                        onSelect={(e) => e.preventDefault()}
                        onCheckedChange={(checked) => setCouncilOnly(checked === true)}
                        data-testid="desktop-filter-council"
                        className="whitespace-nowrap"
                      >
                        Gisborne District Council
                      </DropdownMenuCheckboxItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  {/* Dedicated Lanes filter button */}
                  {dispatchLanes.length > 0 && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          data-testid="dispatch-lanes-button-desktop"
                          className={`gap-1.5 ${dispatchLane !== "all" ? "bg-accent text-accent-foreground" : "text-foreground"}`}
                        >
                          <LayoutGrid className="h-4 w-4" />
                          {dispatchLane !== "all" ? (dispatchLanes.find(l => l.id === dispatchLane)?.name ?? "Lanes") : "Lanes"}
                          <ChevronDown className="h-3 w-3" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => selectLane("all")} data-testid="desktop-lane-all">
                          All lanes
                        </DropdownMenuItem>
                        {dispatchLanes.map(lane => (
                          <DropdownMenuItem key={lane.id} onClick={() => selectLane(lane.id)} data-testid={`desktop-lane-${lane.id}`}>
                            <span className="w-2 h-2 rounded-full mr-2 flex-shrink-0" style={{ backgroundColor: lane.color }} />
                            {lane.name}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => window.dispatchEvent(new CustomEvent("dispatch-paste"))}
                    data-testid="paste-message-button-desktop"
                    className="text-foreground gap-1.5"
                  >
                    <MessageSquare className="h-4 w-4" />
                    Paste
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        data-testid="create-new-button-desktop"
                        className="text-foreground gap-1.5"
                      >
                        <Plus className="h-4 w-4" />
                        New
                        <ChevronDown className="h-3 w-3" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() => window.dispatchEvent(new CustomEvent("dispatch-new-lead"))}
                        data-testid="create-lead-button-desktop"
                      >
                        Lead
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => window.dispatchEvent(new CustomEvent("dispatch-new-quote"))}
                        data-testid="create-quote-button-desktop"
                      >
                        Quote
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => window.dispatchEvent(new CustomEvent("dispatch-new-mulch"))}
                        data-testid="create-mulch-button-desktop"
                      >
                        Mulch
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => window.dispatchEvent(new CustomEvent("dispatch-new-job"))}
                        data-testid="create-wo-button-desktop"
                      >
                        Work Order
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => window.dispatchEvent(new CustomEvent("dispatch-new-invoice"))}
                        data-testid="create-invoice-button-desktop"
                      >
                        Invoice
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button 
                      variant="ghost" 
                      size="icon"
                      onClick={handleRefresh}
                      disabled={isRefreshing}
                      aria-label="Refresh all data"
                      data-testid="button-desktop-refresh"
                    >
                      <RefreshCw className={`h-5 w-5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Refresh all data</p>
                  </TooltipContent>
                </Tooltip>
              )}
              
              {/* Logout Button - Crew Only */}
              {isCrew && (
                <Button 
                  variant="ghost" 
                  size="sm"
                  onClick={logout}
                  data-testid="button-crew-logout"
                  className="flex items-center gap-1"
                >
                  <LogOut className="h-8 w-8" />
                  Logout
                </Button>
              )}
              
              {/* Account Dropdown - Admin Only */}
              {isAdmin && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="flex items-center gap-1" data-testid="button-account-dropdown">
                    Account
                    <ChevronDown className="h-16 w-16" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                  <DropdownMenuLabel className="font-normal" data-testid="account-identity">
                    <div className="font-medium truncate">{[currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(" ")}</div>
                    <div className="text-sm text-muted-foreground truncate">{businessName || currentUser?.email}</div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/history" className="flex items-center w-full" data-testid="menu-history">
                      <HistoryIcon className="w-8 h-8 mr-3 text-muted-foreground" />
                      <div>
                        <div className="font-medium">History</div>
                        <div className="text-sm text-muted-foreground">Find any past job, saved forever</div>
                      </div>
                    </Link>
                  </DropdownMenuItem>
                  
                  <DropdownMenuItem asChild>
                    <Link href="/clients" className="flex items-center w-full" data-testid="menu-clients">
                      <Users className="w-8 h-8 mr-3 text-muted-foreground" />
                      <div>
                        <div className="font-medium">Clients</div>
                        <div className="text-sm text-muted-foreground">Import & manage your customer list</div>
                      </div>
                    </Link>
                  </DropdownMenuItem>
                  
                  <DropdownMenuItem asChild>
                    <Link href="/materials-services" className="flex items-center w-full" data-testid="menu-materials-services">
                      <Package className="w-8 h-8 mr-3 text-muted-foreground" />
                      <div>
                        <div className="font-medium">Materials & Services</div>
                        <div className="text-sm text-muted-foreground">Import & manage items you sell</div>
                      </div>
                    </Link>
                  </DropdownMenuItem>
                  
                  <DropdownMenuItem asChild>
                    <Link href="/settings" className="flex items-center w-full" data-testid="menu-settings">
                      <Settings2 className="w-8 h-8 mr-3 text-muted-foreground" />
                      <div>
                        <div className="font-medium">Settings</div>
                        <div className="text-sm text-muted-foreground">Add staff & manage your account</div>
                      </div>
                    </Link>
                  </DropdownMenuItem>
                  
                  <DropdownMenuItem asChild>
                    <Link href="/developer" className="flex items-center w-full" data-testid="menu-developer">
                      <Code className="w-8 h-8 mr-3 text-muted-foreground" />
                      <div>
                        <div className="font-medium">Developer</div>
                        <div className="text-sm text-muted-foreground">API access and integrations</div>
                      </div>
                    </Link>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              )}
              
              {/* Global New Job Button — hidden on dispatch */}
              {!isDispatchPage && (
              <Button 
                size="sm" 
                onClick={() => {
                  setLocation('/dispatch?newJob=true');
                }}
                data-testid="global-new-job-btn"
                className="bg-brand-lime text-brand-lime-foreground border-brand-lime-border"
              >
                <Plus className="h-8 w-8 mr-1" />
                New Job
              </Button>
              )}
            </div>
          </header>
          <main className={`flex-1 w-full max-w-full min-w-0 min-h-0 relative overflow-hidden ${isFullBleedPage ? "" : "md:inflow-chrome"}`} style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
            {/* Global pull-to-refresh: swipe down from the top of any page to
                refetch. Dispatch and Daily Crews scroll inside the board, so
                the global gesture stands down there. Touch-only — desktop unaffected. */}
            <PullToRefresh onRefresh={handleRefresh} enabled={!isFullBleedPage} contentClassName="flex flex-col">
              <BillingBanner />
              <div className="h-full flex flex-col md:pb-0">
                <GettingStarted />
                {/* Closest Suspense boundary to sidebar pages — keeps the sidebar
                    + header mounted while the next page's chunk loads, showing the
                    spinner only in the content area instead of full-screen. */}
                <Suspense fallback={<PageSpinner />}>
                  {typeof children === 'function' ? children(activeTab, setActiveTab) : children}
                </Suspense>
              </div>
            </PullToRefresh>
          </main>
        </div>
        
      </div>
  );
}

// ---------------------------------------------------------------------------
// Idle prefetch of the hottest page chunks. Every page is a lazy chunk fetched
// on first navigation — from the Singapore origin, so a first visit to any page
// pays a network round trip. Once a logged-in layout has mounted and the
// browser is idle, quietly warm the chunks users bounce between most. The
// import() specifiers match the lazy() declarations above, so the module cache
// dedupes: a prefetched page renders instantly on navigation, and pages the
// user already visited cost nothing to "prefetch" again. Runs once per session
// (module flag), staggered one chunk per idle callback so it never competes
// with real work — mid-range Android parse time is why pages were split in the
// first place, and this must not reintroduce a startup parse storm.
// ---------------------------------------------------------------------------
const HOT_PAGE_CHUNKS: Array<() => Promise<unknown>> = [
  () => import("@/pages/TodayDashboard"),
  () => import("@/pages/Dispatch"),
  () => import("@/pages/Crews"),
  () => import("@/pages/JobDashboard"),
  () => import("@/pages/Opportunities"),
  () => import("@/pages/Calendar"),
  () => import("@/pages/Tasks"),
  () => import("@/pages/Invoices"),
  () => import("@/pages/Clients"),
  () => import("@/pages/StaffSchedule"),
  () => import("@/pages/Settings"),
  () => import("@/pages/Videos"),
  () => import("@/pages/Library"),
  () => import("@/pages/MetricsDashboard"),
  () => import("@/pages/Calls"),
];
let hotChunksPrefetched = false;
function prefetchHotPageChunks() {
  if (hotChunksPrefetched) return;
  hotChunksPrefetched = true;
  const idle: (cb: () => void) => void =
    typeof window.requestIdleCallback === "function"
      ? (cb) => window.requestIdleCallback(cb, { timeout: 10_000 })
      : (cb) => window.setTimeout(cb, 1_500);
  const queue = [...HOT_PAGE_CHUNKS];
  const next = () => {
    const load = queue.shift();
    if (!load) return;
    load().catch(() => {}).finally(() => idle(next));
  };
  idle(next);
}

// Sidebar layout wrapper for dashboard pages
function SidebarLayout({ children }: { children: React.ReactNode | ((activeTab: string, onTabChange: (tab: string) => void) => React.ReactNode) }) {
  const isMobile = useIsMobile();

  // Warm the hot page chunks once the logged-in shell is up and idle.
  useEffect(() => {
    prefetchHotPageChunks();
  }, []);
  
  const style = {
    "--sidebar-width": "16rem",
    "--sidebar-width-icon": "3rem",
  };

  return (
    <SidebarProvider style={style as React.CSSProperties} defaultOpen={!isMobile}>
      <SidebarContent>
        {children}
      </SidebarContent>
    </SidebarProvider>
  );
}

function Router() {
  const [location, setLocation] = useLocation();
  const { isAuthenticated, isLoading } = useAuth();

  // Handle push notification clicks from service worker
  // When the app is already open and a push notification is tapped,
  // the service worker posts NOTIFICATION_CLICKED — we listen and navigate
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const handleSWMessage = (event: MessageEvent) => {
      if (event.data?.type === 'NOTIFICATION_CLICKED') {
        const url: string | undefined = event.data?.url;
        console.log('🔔 SW NOTIFICATION_CLICKED received:', { url });
        if (url) {
          persistNotificationNav(url);
          setLocation(url);
          // If navigating to dispatch with a job, fire the event so DispatchBoard opens that job card
          if (url.startsWith('/dispatch')) {
            const fire = () => window.dispatchEvent(
              new CustomEvent('notification-navigation', { detail: { url } }),
            );
            fire();
            setTimeout(fire, 150);
          }
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSWMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSWMessage);
  }, [setLocation]);

  // Handle push notification taps from the iOS Capacitor native shell.
  //
  // Two arrival paths, because the right one depends on whether the app was
  // already running when the notification was tapped:
  //   • Warm tap: AppDelegate+Firebase.swift dispatches a `nativeNotificationTap`
  //     CustomEvent that the live listener below catches → instant SPA routing.
  //   • Cold tap (app was killed): the native event fires during boot, before
  //     this listener — even before index.html — exists, so it can't be caught
  //     live. The native layer instead persists the target to localStorage
  //     (`pendingNotificationNav`) and to window.__pendingNotificationPath; the
  //     mount-consumer below replays it once React is ready. Without this, every
  //     cold tap fell through to the default `/` → `/dispatch` redirect and
  //     landed on the dashboard instead of the job/conversation.
  const navigateFromNotification = useCallback((url: string) => {
    persistNotificationNav(url);
    setLocation(url);
    // Dispatch-board dests are acked by DispatchBoard once the job card
    // actually opens. Acking here used to stop the native retry loop before
    // the lazy board mounted.
    if (!url.startsWith('/dispatch')) {
      ackNativeNotificationTap();
      return;
    }
    const fire = () => window.dispatchEvent(
      new CustomEvent('notification-navigation', { detail: { url } }),
    );
    fire();
    const delays = [150, 400, 1000, 2000, 4000];
    const timers = delays.map((ms) => window.setTimeout(fire, ms));
    const onHandled = () => {
      timers.forEach((id) => window.clearTimeout(id));
      window.removeEventListener('notification-navigation-handled', onHandled);
    };
    window.addEventListener('notification-navigation-handled', onHandled);
    window.setTimeout(onHandled, 5000);
  }, [setLocation]);

  // Live listener — warm taps.
  useEffect(() => {
    const handler = (event: Event) => {
      const url = (event as CustomEvent<string>).detail;
      console.log('🔔 nativeNotificationTap received:', { url, currentPath: window.location.pathname + window.location.search });
      if (typeof url !== 'string' || !url) {
        console.warn('🔔 nativeNotificationTap: empty URL, skipping');
        return;
      }
      window.dispatchEvent(new Event('nativeNotificationTapAck'));
      // Keep pendingNotificationNav until DispatchBoard (or a non-dispatch
      // route) confirms — a frozen-resume reload after this event used to
      // find an empty store and land on the bare board.
      persistNotificationNav(url);
      navigateFromNotification(url);
    };
    window.addEventListener('nativeNotificationTap', handler);
    return () => window.removeEventListener('nativeNotificationTap', handler);
  }, [navigateFromNotification]);

  // Mount-consumer — cold taps. Runs once when the app boots and replays any
  // deep-link the native layer captured before React was ready. Peek, don't
  // consume: DispatchBoard clears after the job card opens so a reload in
  // between still has the path.
  useEffect(() => {
    const pending = peekNotificationNav();
    if (pending) {
      console.log('🔔 Consuming captured notification path:', pending);
      navigateFromNotification(pending);
    }
    // Run once on mount; navigateFromNotification is stable via useCallback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // After auth finishes (cold start was sitting on BootPlaceholder), replay
  // any still-pending notification path so we don't lose it to the `/` →
  // `/dispatch` redirect.
  useEffect(() => {
    if (isLoading || !isAuthenticated) return;
    const pending = peekNotificationNav();
    if (pending) navigateFromNotification(pending);
  }, [isLoading, isAuthenticated, navigateFromNotification]);

  // Detect Capacitor (iOS Inflow app) once — used to keep marketing/customer pages
  // out of the native app shell. The iOS WebView loads the same URL as the website,
  // but the staff app shouldn't expose Treemarkables marketing content (tree services,
  // mulch ordering, blog, etc.) inside an Inflow-branded shell.
  const isNative = typeof (window as any).Capacitor !== 'undefined' && (window as any).Capacitor.isNativePlatform?.();

  // On native Capacitor app, skip public website and go straight to login
  // Authenticated users hitting '/' go straight to the dispatch board (handles PWA launches,
  // back-button presses, iframe restarts, and any other navigation that lands on the root URL)
  if (location === '/') {
    // While we're still checking auth, show a neutral background rather than flashing the public
    // Home page — this prevents the visible "Home ↔ Dispatch" flicker on every server restart.
    // No spinner: just the background, so there's no loading ring on startup.
    if (isLoading) {
      return <MarketingAwareBoot />;
    }
    if (isAuthenticated) {
      const pending = peekNotificationNav();
      if (pending) {
        return <Redirect to={pending} />;
      }
      return <Redirect to="/dispatch" />;
    }
    if (isNative) {
      return <Redirect to="/login" />;
    }
    return <PublicHome />;
  }

  // Native-app guard: if the iOS Capacitor user somehow lands on a marketing/public route
  // (deep link, stale URL, accidental nav), bounce them back into the staff app shell.
  // Customer-facing transactional routes (/quote/:id, /invoice/:id, /proposal/:id, /review/:token,
  // /customer-portal) are intentionally NOT blocked — staff may legitimately want to preview
  // what a customer sees, and these are token-authenticated rather than public marketing pages.
  if (isNative) {
    const MARKETING_ROUTE_PREFIXES = [
      '/home',
      '/tree-removal',
      '/tree-pruning',
      '/stump-grinding',
      '/hedge-trimming',
      '/tree-removal-quote',
      '/tree-pruning-quote',
      '/stump-grinding-quote',
      '/hedge-trimming-quote',
      '/emergency-tree-removal',
      '/wairoa',
      '/east-coast',
      '/mulch',
      '/blog',
      '/summer-offer',
      '/contact',
      '/privacy-policy',
    ];
    const isMarketingRoute = MARKETING_ROUTE_PREFIXES.some(
      prefix => location === prefix || location.startsWith(prefix + '/')
    );
    if (isMarketingRoute) {
      return <Redirect to={isAuthenticated ? '/dispatch' : '/login'} />;
    }
  }

  return (
    <Switch>
      <Route path="/login" component={PublicLogin}/>
      {CrewBoardDemo ? (
        <Route path="/crew-board-demo">
          <CrewBoardDemo />
        </Route>
      ) : null}
      <Route path="/signup" component={PublicSignup}/>
      <Route path="/home" component={PublicHome}/>
      <Route path="/tree-removal" component={PublicTreeRemoval}/>
      <Route path="/tree-pruning" component={PublicTreePruning}/>
      <Route path="/stump-grinding" component={PublicStumpGrinding}/>
      <Route path="/hedge-trimming" component={PublicHedgeTrimming}/>
      <Route path="/tree-removal-quote" component={PublicTreeRemovalQuote}/>
      <Route path="/tree-pruning-quote" component={PublicTreePruningQuote}/>
      <Route path="/stump-grinding-quote" component={PublicStumpGrindingQuote}/>
      <Route path="/hedge-trimming-quote" component={PublicHedgeTrimmingQuote}/>
      <Route path="/emergency-tree-removal" component={PublicEmergencyTreeRemoval}/>
      <Route path="/wairoa" component={PublicWairoa}/>
      <Route path="/east-coast" component={PublicEastCoast}/>
      <Route path="/mulch" component={PublicMulch}/>
      <Route path="/mulch/thanks" component={PublicMulchThanks}/>
      <Route path="/blog" component={PublicBlog}/>
      <Route path="/blog/:slug" component={PublicBlogPost}/>
      <Route path="/summer-offer">
        {() => <Redirect to="/contact" />}
      </Route>
      <Route path="/contact" component={PublicContact}/>
      <Route path="/privacy-policy" component={PublicPrivacyPolicy}/>
      
      {/* Redirect /dashboard to /dispatch for convenience (default landing page) */}
      <Route path="/dashboard">
        {() => <Redirect to="/dispatch" />}
      </Route>
      
      {/* JobCardMobile preview — Phase A scaffold. Throwaway route for QA. */}
      <Route path="/job-card-preview/:jobId">
        <ProtectedRoute>
          <JobCardPreview />
        </ProtectedRoute>
      </Route>
      <Route path="/job-card-preview">
        <ProtectedRoute>
          <JobCardPreview />
        </ProtectedRoute>
      </Route>

      {/* Today — morning summary, extra instructions, crew grouped jobs */}
      <Route path="/today">
        <ProtectedRoute>
          <SidebarLayout>
            <TodayDashboard />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>

      {/* Job Dashboard - All Jobs list page */}
      <Route path="/job-dashboard">
        <ProtectedRoute>
          <SidebarLayout activeTab="jobs">
            <JobDashboard activeTab="jobs" />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/metrics">
        <ProtectedRoute>
          <SidebarLayout>
            <UpgradeGate requires="plan:crew" feature="The Metrics Dashboard">
              <MetricsDashboard />
            </UpgradeGate>
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/council-turnaround">
        <ProtectedRoute>
          <SidebarLayout>
            <CouncilTurnaround />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/tasks">
        <ProtectedRoute>
          <SidebarLayout>
            <Tasks />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/videos">
        <ProtectedRoute>
          <SidebarLayout>
            <Videos />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/library">
        <ProtectedRoute>
          <SidebarLayout>
            <Library />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/marketing-library">
        <ProtectedRoute>
          <SidebarLayout>
            <MarketingLibrary />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/help">
        <ProtectedRoute>
          <SidebarLayout>
            <Help />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/admin/help">
        <ProtectedRoute>
          <SidebarLayout>
            <HelpAdmin />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/admin/bug-reports">
        <ProtectedRoute>
          <SidebarLayout>
            <BugReportsAdmin />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/profitability-calculator">
        <ProtectedRoute>
          <SidebarLayout>
            <UpgradeGate requires="plan:crew" feature="The Profitability Calculator">
              <ProfitabilityCalculator />
            </UpgradeGate>
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/customer-portal" component={PublicCustomerPortal}/>
      <Route path="/proposal/:proposalId/accept" component={PublicProposalAccept}/>
      <Route path="/proposal/:proposalId" component={PublicProposalViewer}/>
      <Route path="/quote/:quoteId" component={PublicQuoteViewer}/>
      <Route path="/invoice/:invoiceId/view" component={PublicInvoiceView}/>
      <Route path="/invoice/:invoiceId" component={PublicInvoiceViewer}/>
      <Route path="/payment-complete" component={PublicPaymentComplete}/>
      <Route path="/review/:token" component={PublicReviewPage}/>
      <Route path="/timeline/:token" component={PublicTimelinePage}/>
      <Route path="/watch/:videoId" component={PublicWatchVideo}/>
      
      {/* Dashboard pages with sidebar - Admin only */}
      <Route path="/opportunities">
        <ProtectedRoute>
          <SidebarLayout>
            <Opportunities />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/follow-up-queue">
        <ProtectedRoute>
          <SidebarLayout>
            <FollowUpQueue />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/quote-follow-ups">
        <ProtectedRoute>
          <SidebarLayout>
            <QuoteFollowUps />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/reputation">
        <ProtectedRoute>
          <SidebarLayout>
            <Reputation />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/reviews">
        <ProtectedRoute>
          <SidebarLayout>
            <Reviews />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/marketing">
        <ProtectedRoute>
          <SidebarLayout>
            <MarketingPlanner />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/inbox">
        <ProtectedRoute>
          <SidebarLayout>
            <Inbox />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/integrations">
        <ProtectedRoute>
          <SidebarLayout>
            <UpgradeGate requires="plan:crew" feature="Integrations">
              <Integrations />
            </UpgradeGate>
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/reconciliation">
        <ProtectedRoute>
          <SidebarLayout>
            <Reconciliation />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/communications">
        <ProtectedRoute>
          <SidebarLayout>
            <CommunicationsManagement />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/supplier-invoices">
        <ProtectedRoute>
          <SidebarLayout>
            <SupplierInvoices />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/calls">
        <ProtectedRoute>
          <SidebarLayout>
            <UpgradeGate requires="addon:call_recording" feature="Call recording">
              <Calls />
            </UpgradeGate>
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/conversation/:id">
        <ProtectedRoute>
          <SidebarLayout>
            <ConversationDetail />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/unlinked-calls">
        <ProtectedRoute>
          <SidebarLayout>
            <UpgradeGate requires="addon:call_recording" feature="Call recording">
              <UnlinkedCalls />
            </UpgradeGate>
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/invoices">
        <ProtectedRoute>
          <SidebarLayout>
            <Invoices />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/templates">
        <ProtectedRoute>
          <SidebarLayout>
            <TemplateManagement />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/equipment">
        <ProtectedRoute>
          <SidebarLayout>
            <Equipment />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/dispatch">
        {() =>
          dispatchWantsCrewsPage() ? (
            <Redirect to="/crews" />
          ) : (
            <AuthenticatedRoute>
              <SidebarLayout>
                <Dispatch />
              </SidebarLayout>
            </AuthenticatedRoute>
          )
        }
      </Route>
      <Route path="/crews">
        <AuthenticatedRoute>
          <SidebarLayout>
            <Crews />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/vehicle-inspection">
        <AuthenticatedRoute>
          <SidebarLayout>
            <VehicleInspection />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/vehicle-inspection-history">
        <AuthenticatedRoute>
          <SidebarLayout>
            <VehicleInspectionHistory />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/apply-signature">
        <AuthenticatedRoute>
          <SidebarLayout>
            <SignatureCapture />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/jha-assessment">
        <AuthenticatedRoute>
          <SidebarLayout>
            <JHAAssessment />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/safety/jha/new">
        <AuthenticatedRoute>
          <SidebarLayout>
            <JHAAssessment />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/jha-history">
        <AuthenticatedRoute>
          <SidebarLayout>
            <JHAHistory />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/near-miss-report">
        <AuthenticatedRoute>
          <SidebarLayout>
            <NearMissReport />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/near-miss-report/:id">
        <AuthenticatedRoute>
          <SidebarLayout>
            <NearMissReport />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/near-miss-history">
        <AuthenticatedRoute>
          <SidebarLayout>
            <NearMissHistory />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/safety">
        <AuthenticatedRoute>
          <SidebarLayout>
            <UpgradeGate requires="plan:crew" feature="The safety suite">
              <SafetyHub />
            </UpgradeGate>
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/safety/toolbox-talks">
        <AuthenticatedRoute>
          <SidebarLayout>
            <ToolboxTalks />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/safety/prestart-checklists">
        <AuthenticatedRoute>
          <SidebarLayout>
            <PrestartChecklists />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/safety/equipment-register">
        <AuthenticatedRoute>
          <SidebarLayout>
            <EquipmentInspectionRegister />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/safety/competency-register">
        <AuthenticatedRoute>
          <SidebarLayout>
            <CompetencyRegister />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/safety/swms">
        <AuthenticatedRoute>
          <SidebarLayout>
            <SWMSBuilder />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/safety/notifiable-events">
        <AuthenticatedRoute>
          <SidebarLayout>
            <NotifiableEvents />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/dispatch-board">
        {() => <Redirect to="/dispatch" />}
      </Route>
      {/* There is no standalone job page — a job opens as a card on the dispatch
          board via ?job=. Alias /jobs/:id so links and notification deep-links
          built that way (in-app links, older bell rows) land on the job instead
          of the 404 page; any extra params (e.g. ?tab=) are carried across. */}
      <Route path="/jobs/:id">
        {(params) => (
          <Redirect
            to={`/dispatch?job=${encodeURIComponent(params.id)}${
              window.location.search ? "&" + window.location.search.slice(1) : ""
            }`}
          />
        )}
      </Route>
      <Route path="/calendar">
        <ProtectedRoute>
          <SidebarLayout>
            <Calendar />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/staff-schedule">
        <AuthenticatedRoute>
          <SidebarLayout>
            <StaffSchedule />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/workflows">
        <ProtectedRoute>
          <SidebarLayout>
            <UpgradeGate requires="plan:business" feature="Workflow automation">
              <WorkflowAutomation />
            </UpgradeGate>
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      
      {/* Mulch Drops - accessible to all logged-in users */}
      <Route path="/mulch-drops">
        <AuthenticatedRoute>
          <SidebarLayout>
            <MulchDrops />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>

      <Route path="/history">
        <ProtectedRoute>
          <SidebarLayout>
            <History />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/clients">
        <ProtectedRoute>
          <SidebarLayout>
            <Clients />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      {/* Hazard trees — crew-accessible. Sidebar link is gated by HAZARD_TREE_PINS. */}
      <Route path="/hazard-pins">
        <AuthenticatedRoute>
          <SidebarLayout>
            <HazardPins />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/materials-services">
        <ProtectedRoute>
          <SidebarLayout>
            <MaterialsServices />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/settings">
        <ProtectedRoute>
          <SidebarLayout>
            <Settings />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      
      {/* Settings sub-pages - placeholders */}
      <Route path="/settings/staff">
        <StaffManagement />
      </Route>
      <Route path="/settings/permissions">
        <ProtectedRoute>
          <SidebarLayout>
            <PermissionsManagement />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>
      <Route path="/settings/categories">
        <SidebarLayout>
          <SettingsPlaceholder 
            title="Job Categories"
            description="Organize work types and service categories"
          />
        </SidebarLayout>
      </Route>
      <Route path="/settings/company">
        <SidebarLayout>
          <SettingsCompany />
        </SidebarLayout>
      </Route>
      <Route path="/settings/billing">
        <SidebarLayout>
          <SettingsBilling />
        </SidebarLayout>
      </Route>
      <Route path="/settings/payouts/:id">
        <SidebarLayout>
          <StripePayouts />
        </SidebarLayout>
      </Route>
      <Route path="/settings/payouts">
        <SidebarLayout>
          <StripePayouts />
        </SidebarLayout>
      </Route>
      <Route path="/settings/account">
        <SidebarLayout>
          <SettingsAccount />
        </SidebarLayout>
      </Route>
      <Route path="/settings/channels">
        <SidebarLayout>
          <SettingsChannels />
        </SidebarLayout>
      </Route>
      <Route path="/settings/suppliers">
        <SidebarLayout>
          <SettingsSuppliers />
        </SidebarLayout>
      </Route>
      <Route path="/settings/setup">
        <SidebarLayout>
          <SettingsSetup />
        </SidebarLayout>
      </Route>
      <Route path="/settings/import">
        <SidebarLayout>
          <SettingsImport />
        </SidebarLayout>
      </Route>
      <Route path="/admin/subscribers">
        <SidebarLayout>
          <AdminSubscribers />
        </SidebarLayout>
      </Route>
      <Route path="/settings/security">
        <SidebarLayout>
          <SettingsSecurity />
        </SidebarLayout>
      </Route>
      <Route path="/settings/forms">
        <SidebarLayout>
          <div className="flex flex-col h-full">
            <div className="p-4 md:p-6 pb-0">
              <Button
                variant="ghost"
                size="sm"
                asChild
                className="self-start"
                data-testid="button-back-to-settings"
              >
                <Link href="/settings" className="flex items-center gap-2">
                  <ArrowLeft className="w-4 h-4" />
                  Back to Settings
                </Link>
              </Button>
            </div>
            <JobTemplateManagement />
          </div>
        </SidebarLayout>
      </Route>
      <Route path="/settings/preferences">
        <SidebarLayout>
          <SettingsPreferences />
        </SidebarLayout>
      </Route>
      <Route path="/settings/notifications">
        <SidebarLayout>
          <div className="p-6 space-y-6">
            <Button
              variant="ghost"
              size="sm"
              asChild
              className="self-start"
              data-testid="button-back-to-settings"
            >
              <Link href="/settings" className="flex items-center gap-2">
                <ArrowLeft className="w-4 h-4" />
                Back to Settings
              </Link>
            </Button>
            <div>
              <h1 className="text-3xl font-bold">Notification Preferences</h1>
              <p className="text-muted-foreground mt-2">Control which events trigger notifications and how you receive them</p>
            </div>
            <NotificationPreferences />
          </div>
        </SidebarLayout>
      </Route>
      <Route path="/settings/quote-followup">
        <SidebarLayout>
          <SettingsQuoteFollowup />
        </SidebarLayout>
      </Route>
      <Route path="/settings/customer-chase">
        <SidebarLayout>
          <SettingsCustomerChase />
        </SidebarLayout>
      </Route>
      <Route path="/settings/inquiry-auto-reply">
        <SidebarLayout>
          <SettingsInquiryAutoReply />
        </SidebarLayout>
      </Route>
      <Route path="/settings/unanswered-alerts">
        <SidebarLayout>
          <SettingsUnansweredAlerts />
        </SidebarLayout>
      </Route>
      <Route path="/settings/voice-agent">
        <SidebarLayout>
          <SettingsVoiceAgent />
        </SidebarLayout>
      </Route>
      <Route path="/settings/ai-knowledge">
        <SidebarLayout>
          <SettingsAiKnowledge />
        </SidebarLayout>
      </Route>
      <Route path="/settings/booking-reminders">
        <SidebarLayout>
          <BookingReminderSettings />
        </SidebarLayout>
      </Route>
      <Route path="/settings/lanes">
        <SidebarLayout>
          <LaneSettings />
        </SidebarLayout>
      </Route>
      <Route path="/settings/templates">
        <SidebarLayout>
          <CommunicationTemplates />
        </SidebarLayout>
      </Route>
      <Route path="/settings/sms-templates">
        <SidebarLayout>
          <SmsTemplates />
        </SidebarLayout>
      </Route>
      <Route path="/settings/vehicle-inspections">
        <SidebarLayout>
          <VehicleInspectionSettings />
        </SidebarLayout>
      </Route>
      <Route path="/settings/equipment-inductions">
        <SidebarLayout>
          <EquipmentInductionSettings />
        </SidebarLayout>
      </Route>
      <Route path="/staff-induction/:employeeId/:templateId">
        <AuthenticatedRoute>
          <SidebarLayout>
            <EquipmentInductionRunner />
          </SidebarLayout>
        </AuthenticatedRoute>
      </Route>
      <Route path="/settings/jha-templates">
        <SidebarLayout>
          <JHATemplates />
        </SidebarLayout>
      </Route>
      <Route path="/settings/jha-risk-controls">
        <SidebarLayout>
          <JHARiskControlTemplates />
        </SidebarLayout>
      </Route>

      <Route path="/settings/equipment-register">
        <ProtectedRoute>
          <SidebarLayout>
            <EquipmentRegister />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/settings/checklist-template">
        <SidebarLayout>
          <ChecklistTemplatePage />
        </SidebarLayout>
      </Route>

      <Route path="/settings/role-checklist-tasks">
        <SidebarLayout>
          <RoleChecklistSettings />
        </SidebarLayout>
      </Route>

      <Route path="/settings/quoting-process">
        <SidebarLayout>
          <QuotingProcessSettings />
        </SidebarLayout>
      </Route>

      <Route path="/settings/invoice-builder">
        <ProtectedRoute>
          <SidebarLayout>
            <DocumentBuilderPage documentKind="invoice" />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/settings/proposal-builder">
        <ProtectedRoute>
          <SidebarLayout>
            <DocumentBuilderPage documentKind="proposal" />
          </SidebarLayout>
        </ProtectedRoute>
      </Route>

      <Route path="/developer">
        <SidebarLayout>
          <Developer />
        </SidebarLayout>
      </Route>
      {/* Fallback to 404 */}
      <Route component={PublicNotFound} />
    </Switch>
  );
}


function App() {
  // Capture UTM / click IDs on first paint so later enquiry forms can attach them.
  useEffect(() => {
    try {
      initAttribution();
    } catch (error) {
      console.error("Failed to capture visit attribution:", error);
    }
  }, []);

  // Initialize Firebase on app startup for push notifications
  useEffect(() => {
    try {
      initializeFirebase();
      console.log('✅ Firebase initialized on app startup');
    } catch (error) {
      console.error('❌ Failed to initialize Firebase:', error);
    }
  }, []);

  // Hide #inflow-boot only after a real route has text and the CSS bundle has
  // applied. Marking booted from this component's first effect (#579) ran when
  // the sidebar shell committed — before the Dispatch chunk filled <main> —
  // so the inline shell disappeared and native recovery stopped while the
  // phone viewport was still the #1a1a1a body.
  useEffect(() => watchUntilRealPagePainted(), []);

  // Watchdog for Radix Dialog/Sheet leaving `body { pointer-events: none }`
  // stuck after rapid nested open/close cycles (notably in the job card).
  // When that happens every click on the page is dead — including the
  // sidebar menu button, which looks "jammed on" to staff. If body is locked
  // but no dialog is actually open, clear the lock so the UI self-heals.
  //
  // The lock is set/restored by Radix on the *dialog* element's lifecycle, but
  // it leaks onto `document.body`. So we must re-check on three triggers:
  //   1. body's own style attribute changing (Radix toggling the lock),
  //   2. any dialog opening/closing anywhere in the tree (subtree mutations) —
  //      this is the case the old version missed: a dialog that unmounts
  //      without touching body.style again left the stale lock forever,
  //   3. a low-frequency interval as a guaranteed backstop for any missed
  //      mutation.
  useEffect(() => {
    const clearIfStale = () => {
      if (document.body.style.pointerEvents !== 'none') return;
      const hasOpenDialog = document.querySelector(
        '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
      );
      if (!hasOpenDialog) {
        document.body.style.pointerEvents = '';
        console.warn('[pointer-events watchdog] cleared stale body lock (no open dialog)');
      }
    };
    // Coalesce bursts of mutations into a single check on the next frame.
    let scheduled = false;
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        clearIfStale();
      });
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['style', 'data-state'],
      subtree: true,
      childList: true,
    });
    const interval = window.setInterval(clearIfStale, 1000);
    return () => {
      observer.disconnect();
      window.clearInterval(interval);
    };
  }, []);

  return (
    <ErrorBoundary>
      {/* hook=useTransitionedLocation defers route swaps into a React
          transition, so navigating to a not-yet-loaded lazy page keeps the
          current page visible instead of flashing the Suspense fallback while
          the chunk downloads. Cold start still needs BootPlaceholder (above)
          because there is no prior page to keep on screen. */}
      <WouterRouter hook={useTransitionedLocation}>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AuthProvider>
            <BugReportProvider>
            <TwilioCallProvider>
            <WebCallProvider>
              <ScrollToTop />
              <MetaPixelRouteTracker />
              <Toaster />
              <InstallPrompt />
              {/* Outer Suspense — catches standalone (non-sidebar) routes like
                  Login, Home, marketing and the customer-facing viewers, plus
                  Router's own early <Home/> return. Sidebar pages resolve at the
                  inner boundary above before reaching here. */}
              <Suspense fallback={<MarketingAwareBoot />}>
                <Router />
              </Suspense>
            </WebCallProvider>
            </TwilioCallProvider>
            </BugReportProvider>
          </AuthProvider>
        </TooltipProvider>
      </QueryClientProvider>
      </WouterRouter>
    </ErrorBoundary>
  );
}

export default App;
