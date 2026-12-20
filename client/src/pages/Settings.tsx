import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Users,
  Bug,
  UserCog,
  UserCheck,
  Bell,
  Clock,
  Shield,
  KeyRound,
  Package,
  Tags,
  Building2,
  ListChecks,
  ClipboardList,
  FileText,
  Sliders,
  LayoutGrid,
  Mail,
  Reply,
  Send,
  MessageSquare,
  CalendarClock,
  ClipboardCheck,
  Truck,
  GraduationCap,
  AlertTriangle,
  ShieldAlert,
  Wrench,
  LayoutTemplate,
  PencilRuler,
  Plug,
  Banknote,
  PhoneMissed,
  Receipt,
  Wallet,
  FileStack,
  CreditCard,
  PhoneCall,
  BookOpen,
  Search,
  Rocket,
  Database,
  type LucideIcon
} from "lucide-react";
import { Link } from "wouter";
import { useRoleChecklistFeature } from "@/hooks/useRoleChecklistFeature";
import { useAuth } from "@/contexts/AuthContext";

type SettingOption = {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  path: string;
};

type SettingSection = {
  id: string;
  label: string;
  // One strong, saturated accent per section instead of a different colour per card.
  // `chip` is the solid icon tile (white glyph); `dot` is the section-header marker.
  chip: string;
  dot: string;
  options: SettingOption[];
};

