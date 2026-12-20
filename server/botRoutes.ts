/**
 * Authenticated Bot / Agent API under /api/bot.
 * Read, create, and safe update only. No delete routes.
 */
import type { Express, Request, Response } from "express";
import { APP_URL } from "./config/appUrl";
import { runWithBusiness } from "./tenancy/tenantStore";
import {
  BOT_API_KEY_ENV,
  BOT_BUSINESS_ID_ENV,
  botAuth,
  botBusinessScope,
  configuredBotBusinessId,
  requestedBusinessId,
} from "./botAuth";
import {
  BOT_CAPABILITIES,
  BOT_CURRENCY,
  BOT_GST_LABEL,
  BOT_TIMEZONE,
  QUOTE_STATUSES,
  belongsToBusiness,
  customersMatching,
  enquiryJobBody,
  invoicesLink,
  jobOnNzDate,
  parseCustomerCreate,
  parseJobCreate,
  parseJobEmail,
  parseJobSms,
  parseJobUpdate,
  parseLimit,
  parseNote,
  parseQuoteWrite,
  publicCustomer,
  publicJob,
  quoteJobBody,
  resolveJobEmailRecipient,
  resolveJobSmsRecipient,
  scheduleLink,
  scheduleStamp,
  todayNz,
  weekContaining,
  type BotCustomer,
  type BotEmployee,
  type BotInvoiceRecord,
  type BotJobRecord,
  type ParsedCustomerRef,
} from "./botApi";
import {
  BOT_SOURCE,
  HIGH_AMOUNT_CODE,
  HIGH_AMOUNT_EX_GST,
  expectedStateConflict,
  isoStamp,
  lineItemsTotalExGst,
  recentDuplicate,
} from "./botGuards";
import {
  botIdempotencyStore,
  idempotencyCacheKey,
  readIdempotencyKey,
  requestFingerprint,
  type IdempotencyStore,
} from "./botIdempotency";

export interface BotDeps {
  readSecret(): string | undefined;
  readBusinessId(): string | undefined;
  appUrl?: string;
  searchCustomers(businessId: string, query: string, limit: number): Promise<BotCustomer[]>;
  listCustomers(businessId: string, limit: number): Promise<BotCustomer[]>;
  getCustomer(businessId: string, id: string): Promise<BotCustomer | undefined>;
  findCustomerMatches(businessId: string, query: { name?: string; email?: string; phone?: string }): Promise<BotCustomer[]>;
  findCustomerByName(businessId: string, name: string): Promise<BotCustomer | undefined>;
  createCustomer(businessId: string, input: {
    name: string;
    email?: string;
    phone?: string;
    mobile?: string;
    address?: string;
    notes?: string;
  }): Promise<BotCustomer>;
  listJobs(businessId: string, filter: {
    q?: string;
    status?: string;
    statuses?: string[];
    customerId?: string;
    from?: string;
    to?: string;
    crew?: string;
    limit: number;
  }): Promise<BotJobRecord[]>;
  getJob(businessId: string, idOrNumber: string): Promise<BotJobRecord | undefined>;
  createJob(body: Record<string, unknown>): Promise<{ status: number; body: unknown }>;
  updateJob(businessId: string, id: string, updates: Record<string, unknown>): Promise<BotJobRecord | undefined>;
  addNote(businessId: string, jobId: string, note: string): Promise<{ id: string }>;
  sendJobSms(body: Record<string, unknown>): Promise<{ status: number; body: unknown }>;
  sendJobEmail(body: Record<string, unknown>): Promise<{ status: number; body: unknown }>;
  listEmployees(businessId: string): Promise<BotEmployee[]>;
  listOpenQuotes(businessId: string, limit: number): Promise<BotJobRecord[]>;
  listOverdueInvoices(businessId: string, limit: number): Promise<BotInvoiceRecord[]>;
  idempotency?: IdempotencyStore;
}

function send(res: Response, status: number, body: Record<string, unknown>): void {
  res.status(status).json(body);
}

function fail(res: Response, status: number, message: string, extra: Record<string, unknown> = {}): void {
  send(res, status, { success: false, message, ...extra });
}

function appUrlOf(deps: BotDeps): string {
  return deps.appUrl ?? APP_URL;
}

