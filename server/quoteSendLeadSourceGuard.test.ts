/**
 * API-shaped checks for the quote send lead-source gate.
 * These tests do not open a database connection.
 *
 * Run: node --experimental-strip-types --test server/quoteSendLeadSourceGuard.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LEAD_SOURCE_REQUIRED_CODE,
  LEAD_SOURCE_REQUIRED_MESSAGE,
  quoteSendLeadSourceBlock,
} from "../shared/quoteSendLeadSource.ts";

function apiDecision(input: {
  leadSource: string | null;
  customerName: string;
  email?: string | null;
  billingNameOverride?: string | null;
}) {
  const message = quoteSendLeadSourceBlock({
    job: {
      leadSource: input.leadSource,
      storedLeadSource: input.leadSource,
      billingNameOverride: input.billingNameOverride,
      customerName: input.customerName,
      jobContactEmail: input.email,
    },
    customer: { name: input.customerName, email: input.email },
  });
  if (!message) {
    return { status: 200 as const, body: { success: true } };
  }
  return {
    status: 400 as const,
    body: {
      success: false as const,
      code: LEAD_SOURCE_REQUIRED_CODE,
      message,
    },
  };
}

describe("quote send lead-source API gate", () => {
  it("returns 400 when lead_source is blank", () => {
    const result = apiDecision({ leadSource: null, customerName: "Jane Smith" });
    assert.equal(result.status, 400);
    assert.equal(result.body.code, "LEAD_SOURCE_REQUIRED");
    assert.equal(result.body.message, LEAD_SOURCE_REQUIRED_MESSAGE);
    assert.match(result.body.message, /Lead Source is required before sending a quote/);
  });

  it("allows send when lead_source is a standard key", () => {
    const result = apiDecision({ leadSource: "website", customerName: "Jane Smith" });
    assert.equal(result.status, 200);
  });

  it("allows send when lead_source is a legacy non-empty value", () => {
    const result = apiDecision({ leadSource: "ppc", customerName: "Jane Smith" });
    assert.equal(result.status, 200);
  });

  it("allows Gisborne District Council with a blank lead_source", () => {
    const named = apiDecision({
      leadSource: null,
      customerName: "Gisborne District Council",
    });
    assert.equal(named.status, 200);

    const byEmail = apiDecision({
      leadSource: "",
      customerName: "Daniel Thompson",
      email: "Daniel.Thompson@GDC.govt.nz",
    });
    assert.equal(byEmail.status, 200);
  });
});

describe("quote send routes enforce the lead-source gate", () => {
  const routes = readFileSync(new URL("./routes.ts", import.meta.url), "utf8");

  it("checks send-email, send-quote-email, proposal SMS, and proposal composer email", () => {
    assert.match(routes, /rejectQuoteSendIfLeadSourceMissing/);
    const sendEmail = routes.indexOf("app.post('/api/proposals/:proposalId/send-email'");
    const sendQuote = routes.indexOf("app.post('/api/proposals/:proposalId/send-quote-email'");
    const emailsSend = routes.indexOf("app.post('/api/emails/send'");
    const smsSend = routes.indexOf("app.post('/api/communications/sms'");
    assert.ok(sendEmail > 0 && sendQuote > 0 && emailsSend > 0 && smsSend > 0);

    const sendEmailSlice = routes.slice(sendEmail, sendQuote);
    const sendQuoteSlice = routes.slice(sendQuote, sendQuote + 4500);
    const emailsSlice = routes.slice(emailsSend, emailsSend + 3500);
    const smsSlice = routes.slice(smsSend, smsSend + 2500);
    const diarySms = readFileSync(new URL("./jobDiarySend.ts", import.meta.url), "utf8");
    assert.match(sendEmailSlice, /rejectQuoteSendIfLeadSourceMissing/);
    assert.match(sendQuoteSlice, /rejectQuoteSendIfLeadSourceMissing/);
    assert.match(emailsSlice, /rejectQuoteSendIfLeadSourceMissing/);
    assert.match(smsSlice, /sendDiarySms/);
    assert.match(diarySms, /rejectQuoteSendIfLeadSourceMissing/);
  });
});
