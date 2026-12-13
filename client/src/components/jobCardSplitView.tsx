/**
 * Design C — split job card chrome.
 *
 * Desktop keeps a narrow summary and a short list of sections on the left.
 * A section opens in that same column. The diary stays on the right.
 * Phone uses the same summary and sections inside one bottom sheet.
 */
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { JobDetailsPanel } from "@/components/JobDetailsPanel";
import { JobBillingPanel } from "@/components/JobBillingPanel";
import { JobChecklistPanel } from "@/components/JobChecklistPanel";
import { JobQuotingPanel } from "@/components/JobQuotingPanel";
import { BackCostingPanel } from "@/components/BackCostingPanel";
import { JobVideos } from "@/components/JobVideos";
import { JobRiskAssessmentBar, riskStatusFromUnknown } from "@/components/JobRiskStatusChip";
import { EmailJobReceivedLine, emailJobClockFromRecord } from "@/components/EmailJobReceivedLine";
import { getJobStatusBadge } from "@/lib/jobStatusColors";
import { isMeaningfulAddress } from "@shared/customerSiteAddresses";
import { composeCustomerAddress } from "@shared/customerAddress";
import { formatCalendarDateInTimeZone, formatTime12Hour } from "@shared/dateUtils";
import type { RiskAssessmentStatus } from "@shared/jhaJobRisk";

export type JobCardSection = "details" | "quote" | "photos" | "checklists" | "safety";

const SECTION_LABEL: Record<JobCardSection, string> = {
  details: "Details",
  quote: "Quote and invoice",
  photos: "Photos",
  checklists: "Checklists",
  safety: "Safety",
};

/** Map the old tab ids (push deep links, stored tabs) onto a section. Diary stays on the summary. */
export function sectionFromCardTab(tab: string | null | undefined): JobCardSection | null {
  if (tab === "details") return "details";
  if (tab === "billing" || tab === "quoting" || tab === "backcosting") return "quote";
  if (tab === "checklist") return "checklists";
  return null;
}

type EmployeeRow = {
  id?: string;
  firstName?: string;
  lastName?: string;
  name?: string;
};

function asRows(payload: unknown): EmployeeRow[] {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && "data" in payload
      ? (payload as { data: unknown }).data
      : null;
  if (!Array.isArray(list)) return [];
  return list.filter((row): row is EmployeeRow => !!row && typeof row === "object");
}

function idList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  }
  if (typeof value === "string" && value.trim()) return [value.trim()];
  return [];
}

function employeeName(row: EmployeeRow): string {
  const joined = [row.firstName, row.lastName].filter(Boolean).join(" ").trim();
  return joined || (typeof row.name === "string" ? row.name.trim() : "");
}

function useCrewLabel(job: Record<string, unknown> | undefined): string {
  const { data, isLoading } = useQuery({
    queryKey: ["/api/employees"],
    staleTime: 60_000,
  });
  if (isLoading) return "";
  const byId = new Map<string, string>();
  for (const row of asRows(data)) {
    if (!row.id) continue;
    const name = employeeName(row);
    if (name) byId.set(row.id, name);
  }
  const ids = [
    ...idList(job?.assignedTo),
    ...idList(job?.assignedTeam),
    ...idList(job?.assignedStaffIds),
  ];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const name = byId.get(id);
    if (name) names.push(name);
  }
  return names.length > 0 ? names.join(", ") : "No crew";
}

