/**
 * Run: npx tsx --test server/unansweredAlertService.test.ts
 *
 * settingsFromAlertRow lives in shared so this file does not import the DB.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { settingsFromAlertRow } from "../shared/unansweredAlerts.ts";

describe("unanswered alert settings", () => {
  it("stays disabled by default and falls back to the business contact", () => {
    const parsed = settingsFromAlertRow({
      unansweredAlertsEnabled: false,
      unansweredAlertSlaMinutes: 120,
      unansweredAlertChannel: "email",
      unansweredAlertEmail: "",
      unansweredAlertPhone: "",
      businessEmail: "owner@example.nz",
      businessPhone: "0270000000",
      businessName: "Demo Trees",
    });
    assert.equal(parsed.enabled, false);
    assert.equal(parsed.slaMinutes, 120);
    assert.equal(parsed.email, "owner@example.nz");
    assert.equal(parsed.phone, "0270000000");
    assert.equal(parsed.channel, "email");
  });

  it("uses the configured recipient and SLA when the business opts in", () => {
    const parsed = settingsFromAlertRow({
      unansweredAlertsEnabled: true,
      unansweredAlertSlaMinutes: 45,
      unansweredAlertChannel: "both",
      unansweredAlertEmail: "alerts@example.nz",
      unansweredAlertPhone: "0211111111",
      businessEmail: "owner@example.nz",
      businessPhone: "0270000000",
      businessName: "Demo Trees",
    });
    assert.equal(parsed.enabled, true);
    assert.equal(parsed.slaMinutes, 45);
    assert.equal(parsed.channel, "both");
    assert.equal(parsed.email, "alerts@example.nz");
    assert.equal(parsed.phone, "0211111111");
  });
});
