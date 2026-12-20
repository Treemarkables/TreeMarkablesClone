/**
 * Resolve the business Google Calendar and run site-visit lookup/booking.
 * Leaves the Inflow dispatch board untouched.
 */
import type { calendar_v3 } from "googleapis";
import type { BusinessSettings } from "@shared/schema";
import type { BusyInterval } from "@shared/voiceReceptionist";
import { googleCalendarService } from "./googleCalendarService";
import { getActiveConnectionsForBusiness, getClientForConnection } from "./googleCalendarSync";
import {
  bookSiteVisit as bookSiteVisitWithAdapter,
  checkSiteVisitSlots as checkSiteVisitSlotsWithAdapter,
  type BookedVisit,
  type CalendarAdapter,
  type CalendarLookupResult,
} from "./voiceReceptionistBooking";

export type { BookedVisit, CalendarAdapter, CalendarLookupResult };

async function listBusyOnClient(
  calendar: calendar_v3.Calendar,
  calendarId: string,
  startIso: string,
  endIso: string,
): Promise<BusyInterval[]> {
  try {
    const freeBusy = await calendar.freebusy.query({
      requestBody: {
        timeMin: startIso,
        timeMax: endIso,
        items: [{ id: calendarId }],
      },
    });
    const blocks = freeBusy.data.calendars?.[calendarId]?.busy ?? [];
    if (blocks.length > 0) {
      return blocks
        .filter((block) => block.start && block.end)
        .map((block) => ({
          start: new Date(block.start as string).toISOString(),
          end: new Date(block.end as string).toISOString(),
        }));
    }
  } catch (err) {
    console.warn("🎙️ Receptionist calendar free/busy failed, falling back to event list:", err);
  }

  const events: BusyInterval[] = [];
  let pageToken: string | undefined;
  do {
    const response = await calendar.events.list({
      calendarId,
      timeMin: startIso,
      timeMax: endIso,
      singleEvents: true,
      orderBy: "startTime",
      maxResults: 250,
      pageToken,
    });
    for (const item of response.data.items ?? []) {
      const start = item.start?.dateTime || item.start?.date;
      const end = item.end?.dateTime || item.end?.date;
      if (!start || !end) continue;
      events.push({
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
      });
    }
    pageToken = response.data.nextPageToken ?? undefined;
  } while (pageToken);
  return events;
}

export async function resolveCalendarAdapter(
  settings: BusinessSettings | null,
): Promise<CalendarAdapter | null> {
  const calendarId = (settings?.voiceAgentCalendarId || "primary").trim() || "primary";
  const businessId = settings?.businessId ?? null;

  if (businessId) {
    try {
      const connections = await getActiveConnectionsForBusiness(businessId);
      const conn = connections[0];
      if (conn) {
        const client = await getClientForConnection(conn);
        const targetId = calendarId === "primary" ? conn.calendarId || "primary" : calendarId;
        return {
          calendarId: targetId,
          source: "connection",
          listBusy: (startIso, endIso) => listBusyOnClient(client, targetId, startIso, endIso),
          createEvent: async (input) => {
            const response = await client.events.insert({
              calendarId: targetId,
              requestBody: {
                summary: input.summary,
                description: input.description,
                location: input.location,
                start: { dateTime: input.start.toISOString(), timeZone: input.timeZone },
                end: { dateTime: input.end.toISOString(), timeZone: input.timeZone },
                reminders: {
                  useDefault: false,
                  overrides: [
                    { method: "popup", minutes: 30 },
                    { method: "email", minutes: 24 * 60 },
                  ],
                },
              },
            });
            return response.data.id || null;
          },
        };
      }
    } catch (err) {
      console.error("🎙️ Receptionist calendar connection lookup failed:", err);
    }
  }

  try {
    await googleCalendarService.freeBusy(
      new Date().toISOString(),
      new Date(Date.now() + 60_000).toISOString(),
      calendarId,
    );
    return {
      calendarId,
      source: "legacy",
      listBusy: async (startIso, endIso) => {
        try {
          return await googleCalendarService.freeBusy(startIso, endIso, calendarId);
        } catch {
          const events = await googleCalendarService.listEvents(startIso, endIso);
          return events.map((event) => ({ start: event.start, end: event.end }));
        }
      },
      createEvent: async (input) =>
        googleCalendarService.createEvent({
          summary: input.summary,
          description: input.description,
          location: input.location,
          startTime: input.start,
          endTime: input.end,
        }),
    };
  } catch (err) {
    console.warn("🎙️ Receptionist legacy Google Calendar unavailable:", err);
    return null;
  }
}

export async function checkSiteVisitSlots(
  settings: BusinessSettings | null,
  adapter?: CalendarAdapter | null,
): Promise<CalendarLookupResult> {
  const resolved = adapter === undefined ? await resolveCalendarAdapter(settings) : adapter;
  return checkSiteVisitSlotsWithAdapter(settings, resolved);
}

export async function bookSiteVisit(input: {
  settings: BusinessSettings | null;
  startIso: string;
  callerName: string;
  callerPhone: string;
  address: string;
  jobSummary: string;
  adapter?: CalendarAdapter | null;
}): Promise<BookedVisit> {
  const resolved = input.adapter === undefined ? await resolveCalendarAdapter(input.settings) : input.adapter;
  return bookSiteVisitWithAdapter({ ...input, adapter: resolved });
}
