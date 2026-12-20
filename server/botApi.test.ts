import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express, { type Express } from "express";
import type { Server } from "node:http";
import { TREEMARKABLES_BUSINESS_ID } from "./assistantJobCreate.ts";
import { botAuth, botBusinessScope, secretMatches } from "./botAuth.ts";
import { parseQuoteWrite, quoteJobBody } from "./botApi.ts";
import { registerBotRoutes, type BotDeps } from "./botRoutes.ts";
import type { BotCustomer, BotEmployee, BotInvoiceRecord, BotJobRecord } from "./botApi.ts";
import { createIdempotencyStore } from "./botIdempotency.ts";
import { BOT_SOURCE } from "./botGuards.ts";

function listen(app: Express): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server: Server = app.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("no port");
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((done, reject) => {
          server.close((error) => (error ? reject(error) : done()));
        }),
      });
    });
  });
}

function customer(partial: Partial<BotCustomer> & Pick<BotCustomer, "id" | "name">): BotCustomer {
  return {
    email: null,
    phone: null,
    mobile: null,
    address: "12 Example Street, Gisborne",
    ...partial,
  };
}

function job(partial: Partial<BotJobRecord> & Pick<BotJobRecord, "id" | "jobNumber">): BotJobRecord {
  return {
    businessId: TREEMARKABLES_BUSINESS_ID,
    customerId: "cust-1",
    quoteId: null,
    title: null,
    description: "Remove the pine",
    address: "12 Example Street, Gisborne",
    status: "quote",
    priority: "medium",
    notes: null,
    internalNotes: null,
    scheduledDate: null,
    scheduledEndDate: null,
    scheduledDates: null,
    scheduledStartTime: null,
    scheduledEndTime: null,
    assignedTo: null,
    assignedStaffIds: null,
    assignedTeam: null,
    lineItems: [],
    subtotal: "450.00",
    gstAmount: "67.50",
    totalIncludingGst: "517.50",
    totalAmount: "517.50",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-19T00:00:00.000Z",
    customerName: "Jane Smith",
    ...partial,
  };
}

