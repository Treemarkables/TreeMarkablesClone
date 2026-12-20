/**
 * Run: npx tsx --test server/customerChaseService.test.ts
 *
 * In-memory store: no database, no email, no SMS.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CUSTOMER_CHASE_CONFIG,
  parseCustomerChaseConfig,
  type CustomerChaseConfig,
  type ExistingChaseSend,
  type InvoiceChaseSignal,
  type PlannedChaseSend,
  type QuoteChaseSignal,
} from "../shared/customerChase.ts";

process.env.DATABASE_URL ??= "postgres://inflow:inflow@127.0.0.1:5432/inflow_unused";

const {
  previewCustomerChase,
  runCustomerChaseForBusiness,
} = await import("./customerChaseService.ts");
import type { CustomerChaseStore } from "./customerChaseService.ts";

const NOW = new Date("2026-12-16T00:00:00.000Z"); // Wednesday 13:00 NZDT
const DAY = 24 * 60 * 60 * 1000;

interface MemoryState {
  businesses: Record<string, {
    config: CustomerChaseConfig;
    quotes: QuoteChaseSignal[];
    invoices: InvoiceChaseSignal[];
    existing: ExistingChaseSend[];
  }>;
  sends: Array<{ businessId: string; kind: string; sourceId: string; step: number; status: string }>;
  emails: string[];
  sms: string[];
  diary: string[];
}

function quote(businessId: string, overrides: Partial<QuoteChaseSignal> = {}): QuoteChaseSignal {
  return {
    businessId,
    sourceId: `${businessId}-q1`,
    sourceType: "quote",
    jobId: `${businessId}-job-1`,
    customerId: `${businessId}-cust-1`,
    customerName: "Alex Smith",
    documentNumber: "1042",
    jobAddress: "12 Oak Street",
    amount: "1200.00",
    status: "sent",
    sentDate: new Date(NOW.getTime() - 3 * DAY),
    phone: "021000000",
    email: "alex@example.com",
    ...overrides,
  };
}

function invoice(businessId: string, overrides: Partial<InvoiceChaseSignal> = {}): InvoiceChaseSignal {
  return {
    businessId,
    invoiceId: `${businessId}-inv-1`,
    jobId: `${businessId}-job-2`,
    customerId: `${businessId}-cust-2`,
    customerName: "Sam Taylor",
    invoiceNumber: "2042",
    jobAddress: "8 Pine Road",
    amount: "850.00",
    status: "pending",
    sentDate: new Date(NOW.getTime() - 20 * DAY),
    dueDate: new Date(NOW.getTime() - 7 * DAY),
    phone: "021111111",
    email: "sam@example.com",
    ...overrides,
  };
}

function memoryStore(state: MemoryState): CustomerChaseStore {
  return {
    async listBusinessIds() {
      return Object.keys(state.businesses);
    },
    async loadBusiness(businessId) {
      const row = state.businesses[businessId];
      if (!row) throw new Error("missing business");
      return {
        config: row.config,
        businessName: "Example Trees",
        businessPhone: "06 000 0000",
        quotes: row.quotes,
        invoices: row.invoices,
        replies: [],
        existing: [
          ...row.existing,
          ...state.sends
            .filter((send) => send.businessId === businessId)
            .map((send) => ({
              businessId,
              kind: send.kind as "quote" | "invoice",
              sourceId: send.sourceId,
              nudgeStep: send.step,
              status: send.status,
            })),
        ],
      };
    },
    async saveConfig(businessId, config) {
      state.businesses[businessId]!.config = parseCustomerChaseConfig(config);
      return state.businesses[businessId]!.config;
    },
    async claimSend(plan: PlannedChaseSend) {
      const exists = state.sends.some((send) =>
        send.businessId === plan.businessId
        && send.kind === plan.kind
        && send.sourceId === plan.sourceId
        && send.step === plan.nudgeStep
        && send.status !== "failed",
      );
      if (exists) return false;
      state.sends.push({
        businessId: plan.businessId,
        kind: plan.kind,
        sourceId: plan.sourceId,
        step: plan.nudgeStep,
        status: "sending",
      });
      return true;
    },
    async markSkipped(plan, step) {
      state.sends.push({
        businessId: plan.businessId,
        kind: plan.kind,
        sourceId: plan.sourceId,
        step,
        status: "skipped",
      });
    },
    async markSent(plan) {
      const row = state.sends.find((send) =>
        send.businessId === plan.businessId
        && send.kind === plan.kind
        && send.sourceId === plan.sourceId
        && send.step === plan.nudgeStep,
      );
      if (row) row.status = "sent";
    },
    async markFailed(plan) {
      const row = state.sends.find((send) =>
        send.businessId === plan.businessId
        && send.kind === plan.kind
        && send.sourceId === plan.sourceId
        && send.step === plan.nudgeStep,
      );
      if (row) row.status = "failed";
    },
    async sendEmail(input) {
      state.emails.push(`${input.businessId}:${input.to}`);
      return true;
    },
    async sendSms(input) {
      state.sms.push(`${input.businessId}:${input.to}`);
      return true;
    },
    async writeDiary(input) {
      state.diary.push(`${input.businessId}:${input.jobId}:${input.kind}`);
      return `diary-${state.diary.length}`;
    },
  };
}

function enabled() {
  return parseCustomerChaseConfig({
    ...DEFAULT_CUSTOMER_CHASE_CONFIG,
    quoteFollowUpsEnabled: true,
    invoiceRemindersEnabled: true,
  });
}

describe("customer chase service", () => {
  it("preview is a dry run and does not send", async () => {
    const state: MemoryState = {
      businesses: {
        "biz-a": {
          config: parseCustomerChaseConfig(null),
          quotes: [quote("biz-a")],
          invoices: [invoice("biz-a")],
          existing: [],
        },
      },
      sends: [],
      emails: [],
      sms: [],
      diary: [],
    };
    const preview = await previewCustomerChase("biz-a", memoryStore(state), NOW);
    assert.equal(preview.dryRun, true);
    assert.equal(preview.due.length, 2);
    assert.equal(state.emails.length, 0);
    assert.equal(state.sends.length, 0);
  });

  it("does not send when automations are disabled", async () => {
    const state: MemoryState = {
      businesses: {
        "biz-a": {
          config: parseCustomerChaseConfig(null),
          quotes: [quote("biz-a")],
          invoices: [invoice("biz-a")],
          existing: [],
        },
      },
      sends: [],
      emails: [],
      sms: [],
      diary: [],
    };
    const result = await runCustomerChaseForBusiness("biz-a", memoryStore(state), NOW);
    assert.equal(result.sent, 0);
    assert.equal(state.emails.length, 0);
  });

  it("sends due reminders, logs the diary, and does not send the same step twice", async () => {
    const state: MemoryState = {
      businesses: {
        "biz-a": {
          config: enabled(),
          quotes: [quote("biz-a")],
          invoices: [invoice("biz-a")],
          existing: [],
        },
      },
      sends: [],
      emails: [],
      sms: [],
      diary: [],
    };
    const store = memoryStore(state);
    const first = await runCustomerChaseForBusiness("biz-a", store, NOW);
    const second = await runCustomerChaseForBusiness("biz-a", store, NOW);
    assert.equal(first.sent, 2);
    assert.equal(second.sent, 0);
    assert.equal(state.emails.length, 2);
    assert.equal(state.diary.length, 2);
    assert.equal(state.sends.filter((row) => row.status === "sent").length, 2);
  });

  it("does not send outside NZ business hours", async () => {
    const sunday = new Date("2026-12-20T00:00:00.000Z");
    const state: MemoryState = {
      businesses: {
        "biz-a": {
          config: enabled(),
          quotes: [quote("biz-a", { sentDate: new Date(sunday.getTime() - 3 * DAY) })],
          invoices: [],
          existing: [],
        },
      },
      sends: [],
      emails: [],
      sms: [],
      diary: [],
    };
    const result = await runCustomerChaseForBusiness("biz-a", memoryStore(state), sunday);
    assert.equal(result.sent, 0);
    assert.equal(state.emails.length, 0);
  });

  it("keeps sends inside the requested tenant", async () => {
    const state: MemoryState = {
      businesses: {
        "biz-a": {
          config: enabled(),
          quotes: [quote("biz-a")],
          invoices: [],
          existing: [],
        },
        "biz-b": {
          config: enabled(),
          quotes: [quote("biz-b", { email: "other@example.com" })],
          invoices: [],
          existing: [],
        },
      },
      sends: [],
      emails: [],
      sms: [],
      diary: [],
    };
    await runCustomerChaseForBusiness("biz-a", memoryStore(state), NOW);
    assert.deepEqual(state.emails, ["biz-a:alex@example.com"]);
    assert.equal(state.sends.every((row) => row.businessId === "biz-a"), true);
    assert.equal(state.businesses["biz-b"]!.existing.length, 0);
  });
});
