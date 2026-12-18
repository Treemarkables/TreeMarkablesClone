/**
 * Build a Daily Crews board for one NZ date from the bookings that already
 * exist, when nobody has saved crew_days for that date.
 *
 * Before Daily Crews, a crew was whoever was booked on the same job. Those
 * people live on job_staff_assignments (one row per person, start_time in UTC)
 * and, when a row was never written, on the job's assigned staff fields.
 * Jobs that do not run on the date stay off the board.
 *
 * A saved crew_days row wins: the dispatcher has already laid the day out.
 *
 * Run: node --experimental-strip-types --test shared/crewDayFromAssignments.test.ts
 */
import {
  CREW_COLOURS,
  displayCrewId,
  isValidClock,
  parseClock,
  formatClock,
  type AllocationState,
  type AllocJob,
} from "./crewAllocation.ts";
import { getNZDateString, jobRunsOnNZDate, utcToNZTime, type JobScheduleLike } from "./dateUtils.ts";

export interface CrewDaySourceJob extends JobScheduleLike {
  id: string;
  /** Wall-clock HH:MM already stored on the job. Not a UTC instant. */
  startTime: string | null;
  /** assignedTo / assignedTeam / assignedStaffIds, used only when this job has no assignment row on nzDate. */
  fallbackEmployeeIds: string[];
  status?: string | null;
}

export interface CrewDayAssignment {
  jobId: string;
  employeeId: string;
  /** UTC instant. Compared as a Pacific/Auckland calendar date. */
  startTime: Date | string;
  status?: string | null;
}

export interface CrewDayBoardJob {
  id: string;
  startTime: string | null;
  employeeIds: string[];
}

export interface CrewDayBoard {
  state: AllocationState;
  /** True when the crews were inferred from bookings, not read from crew_days. */
  derived: boolean;
  jobs: CrewDayBoardJob[];
}

const CLUSTER_START = "07:30";

function uniqueIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of ids) {
    if (typeof value !== "string") continue;
    const id = value.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function asDate(value: Date | string): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** True when this UTC instant falls on the Pacific/Auckland calendar date. */
export function instantOnNzDate(value: Date | string, nzDate: string): boolean {
  const date = asDate(value);
  if (!date) return false;
  return getNZDateString(date) === nzDate;
}

function clockOrNull(value: string | null | undefined): string | null {
  if (!value || !isValidClock(value)) return null;
  return value;
}

/**
 * People booked on this job for this NZ date.
 * Assignment rows on the date win. Job-level staff are the fallback for a
 * booking that never got a row (or whose row only exists on another day).
 */
export function staffIdsForJobOnDate(
  jobId: string,
  nzDate: string,
  assignments: readonly CrewDayAssignment[],
  fallbackEmployeeIds: readonly string[],
): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  let anyOnDate = false;
  for (const row of assignments) {
    if (row.jobId !== jobId) continue;
    if (row.status === "cancelled") continue;
    if (!instantOnNzDate(row.startTime, nzDate)) continue;
    const employeeId = row.employeeId?.trim();
    if (!employeeId) continue;
    anyOnDate = true;
    if (seen.has(employeeId)) continue;
    seen.add(employeeId);
    ids.push(employeeId);
  }
  if (anyOnDate) return ids;
  return uniqueIds(fallbackEmployeeIds);
}

function earliestAssignmentClock(
  jobId: string,
  nzDate: string,
  assignments: readonly CrewDayAssignment[],
): string | null {
  let best: string | null = null;
  for (const row of assignments) {
    if (row.jobId !== jobId || row.status === "cancelled") continue;
    const date = asDate(row.startTime);
    if (!date || getNZDateString(date) !== nzDate) continue;
    const clock = utcToNZTime(date).time;
    if (!isValidClock(clock)) continue;
    if (best == null || clock < best) best = clock;
  }
  return best;
}

function resolvedStart(
  job: CrewDaySourceJob,
  nzDate: string,
  assignments: readonly CrewDayAssignment[],
): string | null {
  if (jobRunsOnNZDate(job, nzDate)) {
    const scheduled = clockOrNull(job.startTime);
    if (scheduled) return scheduled;
  }
  return earliestAssignmentClock(job.id, nzDate, assignments);
}

export function jobBelongsOnCrewDate(
  job: CrewDaySourceJob,
  nzDate: string,
  assignments: readonly CrewDayAssignment[],
): boolean {
  if (job.status === "archived") return false;
  if (jobRunsOnNZDate(job, nzDate)) return true;
  return assignments.some(
    (row) =>
      row.jobId === job.id &&
      row.status !== "cancelled" &&
      Boolean(row.employeeId?.trim()) &&
      instantOnNzDate(row.startTime, nzDate),
  );
}

function stableToken(parts: readonly string[]): string {
  const text = parts.join("\u001f");
  let forward = 2166136261;
  let backward = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    forward ^= text.charCodeAt(index);
    forward = Math.imul(forward, 16777619);
    backward ^= text.charCodeAt(text.length - 1 - index);
    backward = Math.imul(backward, 16777619);
  }
  return `${(forward >>> 0).toString(16).padStart(8, "0")}${(backward >>> 0).toString(16).padStart(8, "0")}`;
}