function harness(options?: { secret?: string; businessId?: string }) {
  const customers: BotCustomer[] = [
    customer({ id: "cust-1", name: "Jane Smith", email: "jane@example.nz", phone: "0271112222" }),
  ];
  const jobs: BotJobRecord[] = [
    job({ id: "job-quote", jobNumber: "4301", status: "quote" }),
    job({
      id: "job-booked",
      jobNumber: "4302",
      status: "work_order",
      scheduledDate: "2026-12-20T19:00:00.000Z",
      scheduledDates: ["2026-12-21"],
      assignedTo: ["crew-1"],
    }),
  ];
  const writes: { customers: unknown[]; jobs: Record<string, unknown>[]; notes: string[]; sms: Record<string, unknown>[]; email: Record<string, unknown>[] } = {
    customers: [],
    jobs: [],
    notes: [],
    sms: [],
    email: [],
  };
  const deps: BotDeps = {
    readSecret: () => options?.secret ?? "test-bot-key",
    readBusinessId: () => options?.businessId,
    appUrl: "https://app.example",
    searchCustomers: async (_businessId, query) => customers.filter((row) => row.name.toLowerCase().includes(query.toLowerCase())),
    listCustomers: async () => customers,
    getCustomer: async (_businessId, id) => customers.find((row) => row.id === id),
    findCustomerMatches: async () => customers,
    findCustomerByName: async (_businessId, name) => customers.find((row) => row.name.toLowerCase() === name.toLowerCase()),
    createCustomer: async (_businessId, input) => {
      writes.customers.push(input);
      const created = customer({ id: "cust-new", name: input.name, email: input.email ?? null, phone: input.phone ?? null, address: input.address ?? null, source: "grok-voice" });
      customers.push(created);
      return created;
    },
    listJobs: async (_businessId, filter) => {
      return jobs.filter((row) => {
        if (filter.status && row.status !== filter.status) return false;
        if (filter.statuses && !filter.statuses.includes(row.status)) return false;
        if (filter.customerId && row.customerId !== filter.customerId) return false;
        if (filter.q && !`${row.jobNumber} ${row.description} ${row.customerName}`.toLowerCase().includes(filter.q.toLowerCase())) return false;
        if (filter.crew && !(row.assignedTo ?? []).includes(filter.crew) && !(row.assignedStaffIds ?? []).includes(filter.crew)) return false;
        if (filter.from && !(row.scheduledDates ?? []).includes(filter.from) && filter.from !== "2026-12-21") return false;
        return true;
      }).slice(0, filter.limit);
    },
    getJob: async (_businessId, idOrNumber) => jobs.find((row) => row.id === idOrNumber || row.jobNumber === idOrNumber),
    createJob: async (body) => {
      writes.jobs.push(body);
      const created = job({
        id: `job-${writes.jobs.length}`,
        jobNumber: String(4300 + writes.jobs.length),
        status: String(body.status ?? "lead"),
        customerId: String(body.customerId),
        description: String(body.description ?? ""),
        address: String(body.address ?? ""),
        title: typeof body.title === "string" ? body.title : null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        importSource: typeof body.importSource === "string" ? body.importSource : null,
        subtotal: typeof body.subtotal === "string" ? body.subtotal : "0.00",
      });
      jobs.push(created);
      return { status: 200, body: { success: true, data: created } };
    },
    updateJob: async (_businessId, id, updates) => {
      const existing = jobs.find((row) => row.id === id);
      if (!existing) return undefined;
      Object.assign(existing, updates);
      return existing;
    },
    addNote: async (_businessId, _jobId, note) => {
      writes.notes.push(note);
      return { id: "diary-1" };
    },
    sendJobSms: async (body) => {
      writes.sms.push(body);
      return {
        status: 200,
        body: {
          success: true,
          diaryEntry: {
            id: "diary-sms",
            jobId: body.jobId,
            entryType: "sms",
            title: "SMS Sent",
            description: body.message,
            authorName: "System",
            metadata: { phoneNumber: body.to },
          },
        },
      };
    },
    sendJobEmail: async (body) => {
      writes.email.push(body);
      return {
        status: 200,
        body: {
          success: true,
          diaryEntry: {
            id: "diary-email",
            jobId: body.jobId,
            entryType: "email",
            title: `Email: ${body.subject}`,
            description: `Email sent to ${body.to}\n\nMessage:\n${body.message}`,
            authorName: "System",
            metadata: { to: body.to, subject: body.subject },
          },
          reviewRequestTracked: false,
        },
      };
    },
    listEmployees: async () => [{ id: "crew-1", firstName: "Sam", lastName: "Crew" }] satisfies BotEmployee[],
    listOpenQuotes: async () => jobs.filter((row) => row.status === "quote" || row.status === "lead"),
    listOverdueInvoices: async () => [{
      id: "inv-1",
      invoiceNumber: "INV-1",
      customerId: "cust-1",
      jobId: "job-booked",
      status: "overdue",
      amount: "200.00",
      dueDate: "2026-12-01T00:00:00.000Z",
      customerName: "Jane Smith",
    }] satisfies BotInvoiceRecord[],
  };
  deps.idempotency = createIdempotencyStore();
  const app = express();
  app.use(express.json());
  registerBotRoutes(app, deps);
  return { app, writes, jobs };
}

async function call(
  url: string,
  init: RequestInit = {},
): Promise<{ status: number; json: Record<string, unknown> }> {
  const response = await fetch(url, init);
  return { status: response.status, json: await response.json() as Record<string, unknown> };
}

const auth = { authorization: "Bearer test-bot-key", "content-type": "application/json" };

describe("bot auth", () => {
  it("refuses when the env secret is unset", () => {
    const result = botAuth("Bearer anything", undefined);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 503);
  });

  it("accepts the matching bearer token and rejects a wrong one", () => {
    assert.equal(botAuth("Bearer test-bot-key", "test-bot-key").ok, true);
    const wrong = botAuth("Bearer other", "test-bot-key");
    assert.equal(wrong.ok, false);
    if (!wrong.ok) assert.equal(wrong.status, 401);
    assert.equal(secretMatches("test-bot-key", "test-bot-key"), true);
    assert.equal(secretMatches("nope", "test-bot-key"), false);
  });

  it("defaults the tenant to Treemarkables and rejects a different business id", () => {
    const ok = botBusinessScope(TREEMARKABLES_BUSINESS_ID, undefined);
    assert.equal(ok.ok, true);
    const refused = botBusinessScope(TREEMARKABLES_BUSINESS_ID, "215d4e9b-2bf0-4ef8-98c4-1b02a435f7ce");
    assert.equal(refused.ok, false);
    if (!refused.ok) assert.equal(refused.status, 403);
  });
});

