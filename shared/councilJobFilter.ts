// Dispatch "Gisborne District Council" filter.
//
// Match the customer or company name first (case-insensitive, exact). Older
// jobs are sometimes filed under a staff contact whose only council signal is
// an @gdc.govt.nz address. Kiwa Pools and Recovery Emergency Management use
// those council addresses and are not council jobs.

export const GISBORNE_DISTRICT_COUNCIL_NAME = "Gisborne District Council";

const COUNCIL_NAME = "gisborne district council";
const GDC_EMAIL_RE = /@gdc\.govt\.nz$/i;

export type CouncilJobMatchInput = {
  customerName?: string | null;
  billingNameOverride?: string | null;
  emails?: Array<string | null | undefined>;
};

function normaliseName(value: string | null | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

function isCouncilName(value: string | null | undefined): boolean {
  return normaliseName(value) === COUNCIL_NAME;
}

/** Departments that invoice and dispatch under their own name, not the council's. */
export function isExcludedCouncilDepartment(value: string | null | undefined): boolean {
  const name = normaliseName(value);
  if (!name) return false;
  if (name.includes("kiwa") && name.includes("pool")) return true;
  return (
    name.includes("recovery") &&
    name.includes("emergency") &&
    name.includes("management")
  );
}

function isGdcEmail(value: string | null | undefined): boolean {
  return GDC_EMAIL_RE.test((value ?? "").trim());
}

export function isGisborneDistrictCouncilJob(input: CouncilJobMatchInput): boolean {
  // Named exclusions win even when a billing override or email looks like the council.
  if (isExcludedCouncilDepartment(input.customerName)) return false;
  if (isCouncilName(input.customerName) || isCouncilName(input.billingNameOverride)) {
    return true;
  }
  return (input.emails ?? []).some((email) => isGdcEmail(email));
}
