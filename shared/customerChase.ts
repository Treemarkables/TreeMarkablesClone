/**
 * Native quote follow-up and unpaid invoice reminder planning.
 *
 * Pure functions: the hourly job loads one tenant's documents, diary replies,
 * exclusions, and send log, then sends whatever this plans. Nothing here talks
 * to email, SMS, or the database. Copy is template text — no AI.
 *
 * Both automations stay off until a business turns them on. A dry-run preview
 * uses the same planner and never sends.
 */

import { formatInTimeZone } from "date-fns-tz";
import {
  customerFirstName,
  isCustomerDiaryReply,
  resolveFollowUpChannel,
  type DiaryReplySignal,
  type FollowUpChannel,
} from "./quoteFollowUps";

export const CHASE_TIMEZONE = "Pacific/Auckland";
export const DEFAULT_QUOTE_NUDGE_DAYS = [3, 7] as const;
export const DEFAULT_INVOICE_OVERDUE_DAYS = [7, 14] as const;
export const CHASE_LOOKBACK_DAYS = 120;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_SENDS_PER_RUN = 25;
export const DEFAULT_HOURS_START = "08:00";
export const DEFAULT_HOURS_END = "17:00";

export type ChaseKind = "quote" | "invoice";
export type ChaseChannel = "sms" | "email" | "both";
export type ChaseSourceType = "quote" | "proposal" | "job" | "invoice";
export type ChaseSendStatus = "sending" | "sent" | "failed" | "skipped";

export interface ChaseHours {
  start: string;
  end: string;
  weekdaysOnly: boolean;
}

export interface CustomerChaseConfig {
  quoteFollowUpsEnabled: boolean;
  invoiceRemindersEnabled: boolean;
  quoteNudgeDays: number[];
  invoiceOverdueDays: number[];
  channel: ChaseChannel;
  hours: ChaseHours;
  excludedCustomerIds: string[];
  excludedNamePatterns: string[];
  pausedJobIds: string[];
  quoteEmailSubject: string;
  quoteEmailBody: string;
  quoteSmsBody: string;
  invoiceEmailSubject: string;
  invoiceEmailBody: string;
  invoiceSmsBody: string;
}

export const DEFAULT_QUOTE_EMAIL_SUBJECT = "Following up on quote {quoteNumber}";
export const DEFAULT_QUOTE_EMAIL_BODY =
  "Hi {firstName},\n\nJust checking in on quote {quoteNumber} for {jobAddress}. Happy to answer any questions or adjust the quote if something has changed.\n\nThanks,\n{businessName}";
export const DEFAULT_QUOTE_SMS_BODY =
  "Hi {firstName}, just checking in on quote {quoteNumber}. Happy to answer any questions. Thanks, {businessName}";
export const DEFAULT_INVOICE_EMAIL_SUBJECT = "Reminder: invoice {invoiceNumber} is overdue";
export const DEFAULT_INVOICE_EMAIL_BODY =
  "Hi {firstName},\n\nThis is a polite reminder that invoice {invoiceNumber} for {amount} was due on {dueDate} and is now {daysOverdue} days overdue.\n\nIf you have already paid, thank you — please ignore this message. Otherwise we would appreciate payment at your earliest convenience.\n\nThanks,\n{businessName}";
export const DEFAULT_INVOICE_SMS_BODY =
  "Hi {firstName}, a reminder that invoice {invoiceNumber} for {amount} is {daysOverdue} days overdue. If you have already paid, thank you. {businessName}";

export const DEFAULT_CUSTOMER_CHASE_CONFIG: CustomerChaseConfig = {
  quoteFollowUpsEnabled: false,
  invoiceRemindersEnabled: false,
  quoteNudgeDays: [...DEFAULT_QUOTE_NUDGE_DAYS],
  invoiceOverdueDays: [...DEFAULT_INVOICE_OVERDUE_DAYS],
  channel: "email",
  hours: {
    start: DEFAULT_HOURS_START,
    end: DEFAULT_HOURS_END,
    weekdaysOnly: true,
  },
  excludedCustomerIds: [],
  excludedNamePatterns: [],
  pausedJobIds: [],
  quoteEmailSubject: DEFAULT_QUOTE_EMAIL_SUBJECT,
  quoteEmailBody: DEFAULT_QUOTE_EMAIL_BODY,
  quoteSmsBody: DEFAULT_QUOTE_SMS_BODY,
  invoiceEmailSubject: DEFAULT_INVOICE_EMAIL_SUBJECT,
  invoiceEmailBody: DEFAULT_INVOICE_EMAIL_BODY,
  invoiceSmsBody: DEFAULT_INVOICE_SMS_BODY,
};

