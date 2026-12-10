/**
 * Gisborne District Council work-order turnaround.
 *
 * Received: jobs.received_at when set, otherwise jobs.created_at.
 * Completed: jobs.completed_date (set when the job is marked completed).
 * Invoiced: the earliest non-cancelled invoice, using sent_date when the
 * invoice was sent and created_at otherwise.
 * Paid: the earliest paid_at on a non-cancelled invoice, when one exists.
 *
 * Durations are elapsed time. The date filter uses Pacific/Auckland calendar
 * days of the received instant. A job counts as still open unless its status
 * is completed, invoiced, or unsuccessful.
 */
import { getNZDateString } from "./dateUtils";
import { isGisborneDistrictCouncilJob } from "./councilJobFilter";
import { formatInTimeZone } from "date-fns-tz";

export const COUNCIL_TURNAROUND_TIMEZONE = "Pacific/Auckland";

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

const FINISHED = new Set(["completed", "invoiced", "unsuccessful"]);
const ABSENT_INVOICE = new Set(["cancelled", "void", "voided"]);

export interface CouncilTurnaroundInvoice {
  status: string;
  createdAt?: string | Date | null;
  sentDate?: string | Date | null;
  paidAt?: string | Date | null;
}

export interface CouncilTurnaroundSourceJob {
  id: string;
  businessId: string | null;
  jobNumber: string;
  status: string;
  address?: string | null;
  description?: string | null;
  importSource?: string | null;
  customerName?: string | null;
  billingNameOverride?: string | null;
  emails?: Array<string | null | undefined>;
  receivedAt?: string | Date | null;
  createdAt?: string | Date | null;
  completedDate?: string | Date | null;
  invoices?: CouncilTurnaroundInvoice[];
}

export interface CouncilTurnaroundRow {
  jobId: string;
  jobNumber: string;
  site: string;
  status: string;
  open: boolean;
  receivedAt: string | null;
  completedAt: string | null;
  invoicedAt: string | null;
  paidAt: string | null;
  receivedToCompletedDays: number | null;
  receivedToCompletedHours: number | null;
  completedToInvoicedDays: number | null;
  completedToInvoicedHours: number | null;
  receivedToInvoicedDays: number | null;
  receivedToInvoicedHours: number | null;
}

export interface DurationSummary {
  count: number;
  averageDays: number | null;
  medianDays: number | null;
  averageHours: number | null;
  medianHours: number | null;
}

export interface CouncilTurnaroundReport {
  from: string | null;
  to: string | null;
  timezone: typeof COUNCIL_TURNAROUND_TIMEZONE;
  count: number;
  open: number;
  receivedToCompleted: DurationSummary;
  completedToInvoiced: DurationSummary;
  receivedToInvoiced: DurationSummary;
  jobs: CouncilTurnaroundRow[];
}

export function timeOf(value: string | Date | null | undefined): number | null {
  if (value == null || value === "") return null;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  let total = 0;
  for (const value of values) total += value;
  return total / values.length;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** YYYY-MM-DD, or null when the query param was omitted. "invalid" otherwise. */
export function parseReportDate(value: unknown): string | null | "invalid" {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "invalid";
  const [year, month, day] = value.split("-").map((part) => Number(part));
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year
    || check.getUTCMonth() !== month - 1
    || check.getUTCDate() !== day
  ) {
    return "invalid";
  }
  return value;
}

export function isEmailFiledJob(job: {
  importSource?: string | null;
  externalId?: string | null;
} | null | undefined): boolean {
  if (!job) return false;
  if (job.importSource === "email") return true;
  return typeof job.externalId === "string" && job.externalId.startsWith("gmail:");
}

export function jobReceivedAt(job: {
  receivedAt?: string | Date | null;
  createdAt?: string | Date | null;
}): number | null {
  return timeOf(job.receivedAt) ?? timeOf(job.createdAt);
}

export function councilJobSite(job: {
  importSource?: string | null;
  description?: string | null;
  address?: string | null;
}): string {
  if (job.importSource === "email") {
    const first = (job.description ?? "").split(/\n\s*\n/)[0]?.trim() ?? "";
    if (first) return first;
  }
  return (job.address ?? "").trim();
}

