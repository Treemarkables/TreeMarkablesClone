/**
 * Glance lines on a dispatch job card.
 *
 * Run: node --experimental-strip-types --test client/src/lib/dispatchCardGlance.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  dispatchCardIsPaid,
  dispatchGlanceJobTitle,
  dispatchGlancePlace,
  dispatchGlanceTitle,
  dispatchGlanceWhen,
} from "./dispatchCardGlance.ts";

describe("dispatch card glance", () => {
  it("leads with the customer, and keeps a distinct job title", () => {
    assert.equal(dispatchGlanceTitle("Gisborne District Council", "Remove oak"), "Gisborne District Council");
    assert.equal(dispatchGlanceJobTitle("Gisborne District Council", "Remove oak"), "Remove oak");
    assert.equal(dispatchGlanceJobTitle("Aroha Smith", "Aroha Smith"), null);
    assert.equal(dispatchGlanceTitle("", "Stump grind"), "Stump grind");
    assert.equal(dispatchGlanceJobTitle("", "Stump grind"), null);
  });

  it("shows street and suburb, not the whole address", () => {
    assert.equal(
      dispatchGlancePlace("34 Ferguson Drive, Gisborne, New Zealand"),
      "34 Ferguson Drive, Gisborne",
    );
    assert.equal(dispatchGlancePlace("Address not specified"), "No address");
    assert.equal(dispatchGlancePlace(""), "No address");
  });

  it("hides a time when the job has no booking", () => {
    assert.equal(
      dispatchGlanceWhen({ startTime: "2026-12-11T20:00:00.000Z", assignedTeam: [] }),
      null,
    );
  });

  it("formats a booked start in Pacific/Auckland", () => {
    // 2026-12-11 21:00 UTC is 10:00 am on 12 Dec in Auckland (NZDT, UTC+13).
    const label = dispatchGlanceWhen({
      scheduledDate: "2026-12-11T21:00:00.000Z",
      assignedTeam: [],
    });
    assert.equal(label, "Sat 12 Dec · 10:00 AM");
  });

  it("shows PAID from the fields already on the job row", () => {
    assert.equal(dispatchCardIsPaid({ xeroStatus: "paid" }), true);
    assert.equal(
      dispatchCardIsPaid({ paidAmount: "115", totalIncludingGst: "115" }),
      true,
    );
    assert.equal(
      dispatchCardIsPaid({ paidAmount: "100", exGstValue: "100" }),
      false,
    );
  });
});