export interface QuoteChaseSignal {
  businessId: string;
  sourceId: string;
  sourceType: ChaseSourceType;
  jobId: string | null;
  customerId: string | null;
  customerName: string | null;
  documentNumber: string;
  jobAddress: string | null;
  amount: string | number | null;
  status: string;
  sentDate: string | Date | null;
  responseDate?: string | Date | null;
  jobStatus?: string | null;
  phone?: string | null;
  email?: string | null;
  reminderOptOut?: boolean;
}

export interface InvoiceChaseSignal {
  businessId: string;
  invoiceId: string;
  jobId: string | null;
  customerId: string | null;
  customerName: string | null;
  invoiceNumber: string;
  jobAddress: string | null;
  amount: string | number | null;
  status: string;
  sentDate: string | Date | null;
  dueDate: string | Date | null;
  paidAt?: string | Date | null;
  phone?: string | null;
  email?: string | null;
  reminderOptOut?: boolean;
}

export interface ExistingChaseSend {
  businessId: string;
  kind: ChaseKind;
  sourceId: string;
  nudgeStep: number;
  status: string;
}

export interface ChaseTemplateVars {
  firstName: string;
  customerName: string;
  quoteNumber: string;
  invoiceNumber: string;
  amount: string;
  dueDate: string;
  daysOverdue: string;
  daysQuiet: string;
  businessName: string;
  businessPhone: string;
  jobAddress: string;
}

export interface PlannedChaseSend {
  action: "send";
  businessId: string;
  kind: ChaseKind;
  sourceId: string;
  sourceType: ChaseSourceType;
  jobId: string | null;
  customerId: string | null;
  customerName: string | null;
  documentNumber: string;
  nudgeStep: number;
  skipSteps: number[];
  channel: FollowUpChannel;
  days: number;
  subject: string | null;
  message: string;
  smsMessage: string | null;
  recipientPhone: string | null;
  recipientEmail: string | null;
  jobAddress: string | null;
  amountLabel: string;
}

export interface PlannedChaseSkip {
  action: "skip";
  businessId: string;
  kind: ChaseKind;
  sourceId: string;
  sourceType: ChaseSourceType;
  jobId: string | null;
  customerId: string | null;
  customerName: string | null;
  documentNumber: string;
  reason: ChaseSkipReason;
}

export type ChaseSkipReason =
  | "disabled"
  | "wrong_tenant"
  | "not_sent"
  | "accepted"
  | "declined"
  | "customer_reply"
  | "paid"
  | "cancelled"
  | "not_due"
  | "already_sent"
  | "excluded_customer"
  | "paused_job"
  | "opted_out"
  | "no_contact"
  | "lookback"
  | "outside_hours";

export type ChasePlan = PlannedChaseSend | PlannedChaseSkip;

export interface PlanCustomerChaseInput {
  now: number;
  businessId: string;
  config: CustomerChaseConfig;
  quotes: QuoteChaseSignal[];
  invoices: InvoiceChaseSignal[];
  replies: DiaryReplySignal[];
  existing: ExistingChaseSend[];
  businessName: string;
  businessPhone: string;
  /** Preview ignores the enabled flags and business hours so staff can see who would be contacted. */
  dryRun?: boolean;
  ignoreHours?: boolean;
}

const OPEN_QUOTE = new Set(["sent", "viewed", "expired"]);
const ACCEPTED_DOC = new Set(["accepted", "accepted_pending_deposit"]);
const DECLINED_DOC = new Set(["rejected", "declined"]);
const WON_JOB = new Set(["work_order", "work order", "scheduled", "completed", "invoiced", "mulch"]);
const LOST_JOB = new Set(["unsuccessful", "cancelled", "canceled", "archived", "lost"]);
const PAID_INVOICE = new Set(["paid"]);
const CANCELLED_INVOICE = new Set(["cancelled", "canceled", "void"]);
const BLOCKING_SEND = new Set(["sending", "sent", "skipped"]);
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function timeOf(value: string | Date | null | undefined): number | null {
  if (value == null || value === "") return null;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 0);
}