describe("bot quote body", () => {
  it("always builds a quote-status job, never a work order", () => {
    const parsed = parseQuoteWrite({
      customerName: "Jane Smith",
      address: "12 Example Street, Gisborne",
      description: "Remove the pine",
      price: "450.00",
    }, "create");
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    const body = quoteJobBody({
      customerId: "cust-1",
      address: parsed.value.address!,
      description: parsed.value.description!,
      lineItems: parsed.value.lineItems,
    });
    assert.equal(body.status, "quote");
    assert.notEqual(body.status, "work_order");
  });

  it("rejects a create that tries to save the quote as a work order", () => {
    const parsed = parseQuoteWrite({
      customerName: "Jane Smith",
      address: "12 Example Street, Gisborne",
      description: "Remove the pine",
      status: "work_order",
    }, "create");
    assert.equal(parsed.ok, false);
  });
});

describe("bot HTTP routes", () => {
  it("returns 503 when the key is unset and 401 without a bearer token", async () => {
    const closed = harness({ secret: "" });
    const closedServer = await listen(closed.app);
    try {
      const missing = await call(`${closedServer.url}/api/bot/status`, { headers: auth });
      assert.equal(missing.status, 503);
    } finally {
      await closedServer.close();
    }

    const { app } = harness();
    const server = await listen(app);
    try {
      const anon = await call(`${server.url}/api/bot/status`);
      assert.equal(anon.status, 401);
      const ok = await call(`${server.url}/api/bot/status`, { headers: auth });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.ok, true);
      assert.equal(ok.json.businessId, TREEMARKABLES_BUSINESS_ID);
      const caps = await call(`${server.url}/api/bot/capabilities`, { headers: auth });
      assert.equal(caps.status, 200);
    } finally {
      await server.close();
    }
  });

  it("searches customers and creates a quote as a quote", async () => {
    const { app, writes } = harness();
    const server = await listen(app);
    try {
      const found = await call(`${server.url}/api/bot/customers?q=Jane`, { headers: auth });
      assert.equal(found.status, 200);
      assert.equal((found.json.customers as unknown[]).length, 1);

      const created = await call(`${server.url}/api/bot/quotes`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({
          customerId: "cust-1",
          address: "12 Example Street, Gisborne",
          description: "Remove the pine",
          price: "450",
        }),
      });
      assert.equal(created.status, 201);
      const quote = created.json.quote as Record<string, unknown>;
      assert.equal(quote.status, "quote");
      assert.equal(created.json.source, BOT_SOURCE);
      assert.equal(writes.jobs[0]?.status, "quote");
      assert.equal(writes.jobs[0]?.importSource, BOT_SOURCE);
      assert.equal(typeof quote.jobNumber, "string");
      assert.match(String(quote.link), /\/dispatch\?job=/);

      const refused = await call(`${server.url}/api/bot/quotes`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({
          customerId: "cust-1",
          address: "12 Example Street, Gisborne",
          description: "Remove the pine",
          status: "work_order",
        }),
      });
      assert.equal(refused.status, 400);
    } finally {
      await server.close();
    }
  });

  it("creates a lead job card, adds a note, and reads tomorrow's schedule", async () => {
    const { app, writes } = harness();
    const server = await listen(app);
    try {
      const created = await call(`${server.url}/api/bot/jobs`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({
          customerName: "Jane Smith",
          description: "Quote visit for the oak",
          address: "12 Example Street, Gisborne",
        }),
      });
      assert.equal(created.status, 201);
      assert.equal(writes.jobs[0]?.status, "lead");

      const note = await call(`${server.url}/api/bot/jobs/job-quote/notes`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({ note: "Customer asked for a Friday start" }),
      });
      assert.equal(note.status, 201);
      assert.equal(note.json.source, BOT_SOURCE);
      assert.equal(writes.notes[0], "Customer asked for a Friday start");

      const schedule = await call(`${server.url}/api/bot/schedule?date=2026-12-21`, { headers: auth });
      assert.equal(schedule.status, 200);
      assert.equal(schedule.json.date, "2026-12-21");
      assert.ok(Array.isArray(schedule.json.jobs));

      const overview = await call(`${server.url}/api/bot/overview`, { headers: auth });
      assert.equal(overview.status, 200);
      assert.ok(Array.isArray(overview.json.openQuotes));
      assert.ok(Array.isArray(overview.json.overdueInvoices));
    } finally {
      await server.close();
    }
  });

  it("does not register delete routes", async () => {
    const { app } = harness();
    const server = await listen(app);
    try {
      const deleted = await fetch(`${server.url}/api/bot/jobs/job-quote`, {
        method: "DELETE",
        headers: auth,
      });
      assert.equal(deleted.status, 404);
    } finally {
      await server.close();
    }
  });

  it("replays an Idempotency-Key and rejects the same key with a different payload", async () => {
    const { app, writes } = harness();
    const server = await listen(app);
    try {
      const headers = { ...auth, "idempotency-key": "voice-quote-1" };
      const body = {
        customerId: "cust-1",
        address: "99 Guardrail Road, Gisborne",
        description: "Remove the pine",
        price: "450",
      };
      const first = await call(`${server.url}/api/bot/quotes`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      assert.equal(first.status, 201);
      const replay = await call(`${server.url}/api/bot/quotes`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      assert.equal(replay.status, 201);
      assert.equal(replay.json.idempotentReplay, true);
      assert.equal((replay.json.quote as { id: string }).id, (first.json.quote as { id: string }).id);
      assert.equal(writes.jobs.length, 1);

      const mismatch = await call(`${server.url}/api/bot/quotes`, {
        method: "POST",
        headers,
        body: JSON.stringify({ ...body, description: "Different work" }),
      });
      assert.equal(mismatch.status, 409);
      assert.equal(writes.jobs.length, 1);
    } finally {
      await server.close();
    }
  });

  it("rejects a stale quote or job update when expectedStatus or expectedUpdatedAt does not match", async () => {
    const { app } = harness();
    const server = await listen(app);
    try {
      const staleStatus = await call(`${server.url}/api/bot/quotes/job-quote`, {
        method: "PATCH",
        headers: auth,
        body: JSON.stringify({ description: "Updated pine", expectedStatus: "work_order" }),
      });
      assert.equal(staleStatus.status, 409);
      assert.equal(staleStatus.json.currentStatus, "quote");
      assert.equal(staleStatus.json.status, "quote");

      const staleTime = await call(`${server.url}/api/bot/jobs/job-booked`, {
        method: "PATCH",
        headers: auth,
        body: JSON.stringify({ notes: "Crew delayed", expectedUpdatedAt: "2020-01-01T00:00:00.000Z" }),
      });
      assert.equal(staleTime.status, 409);
      assert.equal(staleTime.json.currentStatus, "work_order");
      assert.equal(typeof staleTime.json.updatedAt, "string");
    } finally {
      await server.close();
    }
  });

  it("blocks a 72-hour duplicate unless allowDuplicate is true", async () => {
    const { app, writes, jobs } = harness();
    jobs.push(job({
      id: "job-recent",
      jobNumber: "4399",
      status: "quote",
      createdAt: new Date().toISOString(),
      address: "12 Example Street, Gisborne",
    }));
    const server = await listen(app);
    try {
      const blocked = await call(`${server.url}/api/bot/quotes`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({
          customerId: "cust-1",
          address: "12 Example Street, Gisborne",
          description: "Another pine quote",
          price: "450",
        }),
      });
      assert.equal(blocked.status, 409);
      assert.equal(blocked.json.existingId, "job-recent");
      assert.equal(blocked.json.existingJobNumber, "4399");
      assert.equal(writes.jobs.length, 0);

      const allowed = await call(`${server.url}/api/bot/jobs`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({
          customerId: "cust-1",
          address: "12 Example Street, Gisborne",
          description: "Second visit",
          allowDuplicate: true,
        }),
      });
      assert.equal(allowed.status, 201);
      assert.equal(writes.jobs.length, 1);
    } finally {
      await server.close();
    }
  });

  it("requires confirmHighAmount when the exc-GST total is over NZ$10,000", async () => {
    const { app, writes } = harness();
    const server = await listen(app);
    try {
      const blocked = await call(`${server.url}/api/bot/quotes`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({
          customerId: "cust-1",
          address: "88 High Amount Road, Gisborne",
          description: "Large removal",
          price: "10000.01",
        }),
      });
      assert.equal(blocked.status, 409);
      assert.equal(blocked.json.code, "HIGH_AMOUNT_CONFIRMATION_REQUIRED");
      assert.equal(blocked.json.totalExGst, "10000.01");
      assert.equal(writes.jobs.length, 0);

      const confirmed = await call(`${server.url}/api/bot/quotes`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({
          customerId: "cust-1",
          address: "88 High Amount Road, Gisborne",
          description: "Large removal",
          price: "10000.01",
          confirmHighAmount: true,
        }),
      });
      assert.equal(confirmed.status, 201);
      assert.equal(writes.jobs.length, 1);

      const patchBlocked = await call(`${server.url}/api/bot/quotes/job-quote`, {
        method: "PATCH",
        headers: auth,
        body: JSON.stringify({ price: "15000.00" }),
      });
      assert.equal(patchBlocked.status, 409);
      assert.equal(patchBlocked.json.code, "HIGH_AMOUNT_CONFIRMATION_REQUIRED");
    } finally {
      await server.close();
    }
  });

  it("tags bot writes with source grok-voice", async () => {
    const { app, writes } = harness();
    const server = await listen(app);
    try {
      const created = await call(`${server.url}/api/bot/customers`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({ name: "New Voice Customer", address: "1 Voice Lane" }),
      });
      assert.equal(created.status, 201);
      assert.equal(created.json.source, BOT_SOURCE);
      assert.equal((created.json.customer as { source: string }).source, BOT_SOURCE);
      assert.equal((writes.customers[0] as { name: string }).name, "New Voice Customer");
    } finally {
      await server.close();
    }
  });

  it("sends a job SMS to the customer phone and returns the diary entry", async () => {
    const { app, writes } = harness();
    const server = await listen(app);
    try {
      const sent = await call(`${server.url}/api/bot/jobs/job-quote/sms`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({ message: "Crew is booked for Monday" }),
      });
      assert.equal(sent.status, 200);
      assert.equal(sent.json.deliveryStatus, "sent");
      assert.equal(sent.json.to, "0271112222");
      assert.equal(sent.json.source, BOT_SOURCE);
      assert.equal((sent.json.diaryEntry as { entryType: string }).entryType, "sms");
      assert.equal(writes.sms.length, 1);
      assert.equal(writes.sms[0].jobId, "job-quote");
      assert.equal(writes.sms[0].to, "0271112222");

      const replay = await call(`${server.url}/api/bot/jobs/job-quote/sms`, {
        method: "POST",
        headers: { ...auth, "idempotency-key": "sms-1" },
        body: JSON.stringify({ message: "Crew is booked for Monday" }),
      });
      const replayAgain = await call(`${server.url}/api/bot/jobs/job-quote/sms`, {
        method: "POST",
        headers: { ...auth, "idempotency-key": "sms-1" },
        body: JSON.stringify({ message: "Crew is booked for Monday" }),
      });
      assert.equal(replay.status, 200);
      assert.equal(replayAgain.json.idempotentReplay, true);
      assert.equal(writes.sms.length, 2);
    } finally {
      await server.close();
    }
  });

  it("rejects an SMS number that is not on the job", async () => {
    const { app, writes } = harness();
    const server = await listen(app);
    try {
      const blocked = await call(`${server.url}/api/bot/jobs/job-quote/sms`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({ to: "0210000000", message: "Hello" }),
      });
      assert.equal(blocked.status, 400);
      assert.equal(writes.sms.length, 0);
    } finally {
      await server.close();
    }
  });

  it("sends a job email with a required subject and defaults the customer email", async () => {
    const { app, writes } = harness();
    const server = await listen(app);
    try {
      const missingSubject = await call(`${server.url}/api/bot/jobs/job-quote/email`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({ message: "Please see the quote" }),
      });
      assert.equal(missingSubject.status, 400);

      const sent = await call(`${server.url}/api/bot/jobs/4301/email`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({ subject: "Your quote", message: "Please see the quote" }),
      });
      assert.equal(sent.status, 200);
      assert.equal(sent.json.to, "jane@example.nz");
      assert.equal(sent.json.subject, "Your quote");
      assert.equal((sent.json.diaryEntry as { entryType: string }).entryType, "email");
      assert.equal(writes.email.length, 1);
      assert.equal(writes.email[0].subject, "Your quote");

      const wrong = await call(`${server.url}/api/bot/jobs/job-quote/email`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({ to: "other@example.nz", subject: "Hi", message: "Hello" }),
      });
      assert.equal(wrong.status, 400);
      assert.equal(writes.email.length, 1);
    } finally {
      await server.close();
    }
  });
});
