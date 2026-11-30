/**
 * Warrant of Fitness dates and Road User Charges distance warnings.
 *
 * Kilometres left = licence end km − current odometer. Admins are warned at
 * 1,000 km left, 500 km left, and once the licence is used up (0 or over).
 * A new licence end km is a new reminder key, so buying more RUC re-arms them.
 *
 * Days left come from the average daily km across odometer readings in the
 * last 60 days, and only when those readings span at least a week.
 */

export const RUC_THRESHOLDS_KM = [1000, 500, 0] as const;
export type RucThresholdKm = (typeof RUC_THRESHOLDS_KM)[number];

export const RUC_LOOKBACK_DAYS = 60;
export const RUC_MIN_SPAN_DAYS = 7;
export const FLEET_DATE_HORIZON_DAYS = 30;
export const MAX_ODOMETER_KM = 10_000_000;

export type FleetDateKind = "rego" | "cof" | "wof" | "service";
export type FleetAlertKind = FleetDateKind | "ruc";
export type FleetSeverity = "info" | "warning" | "urgent";

export interface OdometerSample {
  km: number;
  readAt: Date | string;
}

export interface FleetEquipmentInput {
  id: string;
  name: string;
  registrationNumber?: string | null;
  isActive?: boolean | null;
  status?: string | null;
  registrationExpiryDate?: Date | string | null;
  cofExpiryDate?: Date | string | null;
  wofExpiryDate?: Date | string | null;
  nextMaintenanceDate?: Date | string | null;
  paysRuc?: boolean | null;
  rucLicenceEndKm?: number | null;
  currentOdometerKm?: number | null;
}

export interface FleetAlert {
  equipmentId: string;
  equipmentName: string;
  registrationNumber: string | null;
  kind: FleetAlertKind;
  severity: FleetSeverity;
  title: string;
  detail: string;
  kmLeft: number | null;
  daysLeft: number | null;
}

const DATE_KINDS: Array<{
  kind: FleetDateKind;
  field: "registrationExpiryDate" | "cofExpiryDate" | "wofExpiryDate" | "nextMaintenanceDate";
  title: string;
}> = [
  { kind: "rego", field: "registrationExpiryDate", title: "Registration" },
  { kind: "cof", field: "cofExpiryDate", title: "Certificate of Fitness" },
  { kind: "wof", field: "wofExpiryDate", title: "Warrant of Fitness" },
  { kind: "service", field: "nextMaintenanceDate", title: "Scheduled service" },
];

export function nzCalendarDate(value: Date | string): string | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Pacific/Auckland",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  if (!year || !month || !day) return null;
  return `${year}-${month}-${day}`;
}

export function calendarDaysUntil(expiryNz: string, todayNz: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryNz) || !/^\d{4}-\d{2}-\d{2}$/.test(todayNz)) return null;
  const expiryMs = Date.parse(`${expiryNz}T00:00:00Z`);
  const todayMs = Date.parse(`${todayNz}T00:00:00Z`);
  if (!Number.isFinite(expiryMs) || !Number.isFinite(todayMs)) return null;
  return Math.round((expiryMs - todayMs) / 86400000);
}

export function addCalendarDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return next.toISOString().slice(0, 10);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatFleetDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const name = MONTHS[month - 1];
  if (!name || !year || !day) return iso;
  return `${day} ${name} ${year}`;
}

export function formatKm(km: number): string {
  const sign = km < 0 ? "-" : "";
  const digits = Math.abs(Math.trunc(km)).toString();
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Whole kilometres, or null when the value is empty or not a usable reading. */
export function parseWholeKm(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    if (!Number.isInteger(value) || value < 0 || value > MAX_ODOMETER_KM) return null;
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const n = Number(value.trim());
    if (n > MAX_ODOMETER_KM) return null;
    return n;
  }
  return null;
}

/** NZD amount stored as a 2-decimal string. Empty is null. Invalid is null. */
export function parseOptionalNzd(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  const raw = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(raw) || raw < 0 || raw > 1_000_000) return null;
  return raw.toFixed(2);
}

export function sumNzd(costs: Array<string | number | null | undefined>): string {
  let cents = 0;
  for (const cost of costs) {
    if (cost === null || cost === undefined || cost === "") continue;
    const n = typeof cost === "number" ? cost : Number(cost);
    if (!Number.isFinite(n)) continue;
    cents += Math.round(n * 100);
  }
  return (cents / 100).toFixed(2);
}