export function parseDayThresholds(value: unknown, fallback: readonly number[]): number[] {
  const raw = Array.isArray(value) ? value : [...fallback];
  const days = raw
    .map((n) => Number(n))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 90);
  const unique = Array.from(new Set(days)).sort((a, b) => a - b).slice(0, 5);
  return unique.length > 0 ? unique : [...fallback];
}

function parseChannel(value: unknown): ChaseChannel {
  return value === "sms" || value === "both" || value === "email" ? value : "email";
}

function parseHours(value: unknown): ChaseHours {
  const raw = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const start = typeof raw.start === "string" && TIME_RE.test(raw.start) ? raw.start : DEFAULT_HOURS_START;
  const end = typeof raw.end === "string" && TIME_RE.test(raw.end) ? raw.end : DEFAULT_HOURS_END;
  return {
    start,
    end,
    weekdaysOnly: raw.weekdaysOnly !== false,
  };
}

function parseTemplate(value: unknown, fallback: string, max: number): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, max);
}

export function parseCustomerChaseConfig(value: unknown): CustomerChaseConfig {
  const raw = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  return {
    quoteFollowUpsEnabled: raw.quoteFollowUpsEnabled === true,
    invoiceRemindersEnabled: raw.invoiceRemindersEnabled === true,
    quoteNudgeDays: parseDayThresholds(raw.quoteNudgeDays, DEFAULT_QUOTE_NUDGE_DAYS),
    invoiceOverdueDays: parseDayThresholds(raw.invoiceOverdueDays, DEFAULT_INVOICE_OVERDUE_DAYS),
    channel: parseChannel(raw.channel),
    hours: parseHours(raw.hours),
    excludedCustomerIds: Array.from(new Set(asStringArray(raw.excludedCustomerIds))).slice(0, 200),
    excludedNamePatterns: Array.from(new Set(asStringArray(raw.excludedNamePatterns))).slice(0, 50),
    pausedJobIds: Array.from(new Set(asStringArray(raw.pausedJobIds))).slice(0, 500),
    quoteEmailSubject: parseTemplate(raw.quoteEmailSubject, DEFAULT_QUOTE_EMAIL_SUBJECT, 200),
    quoteEmailBody: parseTemplate(raw.quoteEmailBody, DEFAULT_QUOTE_EMAIL_BODY, 5000),
    quoteSmsBody: parseTemplate(raw.quoteSmsBody, DEFAULT_QUOTE_SMS_BODY, 306),
    invoiceEmailSubject: parseTemplate(raw.invoiceEmailSubject, DEFAULT_INVOICE_EMAIL_SUBJECT, 200),
    invoiceEmailBody: parseTemplate(raw.invoiceEmailBody, DEFAULT_INVOICE_EMAIL_BODY, 5000),
    invoiceSmsBody: parseTemplate(raw.invoiceSmsBody, DEFAULT_INVOICE_SMS_BODY, 306),
  };
}

export function isWithinChaseHours(now: Date, hours: ChaseHours = DEFAULT_CUSTOMER_CHASE_CONFIG.hours): boolean {
  const weekday = formatInTimeZone(now, CHASE_TIMEZONE, "EEE");
  const time = formatInTimeZone(now, CHASE_TIMEZONE, "HH:mm");
  if (hours.weekdaysOnly && (weekday === "Sat" || weekday === "Sun")) return false;
  return time >= hours.start && time < hours.end;
}

