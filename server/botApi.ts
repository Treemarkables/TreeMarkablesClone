/**
 * Pure request parsing and response shaping for the Bot API.
 * Writes still go through the same job-card create path the UI uses.
 */
import { randomUUID } from "node:crypto";
import { JobStatus } from "@shared/schema";
import { getNZDateString, jobRunsOnNZDate, nzTimeToUTC } from "@shared/dateUtils";
import { nzWeekContaining } from "@shared/opsSchedule";
import {
  normalizeCustomerName,
  parseExGstPrice,
  phoneDigits,
  type AssistantCustomer,
} from "./assistantJobCreate";
import { BOT_SOURCE, flagTrue, parseExpectedFields } from "./botGuards";

export const BOT_CURRENCY = "NZD" as const;
export const BOT_GST_LABEL = "exc. GST" as const;
export const BOT_TIMEZONE = "Pacific/Auckland" as const;
export const BOT_LIST_DEFAULT = 25;
export const BOT_LIST_MAX = 100;
export const BOT_TEXT_MAX = 4000;

export const QUOTE_STATUSES = ["lead", "quote"] as const;
export const JOB_STATUSES = JobStatus.options;

export type BotCustomer = AssistantCustomer & {
  city?: string | null;
  region?: string | null;
  notes?: string | null;
  isActive?: boolean | null;
  source?: string | null;
};

export interface BotLineItemInput {
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface BotJobRecord {
  id: string;
  businessId: string | null;
  customerId: string | null;
  quoteId: string | null;
  jobNumber: string;
  title: string | null;
  description: string | null;
  address: string;
  status: string;
  priority: string | null;
  notes: string | null;
  internalNotes: string | null;
  scheduledDate: Date | string | null;
  scheduledEndDate: Date | string | null;
  scheduledDates: string[] | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  assignedTo: string[] | null;
  assignedStaffIds: string[] | null;
  assignedTeam: string[] | null;
  lineItems: unknown;
  subtotal: string | null;
  gstAmount: string | null;
  totalIncludingGst: string | null;
  totalAmount: string | null;
  createdAt: Date | string | null;
  updatedAt: Date | string | null;
  customerName?: string | null;
  importSource?: string | null;
  jobContactEmail?: string | null;
  jobContactPhone?: string | null;
  jobContactMobile?: string | null;
}

export interface BotInvoiceRecord {
  id: string;
  invoiceNumber: string;
  customerId: string;
  jobId: string | null;
  status: string;
  amount: string;
  dueDate: Date | string;
  customerName?: string | null;
}

export interface BotEmployee {
  id: string;
  firstName: string;
  lastName: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^\d{2}:\d{2}$/;

export function appBase(appUrl: string): string {
  return appUrl.replace(/\/$/, "");
}

export function jobLink(appUrl: string, jobId: string): string {
  return `${appBase(appUrl)}/dispatch?job=${encodeURIComponent(jobId)}`;
}

export function customerLink(appUrl: string, customerId: string): string {
  return `${appBase(appUrl)}/clients?customer=${encodeURIComponent(customerId)}`;
}

export function scheduleLink(appUrl: string, date?: string): string {
  const base = `${appBase(appUrl)}/staff-schedule`;
  return date ? `${base}?date=${encodeURIComponent(date)}` : base;
}

export function invoicesLink(appUrl: string): string {
  return `${appBase(appUrl)}/invoices`;
}

export function parseLimit(raw: unknown): number {
  const value = typeof raw === "string" ? Number.parseInt(raw, 10) : typeof raw === "number" ? raw : BOT_LIST_DEFAULT;
  if (!Number.isFinite(value)) return BOT_LIST_DEFAULT;
  return Math.min(Math.max(Math.trunc(value), 1), BOT_LIST_MAX);
}

export function parseIsoDate(raw: unknown, field: string): { ok: true; value: string } | { ok: false; message: string } {
  if (typeof raw !== "string" || !ISO_DATE.test(raw)) {
    return { ok: false, message: `${field} must be YYYY-MM-DD` };
  }
  const [year, month, day] = raw.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (utc.toISOString().slice(0, 10) !== raw) {
    return { ok: false, message: `${field} must be a real calendar date` };
  }
  return { ok: true, value: raw };
}

export function todayNz(now = new Date()): string {
  return getNZDateString(now);
}

export function weekContaining(anchor: string) {
  return nzWeekContaining(anchor);
}

function asText(value: unknown, field: string, required: boolean): { ok: true; value: string | undefined } | { ok: false; message: string } {
  if (value == null || value === "") {
    if (required) return { ok: false, message: `${field} is required` };
    return { ok: true, value: undefined };
  }
  if (typeof value !== "string") return { ok: false, message: `${field} must be a string` };
  if (required && value.trim() === "") return { ok: false, message: `${field} is required` };
  if (value.length > BOT_TEXT_MAX) return { ok: false, message: `${field} is too long` };
  return { ok: true, value };
}

function asOptionalId(value: unknown, field: string): { ok: true; value: string | undefined } | { ok: false; message: string } {
  if (value == null || value === "") return { ok: true, value: undefined };
  if (typeof value !== "string" || value.trim() === "") {
    return { ok: false, message: `${field} must be a string` };
  }
  return { ok: true, value: value.trim() };
}

export function parseCustomerCreate(body: unknown): {
  ok: true;
  value: { name: string; email?: string; phone?: string; mobile?: string; address?: string; notes?: string };
} | { ok: false; message: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "JSON object is required" };
  }
  const record = body as Record<string, unknown>;
  const name = asText(record.name, "name", true);
  if (!name.ok) return name;
  const email = asText(record.email, "email", false);
  if (!email.ok) return email;
  const phone = asText(record.phone, "phone", false);
  if (!phone.ok) return phone;
  const mobile = asText(record.mobile, "mobile", false);
  if (!mobile.ok) return mobile;
  const address = asText(record.address, "address", false);
  if (!address.ok) return address;
  const notes = asText(record.notes, "notes", false);
  if (!notes.ok) return notes;
  return {
    ok: true,
    value: {
      name: name.value!,
      email: email.value,
      phone: phone.value,
      mobile: mobile.value,
      address: address.value,
      notes: notes.value,
    },
  };
}