export function kmLeft(
  licenceEndKm: number | null | undefined,
  currentOdometerKm: number | null | undefined,
): number | null {
  if (licenceEndKm == null || currentOdometerKm == null) return null;
  if (!Number.isFinite(licenceEndKm) || !Number.isFinite(currentOdometerKm)) return null;
  return licenceEndKm - currentOdometerKm;
}

/**
 * Thresholds already crossed. 1,000 and 500 fire while kilometres remain
 * (km left is still positive and at or under the threshold). 0 fires once
 * the licence is used up or over.
 */
export function crossedRucThresholds(kilometresLeft: number): RucThresholdKm[] {
  if (!Number.isFinite(kilometresLeft)) return [];
  const hit: RucThresholdKm[] = [];
  for (const threshold of RUC_THRESHOLDS_KM) {
    const crossed = threshold === 0
      ? kilometresLeft <= 0
      : kilometresLeft > 0 && kilometresLeft <= threshold;
    if (crossed) hit.push(threshold);
  }
  return hit;
}

/** Dedupe key for a licence. Changes when the vehicle buys further out. */
export function rucReminderKey(licenceEndKm: number): string {
  return String(licenceEndKm);
}

export function averageDailyKm(
  samples: OdometerSample[],
  now: Date,
  lookbackDays = RUC_LOOKBACK_DAYS,
): number | null {
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) return null;
  const cutoff = nowMs - lookbackDays * 86400000;
  const inWindow = samples
    .map((sample) => ({
      km: sample.km,
      at: sample.readAt instanceof Date ? sample.readAt.getTime() : new Date(sample.readAt).getTime(),
    }))
    .filter((sample) => Number.isFinite(sample.km) && Number.isFinite(sample.at) && sample.at >= cutoff && sample.at <= nowMs)
    .sort((a, b) => a.at - b.at || a.km - b.km);
  if (inWindow.length < 2) return null;
  const first = inWindow[0];
  const last = inWindow[inWindow.length - 1];
  const spanDays = (last.at - first.at) / 86400000;
  if (spanDays < RUC_MIN_SPAN_DAYS) return null;
  const delta = last.km - first.km;
  if (delta <= 0) return null;
  return delta / spanDays;
}

/** Whole days remaining at the recent daily average. Null without a usable average or once the licence is used up. */
export function estimateDaysLeft(kilometresLeft: number, avgDailyKm: number | null): number | null {
  if (avgDailyKm == null || !(avgDailyKm > 0) || !(kilometresLeft > 0)) return null;
  return Math.max(1, Math.round(kilometresLeft / avgDailyKm));
}

export function rucDaysLabel(days: number | null): string | null {
  if (days == null) return null;
  return days === 1 ? "about 1 day left" : `about ${days} days left`;
}

export function rucDetail(kilometresLeft: number, daysLeft: number | null, estimateNz: string | null): string {
  if (kilometresLeft < 0) {
    return `Road User Charges: ${formatKm(Math.abs(kilometresLeft))} km over the licence`;
  }
  if (kilometresLeft === 0) return "Road User Charges: licence used up";
  const left = `${formatKm(kilometresLeft)} km left`;
  const days = rucDaysLabel(daysLeft);
  if (days && estimateNz) {
    return `Road User Charges: ${left}, ${days} (around ${formatFleetDate(estimateNz)})`;
  }
  return `Road User Charges: ${left}`;
}

export function rucWarningCopy(input: {
  vehicleName: string;
  registrationNumber?: string | null;
  kilometresLeft: number;
  licenceEndKm: number;
  daysLeft: number | null;
  estimateNz: string | null;
}): { title: string; message: string; priority: "urgent" | "high" | "medium" } {
  const plate = input.registrationNumber?.trim();
  const name = plate ? `${input.vehicleName} (${plate})` : input.vehicleName;
  const title = input.kilometresLeft <= 0 ? "Road User Charges used up" : "Road User Charges running low";
  const detail = rucDetail(input.kilometresLeft, input.daysLeft, input.estimateNz);
  const message = `${name}: ${detail}. Licence ends at ${formatKm(input.licenceEndKm)} km.`;
  const priority = input.kilometresLeft <= 0 ? "urgent" : input.kilometresLeft <= 500 ? "high" : "medium";
  return { title, message, priority };
}

function dateSeverity(days: number): FleetSeverity {
  if (days <= 0) return "urgent";
  if (days <= 7) return "warning";
  return "info";
}

function rucSeverity(kilometresLeft: number): FleetSeverity {
  if (kilometresLeft <= 0) return "urgent";
  if (kilometresLeft <= 500) return "warning";
  return "info";
}