export function isOpenCouncilJob(status: string): boolean {
  return !FINISHED.has(status.trim().toLowerCase());
}

function activeInvoices(invoices: readonly CouncilTurnaroundInvoice[]): CouncilTurnaroundInvoice[] {
  return invoices.filter((invoice) => !ABSENT_INVOICE.has(invoice.status.trim().toLowerCase()));
}

/** Earliest moment the council was invoiced, and the earliest payment. */
export function invoiceTiming(invoices: readonly CouncilTurnaroundInvoice[] | undefined): {
  invoicedAt: number | null;
  paidAt: number | null;
} {
  let invoicedAt: number | null = null;
  let paidAt: number | null = null;
  for (const invoice of activeInvoices(invoices ?? [])) {
    const sent = timeOf(invoice.sentDate);
    const created = timeOf(invoice.createdAt);
    const moment = sent ?? created;
    if (moment != null && (invoicedAt == null || moment < invoicedAt)) invoicedAt = moment;
    const paid = timeOf(invoice.paidAt);
    if (paid != null && (paidAt == null || paid < paidAt)) paidAt = paid;
  }
  return { invoicedAt, paidAt };
}

function iso(ms: number | null): string | null {
  return ms == null ? null : new Date(ms).toISOString();
}

function elapsed(start: number | null, end: number | null): { days: number; hours: number } | null {
  if (start == null || end == null) return null;
  const ms = end - start;
  return { days: round1(ms / MS_PER_DAY), hours: round1(ms / MS_PER_HOUR) };
}

function summarise(samples: readonly number[]): DurationSummary {
  const avg = average(samples);
  const mid = median(samples);
  if (avg == null || mid == null) {
    return { count: 0, averageDays: null, medianDays: null, averageHours: null, medianHours: null };
  }
  return {
    count: samples.length,
    averageDays: round1(avg / MS_PER_DAY),
    medianDays: round1(mid / MS_PER_DAY),
    averageHours: round1(avg / MS_PER_HOUR),
    medianHours: round1(mid / MS_PER_HOUR),
  };
}

