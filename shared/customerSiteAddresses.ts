// A customer has one address column. Other sites already live on past jobs
// (jobs.address) and, sometimes, on a saved contact. This module turns those
// rows into a deduped list the new-job card can offer, without a new table.

export const PLACEHOLDER_ADDRESS_RE = /^\s*address not specified\s*$/i;

export function isMeaningfulAddress(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return !PLACEHOLDER_ADDRESS_RE.test(trimmed);
}

/** Case, punctuation, and whitespace so "12 Main St." matches "12 main st". */
export function addressKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[.,#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Many imported customers have a null address column but a city/region, or the
// street typed into the name ("175 gaddums"). Same rules the job card already
// uses when it copies a customer onto a new job.
export function composeCustomerAddress(
  customer:
    | {
        address?: string | null;
        city?: string | null;
        region?: string | null;
        name?: string | null;
      }
    | null
    | undefined,
): string {
  if (!customer) return "";
  const street = (customer.address || "").trim();
  if (street && isMeaningfulAddress(street)) return street;
  const parts = [customer.city, customer.region]
    .map((p) => (p || "").trim())
    .filter(Boolean);
  if (parts.length) return parts.join(", ");
  const name = (customer.name || "").trim();
  if (/^\d+\s+\S/.test(name)) return name;
  return "";
}

export type SiteAddressSource = "primary" | "job" | "contact";

export interface SiteAddressOption {
  address: string;
  source: SiteAddressSource;
  label: string;
  detail: string | null;
  lastUsedAt: string | null;
}

export interface SiteAddressJobInput {
  address?: string | null;
  jobNumber?: string | null;
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
}

export interface SiteAddressContactInput {
  address?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function laterIso(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

interface Accumulator {
  address: string;
  source: SiteAddressSource;
  lastUsedAt: string | null;
  jobNumber: string | null;
  contactName: string | null;
}

export function collectCustomerSiteAddresses(input: {
  primaryAddress?: string | null;
  jobs?: SiteAddressJobInput[];
  contacts?: SiteAddressContactInput[];
}): SiteAddressOption[] {
  const byKey = new Map<string, Accumulator>();

  const consider = (
    raw: string | null | undefined,
    source: SiteAddressSource,
    lastUsedAt: string | null,
    jobNumber: string | null,
    contactName: string | null,
  ) => {
    if (!isMeaningfulAddress(raw)) return;
    const address = raw!.trim();
    const key = addressKey(address);
    if (!key) return;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { address, source, lastUsedAt, jobNumber, contactName });
      return;
    }
    if (source === "primary") {
      existing.address = address;
      existing.source = "primary";
    }
    const newer = !!lastUsedAt && (!existing.lastUsedAt || lastUsedAt > existing.lastUsedAt);
    if (newer) {
      existing.lastUsedAt = lastUsedAt;
      if (existing.source !== "primary") existing.address = address;
      if (jobNumber) existing.jobNumber = jobNumber;
    } else if (!existing.jobNumber && jobNumber) {
      existing.jobNumber = jobNumber;
    }
    if (contactName && !existing.contactName) existing.contactName = contactName;
  };

  consider(input.primaryAddress, "primary", null, null, null);
  for (const job of input.jobs ?? []) {
    consider(
      job.address,
      "job",
      laterIso(toIso(job.updatedAt), toIso(job.createdAt)),
      job.jobNumber ?? null,
      null,
    );
  }
  for (const contact of input.contacts ?? []) {
    const name = [contact.firstName, contact.lastName].filter(Boolean).join(" ").trim() || null;
    consider(contact.address, "contact", null, null, name);
  }

  const rows = Array.from(byKey.values());
  let newestJobUse: string | null = null;
  for (const row of rows) {
    if (row.source === "primary") continue;
    if (row.lastUsedAt && (!newestJobUse || row.lastUsedAt > newestJobUse)) {
      newestJobUse = row.lastUsedAt;
    }
  }

  const labelled: SiteAddressOption[] = rows.map((row) => {
    if (row.source === "primary") {
      return {
        address: row.address,
        source: row.source,
        label: "Primary",
        detail: row.jobNumber ? `Customer record · also job ${row.jobNumber}` : "Customer record",
        lastUsedAt: row.lastUsedAt,
      };
    }
    if (row.source === "contact") {
      return {
        address: row.address,
        source: row.source,
        label: row.contactName || "Contact",
        detail: "Contact address",
        lastUsedAt: row.lastUsedAt,
      };
    }
    const isNewest = !!row.lastUsedAt && row.lastUsedAt === newestJobUse;
    return {
      address: row.address,
      source: row.source,
      label: isNewest ? "Most recent" : row.jobNumber ? `Job ${row.jobNumber}` : "Previous job",
      detail: row.jobNumber ? `Job ${row.jobNumber}` : null,
      lastUsedAt: row.lastUsedAt,
    };
  });

  labelled.sort((a, b) => {
    if (a.source === "primary" && b.source !== "primary") return -1;
    if (b.source === "primary" && a.source !== "primary") return 1;
    const at = a.lastUsedAt ?? "";
    const bt = b.lastUsedAt ?? "";
    if (at !== bt) return bt.localeCompare(at);
    return a.address.localeCompare(b.address);
  });
  return labelled;
}

/** Primary customer address when there is one, otherwise the most recently used site. */
export function defaultSiteAddress(options: SiteAddressOption[]): string {
  return options[0]?.address ?? "";
}
