/**
 * Adapter-based site-visit lookup and booking. Kept free of database imports
 * so unit tests can inject a fake calendar and cover the fallback path.
 */
import type { BusinessSettings } from "@shared/schema";
import {
  calendarUnavailableFallback,
  computeOpenSlots,
  resolveTimezone,
  type BusyInterval,
  type OpenSlot,
} from "@shared/voiceReceptionist";

export interface CalendarLookupResult {
  available: boolean;
  fallback: boolean;
  reason?: string;
  instruction?: string;
  slots?: OpenSlot[];
  calendarId?: string;
  source?: "connection" | "legacy";
}

export interface BookedVisit {
  booked: boolean;
  fallback: boolean;
  reason?: string;
  instruction?: string;
  eventId?: string | null;
  start?: string;
  end?: string;
  label?: string;
}

export interface CalendarAdapter {
  listBusy(startIso: string, endIso: string): Promise<BusyInterval[]>;
  createEvent(input: {
    summary: string;
    description: string;
    location: string;
    start: Date;
    end: Date;
    timeZone: string;
  }): Promise<string | null>;
  calendarId: string;
  source: "connection" | "legacy";
}

export async function checkSiteVisitSlots(
  settings: BusinessSettings | null,
  adapter: CalendarAdapter | null,
): Promise<CalendarLookupResult> {
  if (!adapter) {
    return calendarUnavailableFallback("Google Calendar is not connected");
  }

  const now = new Date();
  const end = new Date(now.getTime() + 14 * 24 * 60 * 60_000);
  try {
    const busy = await adapter.listBusy(now.toISOString(), end.toISOString());
    const slots = computeOpenSlots({
      now,
      timeZone: settings?.voiceAgentTimezone,
      quoteHours: settings?.voiceAgentQuoteHours,
      slotMinutes: settings?.voiceAgentSlotMinutes ?? 30,
      bufferMinutes: settings?.voiceAgentTravelBufferMinutes ?? 15,
      busy,
    });
    return {
      available: true,
      fallback: false,
      slots,
      calendarId: adapter.calendarId,
      source: adapter.source,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Calendar lookup failed";
    return calendarUnavailableFallback(reason);
  }
}

export async function bookSiteVisit(input: {
  settings: BusinessSettings | null;
  startIso: string;
  callerName: string;
  callerPhone: string;
  address: string;
  jobSummary: string;
  adapter: CalendarAdapter | null;
}): Promise<BookedVisit> {
  if (!input.adapter) {
    return {
      booked: false,
      ...calendarUnavailableFallback("Google Calendar is not connected"),
    };
  }

  const slotMinutes = Math.min(Math.max(input.settings?.voiceAgentSlotMinutes ?? 30, 15), 120);
  const start = new Date(input.startIso);
  if (!Number.isFinite(start.getTime())) {
    return {
      booked: false,
      fallback: true,
      reason: "Invalid slot start",
      instruction: "Ask the caller to pick one of the offered times, or capture their preferred days and times.",
    };
  }
  const end = new Date(start.getTime() + slotMinutes * 60_000);
  const timeZone = resolveTimezone(input.settings?.voiceAgentTimezone);
  const name = input.callerName.trim() || "Caller";
  const summary = `Site visit: ${name}${input.address ? ` — ${input.address}` : ""}`;
  const description = [
    `Booked by the AI receptionist.`,
    `Name: ${name}`,
    `Phone: ${input.callerPhone || "unknown"}`,
    `Address: ${input.address || "not given"}`,
    `Job: ${input.jobSummary || "Quote visit"}`,
  ].join("\n");

  try {
    const windowStart = new Date(start.getTime() - 2 * 60 * 60_000).toISOString();
    const windowEnd = new Date(end.getTime() + 2 * 60 * 60_000).toISOString();
    const busy = await input.adapter.listBusy(windowStart, windowEnd);
    const stillOpen = computeOpenSlots({
      now: new Date(start.getTime() - 2 * 60 * 60_000),
      timeZone,
      quoteHours: input.settings?.voiceAgentQuoteHours,
      slotMinutes,
      bufferMinutes: input.settings?.voiceAgentTravelBufferMinutes ?? 15,
      busy,
      lookaheadDays: 1,
      maxSlots: 20,
      minLeadMinutes: 0,
    }).some((slot) => slot.start === start.toISOString());
    if (!stillOpen) {
      return {
        booked: false,
        fallback: false,
        reason: "That time is no longer free",
        instruction: "Offer another open slot from check_site_visit_slots.",
      };
    }

    const eventId = await input.adapter.createEvent({
      summary,
      description,
      location: input.address,
      start,
      end,
      timeZone,
    });
    if (!eventId) {
      return {
        booked: false,
        ...calendarUnavailableFallback("Calendar booking failed"),
      };
    }
    return {
      booked: true,
      fallback: false,
      eventId,
      start: start.toISOString(),
      end: end.toISOString(),
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Calendar booking failed";
    return {
      booked: false,
      ...calendarUnavailableFallback(reason),
    };
  }
}
