/**
 * Run: npx tsx --test shared/customerChase.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CUSTOMER_CHASE_CONFIG,
  dueChaseSends,
  isWithinChaseHours,
  parseCustomerChaseConfig,
  planCustomerChase,
  type ExistingChaseSend,
  type InvoiceChaseSignal,
  type QuoteChaseSignal,
} from "./customerChase.ts";

const NOW = Date.parse("2026-12-16T00:00:00.000Z"); // Wednesday 13:00 NZDT
const DAY = 24 * 60 * 60 * 1000;

function quote(overrides: Partial<QuoteChaseSignal> = {}): QuoteChaseSignal {
  return {
    businessId: "biz-a",
    sourceId: "q1",
    sourceType: "quote",
    jobId: "job-1",
    customerId: "cust-1",
    customerName: "Alex Smith",
    documentNumber: "1042",
    jobAddress: "12 Oak Street",
    amount: "1200.00",
    status: "sent",
    sentDate: new Date(NOW - 3 * DAY),
    phone: "021000000",
    email: "alex@example.com",
    ...overrides,
  };
}

function invoice(overrides: Partial<InvoiceChaseSignal> = {}): InvoiceChaseSignal {
  return {
    businessId: "biz-a",
    invoiceId: "inv-1",
    jobId: "job-2",
    customerId: "cust-2",
    customerName: "Sam Taylor",
    invoiceNumber: "2042",
    jobAddress: "8 Pine Road",
    amount: "850.00",
    status: "pending",
    sentDate: new Date(NOW - 20 * DAY),
    dueDate: new Date(NOW - 7 * DAY),
    phone: "021111111",
    email: "sam@example.com",
    ...overrides,
  };
}

function enabledConfig() {
  return parseCustomerChaseConfig({
    ...DEFAULT_CUSTOMER_CHASE_CONFIG,
    quoteFollowUpsEnabled: true,
    invoiceRemindersEnabled: true,
  });
}

function plan(overrides: Partial<Parameters<typeof planCustomerChase>[0]> = {}) {
  return planCustomerChase({
    now: NOW,
    businessId: "biz-a",
    config: enabledConfig(),
    quotes: [quote()],
    invoices: [invoice()],
    replies: [],
    existing: [],
    businessName: "Example Trees",
    businessPhone: "06 000 0000",
    ...overrides,
  });
}

describe("parseCustomerChaseConfig", () => {
  it("keeps both automations off when config is missing", () => {
    const config = parseCustomerChaseConfig(null);
    assert.equal(config.quoteFollowUpsEnabled, false);
    assert.equal(config.invoiceRemindersEnabled, false);
    assert.deepEqual(config.quoteNudgeDays, [3, 7]);
    assert.deepEqual(config.invoiceOverdueDays, [7, 14]);
  });
});

describe("isWithinChaseHours", () => {
  it("allows a weekday afternoon in Pacific/Auckland", () => {
    assert.equal(isWithinChaseHours(new Date("2026-12-16T00:00:00.000Z")), true);
  });

  it("blocks before 8 AM and at 5 PM NZ time", () => {
    assert.equal(isWithinChaseHours(new Date("2026-12-15T18:30:00.000Z")), false); // 07:30 NZDT
    assert.equal(isWithinChaseHours(new Date("2026-12-16T04:00:00.000Z")), false); // 17:00 NZDT
  });

  it("blocks Saturday and Sunday", () => {
    assert.equal(isWithinChaseHours(new Date("2026-12-19T00:00:00.000Z")), false);
    assert.equal(isWithinChaseHours(new Date("2026-12-20T00:00:00.000Z")), false);
  });
});

describe("planCustomerChase eligibility", () => {
  it("does not send when both automations are disabled", () => {
    const sends = dueChaseSends(plan({ config: parseCustomerChaseConfig(null) }));
    assert.equal(sends.length, 0);
  });

  it("plans a 3-day quote follow-up and a 7-day invoice reminder", () => {
    const sends = dueChaseSends(plan());
    assert.equal(sends.length, 2);
    const quoteSend = sends.find((row) => row.kind === "quote");
    const invoiceSend = sends.find((row) => row.kind === "invoice");
    assert.equal(quoteSend?.nudgeStep, 3);
    assert.equal(invoiceSend?.nudgeStep, 7);
    assert.match(quoteSend?.message ?? "", /1042/);
    assert.match(invoiceSend?.message ?? "", /2042/);
    assert.match(invoiceSend?.message ?? "", /\$850\.00/);
  });

  it("uses the later quote step when the earlier one was missed", () => {
    const sends = dueChaseSends(plan({
      quotes: [quote({ sentDate: new Date(NOW - 8 * DAY) })],
      invoices: [],
    }));
    assert.equal(sends.length, 1);
    assert.equal(sends[0]?.nudgeStep, 7);
    assert.deepEqual(sends[0]?.skipSteps, [3]);
  });

  it("skips accepted quotes, paid invoices, and customer replies", () => {
    const plans = plan({
      quotes: [
        quote({ sourceId: "accepted", status: "accepted" }),
        quote({ sourceId: "replied", jobId: "job-reply" }),
      ],
      invoices: [invoice({ status: "paid", paidAt: new Date(NOW) })],
      replies: [{ jobId: "job-reply", createdAt: new Date(NOW - DAY), authorRole: "customer" }],
    });
    assert.equal(dueChaseSends(plans).length, 0);
    assert.equal(plans.find((row) => row.sourceId === "accepted")?.reason, "accepted");
    assert.equal(plans.find((row) => row.sourceId === "replied")?.reason, "customer_reply");
    assert.equal(plans.find((row) => row.sourceId === "inv-1")?.reason, "paid");
  });
});

describe("planCustomerChase dedup, exclusions, hours, tenant", () => {
  it("does not plan a step that was already sent", () => {
    const existing: ExistingChaseSend[] = [
      { businessId: "biz-a", kind: "quote", sourceId: "q1", nudgeStep: 3, status: "sent" },
      { businessId: "biz-a", kind: "invoice", sourceId: "inv-1", nudgeStep: 7, status: "sent" },
    ];
    assert.equal(dueChaseSends(plan({ existing })).length, 0);
  });

  it("excludes named council customers and paused jobs", () => {
    const plans = plan({
      config: parseCustomerChaseConfig({
        ...enabledConfig(),
        excludedNamePatterns: ["Gisborne District Council"],
        pausedJobIds: ["job-2"],
      }),
      quotes: [quote({ customerName: "Gisborne District Council" })],
      invoices: [invoice()],
    });
    assert.equal(dueChaseSends(plans).length, 0);
    assert.equal(plans.find((row) => row.kind === "quote")?.reason, "excluded_customer");
    assert.equal(plans.find((row) => row.kind === "invoice")?.reason, "paused_job");
  });

  it("does not send outside NZ business hours unless this is a dry run", () => {
    const sunday = Date.parse("2026-12-20T00:00:00.000Z");
    const live = dueChaseSends(plan({ now: sunday, quotes: [quote({ sentDate: new Date(sunday - 3 * DAY) })], invoices: [] }));
    const preview = dueChaseSends(plan({
      now: sunday,
      quotes: [quote({ sentDate: new Date(sunday - 3 * DAY) })],
      invoices: [],
      dryRun: true,
    }));
    assert.equal(live.length, 0);
    assert.equal(preview.length, 1);
  });

  it("ignores documents that belong to another business", () => {
    const plans = plan({
      quotes: [quote({ businessId: "biz-b" })],
      invoices: [invoice({ businessId: "biz-b" })],
    });
    assert.equal(dueChaseSends(plans).length, 0);
    assert.equal(plans.every((row) => row.action === "skip" && row.reason === "wrong_tenant"), true);
  });

  it("dry-run still lists due reminders when the toggles are off", () => {
    const sends = dueChaseSends(plan({
      config: parseCustomerChaseConfig(null),
      dryRun: true,
    }));
    assert.equal(sends.length, 2);
  });
});
