/**
 * Job ↔ equipment register links, scoped by business_id.
 * Reads fall back to legacy text until a job is saved or backfilled.
 * A missing job_equipment table (migration not applied yet) still displays
 * that text and does not throw on read.
 */
import type { PoolClient } from "pg";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "./db";
import * as schema from "@shared/schema";
import { getJobScheduledNZDates, getNZDateString } from "@shared/dateUtils";
import { withTenant } from "./tenancy/tenantStore";
import {
  cleanEquipmentSelection,
  equipmentWarningMessages,
  findEquipmentClashes,
  jobLabelForEquipment,
  resolveJobEquipment,
  type ClashJob,
  type EquipmentClash,
  type EquipmentRegisterRef,
  type EquipmentSelection,
  type ResolvedEquipmentItem,
  type StoredEquipmentLink,
} from "@shared/jobEquipmentLinks";

export class JobEquipmentError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface JobEquipmentView {
  items: ResolvedEquipmentItem[];
  clashes: EquipmentClash[];
  messages: string[];
  jobDates: string[];
}

interface JobRow {
  id: string;
  businessId: string | null;
  jobNumber: string | null;
  title: string | null;
  status: string | null;
  equipment: string[] | null;
  equipmentChecklist: schema.EquipmentChecklistItem[] | null;
  scheduledDate: Date | null;
  scheduledEndDate: Date | null;
  scheduledDates: string[] | null;
  equipmentLinksBackfilled: boolean;
}

const jobColumns = {
  id: schema.jobs.id,
  businessId: schema.jobs.businessId,
  jobNumber: schema.jobs.jobNumber,
  title: schema.jobs.title,
  status: schema.jobs.status,
  equipment: schema.jobs.equipment,
  equipmentChecklist: schema.jobs.equipmentChecklist,
  scheduledDate: schema.jobs.scheduledDate,
  scheduledEndDate: schema.jobs.scheduledEndDate,
  scheduledDates: schema.jobs.scheduledDates,
  equipmentLinksBackfilled: schema.jobs.equipmentLinksBackfilled,
};

function missingTable(error: unknown): boolean {
  const parts: string[] = [];
  let current: unknown = error;
  for (let i = 0; i < 4 && current; i++) {
    if (current instanceof Error) {
      parts.push(current.message);
      current = (current as { cause?: unknown }).cause;
    } else {
      parts.push(String(current));
      break;
    }
  }
  const text = parts.join(" ");
  return text.includes("job_equipment") && (text.includes("does not exist") || text.includes("42P01"));
}

function toRegister(row: schema.Equipment): EquipmentRegisterRef {
  return {
    id: row.id,
    name: row.name,
    businessId: row.businessId,
    isActive: row.isActive,
    registrationNumber: row.registrationNumber,
    registrationExpiryDate: row.registrationExpiryDate,
    cofExpiryDate: row.cofExpiryDate,
    wofExpiryDate: row.wofExpiryDate,
    nextMaintenanceDate: row.nextMaintenanceDate,
  };
}

export async function listRegisterEquipment(businessId: string): Promise<schema.Equipment[]> {
  return db
    .select()
    .from(schema.equipment)
    .where(eq(schema.equipment.businessId, businessId))
    .orderBy(schema.equipment.name);
}

async function loadRegister(businessId: string): Promise<EquipmentRegisterRef[]> {
  const rows = await listRegisterEquipment(businessId);
  return rows.map(toRegister);
}

async function loadLinks(businessId: string): Promise<Map<string, StoredEquipmentLink[]>> {
  const byJob = new Map<string, StoredEquipmentLink[]>();
  try {
    const rows = await db
      .select()
      .from(schema.jobEquipment)
      .where(eq(schema.jobEquipment.businessId, businessId));
    for (const row of rows) {
      const list = byJob.get(row.jobId) ?? [];
      list.push({ id: row.id, equipmentId: row.equipmentId, otherLabel: row.otherLabel });
      byJob.set(row.jobId, list);
    }
  } catch (error) {
    if (!missingTable(error)) throw error;
  }
  return byJob;
}

function datesOf(job: Pick<JobRow, "scheduledDate" | "scheduledEndDate" | "scheduledDates">): string[] {
  return getJobScheduledNZDates(job);
}

function resolveRow(
  job: JobRow,
  links: readonly StoredEquipmentLink[],
  register: readonly EquipmentRegisterRef[],
  today: string,
): ResolvedEquipmentItem[] {
  return resolveJobEquipment({
    backfilled: job.equipmentLinksBackfilled === true,
    links,
    legacy: { equipment: job.equipment, equipmentChecklist: job.equipmentChecklist },
    register,
    today,
    jobDates: datesOf(job),
  });
}

