/**
 * In-memory Idempotency-Key cache for Bot API writes.
 *
 * This protects retries against one running instance. DigitalOcean runs
 * instance_count: 2, so a retry that lands on the other instance can still
 * write twice. A later change can move this store to the database.
 */
import { createHash } from "node:crypto";

export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
export const IDEMPOTENCY_MAX_ENTRIES = 500;
export const IDEMPOTENCY_KEY_MAX = 200;

export interface IdempotencyRecord {
  fingerprint: string;
  status: number;
  body: Record<string, unknown>;
  expiresAt: number;
}

export interface IdempotencyStore {
  get(key: string): IdempotencyRecord | undefined;
  set(key: string, record: IdempotencyRecord): void;
  clear(): void;
}

export function createIdempotencyStore(options?: {
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
}): IdempotencyStore {
  const ttlMs = options?.ttlMs ?? IDEMPOTENCY_TTL_MS;
  const maxEntries = options?.maxEntries ?? IDEMPOTENCY_MAX_ENTRIES;
  const now = options?.now ?? (() => Date.now());
  const records = new Map<string, IdempotencyRecord>();

  function prune(): void {
    const cutoff = now();
    for (const [key, record] of Array.from(records.entries())) {
      if (record.expiresAt <= cutoff) records.delete(key);
    }
    while (records.size > maxEntries) {
      const oldest = records.keys().next().value;
      if (oldest == null) break;
      records.delete(oldest);
    }
  }

  return {
    get(key) {
      prune();
      const record = records.get(key);
      if (!record) return undefined;
      if (record.expiresAt <= now()) {
        records.delete(key);
        return undefined;
      }
      return record;
    },
    set(key, record) {
      records.delete(key);
      records.set(key, { ...record, expiresAt: now() + ttlMs });
      prune();
    },
    clear() {
      records.clear();
    },
  };
}

export const botIdempotencyStore = createIdempotencyStore();

export function idempotencyCacheKey(businessId: string, key: string): string {
  return `${businessId}:${key}`;
}

export function requestFingerprint(method: string, path: string, body: unknown): string {
  return createHash("sha256")
    .update(`${method.toUpperCase()} ${path}\n${stableStringify(body)}`)
    .digest("hex");
}

export function readIdempotencyKey(header: string | undefined): { ok: true; key?: string } | { ok: false; message: string } {
  if (header == null || header.trim() === "") return { ok: true };
  const key = header.trim();
  if (key.length > IDEMPOTENCY_KEY_MAX) {
    return { ok: false, message: "Idempotency-Key is too long" };
  }
  return { ok: true, key };
}

function stableStringify(value: unknown): string {
  if (value == null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(",")}}`;
}
