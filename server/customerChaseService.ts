/**
 * Native quote follow-up and unpaid invoice reminder runner.
 *
 * Hourly, RUN_CRONS-gated. Both automations stay off until a business turns
 * them on. Preview uses the same planner and never sends. Sends are claimed
 * on customer_chase_sends before email/SMS so two app instances cannot send
 * the same step twice. Messages are template text — no AI.
 */
import { and, eq, gte, inArray, or } from "drizzle-orm";
import { ownerDb } from "./db";
import { storage } from "./storage";
import { runWithBusiness, currentBusinessId } from "./tenancy/tenantStore";
import { smsService } from "./services/smsService";
import { emailService } from "./services/emailService";
import {
  collapseFollowUpSources,
  customerFacingQuoteNumber,
  proposalFollowUpStatus,
  SENT_LOOKBACK_DAYS,
  type DiaryReplySignal,
  type QuoteSignal,
} from "@shared/quoteFollowUps";
import {
  CHASE_LOOKBACK_DAYS,
  DAY_MS,
  MAX_SENDS_PER_RUN,
  dueChaseSends,
  isWithinChaseHours,
  parseCustomerChaseConfig,
  planCustomerChase,
  type CustomerChaseConfig,
  type ExistingChaseSend,
  type InvoiceChaseSignal,
  type PlannedChaseSend,
  type QuoteChaseSignal,
} from "@shared/customerChase";
import * as schema from "@shared/schema";

const OPEN_QUOTE_STATUSES = ["sent", "viewed", "expired"];
const PROPOSAL_TRACKED = ["sent", "viewed", "accepted", "accepted_pending_deposit", "rejected", "declined"];

export interface CustomerChasePreviewItem {
  kind: "quote" | "invoice";
  sourceId: string;
  jobId: string | null;
  customerId: string | null;
  customerName: string | null;
  documentNumber: string;
  nudgeStep: number;
  days: number;
  channel: string;
  subject: string | null;
  message: string;
  recipientEmail: string | null;
  recipientPhone: string | null;
  amountLabel: string;
}

export interface CustomerChasePreview {
  dryRun: true;
  withinBusinessHours: boolean;
  quoteFollowUpsEnabled: boolean;
  invoiceRemindersEnabled: boolean;
  due: CustomerChasePreviewItem[];
  skipped: Array<{
    kind: "quote" | "invoice";
    sourceId: string;
    jobId: string | null;
    customerName: string | null;
    documentNumber: string;
    reason: string;
  }>;
}

export interface CustomerChaseStore {
  listBusinessIds(): Promise<string[]>;
  loadBusiness(businessId: string): Promise<{
    config: CustomerChaseConfig;
    businessName: string;
    businessPhone: string;
    quotes: QuoteChaseSignal[];
    invoices: InvoiceChaseSignal[];
    replies: DiaryReplySignal[];
    existing: ExistingChaseSend[];
  }>;
  saveConfig(businessId: string, config: CustomerChaseConfig): Promise<CustomerChaseConfig>;
  claimSend(plan: PlannedChaseSend): Promise<boolean>;
  markSkipped(plan: PlannedChaseSend, step: number): Promise<void>;
  markSent(plan: PlannedChaseSend, diaryEntryId: string | null): Promise<void>;
  markFailed(plan: PlannedChaseSend, error: string): Promise<void>;
  sendEmail(input: { businessId: string; to: string; subject: string; text: string; fromName?: string }): Promise<boolean>;
  sendSms(input: { businessId: string; to: string; message: string }): Promise<boolean>;
  writeDiary(input: {
    businessId: string;
    jobId: string;
    kind: "quote" | "invoice";
    channel: string;
    message: string;
    to: string;
    sourceId: string;
    nudgeStep: number;
  }): Promise<string | null>;
}

function requireBusinessId(businessId: string | null | undefined): string {
  if (!businessId) throw new Error("Missing business");
  return businessId;
}

function sessionBusinessId(): string {
  const businessId = currentBusinessId();
  if (!businessId) {
    const error = new Error("Not authenticated");
    (error as Error & { status?: number }).status = 401;
    throw error;
  }
  return businessId;
}

export function httpStatus(error: unknown): number {
  const status = (error as { status?: number } | null)?.status;
  return typeof status === "number" ? status : 500;
}