function jobWhen(job: Record<string, unknown> | undefined): string {
  const raw = job?.scheduledDate;
  if (typeof raw !== "string" && typeof raw !== "number" && !(raw instanceof Date)) return "No date";
  const date = formatCalendarDateInTimeZone(raw, "Pacific/Auckland", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  if (!date) return "No date";
  const time = typeof job?.scheduledStartTime === "string" ? formatTime12Hour(job.scheduledStartTime) : "";
  return time ? `${date}, ${time}` : date;
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function customerName(
  job: Record<string, unknown> | undefined,
  customer: Record<string, unknown> | undefined,
): string {
  const named = firstText(customer?.name);
  if (named) return named;
  const contact = [job?.jobContactFirstName, job?.jobContactLastName].filter(
    (part): part is string => typeof part === "string" && part.trim().length > 0,
  );
  return contact.join(" ") || "No customer";
}

function jobAddress(
  job: Record<string, unknown> | undefined,
  customer: Record<string, unknown> | undefined,
): string {
  const onJob = typeof job?.address === "string" ? job.address : "";
  if (isMeaningfulAddress(onJob)) return onJob.trim();
  return composeCustomerAddress({
    address: typeof customer?.address === "string" ? customer.address : null,
    city: typeof customer?.city === "string" ? customer.city : null,
    region: typeof customer?.region === "string" ? customer.region : null,
    name: typeof customer?.name === "string" ? customer.name : null,
  });
}

export function JobSplitSummary({
  job,
  customer,
  priceText,
  paid,
  onSchedule,
  priceTestId,
}: {
  job: Record<string, unknown> | undefined;
  customer: Record<string, unknown> | undefined;
  priceText: string;
  paid: boolean;
  onSchedule?: () => void;
  priceTestId: string;
}) {
  const name = customerName(job, customer);
  const address = jobAddress(job, customer);
  const phone = firstText(
    job?.jobContactMobile,
    customer?.mobile,
    job?.jobContactPhone,
    customer?.phone,
  );
  const status = getJobStatusBadge(typeof job?.status === "string" ? job.status : "lead").label;
  const crew = useCrewLabel(job);
  const when = jobWhen(job);
  const tel = phone.replace(/\s+/g, "");

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-semibold tracking-tight text-foreground">{name}</h2>
        {address ? (
          <a
            href={`https://www.google.com/maps/place/${encodeURIComponent(address)}`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 block text-lg leading-snug text-foreground underline-offset-4 hover:underline"
          >
            {address}
          </a>
        ) : (
          <p className="mt-3 text-lg text-muted-foreground">No address</p>
        )}
        {phone ? (
          <a href={`tel:${tel}`} className="mt-2 block text-lg text-foreground">
            {phone}
          </a>
        ) : (
          <p className="mt-2 text-lg text-muted-foreground">No phone</p>
        )}
      </div>
      <div>
        <p className="text-lg text-muted-foreground">{status}</p>
        <p className="mt-1 text-4xl font-semibold tracking-tight text-foreground" data-testid={priceTestId}>
          {paid ? "PAID" : priceText}
        </p>
      </div>
      <div className="space-y-1">
        <p className="text-lg text-foreground">{crew || "Crew"}</p>
        {onSchedule ? (
          <button type="button" onClick={onSchedule} className="text-left text-lg text-foreground">
            {when}
          </button>
        ) : (
          <p className="text-lg text-foreground">{when}</p>
        )}
      </div>
      <EmailJobReceivedLine
        job={emailJobClockFromRecord(job)}
        className="text-base text-muted-foreground"
      />
    </div>
  );
}

export function JobSectionNav({
  roleChecklistEnabled,
  onOpen,
}: {
  roleChecklistEnabled: boolean;
  onOpen: (section: JobCardSection) => void;
}) {
  const sections: JobCardSection[] = [
    "details",
    "quote",
    "photos",
    ...(roleChecklistEnabled ? (["checklists"] as const) : []),
    "safety",
  ];
  return (
    <nav className="mt-10 flex flex-col" aria-label="Job sections">
      {sections.map((section) => (
        <Button
          key={section}
          type="button"
          variant="ghost"
          onClick={() => onOpen(section)}
          className="h-auto justify-start rounded-none px-0 py-3 text-xl font-medium"
          data-testid={`job-card-section-${section}`}
        >
          {SECTION_LABEL[section]}
        </Button>
      ))}
    </nav>
  );
}

export function JobSectionPane({
  section,
  onBack,
  jobId,
  roleChecklistEnabled,
  job,
  onOpenChecklist,
  onQuote,
  onInvoice,
  onProposal,
  onCompleteAndInvoice,
  onPhoto,
  onPhotoReport,
  showBackCosting,
  onOpenInvoice,
  riskTestId,
}: {
  section: JobCardSection;
  onBack: () => void;
  jobId: string;
  roleChecklistEnabled: boolean;
  job: Record<string, unknown> | undefined;
  onOpenChecklist?: () => void;
  onQuote?: () => void;
  onInvoice?: () => void;
  onProposal?: () => void;
  onCompleteAndInvoice?: () => void;
  onPhoto?: () => void;
  onPhotoReport?: () => void;
  showBackCosting: boolean;
  onOpenInvoice?: () => void;
  riskTestId?: string;
}) {
  const riskStatus: RiskAssessmentStatus = riskStatusFromUnknown(job?.riskAssessmentStatus);
  const assessmentId = typeof job?.riskAssessmentId === "string" ? job.riskAssessmentId : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 px-3 pt-2">
        <Button type="button" variant="ghost" onClick={onBack} className="px-2 text-base">
          Back
        </Button>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">{SECTION_LABEL[section]}</h2>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {section === "details" && <JobDetailsPanel jobId={jobId} />}
        {section === "quote" && (
          <div className="space-y-6 pb-8">
            <div className="flex flex-col items-start px-3">
              <Button type="button" variant="ghost" className="h-auto px-2 py-2 text-lg" onClick={onQuote}>
                Quote
              </Button>
              <Button type="button" variant="ghost" className="h-auto px-2 py-2 text-lg" onClick={onInvoice}>
                Invoice
              </Button>
              <Button type="button" variant="ghost" className="h-auto px-2 py-2 text-lg" onClick={onProposal}>
                Proposal
              </Button>
              {onCompleteAndInvoice && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto px-2 py-2 text-lg"
                  onClick={onCompleteAndInvoice}
                  data-testid="action-tile-complete-and-invoice"
                >
                  Complete and invoice
                </Button>
              )}
            </div>
            <JobQuotingPanel jobId={jobId} />
            <JobBillingPanel jobId={jobId} onOpenInvoice={onOpenInvoice} />
            {showBackCosting && <BackCostingPanel jobId={jobId} />}
          </div>
        )}
        {section === "photos" && (
          <div className="space-y-2 px-3 pb-8">
            <Button type="button" variant="ghost" className="h-auto px-2 py-2 text-lg" onClick={onPhoto}>
              Add photos
            </Button>
            <Button type="button" variant="ghost" className="h-auto px-2 py-2 text-lg" onClick={onPhotoReport}>
              Photo report
            </Button>
            <JobVideos jobId={jobId} />
          </div>
        )}
        {section === "checklists" &&
          (roleChecklistEnabled ? (
            <JobChecklistPanel jobId={jobId} />
          ) : (
            <p className="px-5 py-4 text-lg text-muted-foreground">Checklists are not turned on for this business.</p>
          ))}
        {section === "safety" && (
          <div className="px-5 py-4" data-testid={riskTestId}>
            <JobRiskAssessmentBar
              jobId={jobId}
              status={riskStatus}
              assessmentId={assessmentId}
              onOpenChecklist={roleChecklistEnabled ? onOpenChecklist : undefined}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export function DiaryComposerBar({
  onNote,
  onCamera,
  onMic,
}: {
  onNote: () => void;
  onCamera: () => void;
  onMic: () => void;
}) {
  return (
    <div className="flex items-center gap-1" data-testid="diary-composer">
      <Button type="button" variant="ghost" className="px-3 text-lg" onClick={onNote} data-testid="button-add-note">
        Note
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="px-3 text-lg"
        onClick={onCamera}
        aria-label="Add photos"
        data-testid="button-diary-camera"
      >
        Photo
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="px-3 text-lg"
        onClick={onMic}
        aria-label="Voice note"
        data-testid="button-diary-mic"
      >
        Voice
      </Button>
    </div>
  );
}