function inReceivedRange(receivedMs: number, from: string | null, to: string | null): boolean {
  if (!from && !to) return true;
  const day = getNZDateString(new Date(receivedMs));
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

export function buildCouncilTurnaround(input: {
  businessId: string;
  from: string | null;
  to: string | null;
  jobs: readonly CouncilTurnaroundSourceJob[];
}): CouncilTurnaroundReport {
  const rows: Array<CouncilTurnaroundRow & { receivedMs: number }> = [];
  for (const job of input.jobs) {
    if (job.businessId !== input.businessId) continue;
    if (!isGisborneDistrictCouncilJob({
      customerName: job.customerName,
      billingNameOverride: job.billingNameOverride,
      emails: job.emails,
    })) continue;
    const receivedMs = jobReceivedAt(job);
    if (receivedMs == null) continue;
    if (!inReceivedRange(receivedMs, input.from, input.to)) continue;

    const completedMs = timeOf(job.completedDate);
    const timing = invoiceTiming(job.invoices);
    const receivedToCompleted = elapsed(receivedMs, completedMs);
    const completedToInvoiced = elapsed(completedMs, timing.invoicedAt);
    const receivedToInvoiced = elapsed(receivedMs, timing.invoicedAt);
    rows.push({
      jobId: job.id,
      jobNumber: job.jobNumber,
      site: councilJobSite(job),
      status: job.status,
      open: isOpenCouncilJob(job.status),
      receivedAt: iso(receivedMs),
      completedAt: iso(completedMs),
      invoicedAt: iso(timing.invoicedAt),
      paidAt: iso(timing.paidAt),
      receivedToCompletedDays: receivedToCompleted?.days ?? null,
      receivedToCompletedHours: receivedToCompleted?.hours ?? null,
      completedToInvoicedDays: completedToInvoiced?.days ?? null,
      completedToInvoicedHours: completedToInvoiced?.hours ?? null,
      receivedToInvoicedDays: receivedToInvoiced?.days ?? null,
      receivedToInvoicedHours: receivedToInvoiced?.hours ?? null,
      receivedMs,
    });
  }

  rows.sort((a, b) => b.receivedMs - a.receivedMs || a.jobNumber.localeCompare(b.jobNumber));

  const receivedToCompleted: number[] = [];
  const completedToInvoiced: number[] = [];
  const receivedToInvoiced: number[] = [];
  let open = 0;
  for (const row of rows) {
    if (row.open) open += 1;
    const receivedMs = timeOf(row.receivedAt);
    const completedMs = timeOf(row.completedAt);
    const invoicedMs = timeOf(row.invoicedAt);
    if (receivedMs != null && completedMs != null) receivedToCompleted.push(completedMs - receivedMs);
    if (completedMs != null && invoicedMs != null) completedToInvoiced.push(invoicedMs - completedMs);
    if (receivedMs != null && invoicedMs != null) receivedToInvoiced.push(invoicedMs - receivedMs);
  }

  return {
    from: input.from,
    to: input.to,
    timezone: COUNCIL_TURNAROUND_TIMEZONE,
    count: rows.length,
    open,
    receivedToCompleted: summarise(receivedToCompleted),
    completedToInvoiced: summarise(completedToInvoiced),
    receivedToInvoiced: summarise(receivedToInvoiced),
    jobs: rows.map(({ receivedMs: _receivedMs, ...row }) => row),
  };
}

export function formatNzStamp(isoStamp: string | null): string {
  if (!isoStamp) return "";
  const ms = timeOf(isoStamp);
  if (ms == null) return "";
  return formatInTimeZone(new Date(ms), COUNCIL_TURNAROUND_TIMEZONE, "yyyy-MM-dd HH:mm");
}

export function formatDurationCell(days: number | null, hours: number | null): string {
  if (days == null || hours == null) return "";
  return `${days.toFixed(1)} days (${hours.toFixed(1)} hours)`;
}

function csvCell(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function csvLine(cells: readonly string[]): string {
  return cells.map(csvCell).join(",");
}

export function councilTurnaroundCsv(report: CouncilTurnaroundReport): string {
  const header = [
    "Job number",
    "Site",
    "Status",
    "Open",
    "Received (Pacific/Auckland)",
    "Completed (Pacific/Auckland)",
    "Invoiced (Pacific/Auckland)",
    "Paid (Pacific/Auckland)",
    "Received to completed",
    "Completed to invoiced",
    "Received to invoiced",
  ];
  const lines = [csvLine(header)];
  for (const job of report.jobs) {
    lines.push(csvLine([
      job.jobNumber,
      job.site,
      job.status,
      job.open ? "yes" : "no",
      formatNzStamp(job.receivedAt),
      formatNzStamp(job.completedAt),
      formatNzStamp(job.invoicedAt),
      formatNzStamp(job.paidAt),
      formatDurationCell(job.receivedToCompletedDays, job.receivedToCompletedHours),
      formatDurationCell(job.completedToInvoicedDays, job.completedToInvoicedHours),
      formatDurationCell(job.receivedToInvoicedDays, job.receivedToInvoicedHours),
    ]));
  }
  lines.push("");
  lines.push(csvLine(["Summary", ""]));
  lines.push(csvLine(["Jobs", String(report.count)]));
  lines.push(csvLine(["Still open", String(report.open)]));
  lines.push(csvLine([
    "Received to completed average",
    formatDurationCell(report.receivedToCompleted.averageDays, report.receivedToCompleted.averageHours),
  ]));
  lines.push(csvLine([
    "Received to completed median",
    formatDurationCell(report.receivedToCompleted.medianDays, report.receivedToCompleted.medianHours),
  ]));
  lines.push(csvLine([
    "Completed to invoiced average",
    formatDurationCell(report.completedToInvoiced.averageDays, report.completedToInvoiced.averageHours),
  ]));
  lines.push(csvLine([
    "Completed to invoiced median",
    formatDurationCell(report.completedToInvoiced.medianDays, report.completedToInvoiced.medianHours),
  ]));
  lines.push(csvLine([
    "Received to invoiced average",
    formatDurationCell(report.receivedToInvoiced.averageDays, report.receivedToInvoiced.averageHours),
  ]));
  lines.push(csvLine([
    "Received to invoiced median",
    formatDurationCell(report.receivedToInvoiced.medianDays, report.receivedToInvoiced.medianHours),
  ]));
  return `${lines.join("\r\n")}\r\n`;
}