function textField(row: unknown, key: string): string | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const value = (row as Record<string, unknown>)[key];
  return typeof value === "string" ? value : null;
}

function contactBits(
  job: unknown,
  customer: { name: string | null; email: string | null; phone: string | null; mobile: string | null } | undefined,
) {
  const contactName = [textField(job, "jobContactFirstName"), textField(job, "jobContactLastName")].filter(Boolean).join(" ").trim();
  return {
    customerName: customer?.name?.trim() || contactName || null,
    phone: textField(job, "jobContactMobile") || textField(job, "jobContactPhone") || customer?.mobile || customer?.phone || null,
    email: textField(job, "jobContactEmail") || customer?.email || null,
  };
}

function directionOf(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const direction = (metadata as { direction?: unknown }).direction;
  return typeof direction === "string" ? direction : null;
}

async function loadQuotes(businessId: string, now: Date): Promise<{ quotes: QuoteChaseSignal[]; replies: DiaryReplySignal[] }> {
  const lookbackStart = new Date(now.getTime() - SENT_LOOKBACK_DAYS * DAY_MS);
  const quoteRows = await ownerDb.select().from(schema.quotes).where(and(
    eq(schema.quotes.businessId, businessId),
    inArray(schema.quotes.status, OPEN_QUOTE_STATUSES),
    gte(schema.quotes.sentDate, lookbackStart),
  )).limit(1000);
  const proposalRows = await ownerDb.select().from(schema.proposals).where(and(
    eq(schema.proposals.businessId, businessId),
    or(
      gte(schema.proposals.sentDate, lookbackStart),
      and(inArray(schema.proposals.status, PROPOSAL_TRACKED), gte(schema.proposals.updatedAt, lookbackStart)),
    ),
  )).limit(1000);
  const proposalSentJobs = await ownerDb.select().from(schema.jobs).where(and(
    eq(schema.jobs.businessId, businessId),
    eq(schema.jobs.proposalSent, true),
    gte(schema.jobs.proposalSentDate, lookbackStart),
  )).limit(1000);

  const jobIds = Array.from(new Set([
    ...quoteRows.map((row) => row.jobId),
    ...proposalRows.map((row) => row.jobId),
    ...proposalSentJobs.map((row) => row.id),
  ].filter((id): id is string => !!id)));
  const extraJobs = jobIds.length === 0 ? [] : await ownerDb.select().from(schema.jobs).where(and(
    eq(schema.jobs.businessId, businessId),
    inArray(schema.jobs.id, jobIds),
  ));
  const jobsById = new Map(extraJobs.map((job) => [job.id, job]));

  const customerIds = Array.from(new Set([
    ...quoteRows.map((row) => row.customerId),
    ...proposalRows.map((row) => row.customerId),
    ...extraJobs.map((job) => job.customerId),
  ].filter((id): id is string => !!id)));
  const customers = customerIds.length === 0 ? [] : await ownerDb.select({
    id: schema.customers.id,
    name: schema.customers.name,
    email: schema.customers.email,
    phone: schema.customers.phone,
    mobile: schema.customers.mobile,
  }).from(schema.customers).where(and(
    eq(schema.customers.businessId, businessId),
    inArray(schema.customers.id, customerIds),
  ));
  const customersById = new Map(customers.map((customer) => [customer.id, customer]));

  const prefs = customerIds.length === 0 ? [] : await ownerDb.select({
    customerId: schema.communicationPreferences.customerId,
    reminderNotifications: schema.communicationPreferences.reminderNotifications,
    quoteNotifications: schema.communicationPreferences.quoteNotifications,
  }).from(schema.communicationPreferences).where(and(
    eq(schema.communicationPreferences.businessId, businessId),
    inArray(schema.communicationPreferences.customerId, customerIds),
  ));
  const optOut = new Set(
    prefs
      .filter((row) => row.reminderNotifications === false || row.quoteNotifications === false)
      .map((row) => row.customerId),
  );

  const diaryRows = jobIds.length === 0 ? [] : await ownerDb.select({
    jobId: schema.jobDiaryEntries.jobId,
    createdAt: schema.jobDiaryEntries.createdAt,
    authorRole: schema.jobDiaryEntries.authorRole,
    tags: schema.jobDiaryEntries.tags,
    metadata: schema.jobDiaryEntries.metadata,
    entryType: schema.jobDiaryEntries.entryType,
  }).from(schema.jobDiaryEntries).where(and(
    eq(schema.jobDiaryEntries.businessId, businessId),
    inArray(schema.jobDiaryEntries.jobId, jobIds),
    gte(schema.jobDiaryEntries.createdAt, lookbackStart),
  ));

  const signals: QuoteSignal[] = [];
  for (const row of quoteRows) {
    const job = row.jobId ? jobsById.get(row.jobId) : undefined;
    const customer = row.customerId ? customersById.get(row.customerId) : undefined;
    signals.push({
      id: row.id,
      businessId,
      jobId: row.jobId,
      customerId: row.customerId,
      quoteNumber: customerFacingQuoteNumber({
        documentNumber: row.quoteNumber,
        jobNumber: job?.jobNumber,
        jobAddress: job?.address,
      }),
      amount: row.amount,
      status: row.status,
      sentDate: row.sentDate,
      updatedAt: row.updatedAt,
      validUntil: row.validUntil,
      responseDate: row.responseDate,
      sourceType: "quote",
      jobStatus: job?.status ?? null,
      ...contactBits(job, customer),
    });
  }
  for (const row of proposalRows) {
    if (!row.jobId) continue;
    const tracked = proposalFollowUpStatus({
      status: row.status,
      sentDate: row.sentDate,
      viewedDate: row.viewedDate,
      updatedAt: row.updatedAt,
    });
    if (!tracked) continue;
    const job = jobsById.get(row.jobId);
    const customer = row.customerId ? customersById.get(row.customerId) : undefined;
    signals.push({
      id: row.id,
      businessId,
      jobId: row.jobId,
      customerId: row.customerId,
      quoteNumber: customerFacingQuoteNumber({
        documentNumber: row.proposalNumber,
        jobNumber: job?.jobNumber,
        jobAddress: job?.address,
      }),
      amount: row.totalAmount,
      status: tracked.status,
      sentDate: tracked.sentDate,
      updatedAt: row.updatedAt,
      validUntil: row.expiryDate,
      responseDate: row.responseDate,
      sourceType: "proposal",
      jobStatus: job?.status ?? null,
      ...contactBits(job, customer),
    });
  }
  for (const job of proposalSentJobs) {
    const customer = job.customerId ? customersById.get(job.customerId) : undefined;
    signals.push({
      id: job.id,
      businessId,
      jobId: job.id,
      customerId: job.customerId,
      quoteNumber: customerFacingQuoteNumber({
        documentNumber: job.jobNumber,
        jobNumber: job.jobNumber,
        jobAddress: job.address,
      }),
      amount: job.totalAmount,
      status: "sent",
      sentDate: job.proposalSentDate,
      updatedAt: job.updatedAt,
      proposalSent: true,
      sourceType: "job",
      jobStatus: job.status,
      ...contactBits(job, customer),
    });
  }

  const collapsed = collapseFollowUpSources(signals).filter((signal) => !signal.forceStop);
  const quotes: QuoteChaseSignal[] = collapsed.map((signal) => {
    const job = signal.jobId ? jobsById.get(signal.jobId) : undefined;
    return {
      businessId,
      sourceId: signal.id,
      sourceType: signal.sourceType === "proposal" || signal.sourceType === "job" ? signal.sourceType : "quote",
      jobId: signal.jobId,
      customerId: signal.customerId,
      customerName: signal.customerName ?? null,
      documentNumber: signal.quoteNumber,
      jobAddress: job?.address ?? null,
      amount: signal.amount ?? null,
      status: signal.status,
      sentDate: signal.sentDate,
      responseDate: signal.responseDate,
      jobStatus: signal.jobStatus,
      phone: signal.phone,
      email: signal.email,
      reminderOptOut: signal.customerId ? optOut.has(signal.customerId) : false,
    };
  });

  const replies: DiaryReplySignal[] = diaryRows.map((row) => ({
    jobId: row.jobId,
    createdAt: row.createdAt ?? now,
    authorRole: row.authorRole,
    tags: row.tags,
    direction: directionOf(row.metadata),
    entryType: row.entryType,
  }));

  return { quotes, replies };
}

