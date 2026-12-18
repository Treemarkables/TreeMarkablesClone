import type { ReactNode } from "react";
import {
  crewGearLabels,
  displayCrewId,
  formatClockLabel,
  type AllocationState,
} from "@shared/crewAllocation";
import { sanitizeJobEquipment } from "@shared/jobEquipmentCatalogue";
import type { CrewBoardJob, CrewStaff } from "./CrewBoardView";

function displayName(person: CrewStaff, sharedFirst: boolean): string {
  const first = person.firstName.trim() || "Staff";
  const last = (person.lastName ?? "").trim();
  if (sharedFirst && last) return `${first} ${last}`;
  if (last) return `${first} ${last.charAt(0)}`;
  return first;
}

function nameMap(staff: CrewStaff[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const person of staff) {
    const first = person.firstName.trim();
    counts.set(first, (counts.get(first) ?? 0) + 1);
  }
  const names = new Map<string, string>();
  for (const person of staff) {
    names.set(person.id, displayName(person, (counts.get(person.firstName.trim()) ?? 0) > 1));
  }
  return names;
}

/** People on the crew at 7:00am, which is who the truck leaves with. */
function morningPeople(crewId: string, state: AllocationState): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const segment of state.members) {
    if (segment.crewDayId !== crewId || seen.has(segment.employeeId)) continue;
    const from = segment.fromTime ?? "00:00";
    const to = segment.toTime ?? "24:00";
    if (from <= "07:00" && "07:00" < to) {
      seen.add(segment.employeeId);
      ids.push(segment.employeeId);
    }
  }
  return ids;
}

/** 7am roster, or everyone on an afternoon-only crew so that column is not blank. */
function columnPeople(crewId: string, state: AllocationState): string[] {
  const morning = morningPeople(crewId, state);
  if (morning.length > 0) return morning;
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const segment of state.members) {
    if (segment.crewDayId !== crewId || seen.has(segment.employeeId)) continue;
    seen.add(segment.employeeId);
    ids.push(segment.employeeId);
  }
  return ids;
}

function homeCrew(job: CrewBoardJob, state: AllocationState): string | null {
  return displayCrewId(
    {
      id: job.id,
      startTime: job.unscheduled ? null : job.startTime,
      estimatedHours: job.estimatedHours,
      assignedEmployeeIds: job.assignedEmployeeIds,
    },
    state,
  );
}

export function CrewSnapshot({
  staff,
  jobs,
  state,
  voice,
  onOpenAssign,
}: {
  staff: CrewStaff[];
  jobs: CrewBoardJob[];
  state: AllocationState;
  voice: ReactNode;
  onOpenAssign: (jobId: string) => void;
}) {
  const names = nameMap(staff);
  const columns = state.crews.map((crew) => {
    const shown = jobs
      .filter((job) => homeCrew(job, state) === crew.id)
      .sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? ""));
    return {
      crew,
      who: columnPeople(crew.id, state),
      shown,
      gear: crewGearLabels(crew.id, shown, state),
    };
  });
  const loose = jobs.filter((job) => homeCrew(job, state) == null);

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="crew-snapshot">
      <div className="sticky top-0 z-20">{voice}</div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto px-3 py-3 sm:px-5 sm:py-4 lg:px-6 lg:py-5">
        {columns.length === 0 && (
          <div className="rounded-2xl border bg-card px-4 py-8 text-sm text-muted-foreground">
            No crews yet. Add a crew, copy yesterday, or use usual crews.
          </div>
        )}
        <div className={`grid gap-4 lg:gap-5 ${columns.length <= 1 ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-2"}`}>
          {columns.map(({ crew, who, shown, gear }) => (
            <section key={crew.id} data-testid={`crew-column-${crew.id}`} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card">
              <header className="border-b px-4 py-3 lg:px-5 lg:py-4" style={{ backgroundColor: `${crew.color}22` }}>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: crew.color }} />
                  <h2 className="truncate text-lg font-semibold lg:text-xl">{crew.name}</h2>
                </div>
                <div className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Who</div>
                <ul className="mt-1">
                  {who.map((id) => (
                    <li key={id} className="text-base font-semibold leading-snug lg:text-lg" data-testid={`snapshot-person-${id}`}>{names.get(id)}</li>
                  ))}
                  {who.length === 0 && <li className="text-sm text-muted-foreground">Nobody yet</li>}
                </ul>
              </header>
              <div className="border-b bg-muted/40 px-4 py-3 lg:px-5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Gear / Equipment needed</div>
                <div className="mt-1.5 flex flex-wrap gap-1.5" data-testid={`crew-gear-${crew.id}`}>
                  {gear.length === 0 && <span className="text-sm text-muted-foreground">Nothing listed on today’s jobs</span>}
                  {gear.map((label) => (
                    <span key={label} className="rounded-full border bg-card px-2.5 py-1 text-xs font-semibold lg:text-sm">{label}</span>
                  ))}
                </div>
              </div>
              <ul className="flex flex-col gap-2 p-3 lg:gap-3 lg:p-4">
                {shown.map((job) => {
                  const kit = sanitizeJobEquipment(job.equipment ?? []);
                  return (
                    <li key={job.id} className="rounded-xl border bg-background px-3 py-2.5 lg:px-4 lg:py-3" data-testid={`snapshot-job-${job.id}`}>
                      <div className="text-xs font-semibold text-muted-foreground lg:text-sm">
                        {formatClockLabel(job.startTime || "07:30")}
                        {job.jobNumber ? ` · #${job.jobNumber}` : ""}
                        {` · ${job.estimatedHours} h`}
                      </div>
                      <div className="text-sm font-semibold leading-snug lg:text-base">{job.summary?.trim() || job.title}</div>
                      <div className="text-xs text-muted-foreground lg:text-sm">{[job.customerName, job.address].filter(Boolean).join(" · ")}</div>
                      {kit.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1" data-testid={`job-gear-${job.id}`}>
                          {kit.map((label) => (
                            <span key={label} className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium">{label}</span>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
                {shown.length === 0 && <li className="px-1 py-2 text-sm text-muted-foreground">No jobs on this crew yet.</li>}
              </ul>
            </section>
          ))}
        </div>
        {loose.length > 0 && (
          <section className="rounded-2xl border bg-card p-3" data-testid="snapshot-unscheduled">
            <div className="text-sm font-semibold">Not on a crew yet</div>
            <ul className="mt-2 space-y-2">
              {loose.map((job) => (
                <li key={job.id} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{job.title}{job.jobNumber ? ` · #${job.jobNumber}` : ""}</div>
                    <div className="truncate text-xs text-muted-foreground">{job.address}</div>
                  </div>
                  <button
                    type="button"
                    className="rounded-lg border border-brand-lime-border bg-brand-lime px-2 py-1 text-xs font-semibold"
                    onClick={() => onOpenAssign(job.id)}
                    data-testid={`button-assign-${job.id}`}
                  >
                    Assign
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