function claimId(used: Set<string>, base: string): string {
  let id = base;
  let suffix = 2;
  while (used.has(id)) {
    id = `${base}x${suffix}`;
    suffix += 1;
  }
  used.add(id);
  return id;
}

function crewLetter(index: number): string {
  if (index >= 0 && index < 26) return `Crew ${String.fromCharCode(65 + index)}`;
  return `Crew ${index + 1}`;
}

interface Placement {
  employeeId: string;
  crewKey: string;
  start: number;
}

function segmentsFor(events: Placement[]): Array<{ crewKey: string; from: number | null; to: number | null }> {
  const sorted = [...events].sort((a, b) => a.start - b.start || a.crewKey.localeCompare(b.crewKey));
  const runs: Array<{ crewKey: string; start: number }> = [];
  for (const event of sorted) {
    const last = runs[runs.length - 1];
    if (last && last.crewKey === event.crewKey) continue;
    runs.push({ crewKey: event.crewKey, start: event.start });
  }
  if (runs.length === 0) return [];
  const earliest = Math.min(...runs.map((run) => run.start));
  return runs.map((run) => {
    const nextLater = runs.find((other) => other.start > run.start);
    return {
      crewKey: run.crewKey,
      from: run.start === earliest ? null : run.start,
      to: nextLater ? nextLater.start : null,
    };
  });
}

/**
 * One crew per distinct set of people who worked a job together.
 * Someone who changes partners later in the day leaves the first crew at
 * that time and joins the next, so a morning job stays with the morning crew.
 */
export function deriveCrewsFromJobs(
  nzDate: string,
  jobs: ReadonlyArray<{ id: string; startTime: string | null; employeeIds: readonly string[] }>,
): AllocationState {
  const placements = new Map<string, Placement[]>();
  const earliest = new Map<string, number>();
  for (const job of jobs) {
    const employeeIds = uniqueIds(job.employeeIds);
    if (employeeIds.length === 0) continue;
    const crewKey = [...employeeIds].sort().join(",");
    const start = parseClock(clockOrNull(job.startTime) ?? CLUSTER_START, parseClock(CLUSTER_START));
    const soFar = earliest.get(crewKey);
    if (soFar == null || start < soFar) earliest.set(crewKey, start);
    for (const employeeId of employeeIds) {
      const list = placements.get(employeeId) ?? [];
      list.push({ employeeId, crewKey, start });
      placements.set(employeeId, list);
    }
  }

  const keys = Array.from(earliest.keys()).sort((a, b) => {
    const byStart = (earliest.get(a) ?? 0) - (earliest.get(b) ?? 0);
    return byStart || a.localeCompare(b);
  });
  const used = new Set<string>();
  const crewIdByKey = new Map<string, string>();
  const state: AllocationState = { crews: [], members: [], merges: [] };
  keys.forEach((key, index) => {
    const id = claimId(used, `d${stableToken([nzDate, key])}`);
    crewIdByKey.set(key, id);
    state.crews.push({
      id,
      nzDate,
      name: crewLetter(index),
      color: CREW_COLOURS[index % CREW_COLOURS.length],
      sortOrder: index,
    });
  });

  for (const events of Array.from(placements.values())) {
    for (const segment of segmentsFor(events)) {
      const crewDayId = crewIdByKey.get(segment.crewKey);
      const employeeId = events[0]?.employeeId;
      if (!crewDayId || !employeeId) continue;
      const fromTime = segment.from == null ? null : formatClock(segment.from);
      const toTime = segment.to == null ? null : formatClock(segment.to);
      if (fromTime != null && toTime != null && parseClock(fromTime) >= parseClock(toTime)) continue;
      state.members.push({
        id: claimId(used, `m${stableToken([nzDate, segment.crewKey, employeeId, fromTime ?? "", toTime ?? ""])}`),
        crewDayId,
        employeeId,
        fromTime,
        toTime,
      });
    }
  }
  return state;
}

/** Saved crew_days when the date has any. Otherwise crews inferred from who worked together. */
export function buildCrewBoardDay(input: {
  nzDate: string;
  saved: AllocationState;
  jobs: readonly CrewDaySourceJob[];
  assignments: readonly CrewDayAssignment[];
}): CrewDayBoard {
  const onDate = input.jobs.filter((job) => jobBelongsOnCrewDate(job, input.nzDate, input.assignments));
  const jobs: CrewDayBoardJob[] = onDate.map((job) => ({
    id: job.id,
    startTime: resolvedStart(job, input.nzDate, input.assignments),
    employeeIds: staffIdsForJobOnDate(job.id, input.nzDate, input.assignments, job.fallbackEmployeeIds),
  }));
  jobs.sort((a, b) => (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99") || a.id.localeCompare(b.id));

  if (input.saved.crews.length > 0) {
    return { state: input.saved, derived: false, jobs };
  }
  return {
    state: deriveCrewsFromJobs(input.nzDate, jobs),
    derived: true,
    jobs,
  };
}

/** Jobs on this date that do not sit on any crew. */
export function unassignedJobIds(board: CrewDayBoard): string[] {
  return board.jobs
    .filter((job) => {
      const alloc: AllocJob = {
        id: job.id,
        startTime: job.startTime,
        estimatedHours: 2,
        assignedEmployeeIds: job.employeeIds,
      };
      return displayCrewId(alloc, board.state) == null;
    })
    .map((job) => job.id);
}