async function loadInvoices(businessId: string, now: Date): Promise<InvoiceChaseSignal[]> {
  const lookbackStart = new Date(now.getTime() - CHASE_LOOKBACK_DAYS * DAY_MS);
  const rows = await ownerDb.select().from(schema.invoices).where(and(
    eq(schema.invoices.businessId, businessId),
    gte(schema.invoices.dueDate, lookbackStart),
  )).limit(1000);

  const customerIds = Array.from(new Set(rows.map((row) => row.customerId).filter((id): id is string => !!id)));
  const jobIds = Array.from(new Set(rows.map((row) => row.jobId).filter((id): id is string => !!id)));
  const customers = customerIds.length === 0 ? [] : await ownerDb.select({
    id: schema.customers.id,
    name: schema.customers.name,
    email: schema.customers.email,
    phone: schema.customers.phone,
    mobile: schema.customers.mobile,
  }).from(schema.customers).where(and(
    eq(schema.customers.businessId, businessId),
    inArray(schema.customers.id, customerIds),
  ));
  const jobs = jobIds.length === 0 ? [] : await ownerDb.select().from(schema.jobs).where(and(
    eq(schema.jobs.businessId, businessId),
    inArray(schema.jobs.id, jobIds),
  ));
  const customersById = new Map(customers.map((customer) => [customer.id, customer]));
  const jobsById = new Map(jobs.map((job) => [job.id, job]));

  const prefs = customerIds.length === 0 ? [] : await ownerDb.select({
    customerId: schema.communicationPreferences.customerId,
    reminderNotifications: schema.communicationPreferences.reminderNotifications,
  }).from(schema.communicationPreferences).where(and(
    eq(schema.communicationPreferences.businessId, businessId),
    inArray(schema.communicationPreferences.customerId, customerIds),
  ));
  const optOut = new Set(prefs.filter((row) => row.reminderNotifications === false).map((row) => row.customerId));

  return rows.map((row) => {
    const job = row.jobId ? jobsById.get(row.jobId) : undefined;
    const customer = customersById.get(row.customerId);
    const bits = contactBits(job, customer);
    return {
      businessId,
      invoiceId: row.id,
      jobId: row.jobId,
      customerId: row.customerId,
      customerName: bits.customerName,
      invoiceNumber: row.invoiceNumber,
      jobAddress: row.address || job?.address || null,
      amount: row.amount,
      status: row.status,
      sentDate: row.sentDate,
      dueDate: row.dueDate,
      paidAt: row.paidAt,
      phone: bits.phone,
      email: bits.email,
      reminderOptOut: optOut.has(row.customerId),
    };
  });
}

