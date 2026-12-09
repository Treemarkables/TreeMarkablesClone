/**
 * Job equipment needed, linked to the Equipment register.
 *
 * A job stores register items (by id) plus free-text gear that is not in the
 * register. Older jobs only have text on jobs.equipment and equipment_checklist.
 * That text still displays. It is linked to a register row only when the match
 * is unique: the same name, the same rego, or one register name that contains
 * the whole phrase.
 */

import { nzCalendarDate } from "./fleetCompliance.ts";

export type ComplianceKind = "rego" | "cof" | "wof" | "service";

export interface EquipmentRegisterRef {
  id: string;
  name: string;
  businessId?: string | null;
  isActive?: boolean | null;
  registrationNumber?: string | null;
  registrationExpiryDate?: Date | string | null;
  cofExpiryDate?: Date | string | null;
  wofExpiryDate?: Date | string | null;
  nextMaintenanceDate?: Date | string | null;
}

export interface StoredEquipmentLink {
  id?: string | null;
  equipmentId: string | null;
  otherLabel: string | null;
}

export interface JobEquipmentSource {
  equipment?: string[] | null;
  equipmentChecklist?: Array<{ equipment?: string | null } | string> | null;
}

export interface ComplianceWarning {
  kind: ComplianceKind;
  title: string;
  dueDate: string;
  overdue: boolean;
  message: string;
}

export interface ResolvedEquipmentItem {
  linkId: string | null;
  equipmentId: string | null;
  label: string;
  kind: "register" | "other";
  persisted: boolean;
  registrationNumber: string | null;
  compliance: ComplianceWarning[];
}

export interface EquipmentClash {
  equipmentId: string;
  equipmentName: string;
  otherJobId: string;
  otherJobLabel: string;
  dates: string[];
}

export interface EquipmentSelection {
  equipmentIds: string[];
  otherLabels: string[];
}

export interface ClashJob {
  id: string;
  label: string;
  status: string | null;
  dates: string[];
  items: Array<{ equipmentId: string | null; label: string }>;
}

const CLASH_EXCLUDED = new Set(["archived", "unsuccessful", "cancelled"]);

const COMPLIANCE_FIELDS: Array<{
  kind: ComplianceKind;
  field: keyof Pick<
    EquipmentRegisterRef,
    "registrationExpiryDate" | "cofExpiryDate" | "wofExpiryDate" | "nextMaintenanceDate"
  >;
  title: string;
}> = [
  { kind: "rego", field: "registrationExpiryDate", title: "Rego" },
  { kind: "cof", field: "cofExpiryDate", title: "CoF" },
  { kind: "wof", field: "wofExpiryDate", title: "WOF" },
  { kind: "service", field: "nextMaintenanceDate", title: "Service" },
];

export function normalizeEquipmentName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function phrasePattern(needle: string): RegExp {
  return new RegExp(`(?:^|\\s)${escapeRegExp(needle)}(?:\\s|$)`);
}

/** Active rows only. Already-linked inactive gear is still shown by id. */
function matchableRegister(register: readonly EquipmentRegisterRef[]): EquipmentRegisterRef[] {
  return register.filter((item) => item.isActive !== false && item.name.trim().length > 0);
}

/**
 * Unique safe match, or null when nothing matches or more than one row could.
 * Exact name wins, then exact rego, then a single register name that contains
 * the whole phrase (at least 4 characters, so "saw" does not grab "chainsaw").
 */
export function matchLabelToRegister(
  label: string,
  register: readonly EquipmentRegisterRef[],
): EquipmentRegisterRef | null {
  const needle = normalizeEquipmentName(label);
  if (!needle) return null;
  const active = matchableRegister(register);

  const exact = active.filter((item) => normalizeEquipmentName(item.name) === needle);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;

  const rego = active.filter((item) => {
    const number = item.registrationNumber?.trim();
    return !!number && normalizeEquipmentName(number) === needle;
  });
  if (rego.length === 1) return rego[0];
  if (rego.length > 1) return null;

  if (needle.length < 4) return null;
  const pattern = phrasePattern(needle);
  const contained = active.filter((item) => pattern.test(normalizeEquipmentName(item.name)));
  if (contained.length === 1) return contained[0];
  return null;
}

