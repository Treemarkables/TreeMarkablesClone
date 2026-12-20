/**
 * Bot API auth: a dedicated Bearer secret from the server environment, plus a
 * single business id the key is allowed to act on. The caller never chooses a
 * tenant. If the secret is unset, every call is refused.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { bearerToken } from "./opsAccess";
import { TREEMARKABLES_BUSINESS_ID } from "./assistantJobCreate";

export { TREEMARKABLES_BUSINESS_ID };

/** Env var name only. Set the value on the server, not in the repo. */
export const BOT_API_KEY_ENV = "INFLOW_BOT_API_KEY";

/**
 * Optional tenant override. Unset means the Treemarkables business id, so the
 * first deployment works for Jullian without a second secret. Other Inflow
 * tenants set this to their own business id. The request cannot change it.
 */
export const BOT_BUSINESS_ID_ENV = "INFLOW_BOT_BUSINESS_ID";

const BUSINESS_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function secretMatches(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export function botAuth(
  authorizationHeader: string | undefined,
  secret: string | undefined,
): { ok: true } | { ok: false; status: 401 | 503; message: string } {
  if (typeof secret !== "string" || secret.trim() === "") {
    return {
      ok: false,
      status: 503,
      message: `${BOT_API_KEY_ENV} is not set`,
    };
  }
  const token = bearerToken(authorizationHeader);
  if (!token || !secretMatches(token, secret.trim())) {
    return { ok: false, status: 401, message: "Authentication required" };
  }
  return { ok: true };
}

export function configuredBotBusinessId(raw: string | undefined): string {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return TREEMARKABLES_BUSINESS_ID;
  return value;
}

export function botBusinessScope(
  configured: string,
  requested: unknown,
): { ok: true; businessId: string } | { ok: false; status: 400 | 403; message: string } {
  if (!BUSINESS_ID.test(configured)) {
    return { ok: false, status: 400, message: `${BOT_BUSINESS_ID_ENV} is not a business id` };
  }
  if (requested == null || requested === "") {
    return { ok: true, businessId: configured };
  }
  if (typeof requested !== "string") {
    return { ok: false, status: 400, message: "businessId must be a string" };
  }
  if (requested !== configured) {
    return { ok: false, status: 403, message: "This key is not scoped to that business" };
  }
  return { ok: true, businessId: configured };
}

export function requestedBusinessId(input: {
  query?: unknown;
  body?: unknown;
  header?: string;
}): unknown {
  if (typeof input.header === "string" && input.header.trim() !== "") {
    return input.header.trim();
  }
  if (input.query && typeof input.query === "object" && "businessId" in input.query) {
    return (input.query as { businessId?: unknown }).businessId;
  }
  if (input.body && typeof input.body === "object" && !Array.isArray(input.body) && "businessId" in input.body) {
    return (input.body as { businessId?: unknown }).businessId;
  }
  return undefined;
}