async function loadExisting(businessId: string): Promise<ExistingChaseSend[]> {
  const chaseRows = await ownerDb.select({
    businessId: schema.customerChaseSends.businessId,
    kind: schema.customerChaseSends.kind,
    sourceId: schema.customerChaseSends.sourceId,
    nudgeStep: schema.customerChaseSends.nudgeStep,
    status: schema.customerChaseSends.status,
  }).from(schema.customerChaseSends).where(eq(schema.customerChaseSends.businessId, businessId));

  const followUps = await ownerDb.select({
    businessId: schema.quoteFollowUps.businessId,
    quoteId: schema.quoteFollowUps.quoteId,
    nudgeStep: schema.quoteFollowUps.nudgeStep,
    status: schema.quoteFollowUps.status,
  }).from(schema.quoteFollowUps).where(and(
    eq(schema.quoteFollowUps.businessId, businessId),
    eq(schema.quoteFollowUps.status, "sent"),
  ));

  const existing: ExistingChaseSend[] = chaseRows.flatMap((row) => {
    if (!row.businessId || (row.kind !== "quote" && row.kind !== "invoice")) return [];
    return [{
      businessId: row.businessId,
      kind: row.kind,
      sourceId: row.sourceId,
      nudgeStep: row.nudgeStep,
      status: row.status,
    }];
  });
  for (const row of followUps) {
    if (!row.businessId) continue;
    existing.push({
      businessId: row.businessId,
      kind: "quote",
      sourceId: row.quoteId,
      nudgeStep: row.nudgeStep,
      status: "sent",
    });
  }
  return existing;
}

