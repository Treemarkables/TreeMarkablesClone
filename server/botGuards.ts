/**
 * Safety checks for Bot API writes: stale updates, recent duplicates,
 * and high quote amounts that may have been misheard.
 */
import type { BotJobRecord, BotLineItemInput } from "./botApi";

export const BOT_SOURCE = "grok-voice";
export const HIGH_AMOUNT_EX_GST = 10_000;
export const DUPLICATE_WINDOW_MS = 72 * 60 * 60 * 1000;
export const HIGH_AMOUNT_CODE = "HIGH_AMOUNT_CONFIRMATION_REQUIRED";

export function flagTrue(value: unknown): boolean {
  return value === true;
}

export function normalizeAddress(address: string | null | undefined): string {
  return (address ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function lineItemsTotalExGst(items: BotLineItemInput[]): number {
  const cents = items.reduce((sum, item) => sum + Math.round(item.quantity * item.unitPrice * 100), 0);
  return cents / 100;
}

export function storedTotalExGst(job: BotJobRecord): number | null {
  if (job.subtotal != null && job.subtotal !== "") {
    const value = Number(job.subtotal);
    if (Number.isFinite(value)) return value;
  }
  return null;
}

export function isoStamp(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function expectedStateConflict(
  job: BotJobRecord,
  expected: { expectedStatus?: string; expectedUpdatedAt?: string },
): { ok: true } | { ok: false; status: string; updatedAt: string | null } {
  const currentUpdatedAt = isoStamp(job.updatedAt);
  if (expected.expectedStatus != null && expected.expectedStatus !== job.status) {
    return { ok: false, status: job.status, updatedAt: currentUpdatedAt };
  }
  if (expected.expectedUpdatedAt != null) {
    const wanted = isoStamp(expected.expectedUpdatedAt) ?? expected.expectedUpdatedAt;
    if (!currentUpdatedAt || wanted !== currentUpdatedAt) {
      return { ok: false, status: job.status, updatedAt: currentUpdatedAt };
    }
  }
  return { ok: true };
}

export function recentDuplicate(
  jobs: readonly BotJobRecord[],
  input: { customerId: string; address: string; now?: Date },
): BotJobRecord | undefined {
  const addressKey = normalizeAddress(input.address);
  if (!addressKey) return undefined;
  const cutoff = (input.now ?? new Date()).getTime() - DUPLICATE_WINDOW_MS;
  return jobs.find((job) => {
    if (job.customerId !== input.customerId) return false;
    if (job.status === "unsuccessful") return false;
    if (normalizeAddress(job.address) !== addressKey) return false;
    const created = job.createdAt ? new Date(job.createdAt).getTime() : NaN;
    return Number.isFinite(created) && created >= cutoff;
  });
}

export function parseExpectedFields(record: Record<string, unknown>): {
  ok: true;
  expectedStatus?: string;
  expectedUpdatedAt?: string;
} | { ok: false; message: string } {
  let expectedStatus: string | undefined;
  if (record.expectedStatus != null && record.expectedStatus !== "") {
    if (typeof record.expectedStatus !== "string") {
      return { ok: false, message: "expectedStatus must be a string" };
    }
    expectedStatus = record.expectedStatus;
  }
  let expectedUpdatedAt: string | undefined;
  if (record.expectedUpdatedAt != null && record.expectedUpdatedAt !== "") {
    if (typeof record.expectedUpdatedAt !== "string") {
      return { ok: false, message: "expectedUpdatedAt must be a string" };
    }
    expectedUpdatedAt = record.expectedUpdatedAt;
  }
  return { ok: true, expectedStatus, expectedUpdatedAt };
}