export function formatNzdAmount(value: string | number | null | undefined): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "$0.00";
  return `$${amount.toLocaleString("en-NZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatChaseDate(value: string | Date | null | undefined): string {
  const ms = timeOf(value);
  if (ms == null) return "";
  return formatInTimeZone(new Date(ms), CHASE_TIMEZONE, "d MMM yyyy");
}

export function applyChaseTemplate(template: string, vars: ChaseTemplateVars): string {
  return template.replace(/\{([a-zA-Z]+)\}/g, (match, key: string) => {
    if (Object.prototype.hasOwnProperty.call(vars, key)) {
      return vars[key as keyof ChaseTemplateVars] ?? "";
    }
    return match;
  });
}

export function customerNameExcluded(name: string | null | undefined, patterns: string[]): boolean {
  const haystack = (name ?? "").trim().toLowerCase();
  if (!haystack) return false;
  return patterns.some((pattern) => {
    const needle = pattern.trim().toLowerCase();
    return needle.length > 0 && haystack.includes(needle);
  });
}

function alreadyHandled(
  existing: ExistingChaseSend[],
  businessId: string,
  kind: ChaseKind,
  sourceId: string,
  step: number,
): boolean {
  return existing.some((row) =>
    row.businessId === businessId
    && row.kind === kind
    && row.sourceId === sourceId
    && row.nudgeStep === step
    && BLOCKING_SEND.has(row.status),
  );
}

function dueUnsentSteps(
  days: number,
  thresholds: number[],
  existing: ExistingChaseSend[],
  businessId: string,
  kind: ChaseKind,
  sourceId: string,
): { step: number; skipSteps: number[] } | null {
  const due = thresholds.filter((step) => days >= step);
  const unsent = due.filter((step) => !alreadyHandled(existing, businessId, kind, sourceId, step));
  if (unsent.length === 0) return null;
  const step = unsent[unsent.length - 1]!;
  return { step, skipSteps: unsent.filter((item) => item !== step) };
}

function preferredFollowUpChannel(channel: ChaseChannel): FollowUpChannel {
  return channel === "sms" ? "sms" : "email";
}

function resolveChaseChannel(
  preferred: ChaseChannel,
  phone: string | null | undefined,
  email: string | null | undefined,
): FollowUpChannel | null {
  if (preferred === "both") {
    const hasPhone = !!(phone && phone.trim());
    const hasEmail = !!(email && email.trim());
    if (hasEmail) return "email";
    if (hasPhone) return "sms";
    return null;
  }
  return resolveFollowUpChannel(preferredFollowUpChannel(preferred), phone, email);
}

function quoteStopReason(quote: QuoteChaseSignal, replies: DiaryReplySignal[]): ChaseSkipReason | null {
  const status = quote.status.trim().toLowerCase();
  if (ACCEPTED_DOC.has(status)) return "accepted";
  if (DECLINED_DOC.has(status)) return "declined";
  const jobStatus = (quote.jobStatus ?? "").trim().toLowerCase();
  if (WON_JOB.has(jobStatus)) return "accepted";
  if (LOST_JOB.has(jobStatus)) return "declined";
  if (quote.responseDate) return "declined";
  const sent = timeOf(quote.sentDate);
  if (quote.jobId && replies.some((reply) => reply.jobId === quote.jobId && isCustomerDiaryReply(reply, sent))) {
    return "customer_reply";
  }
  return null;
}

function skipQuote(
  quote: QuoteChaseSignal,
  reason: ChaseSkipReason,
): PlannedChaseSkip {
  return {
    action: "skip",
    businessId: quote.businessId,
    kind: "quote",
    sourceId: quote.sourceId,
    sourceType: quote.sourceType,
    jobId: quote.jobId,
    customerId: quote.customerId,
    customerName: quote.customerName,
    documentNumber: quote.documentNumber,
    reason,
  };
}

function skipInvoice(
  invoice: InvoiceChaseSignal,
  reason: ChaseSkipReason,
): PlannedChaseSkip {
  return {
    action: "skip",
    businessId: invoice.businessId,
    kind: "invoice",
    sourceId: invoice.invoiceId,
    sourceType: "invoice",
    jobId: invoice.jobId,
    customerId: invoice.customerId,
    customerName: invoice.customerName,
    documentNumber: invoice.invoiceNumber,
    reason,
  };
}

function templateVars(input: {
  customerName: string | null;
  quoteNumber?: string;
  invoiceNumber?: string;
  amount: string | number | null;
  dueDate?: string | Date | null;
  days: number;
  businessName: string;
  businessPhone: string;
  jobAddress: string | null;
}): ChaseTemplateVars {
  const customerName = (input.customerName ?? "").trim();
  return {
    firstName: customerFirstName(customerName) || "there",
    customerName: customerName || "there",
    quoteNumber: input.quoteNumber ?? "",
    invoiceNumber: input.invoiceNumber ?? "",
    amount: formatNzdAmount(input.amount),
    dueDate: formatChaseDate(input.dueDate),
    daysOverdue: String(input.days),
    daysQuiet: String(input.days),
    businessName: input.businessName.trim() || "us",
    businessPhone: input.businessPhone.trim(),
    jobAddress: (input.jobAddress ?? "").trim() || "your property",
  };
}

export function planCustomerChase(input: PlanCustomerChaseInput): ChasePlan[] {
  const plans: ChasePlan[] = [];
  const config = input.config;
  const dryRun = input.dryRun === true;
  const hoursOk = input.ignoreHours === true || dryRun || isWithinChaseHours(new Date(input.now), config.hours);
  const excludedIds = new Set(config.excludedCustomerIds);
  const pausedJobs = new Set(config.pausedJobIds);

  const quoteEnabled = dryRun || config.quoteFollowUpsEnabled;
  const invoiceEnabled = dryRun || config.invoiceRemindersEnabled;

  for (const quote of input.quotes) {
    if (quote.businessId !== input.businessId) {
      plans.push(skipQuote(quote, "wrong_tenant"));
      continue;
    }
    if (!quoteEnabled) {
      plans.push(skipQuote(quote, "disabled"));
      continue;
    }
    const stop = quoteStopReason(quote, input.replies);
    if (stop) {
      plans.push(skipQuote(quote, stop));
      continue;
    }
    const status = quote.status.trim().toLowerCase();
    if (!OPEN_QUOTE.has(status) || timeOf(quote.sentDate) == null) {
      plans.push(skipQuote(quote, "not_sent"));
      continue;
    }
    const sent = timeOf(quote.sentDate)!;
    const daysQuiet = Math.floor((input.now - sent) / DAY_MS);
    if (daysQuiet > CHASE_LOOKBACK_DAYS) {
      plans.push(skipQuote(quote, "lookback"));
      continue;
    }
    if (quote.customerId && excludedIds.has(quote.customerId)) {
      plans.push(skipQuote(quote, "excluded_customer"));
      continue;
    }
    if (customerNameExcluded(quote.customerName, config.excludedNamePatterns)) {
      plans.push(skipQuote(quote, "excluded_customer"));
      continue;
    }
    if (quote.jobId && pausedJobs.has(quote.jobId)) {
      plans.push(skipQuote(quote, "paused_job"));
      continue;
    }
    if (quote.reminderOptOut) {
      plans.push(skipQuote(quote, "opted_out"));
      continue;
    }
    const due = dueUnsentSteps(
      daysQuiet,
      config.quoteNudgeDays,
      input.existing,
      input.businessId,
      "quote",
      quote.sourceId,
    );
    if (!due) {
      const anyDue = config.quoteNudgeDays.some((step) => daysQuiet >= step);
      plans.push(skipQuote(quote, anyDue ? "already_sent" : "not_due"));
      continue;
    }
    const channel = resolveChaseChannel(config.channel, quote.phone, quote.email);
    if (!channel) {
      plans.push(skipQuote(quote, "no_contact"));
      continue;
    }
    if (!hoursOk) {
      plans.push(skipQuote(quote, "outside_hours"));
      continue;
    }
    const vars = templateVars({
      customerName: quote.customerName,
      quoteNumber: quote.documentNumber,
      amount: quote.amount,
      days: daysQuiet,
      businessName: input.businessName,
      businessPhone: input.businessPhone,
      jobAddress: quote.jobAddress,
    });
    const useSms = channel === "sms";
    plans.push({
      action: "send",
      businessId: input.businessId,
      kind: "quote",
      sourceId: quote.sourceId,
      sourceType: quote.sourceType,
      jobId: quote.jobId,
      customerId: quote.customerId,
      customerName: quote.customerName,
      documentNumber: quote.documentNumber,
      nudgeStep: due.step,
      skipSteps: due.skipSteps,
      channel,
      days: daysQuiet,
      subject: useSms ? null : applyChaseTemplate(config.quoteEmailSubject, vars),
      message: applyChaseTemplate(useSms ? config.quoteSmsBody : config.quoteEmailBody, vars),
      smsMessage: config.channel === "both" && quote.phone?.trim()
        ? applyChaseTemplate(config.quoteSmsBody, vars)
        : (useSms ? applyChaseTemplate(config.quoteSmsBody, vars) : null),
      recipientPhone: quote.phone?.trim() || null,
      recipientEmail: quote.email?.trim() || null,
      jobAddress: quote.jobAddress,
      amountLabel: vars.amount,
    });
  }

  for (const invoice of input.invoices) {
    if (invoice.businessId !== input.businessId) {
      plans.push(skipInvoice(invoice, "wrong_tenant"));
      continue;
    }
    if (!invoiceEnabled) {
      plans.push(skipInvoice(invoice, "disabled"));
      continue;
    }
    const status = invoice.status.trim().toLowerCase();
    if (PAID_INVOICE.has(status) || invoice.paidAt) {
      plans.push(skipInvoice(invoice, "paid"));
      continue;
    }
    if (CANCELLED_INVOICE.has(status)) {
      plans.push(skipInvoice(invoice, "cancelled"));
      continue;
    }
    if (timeOf(invoice.sentDate) == null) {
      plans.push(skipInvoice(invoice, "not_sent"));
      continue;
    }
    const dueAt = timeOf(invoice.dueDate);
    if (dueAt == null) {
      plans.push(skipInvoice(invoice, "not_due"));
      continue;
    }
    const daysOverdue = Math.floor((input.now - dueAt) / DAY_MS);
    if (daysOverdue < 1) {
      plans.push(skipInvoice(invoice, "not_due"));
      continue;
    }
    if (daysOverdue > CHASE_LOOKBACK_DAYS) {
      plans.push(skipInvoice(invoice, "lookback"));
      continue;
    }
    if (invoice.customerId && excludedIds.has(invoice.customerId)) {
      plans.push(skipInvoice(invoice, "excluded_customer"));
      continue;
    }
    if (customerNameExcluded(invoice.customerName, config.excludedNamePatterns)) {
      plans.push(skipInvoice(invoice, "excluded_customer"));
      continue;
    }
    if (invoice.jobId && pausedJobs.has(invoice.jobId)) {
      plans.push(skipInvoice(invoice, "paused_job"));
      continue;
    }
    if (invoice.reminderOptOut) {
      plans.push(skipInvoice(invoice, "opted_out"));
      continue;
    }
    const due = dueUnsentSteps(
      daysOverdue,
      config.invoiceOverdueDays,
      input.existing,
      input.businessId,
      "invoice",
      invoice.invoiceId,
    );
    if (!due) {
      const anyDue = config.invoiceOverdueDays.some((step) => daysOverdue >= step);
      plans.push(skipInvoice(invoice, anyDue ? "already_sent" : "not_due"));
      continue;
    }
    const channel = resolveChaseChannel(config.channel, invoice.phone, invoice.email);
    if (!channel) {
      plans.push(skipInvoice(invoice, "no_contact"));
      continue;
    }
    if (!hoursOk) {
      plans.push(skipInvoice(invoice, "outside_hours"));
      continue;
    }
    const vars = templateVars({
      customerName: invoice.customerName,
      invoiceNumber: invoice.invoiceNumber,
      amount: invoice.amount,
      dueDate: invoice.dueDate,
      days: daysOverdue,
      businessName: input.businessName,
      businessPhone: input.businessPhone,
      jobAddress: invoice.jobAddress,
    });
    const useSms = channel === "sms";
    plans.push({
      action: "send",
      businessId: input.businessId,
      kind: "invoice",
      sourceId: invoice.invoiceId,
      sourceType: "invoice",
      jobId: invoice.jobId,
      customerId: invoice.customerId,
      customerName: invoice.customerName,
      documentNumber: invoice.invoiceNumber,
      nudgeStep: due.step,
      skipSteps: due.skipSteps,
      channel,
      days: daysOverdue,
      subject: useSms ? null : applyChaseTemplate(config.invoiceEmailSubject, vars),
      message: applyChaseTemplate(useSms ? config.invoiceSmsBody : config.invoiceEmailBody, vars),
      smsMessage: config.channel === "both" && invoice.phone?.trim()
        ? applyChaseTemplate(config.invoiceSmsBody, vars)
        : (useSms ? applyChaseTemplate(config.invoiceSmsBody, vars) : null),
      recipientPhone: invoice.phone?.trim() || null,
      recipientEmail: invoice.email?.trim() || null,
      jobAddress: invoice.jobAddress,
      amountLabel: vars.amount,
    });
  }

  return plans;
}

export function dueChaseSends(plans: ChasePlan[]): PlannedChaseSend[] {
  return plans.filter((plan): plan is PlannedChaseSend => plan.action === "send");
}