async function authorize(req: Request, res: Response, deps: BotDeps): Promise<string | null> {
  const auth = botAuth(req.header("authorization"), deps.readSecret());
  if (!auth.ok) {
    fail(res, auth.status, auth.message);
    return null;
  }
  const configured = configuredBotBusinessId(deps.readBusinessId());
  const scope = botBusinessScope(configured, requestedBusinessId({
    query: req.query,
    body: req.body,
    header: req.header("x-inflow-business-id"),
  }));
  if (!scope.ok) {
    fail(res, scope.status, scope.message);
    return null;
  }
  return scope.businessId;
}

function createdJobPayload(outcome: { status: number; body: unknown }): {
  status: number;
  job?: Record<string, unknown>;
  message?: string;
  extra: Record<string, unknown>;
} {
  const payload = outcome.body && typeof outcome.body === "object"
    ? outcome.body as Record<string, unknown>
    : {};
  const data = payload.data && typeof payload.data === "object"
    ? payload.data as Record<string, unknown>
    : undefined;
  return {
    status: outcome.status,
    job: data,
    message: typeof payload.message === "string" ? payload.message : undefined,
    extra: payload,
  };
}

async function resolveCustomer(
  deps: BotDeps,
  businessId: string,
  ref: ParsedCustomerRef,
  fallbackAddress?: string,
): Promise<
  | { ok: true; customer: BotCustomer; created: boolean }
  | { ok: false; status: number; message: string; matches?: BotCustomer[] }
> {
  if (ref.customerId) {
    const customer = await deps.getCustomer(businessId, ref.customerId);
    if (!customer) {
      return { ok: false, status: 404, message: "No customer with that id in this business" };
    }
    return { ok: true, customer, created: false };
  }

  const matches = customersMatching(
    await deps.findCustomerMatches(businessId, {
      name: ref.customerName,
      email: ref.customerEmail,
      phone: ref.customerPhone,
    }),
    {
      name: ref.customerName,
      email: ref.customerEmail,
      phone: ref.customerPhone,
    },
  );

  if (matches.length > 1 || (ref.newCustomer && matches.length > 0)) {
    return {
      ok: false,
      status: 409,
      message: matches.length > 1
        ? "Several customers match. Pass customerId for one of them."
        : "An existing customer matches. Pass customerId to use them, or set newCustomer only when nobody matches.",
      matches,
    };
  }

  if (matches.length === 1) {
    const customer = matches[0];
    const spelled = ref.customerName ? customer.name : customer.name;
    if (ref.customerName && spelled.trim().toLowerCase().replace(/\s+/g, " ") !== ref.customerName.trim().toLowerCase().replace(/\s+/g, " ")) {
      return {
        ok: false,
        status: 409,
        message: "That phone or email belongs to a customer with a different name. Pass customerId to use them.",
        matches: [customer],
      };
    }
    return { ok: true, customer, created: false };
  }

  const created = await deps.createCustomer(businessId, {
    name: ref.customerName!,
    email: ref.customerEmail,
    phone: ref.customerPhone,
    address: fallbackAddress,
  });
  return { ok: true, customer: created, created: true };
}

async function crewFor(deps: BotDeps, businessId: string, jobs: BotJobRecord[]): Promise<BotEmployee[]> {
  const ids = new Set<string>();
  for (const job of jobs) {
    for (const id of job.assignedTo ?? []) ids.add(id);
    for (const id of job.assignedStaffIds ?? []) ids.add(id);
  }
  if (ids.size === 0) return [];
  const employees = await deps.listEmployees(businessId);
  return employees.filter((person) => ids.has(person.id));
}

function conflictCurrent(job: BotJobRecord): Record<string, unknown> {
  return {
    currentStatus: job.status,
    currentUpdatedAt: isoStamp(job.updatedAt),
    status: job.status,
    updatedAt: isoStamp(job.updatedAt),
  };
}