export const liveCustomerChaseStore: CustomerChaseStore = {
  async listBusinessIds() {
    const businesses = await storage.listBusinesses();
    return businesses.map((business) => business.id);
  },
  async loadBusiness(businessId) {
    const settings = await storage.getBusinessSettingsForBusiness(businessId);
    const now = new Date();
    const [{ quotes, replies }, invoices, existing] = await Promise.all([
      loadQuotes(businessId, now),
      loadInvoices(businessId, now),
      loadExisting(businessId),
    ]);
    return {
      config: parseCustomerChaseConfig(settings?.customerChaseConfig),
      businessName: settings?.businessName?.trim() || "us",
      businessPhone: settings?.businessPhone?.trim() || "",
      quotes,
      invoices,
      replies,
      existing,
    };
  },
  async saveConfig(businessId, config) {
    const parsed = parseCustomerChaseConfig(config);
    await storage.updateBusinessSettingsForBusiness(businessId, {
      customerChaseConfig: JSON.parse(JSON.stringify(parsed)) as Record<string, unknown>,
    });
    return parsed;
  },
  async claimSend(plan) {
    try {
      const inserted = await ownerDb.insert(schema.customerChaseSends).values({
        businessId: plan.businessId,
        kind: plan.kind,
        sourceId: plan.sourceId,
        sourceType: plan.sourceType,
        jobId: plan.jobId,
        customerId: plan.customerId,
        nudgeStep: plan.nudgeStep,
        channel: plan.channel,
        status: "sending",
        subject: plan.subject,
        message: plan.message,
        recipientPhone: plan.recipientPhone,
        recipientEmail: plan.recipientEmail,
      }).onConflictDoNothing().returning({ id: schema.customerChaseSends.id });
      if (inserted.length > 0) return true;
      const [existing] = await ownerDb.select({
        id: schema.customerChaseSends.id,
        status: schema.customerChaseSends.status,
      }).from(schema.customerChaseSends).where(and(
        eq(schema.customerChaseSends.businessId, plan.businessId),
        eq(schema.customerChaseSends.kind, plan.kind),
        eq(schema.customerChaseSends.sourceId, plan.sourceId),
        eq(schema.customerChaseSends.nudgeStep, plan.nudgeStep),
      )).limit(1);
      if (!existing || existing.status !== "failed") return false;
      const [retried] = await ownerDb.update(schema.customerChaseSends).set({
        status: "sending",
        error: null,
        updatedAt: new Date(),
      }).where(and(
        eq(schema.customerChaseSends.id, existing.id),
        eq(schema.customerChaseSends.status, "failed"),
      )).returning({ id: schema.customerChaseSends.id });
      return !!retried;
    } catch (error) {
      console.error("[customerChase] claim failed:", error);
      return false;
    }
  },
  async markSkipped(plan, step) {
    await ownerDb.insert(schema.customerChaseSends).values({
      businessId: plan.businessId,
      kind: plan.kind,
      sourceId: plan.sourceId,
      sourceType: plan.sourceType,
      jobId: plan.jobId,
      customerId: plan.customerId,
      nudgeStep: step,
      channel: plan.channel,
      status: "skipped",
      message: "",
    }).onConflictDoNothing();
  },
  async markSent(plan, diaryEntryId) {
    await ownerDb.update(schema.customerChaseSends).set({
      status: "sent",
      diaryEntryId,
      sentAt: new Date(),
      error: null,
      updatedAt: new Date(),
    }).where(and(
      eq(schema.customerChaseSends.businessId, plan.businessId),
      eq(schema.customerChaseSends.kind, plan.kind),
      eq(schema.customerChaseSends.sourceId, plan.sourceId),
      eq(schema.customerChaseSends.nudgeStep, plan.nudgeStep),
    ));
  },
  async markFailed(plan, error) {
    await ownerDb.update(schema.customerChaseSends).set({
      status: "failed",
      error,
      updatedAt: new Date(),
    }).where(and(
      eq(schema.customerChaseSends.businessId, plan.businessId),
      eq(schema.customerChaseSends.kind, plan.kind),
      eq(schema.customerChaseSends.sourceId, plan.sourceId),
      eq(schema.customerChaseSends.nudgeStep, plan.nudgeStep),
    ));
  },
  async sendEmail(input) {
    const result = await emailService.sendEmail({
      to: input.to,
      fromName: input.fromName,
      subject: input.subject,
      text: input.text,
      html: `<p>${input.text.replace(/\n/g, "<br>")}</p>`,
    });
    return result.success;
  },
  async sendSms(input) {
    return smsService.sendSMS({
      to: input.to,
      message: input.message,
      businessId: input.businessId,
      feature: "customer_chase",
    });
  },
  async writeDiary(input) {
    if (!input.jobId) return null;
    try {
      const entry = await runWithBusiness(input.businessId, () => storage.createJobDiaryEntry({
        jobId: input.jobId,
        entryType: input.channel === "sms" ? "sms" : "email",
        title: input.kind === "invoice" ? "Invoice reminder sent" : "Quote follow-up sent",
        description: input.message,
        content: input.message,
        authorName: "System",
        authorRole: "staff",
        metadata: {
          channel: input.channel,
          direction: "outbound",
          eventType: input.kind === "invoice" ? "invoice_reminder_sent" : "quote_chase_sent",
          sourceId: input.sourceId,
          nudgeStep: input.nudgeStep,
          ...(input.channel === "sms" ? { phoneNumber: input.to } : { emailAddress: input.to }),
        },
      }));
      return entry.id;
    } catch (error) {
      console.error("[customerChase] diary write failed:", error);
      return null;
    }
  },
};

