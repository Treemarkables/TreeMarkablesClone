/**
 * Match a spoken or typed dispatch line to one crew-board change.
 * Unmatched and ambiguous phrases come back as a message. Nothing here
 * applies the change.
 *
 * Run: node --experimental-strip-types --test shared/crewVoice.test.ts
 */
import { CREW_DAY_START, formatClock, formatClockLabel, isValidClock } from "./crewAllocation.ts";

export interface VoiceStaff {
  id: string;
  firstName: string;
  lastName?: string;
}

export interface VoiceCrew {
  id: string;
  name: string;
}

export interface VoiceJob {
  id: string;
  jobNumber?: string | null;
  title: string;
  address?: string | null;
}

export interface VoiceMember {
  employeeId: string;
  crewDayId: string;
}

export interface VoiceContext {
  staff: VoiceStaff[];
  crews: VoiceCrew[];
  jobs: VoiceJob[];
  /** Who is on a crew at the start of the day. */
  morningMembers: VoiceMember[];
}

export type VoiceAction =
  | { kind: "move"; employeeId: string; toCrewDayId: string; fromTime: null }
  | { kind: "join"; fromCrewDayId: string; intoCrewDayId: string; fromTime: string }
  | { kind: "assign"; jobId: string; crewDayId: string; startTime: string | null };

export type VoiceOutcome =
  | { ok: true; action: VoiceAction; line: string }
  | { ok: false; message: string };

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function staffLabel(person: VoiceStaff): string {
  const first = person.firstName.trim();
  const last = (person.lastName ?? "").trim();
  return last ? `${first} ${last}` : first;
}

function matchStaff(spoken: string, staff: VoiceStaff[]): { kind: "one"; person: VoiceStaff } | { kind: "many"; label: string } | { kind: "none" } {
  const needle = normalize(spoken).replace(/^the /, "");
  if (!needle) return { kind: "none" };
  const hits: VoiceStaff[] = [];
  for (const person of staff) {
    const first = normalize(person.firstName);
    const last = normalize(person.lastName ?? "");
    const full = normalize(staffLabel(person));
    if (needle === full || needle === first || (last && needle === last)) hits.push(person);
  }
  if (hits.length === 1) return { kind: "one", person: hits[0] };
  if (hits.length > 1) return { kind: "many", label: hits[0].firstName.trim() };
  return { kind: "none" };
}

function matchCrew(spoken: string, crews: VoiceCrew[]): { kind: "one"; crew: VoiceCrew } | { kind: "many" } | { kind: "none" } {
  const needle = normalize(spoken);
  if (!needle) return { kind: "none" };
  const exact = crews.filter((crew) => normalize(crew.name) === needle);
  if (exact.length === 1) return { kind: "one", crew: exact[0] };
  if (exact.length > 1) return { kind: "many" };
  const short = crews.filter((crew) => {
    const name = normalize(crew.name);
    const rest = name.replace(/^crew /, "");
    return rest !== name && (needle === rest || needle === `crew ${rest}`);
  });
  if (short.length === 1) return { kind: "one", crew: short[0] };
  if (short.length > 1) return { kind: "many" };
  return { kind: "none" };
}

function matchJob(spoken: string, jobs: VoiceJob[]): { kind: "one"; job: VoiceJob } | { kind: "many"; message: string } | { kind: "none" } {
  let needle = normalize(spoken).replace(/^the /, "").replace(/^job /, "");
  if (!needle) return { kind: "none" };
  const byNumber = jobs.filter((job) => job.jobNumber && normalize(job.jobNumber) === needle);
  if (byNumber.length === 1) return { kind: "one", job: byNumber[0] };
  if (byNumber.length > 1) return { kind: "many", message: `More than one job is numbered ${needle}.` };
  if (/^\d+$/.test(needle)) {
    const prefixed = jobs.filter((job) => job.jobNumber && normalize(job.jobNumber).startsWith(needle));
    if (prefixed.length > 1) {
      return { kind: "many", message: `${needle} matches more than one job. Say the full number.` };
    }
  }
  const byTitle = jobs.filter((job) => {
    const title = normalize(job.title);
    const address = normalize(job.address ?? "");
    return title === needle || (needle.length >= 4 && (title.includes(needle) || address.includes(needle)));
  });
  if (byTitle.length === 1) return { kind: "one", job: byTitle[0] };
  if (byTitle.length > 1) return { kind: "many", message: `More than one job matches “${spoken.trim()}”. Say the job number.` };
  return { kind: "none" };
}