const settingsSections: SettingSection[] = [
  {
    id: "business",
    label: "Business & account",
    chip: "bg-blue-50",
    dot: "bg-blue-600",
    options: [
      {
        id: "setup",
        title: "Finish Setup",
        description: "Complete your account setup — see what's left to do",
        icon: Rocket,
        path: "/settings/setup"
      },
      {
        id: "company",
        title: "Company Info",
        description: "Business details, contact information and branding",
        icon: Building2,
        path: "/settings/company"
      },
      {
        id: "billing",
        title: "Billing & Plan",
        description: "Your subscription, plan and payment method",
        icon: CreditCard,
        path: "/settings/billing"
      },
      {
        id: "account",
        title: "Account",
        description: "Your sign-in details and account deletion",
        icon: UserCog,
        path: "/settings/account"
      },
      {
        id: "security",
        title: "Security",
        description: "Authenticator app, signed-in devices and sign out everywhere",
        icon: KeyRound,
        path: "/settings/security"
      },
      {
        id: "notifications",
        title: "Notifications",
        description: "Email alerts, SMS settings and reminders",
        icon: Bell,
        path: "/settings/notifications"
      },
      {
        id: "preferences",
        title: "Preferences",
        description: "Time zones, currency, date formats and defaults",
        icon: Sliders,
        path: "/settings/preferences"
      },
      {
        id: "channels",
        title: "Inbound Channels",
        description: "Phone numbers and emails that route calls, texts and replies to you",
        icon: Plug,
        path: "/settings/channels"
      },
      {
        id: "suppliers",
        title: "Suppliers",
        description: "Per-supplier email addresses so invoices land in your queue already read and checked",
        icon: Receipt,
        path: "/settings/suppliers"
      },
      {
        id: "import",
        title: "Import & Migration",
        description: "Bring your customers and jobs across from ServiceM8 or CSV",
        icon: Database,
        path: "/settings/import"
      }
    ]
  },
  {
    id: "team",
    label: "Team & roles",
    chip: "bg-amber-50",
    dot: "bg-amber-600",
    options: [
      {
        id: "staff",
        title: "Staff",
        description: "Manage team members, roles and permissions",
        icon: Users,
        path: "/settings/staff"
      },
      {
        id: "permissions",
        title: "Roles & Permissions",
        description: "Define role tiers and customise what each staff member can do",
        icon: UserCheck,
        path: "/settings/permissions"
      }
    ]
  },
  {
    id: "jobs",
    label: "Jobs & workflow",
    chip: "bg-emerald-50",
    dot: "bg-emerald-600",
    options: [
      {
        id: "checklist-template",
        title: "Default Job Checklist",
        description: "Tasks that auto-load into every new job card",
        icon: ListChecks,
        path: "/settings/checklist-template"
      },
      {
        id: "role-checklist-tasks",
        title: "Role Checklist Tasks",
        description: "Customise tasks for Kaitiaki, Kaiwhangai, Kaitirotiro and Risk assessment",
        icon: ClipboardList,
        path: "/settings/role-checklist-tasks"
      },
      {
        id: "quoting-process",
        title: "On-site Quoting Process",
        description: "Steps shown on the Quoting tab of every lead and quote job",
        icon: ClipboardCheck,
        path: "/settings/quoting-process"
      },
      {
        id: "lanes",
        title: "Lanes",
        description: "Custom job buckets with automations — e.g. nudge after N days",
        icon: LayoutGrid,
        path: "/settings/lanes"
      },
      {
        id: "forms",
        title: "Job Templates",
        description: "Create and manage job templates and forms",
        icon: FileText,
        path: "/settings/forms"
      },
      {
        id: "materials",
        title: "Materials & Services",
        description: "Manage inventory, equipment and service items",
        icon: Package,
        path: "/materials-services"
      },
      {
        id: "categories",
        title: "Job Categories",
        description: "Organize work types and service categories",
        icon: Tags,
        path: "/settings/categories"
      },
      {
        id: "equipment-register",
        title: "Equipment Register",
        description: "Assign licence requirements to equipment",
        icon: Wrench,
        path: "/settings/equipment-register"
      }
    ]
  },
  {
    id: "documents",
    label: "Documents & templates",
    chip: "bg-violet-50",
    dot: "bg-violet-600",
    options: [
      {
        id: "invoice-builder",
        title: "Invoice Builder",
        description: "Drag-and-drop visual invoice layout builder",
        icon: LayoutTemplate,
        path: "/settings/invoice-builder"
      },
      {
        id: "proposal-builder",
        title: "Proposal Builder",
        description: "Drag-and-drop visual proposal layout builder",
        icon: PencilRuler,
        path: "/settings/proposal-builder"
      },
      {
        id: "templates",
        title: "Email Templates",
        description: "Email templates for customer messages",
        icon: Mail,
        path: "/settings/templates"
      },
      {
        id: "sms-templates",
        title: "SMS Templates",
        description: "Create and manage SMS message templates",
        icon: MessageSquare,
        path: "/settings/sms-templates"
      },
      {
        id: "doc-templates",
        title: "Document Templates",
        description: "Manage document, quote and proposal templates",
        icon: FileStack,
        path: "/templates"
      }
    ]
  },
  {
    id: "comms",
    label: "Customer communications",
    chip: "bg-cyan-50",
    dot: "bg-cyan-600",
    options: [
      {
        id: "inquiry-auto-reply",
        title: "Inquiry Auto-Reply",
        description: "Confirmation message sent when a customer submits a website quote form",
        icon: Reply,
        path: "/settings/inquiry-auto-reply"
      },
      {
        id: "unanswered-alerts",
        title: "Unanswered Alerts",
        description: "Notify the owner when a lead or inbox message sits without a reply",
        icon: Clock,
        path: "/settings/unanswered-alerts"
      },
      {
        id: "quote-followup",
        title: "Quote Follow-up Automation",
        description: "Auto-draft follow-ups for unanswered quotes — you approve before send",
        icon: Send,
        path: "/settings/quote-followup"
      },
      {
        id: "customer-chase",
        title: "Quote and invoice chasers",
        description: "Automatic follow-ups for quiet quotes and overdue invoices — off until you turn them on",
        icon: Send,
        path: "/settings/customer-chase"
      },
      {
        id: "voice-agent",
        title: "AI Receptionist",
        description: "Missed-call and after-hours answering, site-visit booking, and urgent alerts",
        icon: PhoneCall,
        path: "/settings/voice-agent"
      },
      {
        id: "ai-knowledge",
        title: "AI Knowledge",
        description: "Business facts every AI feature reads — services, service area, policies",
        icon: BookOpen,
        path: "/settings/ai-knowledge"
      },
      {
        id: "booking-reminders",
        title: "Booking Reminders",
        description: "Customer email/SMS reminders before scheduled jobs",
        icon: CalendarClock,
        path: "/settings/booking-reminders"
      }
    ]
  },
  {
    id: "safety",
    label: "Safety & compliance",
    chip: "bg-rose-50",
    dot: "bg-rose-600",
    options: [
      {
        id: "vehicle-inspections",
        title: "Vehicle Inspections",
        description: "Pre-start inspection templates and checklists",
        icon: Truck,
        path: "/settings/vehicle-inspections"
      },
      {
        id: "equipment-inductions",
        title: "Equipment Inductions",
        description: "Induction checklists for each piece of equipment",
        icon: GraduationCap,
        path: "/settings/equipment-inductions"
      },
      {
        id: "jha-templates",
        title: "JHA Templates",
        description: "Create and manage hazard templates and control measures for safety assessments",
        icon: AlertTriangle,
        path: "/settings/jha-templates"
      },
      {
        id: "jha-risk-controls",
        title: "Risk Control Templates",
        description: "Manage risk control hierarchy options for job hazard analysis",
        icon: ShieldAlert,
        path: "/settings/jha-risk-controls"
      }
    ]
  },
  {
    id: "finance",
    label: "Finance & integrations",
    chip: "bg-slate-100",
    dot: "bg-slate-600",
    options: [
      {
        id: "integrations",
        title: "Integrations",
        description: "Connect Xero, Google and other third-party services",
        icon: Plug,
        path: "/integrations"
      },
      {
        id: "xero-reconciliation",
        title: "Xero Reconciliation",
        description: "Match invoices and payments with your Xero account",
        icon: Banknote,
        path: "/reconciliation"
      },
      {
        id: "invoices",
        title: "Invoices",
        description: "View and manage all customer invoices",
        icon: Receipt,
        path: "/invoices"
      },
      {
        id: "stripe-payouts",
        title: "Stripe payouts",
        description: "Match Stripe payouts to jobs and post them to Xero clearing",
        icon: Wallet,
        path: "/settings/payouts"
      },
      {
        id: "unlinked-calls",
        title: "Unlinked Calls",
        description: "Review inbound calls not yet attached to a job or customer",
        icon: PhoneMissed,
        path: "/unlinked-calls"
      }
    ]
  },
  {
    // Platform-operator only — gated to Treemarkables/Inflow admins (same allowlist
    // as the role-checklist feature), filtered out below for everyone else.
    id: "platform",
    label: "Platform",
    chip: "bg-violet-50",
    dot: "bg-violet-600",
    options: [
      {
        id: "subscribers",
        title: "Subscribers",
        description: "Set up and review any subscriber's account during onboarding",
        icon: Users,
        path: "/admin/subscribers"
      },
      {
        id: "help-content",
        title: "Help Content",
        description: "Publish how-to videos and articles shown to every subscriber",
        icon: BookOpen,
        path: "/admin/help"
      },
      {
        id: "bug-reports",
        title: "Bug Reports",
        description: "Triage problems members have reported from inside the app",
        icon: Bug,
        path: "/admin/bug-reports"
      }
    ]
  }
];

