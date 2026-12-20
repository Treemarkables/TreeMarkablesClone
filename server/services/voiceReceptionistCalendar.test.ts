/**
 * Run: npx tsx --test server/services/voiceReceptionistCalendar.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { BusinessSettings } from "@shared/schema";
import { bookSiteVisit, checkSiteVisitSlots, type CalendarAdapter } from "./voiceReceptionistBooking.ts";

const settings = {
  voiceAgentTimezone: "Pacific/Auckland",
  voiceAgentQuoteHours: {
    sun: { enabled: false, start: "08:00", end: "17:00" },
    mon: { enabled: true, start: "08:00", end: "17:00" },
    tue: { enabled: true, start: "08:00", end: "17:00" },
    wed: { enabled: true, start: "08:00", end: "17:00" },
    thu: { enabled: true, start: "08:00", end: "17:00" },
    fri: { enabled: true, start: "08:00", end: "17:00" },
    sat: { enabled: false, start: "08:00", end: "17:00" },
  },
  voiceAgentSlotMinutes: 30,
  voiceAgentTravelBufferMinutes: 15,
} as BusinessSettings;

describe("calendar booking fallback", () => {
  it("returns preferred-time capture when no calendar is connected", async () => {
    const result = await checkSiteVisitSlots(settings, null);
    assert.equal(result.available, false);
    assert.equal(result.fallback, true);
    assert.match(result.instruction || "", /preferred days and times/);
  });

  it("returns preferred-time capture when lookup throws", async () => {
    const adapter: CalendarAdapter = {
      calendarId: "primary",
      source: "legacy",
      listBusy: async () => {
        throw new Error("upstream timeout");
      },
      createEvent: async () => "evt_1",
    };
    const result = await checkSiteVisitSlots(settings, adapter);
    assert.equal(result.fallback, true);
    assert.match(result.reason || "", /upstream timeout/);
  });

  it("does not crash booking when createEvent fails", async () => {
    const adapter: CalendarAdapter = {
      calendarId: "primary",
      source: "legacy",
      listBusy: async () => [],
      createEvent: async () => null,
    };
    const lookup = await checkSiteVisitSlots(settings, adapter);
    assert.equal(lookup.available, true);
    const startIso = lookup.slots?.[0]?.start;
    assert.ok(startIso);
    const result = await bookSiteVisit({
      settings,
      startIso,
      callerName: "Alex",
      callerPhone: "+64211234567",
      address: "1 Queen Street",
      jobSummary: "Hedge trim",
      adapter,
    });
    assert.equal(result.booked, false);
    assert.equal(result.fallback, true);
  });
});
