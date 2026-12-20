/**
 * Per-business AI receptionist rules: answer routing, business/quote hours,
 * and site-visit slot calculation. Pure functions so Twilio webhooks, the
 * Realtime agent, and unit tests share one implementation.
 */
import { fromZonedTime, formatInTimeZone } from "date-fns-tz";

export const VOICE_AGENT_ANSWER_MODES = ["ivr", "missed_after_hours", "always", "off"] as const;
export type VoiceAgentAnswerMode = (typeof VOICE_AGENT_ANSWER_MODES)[number];

export const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

export interface DayHours {
  enabled: boolean;
  start: string; // HH:MM 24h
  end: string;
}

export type WeeklyHours = Record<WeekdayKey, DayHours>;

export interface BusyInterval {
  start: string; // ISO UTC
  end: string;
}

export interface OpenSlot {
  start: string; // ISO UTC
  end: string;
  label: string; // spoken/local label
}

export const DEFAULT_TIMEZONE = "Pacific/Auckland";
export const DEFAULT_SLOT_MINUTES = 30;
export const DEFAULT_TRAVEL_BUFFER_MINUTES = 15;
export const DEFAULT_LOOKAHEAD_DAYS = 10;
export const DEFAULT_MAX_SLOTS = 8;
export const MIN_LEAD_MINUTES = 60;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const DEFAULT_WEEKDAY_HOURS: WeeklyHours = {
  sun: { enabled: false, start: "08:00", end: "17:00" },
  mon: { enabled: true, start: "08:00", end: "17:00" },
  tue: { enabled: true, start: "08:00", end: "17:00" },
  wed: { enabled: true, start: "08:00", end: "17:00" },
  thu: { enabled: true, start: "08:00", end: "17:00" },
  fri: { enabled: true, start: "08:00", end: "17:00" },
  sat: { enabled: false, start: "08:00", end: "17:00" },
};

export function isAnswerMode(value: unknown): value is VoiceAgentAnswerMode {
  return typeof value === "string" && (VOICE_AGENT_ANSWER_MODES as readonly string[]).includes(value);
}

export function normalizeAnswerMode(value: unknown, enabled: boolean): VoiceAgentAnswerMode {
  if (!enabled) return "off";
  if (isAnswerMode(value)) return value;
  // Existing businesses that turned the assistant on before receptionist
  // modes shipped keep the IVR menu the smoke test and current callers use.
  return "ivr";
}

function asDayHours(raw: unknown, fallback: DayHours): DayHours {
  if (!raw || typeof raw !== "object") return { ...fallback };
  const row = raw as Record<string, unknown>;
  const start = typeof row.start === "string" && HHMM.test(row.start) ? row.start : fallback.start;
  const end = typeof row.end === "string" && HHMM.test(row.end) ? row.end : fallback.end;
  const enabled = typeof row.enabled === "boolean" ? row.enabled : fallback.enabled;
  return { enabled, start, end };
}

export function normalizeWeeklyHours(raw: unknown, fallback: WeeklyHours = DEFAULT_WEEKDAY_HOURS): WeeklyHours {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const hours = {} as WeeklyHours;
  for (const key of WEEKDAY_KEYS) {
    hours[key] = asDayHours(source[key], fallback[key]);
  }
  return hours;
}

