import type { ReactNode } from "react";
import {
  CREW_DAY_CAPACITY_HOURS,
  bookedHoursForCrew,
  crewGearLabels,
  displayCrewId,
  formatClockLabel,
  type AllocationState,
} from "@shared/crewAllocation";
import { sanitizeJobEquipment } from "@shared/jobEquipmentCatalogue";
import type { CrewBoardJob, CrewStaff } from "./CrewBoardView";

export type SnapshotLook = "whiteboard" | "dispatch" | "brief";

export const SNAPSHOT_LOOKS: { id: SnapshotLook; label: string; blurb: string }[] = [
  { id: "whiteboard", label: "A Whiteboard", blurb: "Side-by-side columns. Who and gear at the top. Voice bar stays put." },
  { id: "dispatch", label: "B Dispatch", blurb: "Summary cards, then the day’s jobs in time order. Voice sits in the header." },
  { id: "brief", label: "C Brief", blurb: "One morning card per crew: who leaves, what to load, where they stop." },
];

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

function GearChips({ labels, testId }: { labels: string[]; testId: string }) {
  return (
    <div className="mt-1 flex flex-wrap gap-1" data-testid={testId}>
      {labels.length === 0 && <span className="text-sm text-muted-foreground">Nothing listed on today’s jobs</span>}
      {labels.map((label) => (
        <span key={label} className="rounded-full border bg-card px-2 py-0.5 text-xs font-semibold">
          {label}
        </span>
      ))}
    </div>
  );
}