// Maps each setting to its 3D illustration in client/public/settings-icons/.
// Kept separate from the option id so several settings can share an illustration.
const SETTING_IMAGES: Record<string, string> = {
  "help-content": "doc-templates",
  "voice-agent": "calls",
  "ai-knowledge": "preferences",
  company: "company",
  billing: "billing",
  account: "account",
  security: "security",
  notifications: "notifications",
  preferences: "preferences",
  staff: "staff",
  permissions: "permissions",
  "checklist-template": "checklist",
  "role-checklist-tasks": "checklist",
  "quoting-process": "quoting",
  lanes: "lanes",
  forms: "forms",
  materials: "materials",
  categories: "categories",
  "equipment-register": "equipment",
  "invoice-builder": "invoice-builder",
  "proposal-builder": "proposal-builder",
  templates: "email-templates",
  "sms-templates": "sms-templates",
  "doc-templates": "doc-templates",
  "inquiry-auto-reply": "inquiry",
  "quote-followup": "followup",
  "customer-chase": "chase",
  "booking-reminders": "booking",
  "vehicle-inspections": "vehicle",
  "equipment-inductions": "inductions",
  "jha-templates": "jha",
  "jha-risk-controls": "risk",
  integrations: "integrations",
  "xero-reconciliation": "xero",
  invoices: "invoices",
  "stripe-payouts": "billing",
  "unlinked-calls": "calls"
};