function dateDetail(title: string, days: number, expiryNz: string): string {
  const when = days < 0
    ? `expired ${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} ago`
    : days === 0
      ? "expires today"
      : `expires in ${days} day${days === 1 ? "" : "s"}`;
  return `${title} ${when} (${formatFleetDate(expiryNz)})`;
}

function severityRank(severity: FleetSeverity): number {
  if (severity === "urgent") return 0;
  if (severity === "warning") return 1;
  return 2;
}

export function buildFleetAlerts(args: {
  equipment: FleetEquipmentInput[];
  readingsByEquipmentId?: Record<string, OdometerSample[]>;
  now: Date;
  todayNz?: string;
  horizonDays?: number;
}): FleetAlert[] {
  const todayNz = args.todayNz ?? nzCalendarDate(args.now) ?? "";
  const horizon = args.horizonDays ?? FLEET_DATE_HORIZON_DAYS;
  const readings = args.readingsByEquipmentId ?? {};
  const alerts: FleetAlert[] = [];

  for (const item of args.equipment) {
    if (item.isActive === false || item.status === "retired") continue;

    for (const kind of DATE_KINDS) {
      const raw = item[kind.field];
      if (!raw) continue;
      const expiryNz = nzCalendarDate(raw);
      if (!expiryNz) continue;
      const days = calendarDaysUntil(expiryNz, todayNz);
      if (days == null || days > horizon) continue;
      alerts.push({
        equipmentId: item.id,
        equipmentName: item.name,
        registrationNumber: item.registrationNumber?.trim() || null,
        kind: kind.kind,
        severity: dateSeverity(days),
        title: kind.title,
        detail: dateDetail(kind.title, days, expiryNz),
        kmLeft: null,
        daysLeft: days,
      });
    }

    if (!item.paysRuc) continue;
    const left = kmLeft(item.rucLicenceEndKm, item.currentOdometerKm);
    if (left == null || left > RUC_THRESHOLDS_KM[0]) continue;
    const avg = averageDailyKm(readings[item.id] ?? [], args.now);
    const days = estimateDaysLeft(left, avg);
    const estimateNz = days != null ? addCalendarDays(todayNz, days) : null;
    alerts.push({
      equipmentId: item.id,
      equipmentName: item.name,
      registrationNumber: item.registrationNumber?.trim() || null,
      kind: "ruc",
      severity: rucSeverity(left),
      title: "Road User Charges",
      detail: rucDetail(left, days, estimateNz),
      kmLeft: left,
      daysLeft: days,
    });
  }

  alerts.sort((a, b) => {
    const rank = severityRank(a.severity) - severityRank(b.severity);
    if (rank !== 0) return rank;
    const aLeft = a.kmLeft ?? a.daysLeft ?? 999999;
    const bLeft = b.kmLeft ?? b.daysLeft ?? 999999;
    return aLeft - bLeft || a.equipmentName.localeCompare(b.equipmentName);
  });
  return alerts;
}

export interface ParsedRucPurchase {
  licenceEndKm: number;
  cost: string | null;
  purchaseDate: Date | null;
  odometerKm: number | null;
}

export function parseRucPurchaseInput(input: {
  licenceEndKm: unknown;
  cost?: unknown;
  purchaseDate?: unknown;
  odometerKm?: unknown;
}): { ok: true; value: ParsedRucPurchase } | { ok: false; message: string } {
  const licenceEndKm = parseWholeKm(input.licenceEndKm);
  if (licenceEndKm == null) {
    return { ok: false, message: "Enter the new licence end kilometres as a whole number." };
  }
  if (input.cost !== undefined && input.cost !== null && input.cost !== "") {
    const cost = parseOptionalNzd(input.cost);
    if (cost == null) return { ok: false, message: "Cost must be a NZD amount, 0 or more." };
  }
  let purchaseDate: Date | null = null;
  if (input.purchaseDate !== undefined && input.purchaseDate !== null && input.purchaseDate !== "") {
    const parsed = input.purchaseDate instanceof Date ? input.purchaseDate : new Date(String(input.purchaseDate));
    if (Number.isNaN(parsed.getTime())) {
      return { ok: false, message: "Purchase date is not a valid date." };
    }
    purchaseDate = parsed;
  }
  let odometerKm: number | null = null;
  if (input.odometerKm !== undefined && input.odometerKm !== null && input.odometerKm !== "") {
    odometerKm = parseWholeKm(input.odometerKm);
    if (odometerKm == null) {
      return { ok: false, message: "Odometer reading must be a whole number of kilometres." };
    }
  }
  return {
    ok: true,
    value: {
      licenceEndKm,
      cost: parseOptionalNzd(input.cost),
      purchaseDate,
      odometerKm,
    },
  };
}