export function parseLineItems(raw: unknown): { ok: true; items: BotLineItemInput[] } | { ok: false; message: string } {
  if (raw == null) return { ok: true, items: [] };
  if (!Array.isArray(raw)) return { ok: false, message: "lineItems must be an array" };
  if (raw.length > 40) return { ok: false, message: "lineItems is too long" };
  const items: BotLineItemInput[] = [];
  for (let index = 0; index < raw.length; index++) {
    const entry = raw[index];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return { ok: false, message: `lineItems[${index}] must be an object` };
    }
    const row = entry as Record<string, unknown>;
    const description = asText(row.description, `lineItems[${index}].description`, true);
    if (!description.ok) return description;
    const quantityRaw = row.quantity == null || row.quantity === "" ? 1 : row.quantity;
    const quantity = typeof quantityRaw === "number" ? quantityRaw : typeof quantityRaw === "string" ? Number(quantityRaw) : NaN;
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { ok: false, message: `lineItems[${index}].quantity must be greater than zero` };
    }
    const price = parseExGstPrice(row.unitPrice ?? row.price);
    if (!price.ok) return { ok: false, message: `lineItems[${index}].unitPrice ${price.message.replace(/^price /, "")}` };
    items.push({
      description: description.value!,
      quantity,
      unitPrice: price.exGstCents / 100,
    });
  }
  return { ok: true, items };
}

function centsFromItems(items: BotLineItemInput[]): { exGstCents: number; gstCents: number; incGstCents: number } {
  const exGstCents = items.reduce((sum, item) => sum + Math.round(item.quantity * item.unitPrice * 100), 0);
  const gstCents = Math.round((exGstCents * 15) / 100);
  return { exGstCents, gstCents, incGstCents: exGstCents + gstCents };
}