export default function Settings() {
  // Role checklist tasks (Kaitiaki / Kaiwhangai / Kaitirotiro) are Treemarkables-only.
  const roleChecklistEnabled = useRoleChecklistFeature();
  const { isAdmin } = useAuth();
  const [query, setQuery] = useState("");

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return settingsSections
      .map((section) => ({
        ...section,
        options: section.options.filter((option) => {
          if (option.id === "role-checklist-tasks" && !roleChecklistEnabled) return false;
          // Concierge subscriber management is platform-operator only (same allowlist).
          if (option.id === "subscribers" && !roleChecklistEnabled) return false;
          // Global help-content authoring (/admin/help) — same operator gate. The
          // server separately allowlists publishers (INFLOW_CONTENT_PUBLISHER_BUSINESS_IDS),
          // so other publisher tenants (e.g. the demo tenant) reach it by URL.
          if (option.id === "help-content" && !roleChecklistEnabled) return false;
          if (option.id === "bug-reports" && !roleChecklistEnabled) return false;
          if (option.id === "stripe-payouts" && !isAdmin) return false;
          if (!q) return true;
          return (
            option.title.toLowerCase().includes(q) ||
            option.description.toLowerCase().includes(q)
          );
        })
      }))
      .filter((section) => section.options.length > 0);
  }, [query, roleChecklistEnabled, isAdmin]);

  return (
    <div className="flex flex-col min-h-full overflow-y-auto p-6 space-y-8">
      {/* Header */}
      <div className="space-y-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Settings</h1>
          <p className="text-muted-foreground">Manage your account and business settings</p>
        </div>
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search settings"
            className="pl-9"
            data-testid="input-settings-search"
          />
        </div>
      </div>

      {/* Sectioned settings */}
      {sections.length === 0 ? (
        <p className="text-sm text-gray-500" data-testid="text-settings-empty">
          No settings match "{query}".
        </p>
      ) : (
        <div className="space-y-8">
          {sections.map((section) => (
            <section key={section.id} className="space-y-3">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${section.dot}`} />
                <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {section.label}
                </h2>
                <span className="text-xs text-gray-400">{section.options.length}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {section.options.map((option) => {
                  const image = SETTING_IMAGES[option.id] ?? option.id;
                  return (
                    <Link key={option.id} href={option.path} className="block">
                      <Card
                        className="hover-elevate cursor-pointer h-full transition-all duration-200"
                        data-testid={`card-setting-${option.id}`}
                      >
                        <CardContent className="p-4 flex items-center gap-4">
                          <div
                            className={`flex-none w-20 h-20 rounded-full flex items-center justify-center ${section.chip}`}
                          >
                            <img
                              src={`/settings-icons/${image}.png`}
                              alt=""
                              aria-hidden="true"
                              loading="lazy"
                              className="w-14 h-14 object-contain"
                            />
                          </div>
                          <div className="min-w-0 space-y-0.5">
                            <h3
                              className="font-semibold text-gray-900 leading-snug"
                              data-testid={`text-setting-title-${option.id}`}
                            >
                              {option.title}
                            </h3>
                            <p
                              className="text-sm text-gray-600 leading-snug"
                              data-testid={`text-setting-desc-${option.id}`}
                            >
                              {option.description}
                            </p>
                          </div>
                        </CardContent>
                      </Card>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Link href="/materials-services" className="block">
              <Button variant="outline" className="w-full justify-start" data-testid="button-quick-materials">
                <Package className="w-4 h-4 mr-2" />
                Add Materials
              </Button>
            </Link>

            <Link href="/settings/staff" className="block">
              <Button variant="outline" className="w-full justify-start" data-testid="button-quick-staff">
                <Users className="w-4 h-4 mr-2" />
                Add Staff Member
              </Button>
            </Link>

            <Button variant="outline" className="w-full justify-start" data-testid="button-quick-security">
              <Shield className="w-4 h-4 mr-2" />
              Generate API Key
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