function parseSpokenTime(raw: string): { ok: true; clock: string } | { ok: false; message: string } {
  const compact = raw.toLowerCase().replace(/\s+/g, "");
  const match = /^(\d{1,2})(?::(\d{2}))?(am|pm)?$/.exec(compact);
  if (!match) return { ok: false, message: "Say a time like 1pm." };
  let hours = Number(match[1]);
  const minutes = match[2] ? Number(match[2]) : 0;
  const meridiem = match[3];
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || minutes > 59) {
    return { ok: false, message: "Say a time like 1pm." };
  }
  if (meridiem) {
    if (hours < 1 || hours > 12) return { ok: false, message: "Say a time like 1pm." };
    if (meridiem === "pm" && hours !== 12) hours += 12;
    if (meridiem === "am" && hours === 12) hours = 0;
  } else if (hours <= 12) {
    return { ok: false, message: "Say am or pm, like 1pm." };
  } else if (hours > 23) {
    return { ok: false, message: "Say a time like 1pm." };
  }
  const clock = formatClock(hours * 60 + minutes);
  if (!isValidClock(clock)) return { ok: false, message: "Say a time like 1pm." };
  return { ok: true, clock };
}

function peelTime(text: string): { rest: string; clock: string | null; error: string | null } {
  const match = /^(.*?)(?:\s+(?:at|from)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?|\d{1,2}:\d{2}))$/.exec(text);
  if (!match) return { rest: text, clock: null, error: null };
  const parsed = parseSpokenTime(match[2]);
  if (!parsed.ok) return { rest: match[1].trim(), clock: null, error: parsed.message };
  return { rest: match[1].trim(), clock: parsed.clock, error: null };
}

function morningCrew(employeeId: string, ctx: VoiceContext): { kind: "one"; crew: VoiceCrew } | { kind: "none" } | { kind: "many" } {
  const ids = ctx.morningMembers.filter((member) => member.employeeId === employeeId).map((member) => member.crewDayId);
  const unique = Array.from(new Set(ids));
  if (unique.length === 0) return { kind: "none" };
  if (unique.length > 1) return { kind: "many" };
  const crew = ctx.crews.find((item) => item.id === unique[0]);
  return crew ? { kind: "one", crew } : { kind: "none" };
}

function jobLabel(job: VoiceJob): string {
  const number = job.jobNumber?.trim();
  const title = job.title.trim() || "Job";
  return number ? `job ${number}, ${title}` : title;
}

function moveLine(person: VoiceStaff, from: VoiceCrew | null, to: VoiceCrew): string {
  const name = person.firstName.trim();
  if (from) return `Move ${name} from ${from.name} → ${to.name} for today?`;
  return `Put ${name} on ${to.name} for today?`;
}