export function registerBotRoutes(app: Express, deps: BotDeps): void {
  const idempotency = deps.idempotency ?? botIdempotencyStore;
  const handle = (fn: (req: Request, res: Response, businessId: string) => Promise<void>, write = false) => {
    return async (req: Request, res: Response) => {
      const businessId = await authorize(req, res, deps);
      if (!businessId) return;
      const keyRead = write ? readIdempotencyKey(req.header("idempotency-key")) : { ok: true as const };
      if (!keyRead.ok) {
        fail(res, 400, keyRead.message);
        return;
      }
      const cacheKey = write && keyRead.key ? idempotencyCacheKey(businessId, keyRead.key) : null;
      const fingerprint = cacheKey ? requestFingerprint(req.method, req.path, req.body) : null;
      if (cacheKey && fingerprint) {
        const cached = idempotency.get(cacheKey);
        if (cached) {
          if (cached.fingerprint !== fingerprint) {
            fail(res, 409, "Idempotency-Key was already used with a different route or payload");
            return;
          }
          send(res, cached.status, { ...cached.body, idempotentReplay: true });
          return;
        }
      }
      const originalJson = res.json.bind(res);
      let capturedStatus = 200;
      const originalStatus = res.status.bind(res);
      res.status = ((code: number) => {
        capturedStatus = code;
        return originalStatus(code);
      }) as typeof res.status;
      res.json = ((payload: unknown) => {
        if (cacheKey && fingerprint && payload && typeof payload === "object" && !Array.isArray(payload)) {
          idempotency.set(cacheKey, {
            fingerprint,
            status: capturedStatus,
            body: payload as Record<string, unknown>,
            expiresAt: 0,
          });
        }
        return originalJson(payload);
      }) as typeof res.json;
      try {
        await runWithBusiness(businessId, () => fn(req, res, businessId));
      } catch (error) {
        console.error("[bot-api]", error);
        fail(res, 500, "Bot API request failed");
      }
    };
  };

  const statusHandler = handle(async (_req, res, businessId) => {
    send(res, 200, {
      success: true,
      ok: true,
      service: "inflow-bot-api",
      businessId,
      timezone: BOT_TIMEZONE,
      currency: BOT_CURRENCY,
      gstLabel: BOT_GST_LABEL,
      todayNz: todayNz(),
      auth: { header: "Authorization: Bearer <INFLOW_BOT_API_KEY>", env: [BOT_API_KEY_ENV, BOT_BUSINESS_ID_ENV] },
      capabilities: BOT_CAPABILITIES,
    });
  });
  app.get("/api/bot/status", statusHandler);
  app.get("/api/bot/capabilities", statusHandler);

  app.get("/api/bot/customers", handle(async (req, res, businessId) => {
    const limit = parseLimit(req.query.limit);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : typeof req.query.search === "string" ? req.query.search.trim() : "";
    const rows = q
      ? await deps.searchCustomers(businessId, q, limit)
      : await deps.listCustomers(businessId, limit);
    send(res, 200, {
      success: true,
      query: q || null,
      total: rows.length,
      customers: rows.map((row) => publicCustomer(row, appUrlOf(deps))),
    });
  }));

  app.get("/api/bot/customers/:id", handle(async (req, res, businessId) => {
    const customer = await deps.getCustomer(businessId, req.params.id);
    if (!customer) {
      fail(res, 404, "Customer not found");
      return;
    }
    const jobs = await deps.listJobs(businessId, { customerId: customer.id, limit: 20 });
    const crew = await crewFor(deps, businessId, jobs);
    send(res, 200, {
      success: true,
      customer: publicCustomer(customer, appUrlOf(deps)),
      jobs: jobs.map((job) => publicJob(job, appUrlOf(deps), crew)),
    });
  }));

  app.post("/api/bot/customers", handle(async (req, res, businessId) => {
    const parsed = parseCustomerCreate(req.body);
    if (!parsed.ok) {
      fail(res, 400, parsed.message);
      return;
    }
    const existing = await deps.findCustomerByName(businessId, parsed.value.name);
    if (existing) {
      send(res, 200, {
        success: true,
        created: false,
        reused: true,
        source: BOT_SOURCE,
        customer: publicCustomer(existing, appUrlOf(deps)),
      });
      return;
    }
    const customer = await deps.createCustomer(businessId, parsed.value);
    send(res, 201, {
      success: true,
      created: true,
      reused: false,
      source: BOT_SOURCE,
      customer: publicCustomer({ ...customer, source: customer.source ?? BOT_SOURCE }, appUrlOf(deps)),
    });
  }, true));

  app.get("/api/bot/quotes", handle(async (req, res, businessId) => {
    const limit = parseLimit(req.query.limit);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const customerId = typeof req.query.customerId === "string" ? req.query.customerId : undefined;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    if (status && !QUOTE_STATUSES.includes(status as typeof QUOTE_STATUSES[number])) {
      fail(res, 400, "status must be quote or lead");
      return;
    }
    const jobs = await deps.listJobs(businessId, {
      q: q || undefined,
      customerId,
      status,
      statuses: status ? undefined : [...QUOTE_STATUSES],
      limit,
    });
    const crew = await crewFor(deps, businessId, jobs);
    send(res, 200, {
      success: true,
      query: q || null,
      total: jobs.length,
      quotes: jobs.map((job) => publicJob(job, appUrlOf(deps), crew)),
    });
  }));

  app.get("/api/bot/quotes/:id", handle(async (req, res, businessId) => {
    const job = await deps.getJob(businessId, req.params.id);
    if (!job || !QUOTE_STATUSES.includes(job.status as typeof QUOTE_STATUSES[number])) {
      fail(res, 404, "Quote not found");
      return;
    }
    const crew = await crewFor(deps, businessId, [job]);
    send(res, 200, { success: true, quote: publicJob(job, appUrlOf(deps), crew) });
  }));

  app.post("/api/bot/quotes", handle(async (req, res, businessId) => {
    const parsed = parseQuoteWrite(req.body, "create");
    if (!parsed.ok) {
      fail(res, 400, parsed.message);
      return;
    }
    const resolved = await resolveCustomer(deps, businessId, parsed.value, parsed.value.address);
    if (!resolved.ok) {
      fail(res, resolved.status, resolved.message, {
        matches: resolved.matches?.map((row) => publicCustomer(row, appUrlOf(deps))),
      });
      return;
    }
    const address = parsed.value.address || resolved.customer.address;
    if (!address) {
      fail(res, 400, "address is required");
      return;
    }
    const totalExGst = lineItemsTotalExGst(parsed.value.lineItems);
    if (totalExGst > HIGH_AMOUNT_EX_GST && !parsed.value.confirmHighAmount) {
      fail(res, 409, "Quote total exceeds NZ$10,000 exc. GST. Send confirmHighAmount: true to save it.", {
        code: HIGH_AMOUNT_CODE,
        totalExGst: totalExGst.toFixed(2),
        currency: "NZD",
        gstLabel: "exc. GST",
      });
      return;
    }
    if (!parsed.value.allowDuplicate) {
      const recent = recentDuplicate(
        await deps.listJobs(businessId, { customerId: resolved.customer.id, limit: 100 }),
        { customerId: resolved.customer.id, address },
      );
      if (recent) {
        fail(res, 409, "This customer already has a recent quote or job at that address. Send allowDuplicate: true to create another.", {
          existingId: recent.id,
          existingJobNumber: recent.jobNumber,
          existingStatus: recent.status,
          link: publicJob(recent, appUrlOf(deps)).link,
        });
        return;
      }
    }
    const outcome = await deps.createJob(quoteJobBody({
      customerId: resolved.customer.id,
      address,
      title: parsed.value.title,
      description: parsed.value.description!,
      notes: parsed.value.notes,
      internalNotes: parsed.value.internalNotes,
      lineItems: parsed.value.lineItems,
    }));
    const created = createdJobPayload(outcome);
    if (created.status >= 400 || !created.job?.id) {
      send(res, created.status >= 400 ? created.status : 500, {
        success: false,
        message: created.message ?? "Could not create quote",
        ...created.extra,
      });
      return;
    }
    if (created.job.status && created.job.status !== "quote") {
      fail(res, 500, "Quote create returned a job that is not a quote", {
        jobId: created.job.id,
        status: created.job.status,
      });
      return;
    }
    const stored = await deps.getJob(businessId, String(created.job.id));
    const quote = stored ?? ({
      ...(created.job as unknown as BotJobRecord),
      customerName: resolved.customer.name,
    });
    send(res, 201, {
      success: true,
      created: true,
      customerCreated: resolved.created,
      source: BOT_SOURCE,
      quote: publicJob({
        ...quote,
        status: "quote",
        customerName: quote.customerName ?? resolved.customer.name,
        importSource: quote.importSource ?? BOT_SOURCE,
      }, appUrlOf(deps)),
    });
  }, true));

  app.patch("/api/bot/quotes/:id", handle(async (req, res, businessId) => {
    const existing = await deps.getJob(businessId, req.params.id);
    if (!existing || !QUOTE_STATUSES.includes(existing.status as typeof QUOTE_STATUSES[number])) {
      fail(res, 404, "Quote not found");
      return;
    }
    const parsed = parseQuoteWrite(req.body, "update");
    if (!parsed.ok) {
      fail(res, 400, parsed.message);
      return;
    }
    const expected = expectedStateConflict(existing, parsed.value);
    if (!expected.ok) {
      fail(res, 409, "Quote changed since it was last read. Nothing was saved.", conflictCurrent(existing));
      return;
    }
    if (parsed.value.lineItems.length > 0) {
      const totalExGst = lineItemsTotalExGst(parsed.value.lineItems);
      if (totalExGst > HIGH_AMOUNT_EX_GST && !parsed.value.confirmHighAmount) {
        fail(res, 409, "Quote total exceeds NZ$10,000 exc. GST. Send confirmHighAmount: true to save it.", {
          code: HIGH_AMOUNT_CODE,
          totalExGst: totalExGst.toFixed(2),
          currency: "NZD",
          gstLabel: "exc. GST",
        });
        return;
      }
    }
    const updates: Record<string, unknown> = {};
    if (parsed.value.title != null) updates.title = parsed.value.title;
    if (parsed.value.description != null) updates.description = parsed.value.description;
    if (parsed.value.address != null) updates.address = parsed.value.address;
    if (parsed.value.notes != null) updates.notes = parsed.value.notes;
    if (parsed.value.internalNotes != null) updates.internalNotes = parsed.value.internalNotes;
    if (parsed.value.lineItems.length > 0) Object.assign(updates, quoteJobBody({
      customerId: existing.customerId ?? "",
      address: parsed.value.address ?? existing.address,
      description: parsed.value.description ?? existing.description ?? "",
      lineItems: parsed.value.lineItems,
    }));
    delete updates.customerId;
    delete updates.status;
    delete updates.priority;
    if (Object.keys(updates).length === 0) {
      fail(res, 400, "No updatable fields were sent");
      return;
    }
    const updated = await deps.updateJob(businessId, existing.id, updates);
    if (!updated) {
      fail(res, 404, "Quote not found");
      return;
    }
    send(res, 200, {
      success: true,
      source: BOT_SOURCE,
      quote: publicJob(updated, appUrlOf(deps)),
    });
  }, true));

  app.get("/api/bot/jobs", handle(async (req, res, businessId) => {
    const limit = parseLimit(req.query.limit);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const customerId = typeof req.query.customerId === "string" ? req.query.customerId : undefined;
    const crew = typeof req.query.crew === "string" ? req.query.crew : undefined;
    const from = typeof req.query.from === "string" ? req.query.from : undefined;
    const to = typeof req.query.to === "string" ? req.query.to : undefined;
    if (from) {
      const parsed = parseQuoteDate(from, "from");
      if (!parsed.ok) {
        fail(res, 400, parsed.message);
        return;
      }
    }
    if (to) {
      const parsed = parseQuoteDate(to, "to");
      if (!parsed.ok) {
        fail(res, 400, parsed.message);
        return;
      }
    }
    const jobs = await deps.listJobs(businessId, {
      q: q || undefined,
      status,
      customerId,
      crew,
      from,
      to,
      limit,
    });
    const people = await crewFor(deps, businessId, jobs);
    send(res, 200, {
      success: true,
      query: q || null,
      total: jobs.length,
      jobs: jobs.map((job) => publicJob(job, appUrlOf(deps), people)),
    });
  }));

  app.get("/api/bot/jobs/:id", handle(async (req, res, businessId) => {
    const job = await deps.getJob(businessId, req.params.id);
    if (!job) {
      fail(res, 404, "Job not found");
      return;
    }
    const crew = await crewFor(deps, businessId, [job]);
    send(res, 200, { success: true, job: publicJob(job, appUrlOf(deps), crew) });
  }));

  app.post("/api/bot/jobs", handle(async (req, res, businessId) => {
    const parsed = parseJobCreate(req.body);
    if (!parsed.ok) {
      fail(res, 400, parsed.message);
      return;
    }
    const resolved = await resolveCustomer(deps, businessId, parsed.value, parsed.value.address);
    if (!resolved.ok) {
      fail(res, resolved.status, resolved.message, {
        matches: resolved.matches?.map((row) => publicCustomer(row, appUrlOf(deps))),
      });
      return;
    }
    const address = parsed.value.address || resolved.customer.address || "Address not specified";
    if (!parsed.value.allowDuplicate) {
      const recent = recentDuplicate(
        await deps.listJobs(businessId, { customerId: resolved.customer.id, limit: 100 }),
        { customerId: resolved.customer.id, address },
      );
      if (recent) {
        fail(res, 409, "This customer already has a recent quote or job at that address. Send allowDuplicate: true to create another.", {
          existingId: recent.id,
          existingJobNumber: recent.jobNumber,
          existingStatus: recent.status,
          link: publicJob(recent, appUrlOf(deps)).link,
        });
        return;
      }
    }
    const outcome = await deps.createJob(enquiryJobBody({
      customerId: resolved.customer.id,
      address,
      title: parsed.value.title,
      description: parsed.value.description,
      notes: parsed.value.notes,
      internalNotes: parsed.value.internalNotes,
      status: parsed.value.status,
      priority: parsed.value.priority,
      lineItems: parsed.value.lineItems,
    }));
    const created = createdJobPayload(outcome);
    if (created.status >= 400 || !created.job?.id) {
      send(res, created.status >= 400 ? created.status : 500, {
        success: false,
        message: created.message ?? "Could not create job",
        ...created.extra,
      });
      return;
    }
    const stored = await deps.getJob(businessId, String(created.job.id));
    const job = stored ?? (created.job as unknown as BotJobRecord);
    send(res, 201, {
      success: true,
      created: true,
      customerCreated: resolved.created,
      source: BOT_SOURCE,
      job: publicJob({ ...job, importSource: job.importSource ?? BOT_SOURCE }, appUrlOf(deps)),
    });
  }, true));

  app.patch("/api/bot/jobs/:id", handle(async (req, res, businessId) => {
    const existing = await deps.getJob(businessId, req.params.id);
    if (!existing) {
      fail(res, 404, "Job not found");
      return;
    }
    const parsed = parseJobUpdate(req.body);
    if (!parsed.ok) {
      fail(res, 400, parsed.message);
      return;
    }
    const expected = expectedStateConflict(existing, parsed.value);
    if (!expected.ok) {
      fail(res, 409, "Job changed since it was last read. Nothing was saved.", conflictCurrent(existing));
      return;
    }
    const updates: Record<string, unknown> = {};
    if (parsed.value.title != null) updates.title = parsed.value.title;
    if (parsed.value.description != null) updates.description = parsed.value.description;
    if (parsed.value.address != null) updates.address = parsed.value.address;
    if (parsed.value.notes != null) updates.notes = parsed.value.notes;
    if (parsed.value.internalNotes != null) updates.internalNotes = parsed.value.internalNotes;
    if (parsed.value.status != null) updates.status = parsed.value.status;
    if (parsed.value.scheduledStartTime != null) updates.scheduledStartTime = parsed.value.scheduledStartTime;
    if (parsed.value.scheduledEndTime != null) updates.scheduledEndTime = parsed.value.scheduledEndTime;
    if (parsed.value.assignedTo != null) {
      updates.assignedTo = parsed.value.assignedTo;
      updates.assignedStaffIds = parsed.value.assignedTo;
    }
    if (parsed.value.scheduledDate) {
      updates.scheduledDate = scheduleStamp(parsed.value.scheduledDate, parsed.value.scheduledStartTime ?? existing.scheduledStartTime ?? "08:00");
      updates.scheduledDates = [parsed.value.scheduledDate];
    }
    if (parsed.value.scheduledEndDate === null) {
      updates.scheduledEndDate = null;
    } else if (parsed.value.scheduledEndDate) {
      updates.scheduledEndDate = scheduleStamp(parsed.value.scheduledEndDate, parsed.value.scheduledEndTime ?? "17:00");
    }
    const nextStatus = (updates.status as string | undefined) ?? existing.status;
    const hadSchedule = !!existing.scheduledDate;
    if (nextStatus === "quote" && updates.scheduledDate && !hadSchedule && parsed.value.status == null) {
      updates.status = "work_order";
    }
    const updated = await deps.updateJob(businessId, existing.id, updates);
    if (!updated) {
      fail(res, 404, "Job not found");
      return;
    }
    send(res, 200, { success: true, source: BOT_SOURCE, job: publicJob(updated, appUrlOf(deps)) });
  }, true));

  app.post("/api/bot/jobs/:id/notes", handle(async (req, res, businessId) => {
    const existing = await deps.getJob(businessId, req.params.id);
    if (!existing) {
      fail(res, 404, "Job not found");
      return;
    }
    const parsed = parseNote(req.body);
    if (!parsed.ok) {
      fail(res, 400, parsed.message);
      return;
    }
    const entry = await deps.addNote(businessId, existing.id, parsed.note);
    send(res, 201, {
      success: true,
      source: BOT_SOURCE,
      jobId: existing.id,
      jobNumber: existing.jobNumber,
      diaryEntryId: entry.id,
      link: publicJob(existing, appUrlOf(deps)).link,
    });
  }, true));

  app.post("/api/bot/jobs/:id/sms", handle(async (req, res, businessId) => {
    const existing = await deps.getJob(businessId, req.params.id);
    if (!existing) {
      fail(res, 404, "Job not found");
      return;
    }
    const parsed = parseJobSms(req.body);
    if (!parsed.ok) {
      fail(res, 400, parsed.message);
      return;
    }
    const customer = existing.customerId ? await deps.getCustomer(businessId, existing.customerId) : undefined;
    const recipient = resolveJobSmsRecipient(parsed.to, existing, customer);
    if (!recipient.ok) {
      fail(res, 400, recipient.message);
      return;
    }
    const outcome = await deps.sendJobSms({
      to: recipient.to,
      message: parsed.message,
      jobId: existing.id,
      customerId: existing.customerId ?? undefined,
    });
    const payload = outcome.body && typeof outcome.body === "object" ? outcome.body as Record<string, unknown> : {};
    if (outcome.status >= 400 || payload.success === false) {
      fail(res, outcome.status >= 400 ? outcome.status : 500, typeof payload.message === "string" ? payload.message : "Failed to send SMS");
      return;
    }
    const diaryEntry = payload.diaryEntry && typeof payload.diaryEntry === "object" ? payload.diaryEntry : null;
    send(res, 200, {
      success: true,
      source: BOT_SOURCE,
      channel: "sms",
      deliveryStatus: "sent",
      to: recipient.to,
      jobId: existing.id,
      jobNumber: existing.jobNumber,
      diaryEntry,
      link: publicJob(existing, appUrlOf(deps)).link,
    });
  }, true));

  app.post("/api/bot/jobs/:id/email", handle(async (req, res, businessId) => {
    const existing = await deps.getJob(businessId, req.params.id);
    if (!existing) {
      fail(res, 404, "Job not found");
      return;
    }
    const parsed = parseJobEmail(req.body);
    if (!parsed.ok) {
      fail(res, 400, parsed.message);
      return;
    }
    const customer = existing.customerId ? await deps.getCustomer(businessId, existing.customerId) : undefined;
    const recipient = resolveJobEmailRecipient(parsed.to, existing, customer);
    if (!recipient.ok) {
      fail(res, 400, recipient.message);
      return;
    }
    const outcome = await deps.sendJobEmail({
      to: recipient.to,
      subject: parsed.subject,
      message: parsed.message,
      jobId: existing.id,
      customerId: existing.customerId ?? undefined,
    });
    const payload = outcome.body && typeof outcome.body === "object" ? outcome.body as Record<string, unknown> : {};
    if (outcome.status >= 400 || payload.success === false) {
      fail(res, outcome.status >= 400 ? outcome.status : 500, typeof payload.message === "string" ? payload.message : "Failed to send email");
      return;
    }
    const diaryEntry = payload.diaryEntry && typeof payload.diaryEntry === "object" ? payload.diaryEntry : null;
    send(res, 200, {
      success: true,
      source: BOT_SOURCE,
      channel: "email",
      deliveryStatus: "sent",
      to: recipient.to,
      subject: parsed.subject,
      jobId: existing.id,
      jobNumber: existing.jobNumber,
      diaryEntry,
      reviewRequestTracked: payload.reviewRequestTracked === true,
      link: publicJob(existing, appUrlOf(deps)).link,
    });
  }, true));

  app.get("/api/bot/schedule/week", handle(async (req, res, businessId) => {
    const raw = typeof req.query.week === "string" ? req.query.week : todayNz();
    const week = weekContaining(raw);
    if (!week) {
      fail(res, 400, "week must be YYYY-MM-DD");
      return;
    }
    const jobs = await deps.listJobs(businessId, { from: week.weekStart, to: week.weekEnd, limit: 100 });
    const scheduled = jobs.filter((job) => week.dates.some((date) => jobOnNzDate(job, date)));
    const crew = await crewFor(deps, businessId, scheduled);
    send(res, 200, {
      success: true,
      timezone: BOT_TIMEZONE,
      weekStart: week.weekStart,
      weekEnd: week.weekEnd,
      days: week.dates.map((date) => ({
        date,
        jobs: scheduled.filter((job) => jobOnNzDate(job, date)).map((job) => publicJob(job, appUrlOf(deps), crew)),
      })),
      link: scheduleLink(appUrlOf(deps), week.weekStart),
    });
  }));

  app.get("/api/bot/schedule", handle(async (req, res, businessId) => {
    const raw = typeof req.query.date === "string" && req.query.date.trim() !== ""
      ? req.query.date.trim()
      : "today";
    const date = raw === "today"
      ? todayNz()
      : raw === "tomorrow"
        ? addNzDays(todayNz(), 1)
        : raw;
    const parsed = parseQuoteDate(date, "date");
    if (!parsed.ok) {
      fail(res, 400, parsed.message);
      return;
    }
    const jobs = await deps.listJobs(businessId, { from: parsed.value, to: parsed.value, limit: 100 });
    const scheduled = jobs.filter((job) => jobOnNzDate(job, parsed.value));
    const crew = await crewFor(deps, businessId, scheduled);
    send(res, 200, {
      success: true,
      timezone: BOT_TIMEZONE,
      date: parsed.value,
      total: scheduled.length,
      jobs: scheduled.map((job) => publicJob(job, appUrlOf(deps), crew)),
      link: scheduleLink(appUrlOf(deps), parsed.value),
    });
  }));

  app.get("/api/bot/overview", handle(async (_req, res, businessId) => {
    const date = todayNz();
    const week = weekContaining(date)!;
    const [todayJobs, openQuotes, overdue] = await Promise.all([
      deps.listJobs(businessId, { from: date, to: date, limit: 100 }),
      deps.listOpenQuotes(businessId, 20),
      deps.listOverdueInvoices(businessId, 20),
    ]);
    const scheduled = todayJobs.filter((job) => jobOnNzDate(job, date));
    const crew = await crewFor(deps, businessId, scheduled);
    send(res, 200, {
      success: true,
      timezone: BOT_TIMEZONE,
      currency: BOT_CURRENCY,
      gstLabel: BOT_GST_LABEL,
      todayNz: date,
      weekStart: week.weekStart,
      weekEnd: week.weekEnd,
      scheduleToday: scheduled.map((job) => publicJob(job, appUrlOf(deps), crew)),
      openQuotes: openQuotes.map((job) => publicJob(job, appUrlOf(deps))),
      overdueInvoices: overdue.map((invoice) => ({
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        customerId: invoice.customerId,
        customerName: invoice.customerName ?? null,
        jobId: invoice.jobId,
        status: invoice.status,
        amount: invoice.amount,
        dueDate: invoice.dueDate instanceof Date ? invoice.dueDate.toISOString() : invoice.dueDate,
        currency: BOT_CURRENCY,
        link: invoicesLink(appUrlOf(deps)),
      })),
      links: {
        schedule: scheduleLink(appUrlOf(deps), date),
        dispatch: `${appUrlOf(deps).replace(/\/$/, "")}/dispatch`,
        invoices: invoicesLink(appUrlOf(deps)),
      },
    });
  }));
}

function parseQuoteDate(raw: string, field: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return { ok: false as const, message: `${field} must be YYYY-MM-DD` };
  }
  const [year, month, day] = raw.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (utc.toISOString().slice(0, 10) !== raw) {
    return { ok: false as const, message: `${field} must be a real calendar date` };
  }
  return { ok: true as const, value: raw };
}

function addNzDays(nzDate: string, days: number): string {
  const [year, month, day] = nzDate.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + days, 12, 0, 0));
  return utc.toISOString().slice(0, 10);
}

export function jobBelongs(job: BotJobRecord | undefined, businessId: string): job is BotJobRecord {
  return !!job && belongsToBusiness(job.businessId, businessId);
}