export function CrewSnapshot({
  look,
  staff,
  jobs,
  state,
  voice,
  onOpenAssign,
}: {
  look: SnapshotLook;
  staff: CrewStaff[];
  jobs: CrewBoardJob[];
  state: AllocationState;
  voice: ReactNode;
  onOpenAssign: (jobId: string) => void;
}) {
  const names = nameMap(staff);
  const scheduled = jobs.filter((job) => !job.unscheduled);
  const loose = jobs.filter((job) => job.unscheduled);
  const columns = state.crews.map((crew) => {
    const shown = scheduled
      .filter((job) => homeCrew(job, state) === crew.id)
      .sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? ""));
    return {
      crew,
      who: morningPeople(crew.id, state),
      shown,
      gear: crewGearLabels(crew.id, shown, state),
      hours: bookedHoursForCrew(crew.id, shown, state),
    };
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="crew-snapshot" data-look={look}>
      {look === "whiteboard" && (
        <>
          <div className="sticky top-0 z-20">{voice}</div>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-3 py-3">
            <div className={`grid gap-3 ${columns.length <= 1 ? "grid-cols-1" : "grid-cols-2"}`}>
              {columns.map(({ crew, who, shown, gear }) => (
                <section key={crew.id} data-testid={`crew-column-${crew.id}`} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card">
                  <header className="border-b px-3 py-3" style={{ backgroundColor: `${crew.color}22` }}>
                    <div className="flex items-center gap-2">
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: crew.color }} />
                      <h2 className="truncate text-lg font-semibold">{crew.name}</h2>
                    </div>
                    <div className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Who</div>
                    <ul className="mt-1">
                      {who.map((id) => (
                        <li key={id} className="text-sm font-semibold sm:text-base" data-testid={`snapshot-person-${id}`}>{names.get(id)}</li>
                      ))}
                      {who.length === 0 && <li className="text-sm text-muted-foreground">Nobody yet</li>}
                    </ul>
                  </header>
                  <div className="border-b bg-muted/40 px-3 py-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Gear / Equipment needed</div>
                    <GearChips labels={gear} testId={`crew-gear-${crew.id}`} />
                  </div>
                  <JobList jobs={shown} />
                </section>
              ))}
            </div>
            <Loose jobs={loose} onOpenAssign={onOpenAssign} />
          </div>
        </>
      )}

      {look === "dispatch" && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-3 py-3">
          <div className={`grid gap-3 ${columns.length <= 1 ? "grid-cols-1" : "grid-cols-2"}`}>
            {columns.map(({ crew, who, gear, hours }) => (
              <section key={crew.id} data-testid={`crew-column-${crew.id}`} className="rounded-2xl border bg-card px-3 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: crew.color }} />
                  <h2 className="font-semibold">{crew.name}</h2>
                  <span className="ml-auto text-sm font-semibold">{hours} / {CREW_DAY_CAPACITY_HOURS} h</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {who.map((id) => (
                    <span key={id} className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold" data-testid={`snapshot-person-${id}`}>
                      {names.get(id)}
                    </span>
                  ))}
                </div>
                <div className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Gear</div>
                <GearChips labels={gear} testId={`crew-gear-${crew.id}`} />
              </section>
            ))}
          </div>
          <div className="rounded-2xl border bg-card">{voice}</div>
          <ol className="overflow-hidden rounded-2xl border bg-card">
            {scheduled
              .slice()
              .sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? ""))
              .map((job) => {
                const crew = state.crews.find((item) => item.id === homeCrew(job, state));
                const kit = sanitizeJobEquipment(job.equipment ?? []);
                return (
                  <li key={job.id} className="flex gap-3 border-b px-3 py-2 last:border-b-0" data-testid={`snapshot-job-${job.id}`}>
                    <div className="w-14 shrink-0 pt-0.5 text-xs font-semibold text-muted-foreground">{formatClockLabel(job.startTime || "07:30")}</div>
                    <div className="min-w-0 flex-1 border-l-4 pl-2" style={{ borderColor: crew?.color ?? "#E2E6EB" }}>
                      <div className="text-sm font-semibold">{job.summary?.trim() || job.title}</div>
                      <div className="text-xs text-muted-foreground">{[crew?.name, job.customerName, job.address].filter(Boolean).join(" · ")}</div>
                      {kit.length > 0 && <div className="mt-1 text-[11px] font-medium" data-testid={`job-gear-${job.id}`}>{kit.join(" · ")}</div>}
                    </div>
                  </li>
                );
              })}
          </ol>
          <Loose jobs={loose} onOpenAssign={onOpenAssign} />
        </div>
      )}

      {look === "brief" && (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-3 py-3 pb-28">
            <div className={`grid gap-3 ${columns.length <= 1 ? "grid-cols-1" : "grid-cols-2"}`}>
              {columns.map(({ crew, who, shown, gear, hours }) => (
                <article key={crew.id} data-testid={`crew-column-${crew.id}`} className="rounded-3xl border bg-card p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{hours} / {CREW_DAY_CAPACITY_HOURS} h booked</p>
                  <h2 className="mt-1 text-2xl font-semibold tracking-tight">{crew.name}</h2>
                  <p className="mt-2 text-sm leading-snug">
                    Leaves with {who.map((id) => names.get(id)).filter(Boolean).join(", ") || "nobody yet"}.
                  </p>
                  <div className="mt-3" data-testid={`crew-gear-${crew.id}`}>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Load the truck</div>
                    <ul className="mt-1 space-y-1">
                      {gear.length === 0 && <li className="text-sm text-muted-foreground">Nothing listed</li>}
                      {gear.map((label) => (
                        <li key={label} className="flex items-center gap-2 text-sm font-medium">
                          <span className="h-3.5 w-3.5 rounded-sm border border-foreground" />
                          {label}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Stops</div>
                  <ul className="mt-1 space-y-2">
                    {shown.map((job) => (
                      <li key={job.id} data-testid={`snapshot-job-${job.id}`}>
                        <div className="text-base font-semibold">{formatClockLabel(job.startTime || "07:30")} · {placeName(job.address)}</div>
                        <div className="text-xs text-muted-foreground">{job.summary?.trim() || job.title}{job.customerName ? ` · ${job.customerName}` : ""}</div>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
            <Loose jobs={loose} onOpenAssign={onOpenAssign} />
          </div>
          <div className="sticky bottom-0 z-20 border-t bg-card">{voice}</div>
        </>
      )}
    </div>
  );
}

function placeName(address: string): string {
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  return parts[parts.length - 1] || address;
}

function JobList({ jobs }: { jobs: CrewBoardJob[] }) {
  return (
    <ul className="flex flex-col gap-2 p-2">
      {jobs.map((job) => {
        const kit = sanitizeJobEquipment(job.equipment ?? []);
        return (
          <li key={job.id} className="rounded-xl border bg-background px-2.5 py-2" data-testid={`snapshot-job-${job.id}`}>
            <div className="text-xs font-semibold text-muted-foreground">
              {formatClockLabel(job.startTime || "07:30")}
              {job.jobNumber ? ` · #${job.jobNumber}` : ""}
              {` · ${job.estimatedHours} h`}
            </div>
            <div className="text-sm font-semibold leading-snug">{job.summary?.trim() || job.title}</div>
            <div className="text-xs text-muted-foreground">{[job.customerName, job.address].filter(Boolean).join(" · ")}</div>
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
      {jobs.length === 0 && <li className="px-1 py-2 text-sm text-muted-foreground">No jobs on this crew yet.</li>}
    </ul>
  );
}

function Loose({ jobs, onOpenAssign }: { jobs: CrewBoardJob[]; onOpenAssign: (jobId: string) => void }) {
  if (jobs.length === 0) return null;
  return (
    <section className="rounded-2xl border bg-card p-3" data-testid="snapshot-unscheduled">
      <div className="text-sm font-semibold">Not on a crew yet</div>
      <ul className="mt-2 space-y-2">
        {jobs.map((job) => (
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
  );
}