async function deliver(store: CustomerChaseStore, plan: PlannedChaseSend, fromName: string): Promise<{ ok: boolean; error?: string; channel: string; to: string }> {
  const errors: string[] = [];
  let emailOk = false;
  let smsOk = false;
  if ((plan.channel === "email" || plan.smsMessage) && plan.recipientEmail && plan.channel !== "sms") {
    emailOk = await store.sendEmail({
      businessId: plan.businessId,
      to: plan.recipientEmail,
      subject: plan.subject || (plan.kind === "invoice" ? "Invoice reminder" : "Quote follow-up"),
      text: plan.message,
      fromName,
    });
    if (!emailOk) errors.push("email failed");
  }
  if (plan.smsMessage && plan.recipientPhone) {
    smsOk = await store.sendSms({
      businessId: plan.businessId,
      to: plan.recipientPhone,
      message: plan.smsMessage,
    });
    if (!smsOk) errors.push("sms failed");
  } else if (plan.channel === "sms" && plan.recipientPhone) {
    smsOk = await store.sendSms({
      businessId: plan.businessId,
      to: plan.recipientPhone,
      message: plan.message,
    });
    if (!smsOk) errors.push("sms failed");
  }
  if (emailOk || smsOk) {
    const channel = emailOk && smsOk ? "both" : emailOk ? "email" : "sms";
    const to = [emailOk ? plan.recipientEmail : null, smsOk ? plan.recipientPhone : null].filter(Boolean).join(", ");
    return { ok: true, channel, to };
  }
  return { ok: false, error: errors.join("; ") || "no recipient", channel: plan.channel, to: "" };
}

export async function previewCustomerChase(
  businessId: string,
  store: CustomerChaseStore = liveCustomerChaseStore,
  now = new Date(),
): Promise<CustomerChasePreview> {
  const id = requireBusinessId(businessId);
  const loaded = await store.loadBusiness(id);
  const plans = planCustomerChase({
    now: now.getTime(),
    businessId: id,
    config: loaded.config,
    quotes: loaded.quotes,
    invoices: loaded.invoices,
    replies: loaded.replies,
    existing: loaded.existing,
    businessName: loaded.businessName,
    businessPhone: loaded.businessPhone,
    dryRun: true,
  });
  return {
    dryRun: true,
    withinBusinessHours: isWithinChaseHours(now, loaded.config.hours),
    quoteFollowUpsEnabled: loaded.config.quoteFollowUpsEnabled,
    invoiceRemindersEnabled: loaded.config.invoiceRemindersEnabled,
    due: dueChaseSends(plans).map((plan) => ({
      kind: plan.kind,
      sourceId: plan.sourceId,
      jobId: plan.jobId,
      customerId: plan.customerId,
      customerName: plan.customerName,
      documentNumber: plan.documentNumber,
      nudgeStep: plan.nudgeStep,
      days: plan.days,
      channel: plan.smsMessage && plan.channel === "email" ? "both" : plan.channel,
      subject: plan.subject,
      message: plan.message,
      recipientEmail: plan.recipientEmail,
      recipientPhone: plan.recipientPhone,
      amountLabel: plan.amountLabel,
    })),
    skipped: plans.flatMap((plan) => plan.action === "skip" && plan.reason !== "disabled" && plan.reason !== "not_due"
      ? [{
        kind: plan.kind,
        sourceId: plan.sourceId,
        jobId: plan.jobId,
        customerName: plan.customerName,
        documentNumber: plan.documentNumber,
        reason: plan.reason,
      }]
      : []),
  };
}

