/**
 * Daily crew board: who is on which crew at a clock time, including a
 * mid-day join, and which people a job should be assigned to.
 *
 * Job rows stay the source of truth (assignedTo / assignedTeam /
 * assignedStaffIds plus job_staff_assignments). This module only decides
 * the set of employee ids to write.
 *
 * Run: node --experimental-strip-types --test shared/crewAllocation.test.ts
 */
import { sanitizeJobEquipment, type JobEquipmentLabel } from "./jobEquipmentCatalogue.ts";

export const CREW_DAY_START = "07:00";
export const CREW_DAY_END = "17:00";
export const CREW_DAY_START_MINUTES = 7 * 60;
export const CREW_DAY_END_MINUTES = 17 * 60;
/** One truck-day. The board shows booked job hours against this. */
export const CREW_DAY_CAPACITY_HOURS = 8;

export const CREW_COLOURS = [
  "#2563EB",
  "#0D9488",
  "#7C3AED",
  "#D97706",
  "#DB2777",
  "#0F766E",
] as const;

export interface CrewDayRecord {
  id: string;
  nzDate: string;
  name: string;
  color: string;
  sortOrder: number;
}

export interface CrewMemberSegment {
  id: string;
  crewDayId: string;
  employeeId: string;
  /** Inclusive HH:MM. Null means the start of the day. */
  fromTime: string | null;
  /** Exclusive HH:MM. Null means the end of the day. */
  toTime: string | null;
}

export interface CrewMergeRecord {
  id: string;
  nzDate: string;
  fromCrewDayId: string;
  intoCrewDayId: string;
  /** Inclusive HH:MM. Jobs at or after this time use both crews. */
  fromTime: string;
}

export interface AllocationState {
  crews: CrewDayRecord[];
  members: CrewMemberSegment[];
  merges: CrewMergeRecord[];
}

export interface AllocJob {
  id: string;
  /** HH:MM on this NZ day, or null when the job is not booked today. */
  startTime: string | null;
  estimatedHours: number;
  assignedEmployeeIds: string[];
}

export interface CrewTemplateCrew {
  name: string;
  color: string;
  sortOrder: number;
  employeeIds: string[];
}

export interface JobCrewUpdate {
  jobId: string;
  employeeIds: string[];
}

export function parseClock(value: string | null | undefined, fallback = 0): number {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return fallback;
  const [hRaw, mRaw] = value.split(":");
  const hours = Number(hRaw);
  const minutes = Number(mRaw);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return fallback;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return fallback;
  return hours * 60 + minutes;
}

export function isValidClock(value: string): boolean {
  return /^\d{2}:\d{2}$/.test(value) && parseClock(value, -1) >= 0 && parseClock(value, -1) === clockOrNegative(value);
}

function clockOrNegative(value: string): number {
  if (!/^\d{2}:\d{2}$/.test(value)) return -1;
  const [hRaw, mRaw] = value.split(":");
  const hours = Number(hRaw);
  const minutes = Number(mRaw);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return -1;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return -1;
  return hours * 60 + minutes;
}

export function formatClock(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)));
  const hours = Math.floor(clamped / 60);
  const mins = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

export function formatClockLabel(clock: string): string {
  const mins = clockOrNegative(clock);
  if (mins < 0) return clock;
  const hours = Math.floor(mins / 60);
  const minutes = mins % 60;
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const suffix = hours < 12 ? "am" : "pm";
  return `${hour12}:${String(minutes).padStart(2, "0")}${suffix}`;
}

export function addHours(clock: string, hours: number): string {
  return formatClock(parseClock(clock) + Math.round(hours * 60));
}

export function nextCrewName(crews: { name: string }[]): string {
  const nums = crews
    .map((crew) => /^Crew (\d+)$/.exec(crew.name.trim())?.[1])
    .filter((value): value is string => Boolean(value))
    .map(Number);
  const next = nums.length > 0 ? Math.max(...nums) + 1 : crews.length + 1;
  return `Crew ${next}`;
}

export function nextCrewColor(crews: { color: string }[]): string {
  return CREW_COLOURS[crews.length % CREW_COLOURS.length];
}

function covers(segment: CrewMemberSegment, atMinutes: number): boolean {
  const from = segment.fromTime == null ? 0 : parseClock(segment.fromTime, 0);
  const to = segment.toTime == null ? 24 * 60 : parseClock(segment.toTime, 24 * 60);
  return atMinutes >= from && atMinutes < to;
}

/** People physically listed on this crew at a clock time, ignoring joins. */
export function membersOnCrewAt(
  crewId: string,
  atMinutes: number,
  members: CrewMemberSegment[],
): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const segment of members) {
    if (segment.crewDayId !== crewId) continue;
    if (!covers(segment, atMinutes)) continue;
    if (seen.has(segment.employeeId)) continue;
    seen.add(segment.employeeId);
    ids.push(segment.employeeId);
  }
  return ids;
}