export function legacyEquipmentLabels(source: JobEquipmentSource): string[] {
  const raw: string[] = [];
  if (Array.isArray(source.equipmentChecklist)) {
    for (const item of source.equipmentChecklist) {
      if (typeof item === "string") raw.push(item);
      else if (item && typeof item.equipment === "string") raw.push(item.equipment);
    }
  }
  if (Array.isArray(source.equipment)) {
    for (const label of source.equipment) {
      if (typeof label === "string") raw.push(label);
    }
  }
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const label of raw) {
    const trimmed = label.trim();
    if (!trimmed) continue;
    const key = normalizeEquipmentName(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    labels.push(trimmed);
  }
  return labels;
}

export function complianceYmd(value: Date | string | null | undefined): string | null {
  if (value == null || value === "") return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  return nzCalendarDate(value);
}

export function complianceWarnings(
  item: EquipmentRegisterRef,
  today: string,
  jobDates: readonly string[],
): ComplianceWarning[] {
  const dates = [...jobDates].filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  const lastJobDate = dates.length > 0 ? dates[dates.length - 1] : null;
  const warnings: ComplianceWarning[] = [];
  for (const field of COMPLIANCE_FIELDS) {
    const dueDate = complianceYmd(item[field.field]);
    if (!dueDate) continue;
    const overdue = dueDate < today;
    const beforeJob = lastJobDate != null && dueDate < lastJobDate;
    if (!overdue && !beforeJob) continue;
    const name = item.name.trim() || "Equipment";
    const message = overdue
      ? `${name}: ${field.title} overdue (expired ${dueDate}).`
      : `${name}: ${field.title} expires ${dueDate}, before this job (${lastJobDate}).`;
    warnings.push({
      kind: field.kind,
      title: field.title,
      dueDate,
      overdue,
      message,
    });
  }
  return warnings;
}

function registerItem(
  item: EquipmentRegisterRef,
  persisted: boolean,
  linkId: string | null,
  today: string,
  jobDates: readonly string[],
): ResolvedEquipmentItem {
  return {
    linkId,
    equipmentId: item.id,
    label: item.name.trim() || "Equipment",
    kind: "register",
    persisted,
    registrationNumber: item.registrationNumber?.trim() || null,
    compliance: complianceWarnings(item, today, jobDates),
  };
}

function otherItem(label: string, persisted: boolean, linkId: string | null): ResolvedEquipmentItem {
  return {
    linkId,
    equipmentId: null,
    label: label.trim(),
    kind: "other",
    persisted,
    registrationNumber: null,
    compliance: [],
  };
}

/**
 * Once a job has been saved or backfilled, its links are the full set — an
 * empty set means the job needs no equipment, and old text is not put back.
 * Until then, text is shown as-is and matched to the register only where
 * that match is unique.
 */
export function resolveJobEquipment(args: {
  backfilled: boolean;
  links: readonly StoredEquipmentLink[];
  legacy: JobEquipmentSource;
  register: readonly EquipmentRegisterRef[];
  today: string;
  jobDates: readonly string[];
}): ResolvedEquipmentItem[] {
  const byId = new Map(args.register.map((item) => [item.id, item]));
  if (args.backfilled) {
    const items: ResolvedEquipmentItem[] = [];
    const seenIds = new Set<string>();
    const seenOther = new Set<string>();
    for (const link of args.links) {
      if (link.equipmentId) {
        if (seenIds.has(link.equipmentId)) continue;
        seenIds.add(link.equipmentId);
        const equipment = byId.get(link.equipmentId);
        items.push(
          equipment
            ? registerItem(equipment, true, link.id ?? null, args.today, args.jobDates)
            : {
                linkId: link.id ?? null,
                equipmentId: link.equipmentId,
                label: "Equipment",
                kind: "register",
                persisted: true,
                registrationNumber: null,
                compliance: [],
              },
        );
        continue;
      }
      const label = link.otherLabel?.trim();
      if (!label) continue;
      const key = normalizeEquipmentName(label);
      if (seenOther.has(key)) continue;
      seenOther.add(key);
      items.push(otherItem(label, true, link.id ?? null));
    }
    return sortItems(items);
  }

  const items: ResolvedEquipmentItem[] = [];
  const seenIds = new Set<string>();
  const seenOther = new Set<string>();
  for (const label of legacyEquipmentLabels(args.legacy)) {
    const match = matchLabelToRegister(label, args.register);
    if (match) {
      if (seenIds.has(match.id)) continue;
      seenIds.add(match.id);
      items.push(registerItem(match, false, null, args.today, args.jobDates));
      continue;
    }
    const key = normalizeEquipmentName(label);
    if (seenOther.has(key)) continue;
    seenOther.add(key);
    items.push(otherItem(label, false, null));
  }
  return sortItems(items);
}