function centsToDecimal(cents: number): string {
  const abs = Math.abs(cents);
  return `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function pricedJobFields(items: BotLineItemInput[]): Record<string, unknown> {
  if (items.length === 0) return {};
  const totals = centsFromItems(items);
  return {
    taxMode: "tax_exclusive",
    taxRate: "15.00",
    lineItems: items.map((item) => {
      const total = Math.round(item.quantity * item.unitPrice * 100) / 100;
      return {
        id: randomUUID(),
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        total,
        unitCost: 0,
        totalCost: 0,
        priceExGst: item.unitPrice,
        totalExGst: total,
        taxRate: 15,
        priceIncludesTax: false,
      };
    }),
    subtotal: centsToDecimal(totals.exGstCents),
    gstAmount: centsToDecimal(totals.gstCents),
    totalIncludingGst: centsToDecimal(totals.incGstCents),
    totalAmount: centsToDecimal(totals.incGstCents),
  };
}

export interface ParsedCustomerRef {
  customerId?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  newCustomer: boolean;
}

export function parseCustomerRef(record: Record<string, unknown>): { ok: true; value: ParsedCustomerRef } | { ok: false; message: string } {
  const customerId = asOptionalId(record.customerId, "customerId");
  if (!customerId.ok) return customerId;
  const customerName = asText(record.customerName ?? record.name, "customerName", false);
  if (!customerName.ok) return customerName;
  const customerEmail = asText(record.customerEmail ?? record.email, "customerEmail", false);
  if (!customerEmail.ok) return customerEmail;
  const customerPhone = asText(record.customerPhone ?? record.phone, "customerPhone", false);
  if (!customerPhone.ok) return customerPhone;
  if (!customerId.value && !customerName.value) {
    return { ok: false, message: "customerName or customerId is required" };
  }
  return {
    ok: true,
    value: {
      customerId: customerId.value,
      customerName: customerName.value,
      customerEmail: customerEmail.value,
      customerPhone: customerPhone.value,
      newCustomer: record.newCustomer === true,
    },
  };
}

export function parseQuoteWrite(body: unknown, mode: "create" | "update"): {
  ok: true;
  value: ParsedCustomerRef & {
    address?: string;
    title?: string;
    description?: string;
    notes?: string;
    internalNotes?: string;
    lineItems: BotLineItemInput[];
    price?: string;
    allowDuplicate: boolean;
    confirmHighAmount: boolean;
    expectedStatus?: string;
    expectedUpdatedAt?: string;
  };
} | { ok: false; message: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "JSON object is required" };
  }
  const record = body as Record<string, unknown>;
  if (mode === "create" && "status" in record && record.status != null && record.status !== "quote") {
    return { ok: false, message: "Quotes are saved with status quote. Use POST /api/bot/jobs for a job card or enquiry." };
  }
  const expected = parseExpectedFields(record);
  if (!expected.ok) return expected;
  const customer = mode === "create"
    ? parseCustomerRef(record)
    : { ok: true as const, value: { newCustomer: false } };
  if (!customer.ok) return customer;
  const address = asText(record.address, "address", mode === "create");
  if (!address.ok) return address;
  const title = asText(record.title, "title", false);
  if (!title.ok) return title;
  const description = asText(record.description, "description", mode === "create");
  if (!description.ok) return description;
  const notes = asText(record.notes, "notes", false);
  if (!notes.ok) return notes;
  const internalNotes = asText(record.internalNotes, "internalNotes", false);
  if (!internalNotes.ok) return internalNotes;
  const lineItems = parseLineItems(record.lineItems);
  if (!lineItems.ok) return lineItems;
  let items = lineItems.items;
  let price: string | undefined;
  if (items.length === 0 && record.price != null && record.price !== "") {
    const parsed = parseExGstPrice(record.price);
    if (!parsed.ok) return parsed;
    price = parsed.price;
    items = [{
      description: description.value || title.value || "Quoted work",
      quantity: 1,
      unitPrice: parsed.exGstCents / 100,
    }];
  }
  return {
    ok: true,
    value: {
      ...customer.value,
      address: address.value,
      title: title.value,
      description: description.value,
      notes: notes.value,
      internalNotes: internalNotes.value,
      lineItems: items,
      price,
      allowDuplicate: flagTrue(record.allowDuplicate),
      confirmHighAmount: flagTrue(record.confirmHighAmount),
      expectedStatus: expected.expectedStatus,
      expectedUpdatedAt: expected.expectedUpdatedAt,
    },
  };
}

export function parseJobCreate(body: unknown): {
  ok: true;
  value: ParsedCustomerRef & {
    address?: string;
    title?: string;
    description: string;
    notes?: string;
    internalNotes?: string;
    status: string;
    priority?: string;
    lineItems: BotLineItemInput[];
    allowDuplicate: boolean;
  };
} | { ok: false; message: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "JSON object is required" };
  }
  const record = body as Record<string, unknown>;
  const customer = parseCustomerRef(record);
  if (!customer.ok) return customer;
  const description = asText(record.description, "description", true);
  if (!description.ok) return description;
  const address = asText(record.address, "address", false);
  if (!address.ok) return address;
  const title = asText(record.title, "title", false);
  if (!title.ok) return title;
  const notes = asText(record.notes, "notes", false);
  if (!notes.ok) return notes;
  const internalNotes = asText(record.internalNotes, "internalNotes", false);
  if (!internalNotes.ok) return internalNotes;
  const lineItems = parseLineItems(record.lineItems);
  if (!lineItems.ok) return lineItems;
  let status = "lead";
  if (record.status != null && record.status !== "") {
    if (typeof record.status !== "string" || !JOB_STATUSES.includes(record.status as typeof JOB_STATUSES[number])) {
      return { ok: false, message: `status must be one of ${JOB_STATUSES.join(", ")}` };
    }
    status = record.status;
  }
  let priority: string | undefined;
  if (record.priority != null && record.priority !== "") {
    if (typeof record.priority !== "string" || !["low", "medium", "high", "urgent"].includes(record.priority)) {
      return { ok: false, message: "priority must be low, medium, high, or urgent" };
    }
    priority = record.priority;
  }
  return {
    ok: true,
    value: {
      ...customer.value,
      address: address.value,
      title: title.value,
      description: description.value!,
      notes: notes.value,
      internalNotes: internalNotes.value,
      status,
      priority,
      lineItems: lineItems.items,
      allowDuplicate: flagTrue(record.allowDuplicate),
    },
  };
}

export function parseJobUpdate(body: unknown): {
  ok: true;
  value: {
    title?: string;
    description?: string;
    address?: string;
    notes?: string;
    internalNotes?: string;
    status?: string;
    scheduledDate?: string;
    scheduledEndDate?: string | null;
    scheduledStartTime?: string;
    scheduledEndTime?: string;
    assignedTo?: string[];
    expectedStatus?: string;
    expectedUpdatedAt?: string;
  };
} | { ok: false; message: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "JSON object is required" };
  }
  const record = body as Record<string, unknown>;
  const expected = parseExpectedFields(record);
  if (!expected.ok) return expected;
  const title = asText(record.title, "title", false);
  if (!title.ok) return title;
  const description = asText(record.description, "description", false);
  if (!description.ok) return description;
  const address = asText(record.address, "address", false);
  if (!address.ok) return address;
  const notes = asText(record.notes, "notes", false);
  if (!notes.ok) return notes;
  const internalNotes = asText(record.internalNotes, "internalNotes", false);
  if (!internalNotes.ok) return internalNotes;
  let status: string | undefined;
  if (record.status != null && record.status !== "") {
    if (typeof record.status !== "string" || !JOB_STATUSES.includes(record.status as typeof JOB_STATUSES[number])) {
      return { ok: false, message: `status must be one of ${JOB_STATUSES.join(", ")}` };
    }
    status = record.status;
  }
  let scheduledDate: string | undefined;
  if (record.scheduledDate != null && record.scheduledDate !== "") {
    const parsed = parseIsoDate(record.scheduledDate, "scheduledDate");
    if (!parsed.ok) return parsed;
    scheduledDate = parsed.value;
  }
  let scheduledEndDate: string | null | undefined;
  if (record.scheduledEndDate === null || record.scheduledEndDate === "") {
    scheduledEndDate = null;
  } else if (record.scheduledEndDate != null) {
    const parsed = parseIsoDate(record.scheduledEndDate, "scheduledEndDate");
    if (!parsed.ok) return parsed;
    scheduledEndDate = parsed.value;
  }
  let scheduledStartTime: string | undefined;
  if (record.scheduledStartTime != null && record.scheduledStartTime !== "") {
    if (typeof record.scheduledStartTime !== "string" || !CLOCK.test(record.scheduledStartTime)) {
      return { ok: false, message: "scheduledStartTime must be HH:MM" };
    }
    scheduledStartTime = record.scheduledStartTime;
  }
  let scheduledEndTime: string | undefined;
  if (record.scheduledEndTime != null && record.scheduledEndTime !== "") {
    if (typeof record.scheduledEndTime !== "string" || !CLOCK.test(record.scheduledEndTime)) {
      return { ok: false, message: "scheduledEndTime must be HH:MM" };
    }
    scheduledEndTime = record.scheduledEndTime;
  }
  let assignedTo: string[] | undefined;
  if (record.assignedTo != null) {
    if (!Array.isArray(record.assignedTo) || record.assignedTo.some((id) => typeof id !== "string" || id.trim() === "")) {
      return { ok: false, message: "assignedTo must be an array of employee ids" };
    }
    assignedTo = record.assignedTo.map((id) => String(id));
  }
  if (
    title.value == null && description.value == null && address.value == null &&
    notes.value == null && internalNotes.value == null && status == null &&
    scheduledDate == null && scheduledEndDate === undefined &&
    scheduledStartTime == null && scheduledEndTime == null && assignedTo == null
  ) {
    return { ok: false, message: "No updatable fields were sent" };
  }
  return {
    ok: true,
    value: {
      title: title.value,
      description: description.value,
      address: address.value,
      notes: notes.value,
      internalNotes: internalNotes.value,
      status,
      scheduledDate,
      scheduledEndDate,
      scheduledStartTime,
      scheduledEndTime,
      assignedTo,
      expectedStatus: expected.expectedStatus,
      expectedUpdatedAt: expected.expectedUpdatedAt,
    },
  };
}

function optionalText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function phonesMatch(left: string | null | undefined, right: string | null | undefined): boolean {
  const a = phoneDigits(left);
  const b = phoneDigits(right);
  if (!a || !b) return false;
  if (a === b) return true;
  return a.length >= 8 && b.length >= 8 && a.slice(-8) === b.slice(-8);
}

function knownPhones(job: BotJobRecord, customer: BotCustomer | undefined): string[] {
  return [job.jobContactMobile, job.jobContactPhone, customer?.mobile, customer?.phone]
    .filter((value): value is string => typeof value === "string" && value.trim() !== "");
}

function knownEmails(job: BotJobRecord, customer: BotCustomer | undefined): string[] {
  return [job.jobContactEmail, customer?.email]
    .filter((value): value is string => typeof value === "string" && value.trim() !== "");
}

export function resolveJobSmsRecipient(
  requested: string | undefined,
  job: BotJobRecord,
  customer: BotCustomer | undefined,
): { ok: true; to: string } | { ok: false; message: string } {
  const known = knownPhones(job, customer);
  if (!requested) {
    const fallback = known[0];
    if (!fallback) return { ok: false, message: "No phone number is on this job or its customer" };
    return { ok: true, to: fallback };
  }
  if (known.length === 0) return { ok: true, to: requested };
  if (known.some((phone) => phonesMatch(phone, requested))) return { ok: true, to: requested };
  return { ok: false, message: "to must match a phone number on this job or its customer" };
}

export function resolveJobEmailRecipient(
  requested: string | undefined,
  job: BotJobRecord,
  customer: BotCustomer | undefined,
): { ok: true; to: string } | { ok: false; message: string } {
  const known = knownEmails(job, customer);
  if (!requested) {
    const fallback = known[0];
    if (!fallback) return { ok: false, message: "No email address is on this job or its customer" };
    return { ok: true, to: fallback };
  }
  const wanted = requested.trim().toLowerCase();
  if (known.length === 0) return { ok: true, to: requested.trim() };
  if (known.some((email) => email.trim().toLowerCase() === wanted)) return { ok: true, to: requested.trim() };
  return { ok: false, message: "to must match an email address on this job or its customer" };
}

export function parseJobSms(body: unknown): { ok: true; to?: string; message: string } | { ok: false; message: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "JSON object is required" };
  }
  const record = body as Record<string, unknown>;
  const message = asText(record.message ?? record.body ?? record.text, "message", true);
  if (!message.ok) return message;
  const to = optionalText(record.to ?? record.phone ?? record.phoneNumber);
  if ((record.to ?? record.phone ?? record.phoneNumber) != null && !to) {
    return { ok: false, message: "to must be a phone number" };
  }
  return { ok: true, to, message: message.value! };
}

export function parseJobEmail(body: unknown): { ok: true; to?: string; subject: string; message: string } | { ok: false; message: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "JSON object is required" };
  }
  const record = body as Record<string, unknown>;
  const subject = asText(record.subject, "subject", true);
  if (!subject.ok) return subject;
  const message = asText(record.message ?? record.body ?? record.text, "message", true);
  if (!message.ok) return message;
  const to = optionalText(record.to ?? record.email);
  if ((record.to ?? record.email) != null && !to) {
    return { ok: false, message: "to must be an email address" };
  }
  if (to && !to.includes("@")) return { ok: false, message: "to must be an email address" };
  return { ok: true, to, subject: subject.value!, message: message.value! };
}

export function parseNote(body: unknown): { ok: true; note: string } | { ok: false; message: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "JSON object is required" };
  }
  const record = body as Record<string, unknown>;
  const note = asText(record.note ?? record.content ?? record.description, "note", true);
  if (!note.ok) return note;
  return { ok: true, note: note.value! };
}

export function customersMatching(
  customers: readonly BotCustomer[],
  query: { name?: string; email?: string; phone?: string },
): BotCustomer[] {
  const nameKey = query.name ? normalizeCustomerName(query.name) : "";
  const emailKey = query.email?.trim().toLowerCase() ?? "";
  const phoneKey = phoneDigits(query.phone);
  const seen = new Set<string>();
  const matches: BotCustomer[] = [];
  for (const customer of customers) {
    if (seen.has(customer.id)) continue;
    const nameHit = nameKey !== "" && normalizeCustomerName(customer.name) === nameKey;
    const emailHit = emailKey !== "" && (customer.email ?? "").trim().toLowerCase() === emailKey;
    const phones = [phoneDigits(customer.phone), phoneDigits(customer.mobile)].filter(Boolean);
    const phoneHit = phoneKey !== "" && phones.includes(phoneKey);
    if (nameHit || emailHit || phoneHit) {
      seen.add(customer.id);
      matches.push(customer);
    }
  }
  return matches;
}

export function publicCustomer(customer: BotCustomer, appUrl: string): Record<string, unknown> {
  return {
    id: customer.id,
    name: customer.name,
    email: customer.email,
    phone: customer.phone,
    mobile: customer.mobile,
    address: customer.address,
    city: customer.city ?? null,
    region: customer.region ?? null,
    notes: customer.notes ?? null,
    source: customer.source ?? null,
    link: customerLink(appUrl, customer.id),
    path: `/clients?customer=${encodeURIComponent(customer.id)}`,
  };
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function nzDate(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  try {
    return getNZDateString(value);
  } catch {
    return null;
  }
}

export function publicJob(job: BotJobRecord, appUrl: string, crew: BotEmployee[] = []): Record<string, unknown> {
  const crewIds = Array.from(new Set([...(job.assignedTo ?? []), ...(job.assignedStaffIds ?? [])]));
  const crewById = new Map(crew.map((person) => [person.id, person]));
  return {
    id: job.id,
    jobNumber: job.jobNumber,
    quoteNumber: job.jobNumber,
    customerId: job.customerId,
    customerName: job.customerName ?? null,
    title: job.title,
    description: job.description,
    address: job.address,
    status: job.status,
    priority: job.priority,
    notes: job.notes,
    internalNotes: job.internalNotes,
    scheduledDate: iso(job.scheduledDate),
    scheduledNzDate: nzDate(job.scheduledDate),
    scheduledEndDate: iso(job.scheduledEndDate),
    scheduledEndNzDate: nzDate(job.scheduledEndDate),
    scheduledDates: job.scheduledDates,
    scheduledStartTime: job.scheduledStartTime,
    scheduledEndTime: job.scheduledEndTime,
    crew: crewIds.map((id) => {
      const person = crewById.get(id);
      return {
        id,
        name: person ? `${person.firstName} ${person.lastName}`.trim() : null,
      };
    }),
    lineItems: job.lineItems ?? [],
    subtotal: job.subtotal,
    gstAmount: job.gstAmount,
    totalIncludingGst: job.totalIncludingGst,
    totalAmount: job.totalAmount,
    currency: BOT_CURRENCY,
    gstLabel: BOT_GST_LABEL,
    createdAt: iso(job.createdAt),
    updatedAt: iso(job.updatedAt),
    source: job.importSource ?? null,
    link: jobLink(appUrl, job.id),
    path: `/dispatch?job=${encodeURIComponent(job.id)}`,
  };
}

export function quoteJobBody(input: {
  customerId: string;
  address: string;
  title?: string;
  description: string;
  notes?: string;
  internalNotes?: string;
  lineItems: BotLineItemInput[];
}): Record<string, unknown> {
  return {
    customerId: input.customerId,
    title: input.title,
    description: input.description,
    address: input.address,
    notes: input.notes,
    internalNotes: input.internalNotes,
    status: "quote",
    priority: "medium",
    importSource: BOT_SOURCE,
    ...pricedJobFields(input.lineItems),
  };
}

export function enquiryJobBody(input: {
  customerId: string;
  address: string;
  title?: string;
  description: string;
  notes?: string;
  internalNotes?: string;
  status: string;
  priority?: string;
  lineItems: BotLineItemInput[];
}): Record<string, unknown> {
  return {
    customerId: input.customerId,
    title: input.title,
    description: input.description,
    address: input.address,
    notes: input.notes,
    internalNotes: input.internalNotes,
    status: input.status,
    priority: input.priority ?? "medium",
    importSource: BOT_SOURCE,
    ...pricedJobFields(input.lineItems),
  };
}

export function scheduleStamp(nzDate: string, startTime = "08:00"): Date {
  return nzTimeToUTC(nzDate, startTime);
}

export function jobOnNzDate(job: BotJobRecord, nzDate: string): boolean {
  return jobRunsOnNZDate({
    scheduledDate: job.scheduledDate,
    scheduledEndDate: job.scheduledEndDate,
    scheduledDates: job.scheduledDates,
  }, nzDate);
}

export function belongsToBusiness(recordBusinessId: string | null | undefined, businessId: string): boolean {
  return recordBusinessId === businessId;
}

export const BOT_CAPABILITIES = [
  "GET /api/bot/status",
  "GET /api/bot/capabilities",
  "GET /api/bot/customers",
  "GET /api/bot/customers/:id",
  "POST /api/bot/customers",
  "GET /api/bot/quotes",
  "GET /api/bot/quotes/:id",
  "POST /api/bot/quotes",
  "PATCH /api/bot/quotes/:id",
  "GET /api/bot/jobs",
  "GET /api/bot/jobs/:id",
  "POST /api/bot/jobs",
  "PATCH /api/bot/jobs/:id",
  "POST /api/bot/jobs/:id/notes",
  "POST /api/bot/jobs/:id/sms",
  "POST /api/bot/jobs/:id/email",
  "GET /api/bot/schedule",
  "GET /api/bot/schedule/week",
  "GET /api/bot/overview",
] as const;