/** Follow "joins into" hops that have already started by this time. */
export function mergeDestination(
  crewId: string,
  atMinutes: number,
  merges: CrewMergeRecord[],
): string {
  let current = crewId;
  const seen = new Set<string>();
  for (let hop = 0; hop < 6; hop += 1) {
    if (seen.has(current)) break;
    seen.add(current);
    const next = merges.find(
      (merge) => merge.fromCrewDayId === current && parseClock(merge.fromTime) <= atMinutes,
    );
    if (!next) break;
    current = next.intoCrewDayId;
  }
  return current;
}

function crewsThatFeed(homeId: string, atMinutes: number, merges: CrewMergeRecord[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string) => {
    for (const merge of merges) {
      if (merge.intoCrewDayId !== id) continue;
      if (parseClock(merge.fromTime) > atMinutes) continue;
      if (seen.has(merge.fromCrewDayId)) continue;
      seen.add(merge.fromCrewDayId);
      out.push(merge.fromCrewDayId);
      walk(merge.fromCrewDayId);
    }
  };
  walk(homeId);
  return out;
}

/**
 * People who should be written onto a job placed on `crewId` at this time.
 * After a join, dropping on either crew returns the combined people and the
 * destination crew id (the row the job is drawn on).
 */
export function assigneesAt(
  crewId: string,
  atMinutes: number,
  state: AllocationState,
): { homeCrewId: string; employeeIds: string[] } {
  const homeCrewId = mergeDestination(crewId, atMinutes, state.merges);
  const sortOf = new Map(state.crews.map((crew) => [crew.id, crew.sortOrder]));
  const feeders = crewsThatFeed(homeCrewId, atMinutes, state.merges).sort(
    (a, b) => (sortOf.get(a) ?? 0) - (sortOf.get(b) ?? 0),
  );
  const employeeIds: string[] = [];
  const seen = new Set<string>();
  for (const id of [homeCrewId, ...feeders]) {
    for (const employeeId of membersOnCrewAt(id, atMinutes, state.members)) {
      if (seen.has(employeeId)) continue;
      seen.add(employeeId);
      employeeIds.push(employeeId);
    }
  }
  return { homeCrewId, employeeIds };
}

function sameIds(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}

function isJoinDestination(crewId: string, atMinutes: number, merges: CrewMergeRecord[]): boolean {
  return merges.some(
    (merge) => merge.intoCrewDayId === crewId && parseClock(merge.fromTime) <= atMinutes,
  );
}

/**
 * Crew whose people overlap this job the most at its start.
 * When a join makes both crews match the same combined set, the crew that
 * was joined into wins — that is the row the job sits on, and undoing the
 * join puts the job back with that crew.
 */
export function bestHomeCrewId(job: AllocJob, state: AllocationState): string | null {
  if (!job.startTime) return null;
  const at = parseClock(job.startTime);
  let best: { id: string; overlap: number; sort: number; destination: boolean } | null = null;
  for (const crew of state.crews) {
    const people = new Set(assigneesAt(crew.id, at, state).employeeIds);
    const overlap = job.assignedEmployeeIds.filter((id) => people.has(id)).length;
    if (overlap === 0) continue;
    const candidate = {
      id: crew.id,
      overlap,
      sort: crew.sortOrder,
      destination: isJoinDestination(crew.id, at, state.merges),
    };
    if (!best || candidate.overlap > best.overlap) {
      best = candidate;
      continue;
    }
    if (candidate.overlap < best.overlap) continue;
    if (candidate.destination && !best.destination) {
      best = candidate;
      continue;
    }
    if (candidate.destination === best.destination && candidate.sort < best.sort) {
      best = candidate;
    }
  }
  return best?.id ?? null;
}

/** Row the job block is drawn on (the destination after a join). */
export function displayCrewId(job: AllocJob, state: AllocationState): string | null {
  const home = bestHomeCrewId(job, state);
  if (!home || !job.startTime) return home;
  return mergeDestination(home, parseClock(job.startTime), state.merges);
}

/**
 * After a join or a person moving, jobs already on a crew pick up the people
 * who are on that crew at the job's start. Jobs that were not on a crew are
 * left alone.
 */
export function planJobReassignments(
  before: AllocationState,
  after: AllocationState,
  jobs: AllocJob[],
): JobCrewUpdate[] {
  const updates: JobCrewUpdate[] = [];
  for (const job of jobs) {
    if (!job.startTime) continue;
    const home = bestHomeCrewId(job, before);
    if (!home) continue;
    const next = assigneesAt(home, parseClock(job.startTime), after).employeeIds;
    if (sameIds(next, job.assignedEmployeeIds)) continue;
    updates.push({ jobId: job.id, employeeIds: next });
  }
  return updates;
}