export async function runCustomerChaseForBusiness(
  businessId: string,
  store: CustomerChaseStore = liveCustomerChaseStore,
  now = new Date(),
): Promise<{ sent: number; skipped: number; failed: number }> {
  const id = requireBusinessId(businessId);
  const loaded = await store.loadBusiness(id);
  if (!loaded.config.quoteFollowUpsEnabled && !loaded.config.invoiceRemindersEnabled) {
    return { sent: 0, skipped: 0, failed: 0 };
  }
  if (!isWithinChaseHours(now, loaded.config.hours)) {
    return { sent: 0, skipped: 0, failed: 0 };
  }
  const plans = dueChaseSends(planCustomerChase({
    now: now.getTime(),
    businessId: id,
    config: loaded.config,
    quotes: loaded.quotes,
    invoices: loaded.invoices,
    replies: loaded.replies,
    existing: loaded.existing,
    businessName: loaded.businessName,
    businessPhone: loaded.businessPhone,
  })).slice(0, MAX_SENDS_PER_RUN);

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const plan of plans) {
    if (plan.businessId !== id) {
      skipped += 1;
      continue;
    }
    const claimed = await store.claimSend(plan);
    if (!claimed) {
      skipped += 1;
      continue;
    }
    for (const step of plan.skipSteps) {
      await store.markSkipped(plan, step);
    }
    const delivered = await deliver(store, plan, loaded.businessName);
    if (!delivered.ok) {
      await store.markFailed(plan, delivered.error || "send failed");
      failed += 1;
      continue;
    }
    let diaryEntryId: string | null = null;
    if (plan.jobId) {
      diaryEntryId = await store.writeDiary({
        businessId: id,
        jobId: plan.jobId,
        kind: plan.kind,
        channel: delivered.channel,
        message: plan.smsMessage && delivered.channel !== "email" ? (plan.smsMessage || plan.message) : plan.message,
        to: delivered.to,
        sourceId: plan.sourceId,
        nudgeStep: plan.nudgeStep,
      });
    }
    await store.markSent(plan, diaryEntryId);
    sent += 1;
  }
  return { sent, skipped, failed };
}

export async function runCustomerChase(now = new Date(), store: CustomerChaseStore = liveCustomerChaseStore): Promise<void> {
  const businessIds = await store.listBusinessIds();
  for (const businessId of businessIds) {
    try {
      const result = await runCustomerChaseForBusiness(businessId, store, now);
      if (result.sent || result.failed) {
        console.log(`[customerChase] ${businessId} sent=${result.sent} failed=${result.failed} skipped=${result.skipped}`);
      }
    } catch (error) {
      console.error(`[customerChase] ${businessId} failed:`, error);
    }
  }
}

export async function getCustomerChaseConfigForSession(): Promise<CustomerChaseConfig> {
  const businessId = sessionBusinessId();
  const settings = await storage.getBusinessSettingsForBusiness(businessId);
  return parseCustomerChaseConfig(settings?.customerChaseConfig);
}

export async function saveCustomerChaseConfigForSession(input: unknown): Promise<CustomerChaseConfig> {
  const businessId = sessionBusinessId();
  return liveCustomerChaseStore.saveConfig(businessId, parseCustomerChaseConfig(input));
}

export async function previewCustomerChaseForSession(now = new Date()): Promise<CustomerChasePreview> {
  return previewCustomerChase(sessionBusinessId(), liveCustomerChaseStore, now);
}

export async function setJobChasePausedForSession(jobId: string, paused: boolean): Promise<CustomerChaseConfig> {
  const businessId = sessionBusinessId();
  const [job] = await ownerDb.select({ id: schema.jobs.id }).from(schema.jobs).where(and(
    eq(schema.jobs.id, jobId),
    eq(schema.jobs.businessId, businessId),
  )).limit(1);
  if (!job) {
    const error = new Error("Job not found");
    (error as Error & { status?: number }).status = 404;
    throw error;
  }
  const current = await getCustomerChaseConfigForSession();
  const pausedJobIds = paused
    ? Array.from(new Set([...current.pausedJobIds, jobId]))
    : current.pausedJobIds.filter((id) => id !== jobId);
  return liveCustomerChaseStore.saveConfig(businessId, { ...current, pausedJobIds });
}

export const CUSTOMER_CHASE_JOB = "customerChase";