export function interpretCrewCommand(text: string, ctx: VoiceContext): VoiceOutcome {
  const cleaned = peelTime(normalize(text).replace(/\bfor today\b/g, " today ").replace(/\s+/g, " ").trim());
  if (cleaned.error) return { ok: false, message: cleaned.error };
  let phrase = cleaned.rest.replace(/\btoday\b/g, " ").replace(/\s+/g, " ").trim();
  const clock = cleaned.clock;

  if (!phrase) return { ok: false, message: "Say a command, like “Move Eli to Crew A”." };

  if (/^(run|work) as one crew$/.test(phrase)) {
    if (ctx.crews.length === 1) return { ok: false, message: "There is already one crew today." };
    if (ctx.crews.length !== 2) {
      return { ok: false, message: "Say which two crews to combine." };
    }
    const [from, into] = [...ctx.crews];
    return {
      ok: true,
      action: { kind: "join", fromCrewDayId: from.id, intoCrewDayId: into.id, fromTime: CREW_DAY_START },
      line: `${from.name} joins ${into.name} from ${formatClockLabel(CREW_DAY_START)}, as one crew?`,
    };
  }

  const combine = /^(?:combine|join|merge) (.+) and (.+)$/.exec(phrase);
  if (combine) {
    if (!clock) return { ok: false, message: "Say when they join, like at 1pm." };
    const left = matchCrew(combine[1], ctx.crews);
    const right = matchCrew(combine[2], ctx.crews);
    if (left.kind === "many" || right.kind === "many") {
      return { ok: false, message: "More than one crew matches that. Say the crew name." };
    }
    if (left.kind !== "one" || right.kind !== "one") {
      return { ok: false, message: "Those crew names are not on this day." };
    }
    if (left.crew.id === right.crew.id) return { ok: false, message: "Pick two different crews." };
    return {
      ok: true,
      action: { kind: "join", fromCrewDayId: left.crew.id, intoCrewDayId: right.crew.id, fromTime: clock },
      line: `${left.crew.name} joins ${right.crew.name} from ${formatClockLabel(clock)}?`,
    };
  }

  const directed = /^(?:move|put|send|shift|assign|book|give) (.+)$/.exec(phrase);
  if (!directed) {
    return { ok: false, message: "Couldn't match that. Try “Move Eli to Crew A” or “Assign job 4436 to Crew A”." };
  }

  let body = directed[1];
  let fromSpoken: string | null = null;
  const fromTo = /^(.+?) from (.+?) (?:to|on|onto) (.+)$/.exec(body);
  const plain = fromTo ? null : /^(.+?) (?:to|on|onto) (.+)$/.exec(body);
  if (!fromTo && !plain) {
    return { ok: false, message: "Couldn't match that. Try “Move Eli to Crew A” or “Assign job 4436 to Crew A”." };
  }
  let subject = "";
  let target = "";
  if (fromTo) {
    subject = fromTo[1];
    fromSpoken = fromTo[2];
    target = fromTo[3];
  } else if (plain) {
    subject = plain[1];
    target = plain[2];
  }

  const crewHit = matchCrew(target, ctx.crews);
  if (crewHit.kind === "many") return { ok: false, message: "More than one crew matches that. Say the crew name." };
  if (crewHit.kind !== "one") return { ok: false, message: `No crew called “${target.trim()}” is on this day.` };

  const personHit = matchStaff(subject, ctx.staff);
  if (personHit.kind === "many") {
    return { ok: false, message: `Two people match ${personHit.label}. Say a full name.` };
  }
  if (personHit.kind === "one") {
    if (clock) {
      return { ok: false, message: "To move someone from a time, use their chip on the board. This command moves them for the whole day." };
    }
    const home = morningCrew(personHit.person.id, ctx);
    if (home.kind === "many") {
      return { ok: false, message: `${personHit.person.firstName.trim()} is on more than one crew this morning. Move them from the board.` };
    }
    if (fromSpoken) {
      const fromCrew = matchCrew(fromSpoken, ctx.crews);
      if (fromCrew.kind !== "one") return { ok: false, message: `No crew called “${fromSpoken.trim()}” is on this day.` };
      if (home.kind !== "one" || home.crew.id !== fromCrew.crew.id) {
        const actual = home.kind === "one" ? home.crew.name : "unassigned";
        return { ok: false, message: `${personHit.person.firstName.trim()} is ${actual === "unassigned" ? "not on a crew" : `on ${actual}`}, not ${fromCrew.crew.name}.` };
      }
    }
    if (home.kind === "one" && home.crew.id === crewHit.crew.id) {
      return { ok: false, message: `${personHit.person.firstName.trim()} is already on ${crewHit.crew.name}.` };
    }
    return {
      ok: true,
      action: { kind: "move", employeeId: personHit.person.id, toCrewDayId: crewHit.crew.id, fromTime: null },
      line: moveLine(personHit.person, home.kind === "one" ? home.crew : null, crewHit.crew),
    };
  }

  const jobHit = matchJob(subject, ctx.jobs);
  if (jobHit.kind === "many") return { ok: false, message: jobHit.message };
  if (jobHit.kind !== "one") {
    return { ok: false, message: `Couldn't match “${subject.trim()}” to a person or a job on this day.` };
  }
  const when = clock ? formatClockLabel(clock) : "the next free time";
  return {
    ok: true,
    action: { kind: "assign", jobId: jobHit.job.id, crewDayId: crewHit.crew.id, startTime: clock },
    line: `Assign ${jobLabel(jobHit.job)} to ${crewHit.crew.name} at ${when}?`,
  };
}