async function loadOwnedJob(jobId: string, businessId: string): Promise<JobRow | null> {
  const [job] = await db.select(jobColumns).from(schema.jobs).where(eq(schema.jobs.id, jobId));
  if (!job) return null;
  if (job.businessId && job.businessId !== businessId) return null;
  return job;
}

async function clashCandidates(businessId: string): Promise<JobRow[]> {
  const statusSql = sql`${schema.jobs.status} not in ('archived', 'unsuccessful', 'cancelled')`;
  const scheduledSql = sql`(${schema.jobs.scheduledDate} is not null or ${schema.jobs.scheduledDates} is not null)`;
  return db
    .select(jobColumns)
    .from(schema.jobs)
    .where(and(eq(schema.jobs.businessId, businessId), statusSql, scheduledSql));
}

function clashJobsFrom(
  jobs: readonly JobRow[],
  linksByJob: Map<string, StoredEquipmentLink[]>,
  register: readonly EquipmentRegisterRef[],
  today: string,
): ClashJob[] {
  const clashes: ClashJob[] = [];
  for (const job of jobs) {
    const dates = datesOf(job);
    if (dates.length === 0) continue;
    const items = resolveRow(job, linksByJob.get(job.id) ?? [], register, today);
    const linked = items.filter((item) => item.equipmentId);
    if (linked.length === 0) continue;
    clashes.push({
      id: job.id,
      label: jobLabelForEquipment(job),
      status: job.status,
      dates,
      items: linked.map((item) => ({ equipmentId: item.equipmentId, label: item.label })),
    });
  }
  return clashes;
}

function viewFor(
  job: JobRow,
  links: readonly StoredEquipmentLink[],
  register: readonly EquipmentRegisterRef[],
  clashes: readonly EquipmentClash[],
  today: string,
): JobEquipmentView {
  const items = resolveRow(job, links, register, today);
  const jobClashes = [...clashes];
  return {
    items,
    clashes: jobClashes,
    messages: equipmentWarningMessages(items, jobClashes),
    jobDates: datesOf(job),
  };
}

export async function getJobEquipment(jobId: string, businessId: string): Promise<JobEquipmentView> {
  const job = await loadOwnedJob(jobId, businessId);
  if (!job) throw new JobEquipmentError("Job not found", 404);
  const today = getNZDateString(new Date());
  const [register, linksByJob, candidates] = await Promise.all([
    loadRegister(businessId),
    loadLinks(businessId),
    clashCandidates(businessId),
  ]);
  const clashes = findEquipmentClashes(
    clashJobsFrom(candidates, linksByJob, register, today),
  ).get(job.id) ?? [];
  return viewFor(job, linksByJob.get(job.id) ?? [], register, clashes, today);
}

export async function replaceJobEquipment(
  jobId: string,
  businessId: string,
  raw: unknown,
): Promise<JobEquipmentView> {
  const job = await loadOwnedJob(jobId, businessId);
  if (!job) throw new JobEquipmentError("Job not found", 404);
  const selection = cleanEquipmentSelection(raw);
  const register = await loadRegister(businessId);
  const allowed = new Set(register.map((item) => item.id));
  const unknown = selection.equipmentIds.filter((id) => !allowed.has(id));
  if (unknown.length > 0) {
    throw new JobEquipmentError("Choose equipment from this business's register", 400);
  }
  try {
    await db.delete(schema.jobEquipment).where(eq(schema.jobEquipment.jobId, jobId));
    const values = [
      ...selection.equipmentIds.map((equipmentId) =>
        withTenant({
          businessId,
          jobId,
          equipmentId,
          otherLabel: null,
        }),
      ),
      ...selection.otherLabels.map((otherLabel) =>
        withTenant({
          businessId,
          jobId,
          equipmentId: null,
          otherLabel,
        }),
      ),
    ];
    if (values.length > 0) {
      await db.insert(schema.jobEquipment).values(values);
    }
    await db
      .update(schema.jobs)
      .set({ equipmentLinksBackfilled: true, updatedAt: new Date() })
      .where(eq(schema.jobs.id, jobId));
  } catch (error) {
    if (missingTable(error)) {
      throw new JobEquipmentError("Equipment links are not available until the database migration is applied", 503);
    }
    throw error;
  }
  return getJobEquipment(jobId, businessId);
}