export function resolveTimezone(value: unknown): string {
  const tz = typeof value === "string" ? value.trim() : "";
  if (!tz) return DEFAULT_TIMEZONE;
  try {
    Intl.DateTimeFormat("en-NZ", { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function weekdayKeyInZone(date: Date, timeZone: string): WeekdayKey {
  const short = formatInTimeZone(date, timeZone, "EEE").toLowerCase();
  const map: Record<string, WeekdayKey> = {
    sun: "sun",
    mon: "mon",
    tue: "tue",
    wed: "wed",
    thu: "thu",
    fri: "fri",
    sat: "sat",
  };
  return map[short] ?? "mon";
}

function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((part) => Number(part));
  return h * 60 + m;
}

function localMinutes(date: Date, timeZone: string): number {
  const hhmm = formatInTimeZone(date, timeZone, "HH:mm");
  return minutesOf(hhmm);
}

export function isWithinHours(now: Date, timeZone: string, hours: WeeklyHours): boolean {
  const tz = resolveTimezone(timeZone);
  const day = hours[weekdayKeyInZone(now, tz)];
  if (!day.enabled) return false;
  const current = localMinutes(now, tz);
  const start = minutesOf(day.start);
  const end = minutesOf(day.end);
  if (end <= start) return current >= start || current < end;
  return current >= start && current < end;
}

export type AnswerRoute = "dial" | "ivr" | "receptionist";

export interface AnswerRouteInput {
  enabled: boolean;
  answerMode: unknown;
  openaiConfigured: boolean;
  now: Date;
  timeZone: unknown;
  businessHours: unknown;
  forceDial?: boolean;
}

export function decideAnswerRoute(input: AnswerRouteInput): AnswerRoute {
  if (input.forceDial) return "dial";
  if (!input.enabled || !input.openaiConfigured) return "dial";
  const mode = normalizeAnswerMode(input.answerMode, true);
  if (mode === "off") return "dial";
  if (mode === "ivr") return "ivr";
  if (mode === "always") return "receptionist";
  const hours = normalizeWeeklyHours(input.businessHours);
  const tz = resolveTimezone(input.timeZone);
  return isWithinHours(input.now, tz, hours) ? "dial" : "receptionist";
}

export function shouldRouteMissedCallToReceptionist(input: {
  enabled: boolean;
  answerMode: unknown;
  openaiConfigured: boolean;
  dialStatus: string;
}): boolean {
  if (!input.enabled || !input.openaiConfigured) return false;
  const mode = normalizeAnswerMode(input.answerMode, true);
  if (mode !== "missed_after_hours" && mode !== "always") return false;
  const status = input.dialStatus.toLowerCase();
  return status === "no-answer" || status === "busy" || status === "failed" || status === "canceled" || status === "";
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function slotConflicts(
  slotStartMs: number,
  slotEndMs: number,
  busy: BusyInterval[],
  bufferMinutes: number,
): boolean {
  const bufferMs = Math.max(0, bufferMinutes) * 60_000;
  for (const event of busy) {
    const busyStart = new Date(event.start).getTime();
    const busyEnd = new Date(event.end).getTime();
    if (!Number.isFinite(busyStart) || !Number.isFinite(busyEnd)) continue;
    if (overlaps(slotStartMs, slotEndMs, busyStart - bufferMs, busyEnd + bufferMs)) {
      return true;
    }
  }
  return false;
}

export interface ComputeSlotsInput {
  now: Date;
  timeZone: unknown;
  quoteHours: unknown;
  slotMinutes?: number;
  bufferMinutes?: number;
  busy: BusyInterval[];
  lookaheadDays?: number;
  maxSlots?: number;
  minLeadMinutes?: number;
}

export function computeOpenSlots(input: ComputeSlotsInput): OpenSlot[] {
  const tz = resolveTimezone(input.timeZone);
  const hours = normalizeWeeklyHours(input.quoteHours);
  const slotMinutes = Math.min(Math.max(input.slotMinutes ?? DEFAULT_SLOT_MINUTES, 15), 120);
  const bufferMinutes = Math.min(Math.max(input.bufferMinutes ?? DEFAULT_TRAVEL_BUFFER_MINUTES, 0), 120);
  const lookaheadDays = Math.min(Math.max(input.lookaheadDays ?? DEFAULT_LOOKAHEAD_DAYS, 1), 21);
  const maxSlots = Math.min(Math.max(input.maxSlots ?? DEFAULT_MAX_SLOTS, 1), 20);
  const minLead = input.minLeadMinutes ?? MIN_LEAD_MINUTES;
  const earliest = input.now.getTime() + minLead * 60_000;
  const slots: OpenSlot[] = [];

  for (let dayOffset = 0; dayOffset < lookaheadDays && slots.length < maxSlots; dayOffset++) {
    const probe = new Date(input.now.getTime() + dayOffset * 24 * 60 * 60_000);
    const dateStr = formatInTimeZone(probe, tz, "yyyy-MM-dd");
    const noonUtc = fromZonedTime(`${dateStr}T12:00:00`, tz);
    const day = hours[weekdayKeyInZone(noonUtc, tz)];
    if (!day.enabled) continue;

    const startMin = minutesOf(day.start);
    const endMin = minutesOf(day.end);
    if (endMin <= startMin) continue;

    for (let cursor = startMin; cursor + slotMinutes <= endMin && slots.length < maxSlots; cursor += slotMinutes) {
      const hh = String(Math.floor(cursor / 60)).padStart(2, "0");
      const mm = String(cursor % 60).padStart(2, "0");
      const start = fromZonedTime(`${dateStr}T${hh}:${mm}:00`, tz);
      const end = new Date(start.getTime() + slotMinutes * 60_000);
      if (start.getTime() < earliest) continue;
      if (slotConflicts(start.getTime(), end.getTime(), input.busy, bufferMinutes)) continue;
      slots.push({
        start: start.toISOString(),
        end: end.toISOString(),
        label: formatInTimeZone(start, tz, "EEEE d MMMM yyyy, h:mm a"),
      });
    }
  }

  return slots;
}

export function calendarUnavailableFallback(reason: string): {
  available: false;
  fallback: true;
  reason: string;
  instruction: string;
} {
  return {
    available: false,
    fallback: true,
    reason,
    instruction:
      "Google Calendar is unavailable. Ask for the caller's preferred days and times, capture them with capture_lead, and do not invent a booked slot.",
  };
}

export function formatSlotSmsWhen(startIso: string, timeZone: unknown): string {
  const tz = resolveTimezone(timeZone);
  return formatInTimeZone(new Date(startIso), tz, "EEEE d MMMM yyyy 'at' h:mm a");
}