export function bookedHoursForCrew(crewId: string, jobs: AllocJob[], state: AllocationState): number {
  let total = 0;
  for (const job of jobs) {
    if (displayCrewId(job, state) !== crewId) continue;
    if (!(job.estimatedHours > 0)) continue;
    total += job.estimatedHours;
  }
  return Math.round(total * 10) / 10;
}

/** Where a job dropped on the crew name (not a time) should start. */
export function suggestStart(crewId: string, jobs: AllocJob[], state: AllocationState): string {
  let end = CREW_DAY_START_MINUTES;
  let any = false;
  for (const job of jobs) {
    if (displayCrewId(job, state) !== crewId || !job.startTime) continue;
    any = true;
    const finish = parseClock(job.startTime) + Math.round((job.estimatedHours > 0 ? job.estimatedHours : 2) * 60);
    if (finish > end) end = finish;
  }
  if (!any) return "07:30";
  const snapped = Math.ceil(end / 30) * 30;
  return formatClock(Math.min(16 * 60, Math.max(CREW_DAY_START_MINUTES, snapped)));
}

export function blockGeometry(startTime: string, hours: number): { left: number; width: number } {
  const start = parseClock(startTime, CREW_DAY_START_MINUTES);
  const duration = Math.max(30, Math.round((hours > 0 ? hours : 1) * 60));
  const span = CREW_DAY_END_MINUTES - CREW_DAY_START_MINUTES;
  const left = ((start - CREW_DAY_START_MINUTES) / span) * 100;
  const width = (duration / span) * 100;
  const clampedLeft = Math.max(0, Math.min(96, left));
  return {
    left: clampedLeft,
    width: Math.max(6, Math.min(100 - clampedLeft, width)),
  };
}

export function unassignedStaffIds(staffIds: string[], members: CrewMemberSegment[]): string[] {
  const assigned = new Set(members.map((segment) => segment.employeeId));
  return staffIds.filter((id) => !assigned.has(id));
}

function createsCycle(merges: CrewMergeRecord[]): boolean {
  const ids = Array.from(new Set(merges.flatMap((merge) => [merge.fromCrewDayId, merge.intoCrewDayId])));
  for (const start of ids) {
    const seen = new Set<string>();
    let current = start;
    for (let hop = 0; hop < merges.length + 1; hop += 1) {
      if (seen.has(current)) return true;
      seen.add(current);
      const next = merges
        .filter((merge) => merge.fromCrewDayId === current)
        .sort((a, b) => parseClock(a.fromTime) - parseClock(b.fromTime))[0];
      if (!next) break;
      current = next.intoCrewDayId;
    }
  }
  return false;
}

export function joinCrews(
  state: AllocationState,
  input: {
    fromCrewDayId: string;
    intoCrewDayId: string;
    fromTime: string;
    idFactory: () => string;
  },
): { ok: true; state: AllocationState } | { ok: false; message: string } {
  if (!isValidClock(input.fromTime)) {
    return { ok: false, message: "Pick a time like 1:00pm." };
  }
  if (input.fromCrewDayId === input.intoCrewDayId) {
    return { ok: false, message: "Pick two different crews." };
  }
  const from = state.crews.find((crew) => crew.id === input.fromCrewDayId);
  const into = state.crews.find((crew) => crew.id === input.intoCrewDayId);
  if (!from || !into) return { ok: false, message: "Those crews are not on this day." };
  const merges = state.merges.filter((merge) => merge.fromCrewDayId !== input.fromCrewDayId);
  merges.push({
    id: input.idFactory(),
    nzDate: from.nzDate,
    fromCrewDayId: input.fromCrewDayId,
    intoCrewDayId: input.intoCrewDayId,
    fromTime: input.fromTime,
  });
  if (createsCycle(merges)) {
    return { ok: false, message: "Those crews are already joining each other." };
  }
  return { ok: true, state: { ...state, merges } };
}

export function removeMerge(state: AllocationState, mergeId: string): AllocationState {
  return { ...state, merges: state.merges.filter((merge) => merge.id !== mergeId) };
}

/**
 * Move one person. `fromTime` null means the whole day. A clock time keeps
 * them on their morning crew until then, then on the destination.
 * `toCrewDayId` null puts them back in the unassigned tray from that time.
 */