export async function previewJobEquipment(
  businessId: string,
  raw: unknown,
  jobDates: string[],
  excludeJobId?: string,
): Promise<JobEquipmentView> {
  const selection: EquipmentSelection = cleanEquipmentSelection(raw);
  const today = getNZDateString(new Date());
  const dates = jobDates.filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date));
  const [register, linksByJob, candidates] = await Promise.all([
    loadRegister(businessId),
    loadLinks(businessId),
    clashCandidates(businessId),
  ]);
  const byId = new Map(register.map((item) => [item.id, item]));
  const draft = resolveJobEquipment({
    backfilled: true,
    links: [
      ...selection.equipmentIds.map((equipmentId) => ({ equipmentId, otherLabel: null })),
      ...selection.otherLabels.map((otherLabel) => ({ equipmentId: null, otherLabel })),
    ],
    legacy: {},
    register,
    today,
    jobDates: dates,
  });
  const draftJob: ClashJob = {
    id: excludeJobId || "draft",
    label: "This job",
    status: "scheduled",
    dates,
    items: draft
      .filter((item) => item.equipmentId && byId.has(item.equipmentId))
      .map((item) => ({ equipmentId: item.equipmentId, label: item.label })),
  };
  const others = clashJobsFrom(
    candidates.filter((job) => job.id !== excludeJobId),
    linksByJob,
    register,
    today,
  );
  const clashes = findEquipmentClashes(draftJob.items.length && dates.length ? [draftJob, ...others] : others)
    .get(draftJob.id) ?? [];
  return {
    items: draft,
    clashes,
    messages: equipmentWarningMessages(draft, clashes),
    jobDates: dates,
  };
}

export interface JobEquipmentBoardRow {
  jobId: string;
  jobLabel: string;
  dates: string[];
  items: ResolvedEquipmentItem[];
  clashes: EquipmentClash[];
  messages: string[];
}

async function board(businessId: string): Promise<JobEquipmentBoardRow[]> {
  const today = getNZDateString(new Date());
  const [register, linksByJob, candidates] = await Promise.all([
    loadRegister(businessId),
    loadLinks(businessId),
    clashCandidates(businessId),
  ]);
  const clashMap = findEquipmentClashes(clashJobsFrom(candidates, linksByJob, register, today));
  return candidates.map((job) => {
    const items = resolveRow(job, linksByJob.get(job.id) ?? [], register, today);
    const clashes = clashMap.get(job.id) ?? [];
    return {
      jobId: job.id,
      jobLabel: jobLabelForEquipment(job),
      dates: datesOf(job),
      items,
      clashes,
      messages: equipmentWarningMessages(items, clashes),
    };
  });
}

export async function jobEquipmentWarnings(businessId: string): Promise<JobEquipmentBoardRow[]> {
  const rows = await board(businessId);
  return rows.filter((row) => row.messages.length > 0);
}

export async function jobEquipmentOnDate(businessId: string, date: string): Promise<JobEquipmentBoardRow[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new JobEquipmentError("Date must be YYYY-MM-DD", 400);
  }
  const rows = await board(businessId);
  return rows.filter((row) => row.dates.includes(date) && row.items.length > 0);
}

export async function equipmentJobCounts(businessId: string): Promise<Record<string, number>> {
  try {
    const rows = await db
      .select({
        equipmentId: schema.jobEquipment.equipmentId,
        jobCount: sql<number>`count(distinct ${schema.jobEquipment.jobId})::int`,
      })
      .from(schema.jobEquipment)
      .where(and(
        eq(schema.jobEquipment.businessId, businessId),
        sql`${schema.jobEquipment.equipmentId} is not null`,
      ))
      .groupBy(schema.jobEquipment.equipmentId);
    const counts: Record<string, number> = {};
    for (const row of rows) {
      if (row.equipmentId) counts[row.equipmentId] = Number(row.jobCount) || 0;
    }
    return counts;
  } catch (error) {
    if (missingTable(error)) return {};
    throw error;
  }
}

export async function labelsForJobs(
  businessId: string,
  jobs: ReadonlyArray<{
    id: string;
    equipment?: string[] | null;
    equipmentChecklist?: schema.EquipmentChecklistItem[] | null;
    equipmentLinksBackfilled?: boolean | null;
    scheduledDate?: Date | string | null;
    scheduledEndDate?: Date | string | null;
    scheduledDates?: string[] | null;
  }>,
): Promise<Map<string, string[]>> {
  const labels = new Map<string, string[]>();
  if (jobs.length === 0) return labels;
  const today = getNZDateString(new Date());
  let register: EquipmentRegisterRef[] = [];
  let linksByJob = new Map<string, StoredEquipmentLink[]>();
  try {
    [register, linksByJob] = await Promise.all([
      loadRegister(businessId),
      loadLinksForJobs(businessId, jobs.map((job) => job.id)),
    ]);
  } catch (error) {
    console.error("Error loading equipment labels:", error);
  }
  for (const job of jobs) {
    const items = resolveJobEquipment({
      backfilled: job.equipmentLinksBackfilled === true,
      links: linksByJob.get(job.id) ?? [],
      legacy: { equipment: job.equipment, equipmentChecklist: job.equipmentChecklist },
      register,
      today,
      jobDates: getJobScheduledNZDates(job),
    });
    labels.set(job.id, items.map((item) => item.label));
  }
  return labels;
}

