/**
 * Run: npx tsx --test shared/voiceReceptionist.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fromZonedTime } from "date-fns-tz";
import {
  DEFAULT_WEEKDAY_HOURS,
  calendarUnavailableFallback,
  computeOpenSlots,
  decideAnswerRoute,
  isWithinHours,
  shouldRouteMissedCallToReceptionist,
  slotConflicts,
} from "./voiceReceptionist.ts";

const TZ = "Pacific/Auckland";

function nz(date: string, time: string): Date {
  return fromZonedTime(`${date}T${time}:00`, TZ);
}

describe("after-hours routing", () => {
  it("treats Monday 10:00 NZ as business hours", () => {
    assert.equal(isWithinHours(nz("2026-12-21", "10:00"), TZ, DEFAULT_WEEKDAY_HOURS), true);
  });

  it("treats Monday 19:00 NZ as after hours", () => {
    assert.equal(isWithinHours(nz("2026-12-21", "19:00"), TZ, DEFAULT_WEEKDAY_HOURS), false);
  });

  it("treats Saturday as after hours with the default week", () => {
    assert.equal(isWithinHours(nz("2026-12-19", "10:00"), TZ, DEFAULT_WEEKDAY_HOURS), false);
  });

  it("rings first during hours in missed_after_hours mode", () => {
    const route = decideAnswerRoute({
      enabled: true,
      answerMode: "missed_after_hours",
      openaiConfigured: true,
      now: nz("2026-12-21", "10:00"),
      timeZone: TZ,
      businessHours: DEFAULT_WEEKDAY_HOURS,
    });
    assert.equal(route, "dial");
  });

  it("sends after-hours callers straight to the receptionist", () => {
    const route = decideAnswerRoute({
      enabled: true,
      answerMode: "missed_after_hours",
      openaiConfigured: true,
      now: nz("2026-12-21", "19:30"),
      timeZone: TZ,
      businessHours: DEFAULT_WEEKDAY_HOURS,
    });
    assert.equal(route, "receptionist");
  });

  it("keeps the IVR menu as the default enabled mode", () => {
    const route = decideAnswerRoute({
      enabled: true,
      answerMode: null,
      openaiConfigured: true,
      now: nz("2026-12-21", "10:00"),
      timeZone: TZ,
      businessHours: DEFAULT_WEEKDAY_HOURS,
    });
    assert.equal(route, "ivr");
  });

  it("routes unanswered rings to the receptionist in missed_after_hours mode", () => {
    assert.equal(
      shouldRouteMissedCallToReceptionist({
        enabled: true,
        answerMode: "missed_after_hours",
        openaiConfigured: true,
        dialStatus: "no-answer",
      }),
      true,
    );
    assert.equal(
      shouldRouteMissedCallToReceptionist({
        enabled: true,
        answerMode: "missed_after_hours",
        openaiConfigured: true,
        dialStatus: "busy",
      }),
      true,
    );
    assert.equal(
      shouldRouteMissedCallToReceptionist({
        enabled: true,
        answerMode: "ivr",
        openaiConfigured: true,
        dialStatus: "no-answer",
      }),
      false,
    );
  });
});

describe("slot availability", () => {
  const mondayMorning = nz("2026-12-21", "07:00");

  it("filters slots that overlap a busy event", () => {
    const busyStart = nz("2026-12-21", "09:00").toISOString();
    const busyEnd = nz("2026-12-21", "10:00").toISOString();
    const slots = computeOpenSlots({
      now: mondayMorning,
      timeZone: TZ,
      quoteHours: DEFAULT_WEEKDAY_HOURS,
      slotMinutes: 30,
      bufferMinutes: 0,
      busy: [{ start: busyStart, end: busyEnd }],
      lookaheadDays: 1,
      maxSlots: 20,
      minLeadMinutes: 0,
    });
    const labels = slots.map((s) => s.label);
    assert.equal(labels.some((label) => label.includes("9:00 AM")), false);
    assert.equal(labels.some((label) => label.includes("9:30 AM")), false);
    assert.equal(labels.some((label) => label.includes("10:00 AM")), true);
    assert.equal(labels.some((label) => label.includes("8:00 AM")), true);
  });

  it("applies the travel buffer on both sides of a busy event", () => {
    const busyStart = nz("2026-12-21", "10:00").toISOString();
    const busyEnd = nz("2026-12-21", "10:30").toISOString();
    assert.equal(
      slotConflicts(
        nz("2026-12-21", "09:30").getTime(),
        nz("2026-12-21", "10:00").getTime(),
        [{ start: busyStart, end: busyEnd }],
        15,
      ),
      true,
    );
    const slots = computeOpenSlots({
      now: mondayMorning,
      timeZone: TZ,
      quoteHours: DEFAULT_WEEKDAY_HOURS,
      slotMinutes: 30,
      bufferMinutes: 15,
      busy: [{ start: busyStart, end: busyEnd }],
      lookaheadDays: 1,
      maxSlots: 20,
      minLeadMinutes: 0,
    });
    const labels = slots.map((s) => s.label);
    assert.equal(labels.some((label) => label.includes("9:30 AM")), false);
    assert.equal(labels.some((label) => label.includes("10:00 AM")), false);
    assert.equal(labels.some((label) => label.includes("10:30 AM")), false);
    assert.equal(labels.some((label) => label.includes("9:00 AM")), true);
    assert.equal(labels.some((label) => label.includes("11:00 AM")), true);
  });

  it("does not offer quote slots outside quote-visit hours", () => {
    const slots = computeOpenSlots({
      now: mondayMorning,
      timeZone: TZ,
      quoteHours: DEFAULT_WEEKDAY_HOURS,
      slotMinutes: 30,
      bufferMinutes: 15,
      busy: [],
      lookaheadDays: 1,
      maxSlots: 20,
      minLeadMinutes: 0,
    });
    assert.equal(slots.some((s) => s.label.includes("7:30 AM")), false);
    assert.equal(slots.some((s) => s.label.includes("5:00 PM")), false);
    assert.equal(slots[0]?.label.includes("8:00 AM"), true);
  });
});

describe("calendar booking fallback", () => {
  it("tells the agent to capture preferred times when lookup fails", () => {
    const fallback = calendarUnavailableFallback("Google Calendar not connected");
    assert.equal(fallback.available, false);
    assert.equal(fallback.fallback, true);
    assert.match(fallback.instruction, /preferred days and times/);
    assert.match(fallback.reason, /not connected/);
  });
});