export function movePerson(
  state: AllocationState,
  input: {
    employeeId: string;
    toCrewDayId: string | null;
    fromTime: string | null;
    idFactory: () => string;
  },
): { ok: true; state: AllocationState } | { ok: false; message: string } {
  if (input.toCrewDayId && !state.crews.some((crew) => crew.id === input.toCrewDayId)) {
    return { ok: false, message: "That crew is not on this day." };
  }
  if (input.fromTime != null && !isValidClock(input.fromTime)) {
    return { ok: false, message: "Pick a time like 1:00pm." };
  }
  const others = state.members.filter((segment) => segment.employeeId !== input.employeeId);
  const mine = state.members.filter((segment) => segment.employeeId === input.employeeId);
  const next: CrewMemberSegment[] = [...others];

  if (input.fromTime == null) {
    if (input.toCrewDayId) {
      next.push({
        id: input.idFactory(),
        crewDayId: input.toCrewDayId,
        employeeId: input.employeeId,
        fromTime: null,
        toTime: null,
      });
    }
    return { ok: true, state: { ...state, members: next } };
  }

  const at = parseClock(input.fromTime);
  for (const segment of mine) {
    const from = segment.fromTime == null ? 0 : parseClock(segment.fromTime);
    const to = segment.toTime == null ? 24 * 60 : parseClock(segment.toTime);
    if (to <= at) {
      next.push(segment);
      continue;
    }
    if (from >= at) continue;
    next.push({ ...segment, toTime: formatClock(at) });
  }
  if (input.toCrewDayId) {
    next.push({
      id: input.idFactory(),
      crewDayId: input.toCrewDayId,
      employeeId: input.employeeId,
      fromTime: formatClock(at),
      toTime: null,
    });
  }
  return { ok: true, state: { ...state, members: next } };
}

/**
 * Morning shape: who is on each crew at 7:00am. Joins are not part of the usual setup.
 * A crew nobody is on at 7am (an afternoon-only group) is left out — usual crews
 * and copy-yesterday are the trucks that leave in the morning.
 */
export function morningTemplate(state: AllocationState): CrewTemplateCrew[] {
  return [...state.crews]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map((crew) => ({
      name: crew.name,
      color: crew.color,
      sortOrder: crew.sortOrder,
      employeeIds: membersOnCrewAt(crew.id, CREW_DAY_START_MINUTES, state.members),
    }))
    .filter((crew) => crew.employeeIds.length > 0);
}

export function stateFromTemplate(
  nzDate: string,
  template: CrewTemplateCrew[],
  idFactory: () => string,
): AllocationState {
  const crews: CrewDayRecord[] = [];
  const members: CrewMemberSegment[] = [];
  template.forEach((crew, index) => {
    const id = idFactory();
    crews.push({
      id,
      nzDate,
      name: crew.name.trim() || `Crew ${index + 1}`,
      color: crew.color || nextCrewColor(crews),
      sortOrder: Number.isFinite(crew.sortOrder) ? crew.sortOrder : index,
    });
    const seen = new Set<string>();
    for (const employeeId of crew.employeeIds) {
      if (!employeeId || seen.has(employeeId)) continue;
      seen.add(employeeId);
      members.push({
        id: idFactory(),
        crewDayId: id,
        employeeId,
        fromTime: null,
        toTime: null,
      });
    }
  });
  return { crews, members, merges: [] };
}

export function parseTemplate(value: unknown): CrewTemplateCrew[] | null {
  if (!Array.isArray(value)) return null;
  const crews: CrewTemplateCrew[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object") return null;
    const record = row as Record<string, unknown>;
    if (typeof record.name !== "string" || typeof record.color !== "string") return null;
    const employeeIds = Array.isArray(record.employeeIds)
      ? record.employeeIds.filter((id): id is string => typeof id === "string" && id.length > 0)
      : [];
    crews.push({
      name: record.name,
      color: record.color,
      sortOrder: typeof record.sortOrder === "number" ? record.sortOrder : crews.length,
      employeeIds,
    });
  }
  return crews;
}

export function jobAssigneeIds(job: {
  assignedTo?: unknown;
  assignedTeam?: unknown;
  assignedStaffIds?: unknown;
}): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const list of [job.assignedTo, job.assignedTeam, job.assignedStaffIds]) {
    if (!Array.isArray(list)) continue;
    for (const value of list) {
      if (typeof value !== "string") continue;
      const id = value.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

/** Catalogue gear on the jobs drawn on this crew, in catalogue order, once each. */
export function crewGearLabels(
  crewId: string,
  jobs: Array<AllocJob & { equipment?: readonly string[] | null }>,
  state: AllocationState,
): JobEquipmentLabel[] {
  const raw: string[] = [];
  for (const job of jobs) {
    if (displayCrewId(job, state) !== crewId) continue;
    for (const label of job.equipment ?? []) raw.push(label);
  }
  return sanitizeJobEquipment(raw);
}