async function loadLinksForJobs(businessId: string, jobIds: string[]): Promise<Map<string, StoredEquipmentLink[]>> {
  const byJob = new Map<string, StoredEquipmentLink[]>();
  if (jobIds.length === 0) return byJob;
  try {
    const rows = await db
      .select()
      .from(schema.jobEquipment)
      .where(and(
        eq(schema.jobEquipment.businessId, businessId),
        inArray(schema.jobEquipment.jobId, jobIds),
      ));
    for (const row of rows) {
      const list = byJob.get(row.jobId) ?? [];
      list.push({ id: row.id, equipmentId: row.equipmentId, otherLabel: row.otherLabel });
      byJob.set(row.jobId, list);
    }
  } catch (error) {
    if (!missingTable(error)) throw error;
  }
  return byJob;
}

interface BackfillEquipment {
  id: string;
  business_id: string | null;
  name: string;
  is_active: boolean | null;
  registration_number: string | null;
}

/**
 * Copy legacy equipment text onto job_equipment for jobs not yet backfilled.
 * Exact name, exact rego, or a unique whole-phrase match becomes a register
 * link. Anything else is kept as other_label so it still displays. Idempotent.
 */
export async function backfillJobEquipmentLinks(client: PoolClient): Promise<void> {
  const jobs = await client.query<{
    id: string;
    business_id: string;
    equipment: string[] | null;
    equipment_checklist: unknown;
  }>(
    `SELECT id, business_id, equipment, equipment_checklist
       FROM jobs
      WHERE equipment_links_backfilled = false
        AND business_id IS NOT NULL
      LIMIT 2000`,
  );
  if ((jobs.rowCount ?? 0) === 0) return;

  const equipment = await client.query<BackfillEquipment>(
    `SELECT id, business_id, name, is_active, registration_number
       FROM equipment
      WHERE business_id IS NOT NULL`,
  );
  const byBusiness = new Map<string, EquipmentRegisterRef[]>();
  for (const row of equipment.rows) {
    if (!row.business_id) continue;
    const list = byBusiness.get(row.business_id) ?? [];
    list.push({
      id: row.id,
      name: row.name,
      businessId: row.business_id,
      isActive: row.is_active,
      registrationNumber: row.registration_number,
    });
    byBusiness.set(row.business_id, list);
  }

  const today = getNZDateString(new Date());
  let linked = 0;
  for (const job of jobs.rows) {
    const checklist = Array.isArray(job.equipment_checklist) ? job.equipment_checklist : [];
    const items = resolveJobEquipment({
      backfilled: false,
      links: [],
      legacy: {
        equipment: job.equipment,
        equipmentChecklist: checklist as Array<{ equipment?: string }>,
      },
      register: byBusiness.get(job.business_id) ?? [],
      today,
      jobDates: [],
    });
    for (const item of items) {
      if (item.equipmentId) {
        const inserted = await client.query(
          `INSERT INTO job_equipment (business_id, job_id, equipment_id)
           SELECT $1::varchar, $2::varchar, $3::varchar
           WHERE NOT EXISTS (
             SELECT 1 FROM job_equipment
              WHERE job_id = $2::varchar AND equipment_id = $3::varchar
           )`,
          [job.business_id, job.id, item.equipmentId],
        );
        linked += inserted.rowCount ?? 0;
      } else if (item.label.trim()) {
        const inserted = await client.query(
          `INSERT INTO job_equipment (business_id, job_id, other_label)
           SELECT $1::varchar, $2::varchar, $3::text
           WHERE NOT EXISTS (
             SELECT 1 FROM job_equipment
              WHERE job_id = $2::varchar AND lower(other_label) = lower($3::text)
           )`,
          [job.business_id, job.id, item.label.trim()],
        );
        linked += inserted.rowCount ?? 0;
      }
    }
    await client.query(
      `UPDATE jobs SET equipment_links_backfilled = true WHERE id = $1`,
      [job.id],
    );
  }
  console.log(`[schema] job equipment: backfilled ${jobs.rowCount} job(s), ${linked} link row(s)`);
}