function sortItems(items: ResolvedEquipmentItem[]): ResolvedEquipmentItem[] {
  return [...items].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "register" ? -1 : 1;
    return a.label.localeCompare(b.label, "en");
  });
}

export function selectionFromItems(items: readonly ResolvedEquipmentItem[]): EquipmentSelection {
  const equipmentIds: string[] = [];
  const otherLabels: string[] = [];
  const seenIds = new Set<string>();
  const seenOther = new Set<string>();
  for (const item of items) {
    if (item.equipmentId) {
      if (seenIds.has(item.equipmentId)) continue;
      seenIds.add(item.equipmentId);
      equipmentIds.push(item.equipmentId);
    } else if (item.label.trim()) {
      const key = normalizeEquipmentName(item.label);
      if (seenOther.has(key)) continue;
      seenOther.add(key);
      otherLabels.push(item.label.trim());
    }
  }
  return { equipmentIds, otherLabels };
}

export function cleanEquipmentSelection(input: unknown): EquipmentSelection {
  const body = input && typeof input === "object" ? (input as { equipmentIds?: unknown; otherLabels?: unknown }) : {};
  const equipmentIds: string[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(body.equipmentIds)) {
    for (const id of body.equipmentIds) {
      if (typeof id !== "string") continue;
      const trimmed = id.trim();
      if (!trimmed || seenIds.has(trimmed) || equipmentIds.length >= 100) continue;
      seenIds.add(trimmed);
      equipmentIds.push(trimmed);
    }
  }
  const otherLabels: string[] = [];
  const seenOther = new Set<string>();
  if (Array.isArray(body.otherLabels)) {
    for (const label of body.otherLabels) {
      if (typeof label !== "string") continue;
      const trimmed = label.trim().slice(0, 120);
      if (!trimmed || otherLabels.length >= 50) continue;
      const key = normalizeEquipmentName(trimmed);
      if (seenOther.has(key)) continue;
      seenOther.add(key);
      otherLabels.push(trimmed);
    }
  }
  return { equipmentIds, otherLabels };
}

const CLASH_EXCLUDED_STATUSES = CLASH_EXCLUDED;

export function findEquipmentClashes(jobs: readonly ClashJob[]): Map<string, EquipmentClash[]> {
  const byJob = new Map<string, EquipmentClash[]>();
  const add = (jobId: string, clash: EquipmentClash) => {
    const list = byJob.get(jobId) ?? [];
    list.push(clash);
    byJob.set(jobId, list);
  };

  const active = jobs.filter((job) => !CLASH_EXCLUDED_STATUSES.has(job.status ?? ""));
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const left = active[i];
      const right = active[j];
      const sharedDates = left.dates.filter((date) => right.dates.includes(date));
      if (sharedDates.length === 0) continue;
      const rightById = new Map(
        right.items.filter((item) => item.equipmentId).map((item) => [item.equipmentId as string, item.label]),
      );
      for (const item of left.items) {
        if (!item.equipmentId || !rightById.has(item.equipmentId)) continue;
        const dates = [...sharedDates].sort();
        const name = item.label.trim() || rightById.get(item.equipmentId) || "Equipment";
        add(left.id, {
          equipmentId: item.equipmentId,
          equipmentName: name,
          otherJobId: right.id,
          otherJobLabel: right.label,
          dates,
        });
        add(right.id, {
          equipmentId: item.equipmentId,
          equipmentName: rightById.get(item.equipmentId) || name,
          otherJobId: left.id,
          otherJobLabel: left.label,
          dates,
        });
      }
    }
  }
  return byJob;
}

export function clashMessage(clash: EquipmentClash): string {
  return `${clash.equipmentName} is also booked on ${clash.otherJobLabel} (${clash.dates.join(", ")}).`;
}

export function equipmentWarningMessages(
  items: readonly Pick<ResolvedEquipmentItem, "compliance">[],
  clashes: readonly EquipmentClash[],
): string[] {
  const messages: string[] = [];
  const seen = new Set<string>();
  const push = (message: string) => {
    if (seen.has(message)) return;
    seen.add(message);
    messages.push(message);
  };
  for (const item of items) {
    for (const warning of item.compliance) push(warning.message);
  }
  for (const clash of clashes) push(clashMessage(clash));
  return messages;
}

export function jobLabelForEquipment(job: { jobNumber?: string | null; title?: string | null }): string {
  const number = job.jobNumber?.trim();
  const title = job.title?.trim();
  if (number && title) return `#${number} ${title}`;
  if (number) return `#${number}`;
  return title || "Another job";
}
