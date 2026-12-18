/**
 * Dispatch crew board API.
 *
 * Crew rows are per NZ date. A date with no saved crew_days is shown from the
 * bookings already on that date (job_staff_assignments, then the job's own
 * staff fields). The first edit stores those crews so later moves stick.
 * Assigning a job writes the same fields the rest of the app already reads:
 * jobs.assigned_to, assigned_team, assigned_staff_ids, and one
 * job_staff_assignments row per person. No customer email is sent.
 */
import { randomUUID } from "crypto";
import type { Express, Request, Response } from "express";
import { and, eq, gte, inArray, lt, lte, ne, or, sql } from "drizzle-orm";
import {
  addHours,
  assigneesAt,
  isValidClock,
  jobAssigneeIds,
  joinCrews,
  morningTemplate,
  movePerson,
  nextCrewColor,
  nextCrewName,
  parseClock,
  parseTemplate,
  planJobReassignments,
  removeMerge,
  stateFromTemplate,
  type AllocationState,
  type AllocJob,
  type CrewTemplateCrew,
} from "@shared/crewAllocation";
import { buildCrewBoardDay } from "@shared/crewDayFromAssignments";
import { sanitizeJobEquipment } from "@shared/jobEquipmentCatalogue";
import { getNZDateString, nzTimeToUTC, utcToNZTime } from "@shared/dateUtils";
import { statusAfterBooking } from "@shared/jobStatus";
import * as schema from "@shared/schema";
import { db } from "./db";
import { manHoursService } from "./manHoursService";
import { storage } from "./storage";
import { currentBusinessId, withTenant } from "./tenancy/tenantStore";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface DayJob {
  id: string;
  status: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  estimatedDuration: number | null;
  assignedTo: string[] | null;
  assignedTeam: string[] | null;
  assignedStaffIds: string[] | null;
  scheduledDate: Date | null;
  scheduledEndDate: Date | null;
  scheduledDates: string[] | null;
}

interface DayRow extends DayJob {
  jobNumber: string | null;
  title: string | null;
  description: string | null;
  address: string | null;
  customerName: string | null;
  equipment: string[] | null;
}

interface BoardViewJob {
  id: string;
  jobNumber: string | null;
  title: string;
  summary: string | null;
  customerName: string | null;
  address: string;
  equipment: string[];
  startTime: string | null;
  estimatedHours: number;
  assignedEmployeeIds: string[];
  status: string | null;
}

interface LoadedDay {
  state: AllocationState;
  derived: boolean;
  rows: DayRow[];
  staffByJob: Map<string, string[]>;
  startByJob: Map<string, string | null>;
  viewJobs: BoardViewJob[];
}

interface JobPatch {
  id: string;
  patch: Record<string, unknown>;
}

function businessOf(req: Request): string | null {
  return currentBusinessId() || req.session.businessId || null;
}

function requireOffice(req: Request, res: Response): string | null {
  const businessId = businessOf(req);
  if (!req.session.employeeId || !businessId) {
    res.status(401).json({ success: false, message: "Sign in to use crews." });
    return null;
  }
  return businessId;
}

function readDate(value: unknown): string | null {
  return typeof value === "string" && DATE_RE.test(value) ? value : null;
}

function shiftDate(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function fail(res: Response, error: unknown, status = 500): void {
  console.error("[crew-board]", error);
  const message = error instanceof Error ? error.message : "";
  if (/crew_days|crew_members|crew_merges|crew_default_setups/i.test(message)) {
    res.status(503).json({
      success: false,
      message: "Crews are not ready yet. Restart the app so the update can finish.",
    });
    return;
  }
  res.status(status).json({ success: false, message: "Could not update crews." });
}

async function loadSavedState(businessId: string, nzDate: string): Promise<AllocationState> {
  const crews = await db
    .select()
    .from(schema.crewDays)
    .where(and(eq(schema.crewDays.businessId, businessId), eq(schema.crewDays.nzDate, nzDate)));
  const crewIds = crews.map((crew) => crew.id);
  const members = crewIds.length
    ? await db
        .select()
        .from(schema.crewMembers)
        .where(and(eq(schema.crewMembers.businessId, businessId), inArray(schema.crewMembers.crewDayId, crewIds)))
    : [];
  const merges = await db
    .select()
    .from(schema.crewMerges)
    .where(and(eq(schema.crewMerges.businessId, businessId), eq(schema.crewMerges.nzDate, nzDate)));
  return {
    crews: crews
      .map((crew) => ({
        id: crew.id,
        nzDate: crew.nzDate,
        name: crew.name,
        color: crew.color,
        sortOrder: crew.sortOrder,
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    members: members.map((member) => ({
      id: member.id,
      crewDayId: member.crewDayId,
      employeeId: member.employeeId,
      fromTime: member.fromTime,
      toTime: member.toTime,
    })),
    merges: merges.map((merge) => ({
      id: merge.id,
      nzDate: merge.nzDate,
      fromCrewDayId: merge.fromCrewDayId,
      intoCrewDayId: merge.intoCrewDayId,
      fromTime: merge.fromTime,
    })),
  };
}

async function hasDefault(businessId: string): Promise<boolean> {
  const rows = await db
    .select({ id: schema.crewDefaultSetups.id })
    .from(schema.crewDefaultSetups)
    .where(eq(schema.crewDefaultSetups.businessId, businessId))
    .limit(1);
  return rows.length > 0;
}

const dayRowColumns = {
  id: schema.jobs.id,
  status: schema.jobs.status,
  jobNumber: schema.jobs.jobNumber,
  title: schema.jobs.title,
  description: schema.jobs.description,
  address: schema.jobs.address,
  equipment: schema.jobs.equipment,
  scheduledStartTime: schema.jobs.scheduledStartTime,
  scheduledEndTime: schema.jobs.scheduledEndTime,
  estimatedDuration: schema.jobs.estimatedDuration,
  assignedTo: schema.jobs.assignedTo,
  assignedTeam: schema.jobs.assignedTeam,
  assignedStaffIds: schema.jobs.assignedStaffIds,
  scheduledDate: schema.jobs.scheduledDate,
  scheduledEndDate: schema.jobs.scheduledEndDate,
  scheduledDates: schema.jobs.scheduledDates,
  customerName: schema.customers.name,
};

async function rowsTouchingDate(
  businessId: string,
  nzDate: string,
): Promise<{ rows: DayRow[]; assignments: { jobId: string; employeeId: string; startTime: Date; status: string | null }[] }> {
  const dayBefore = new Date(`${nzDate}T00:00:00Z`);
  dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
  const dayAfter = new Date(`${nzDate}T23:59:59Z`);
  dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
  const windowStart = nzTimeToUTC(nzDate, "00:00");
  const windowEnd = nzTimeToUTC(shiftDate(nzDate, 1), "00:00");

  const scheduled = await db
    .select(dayRowColumns)
    .from(schema.jobs)
    .leftJoin(schema.customers, eq(schema.jobs.customerId, schema.customers.id))
    .where(
      and(
        eq(schema.jobs.businessId, businessId),
        ne(schema.jobs.status, "archived"),
        or(
          and(
            lte(schema.jobs.scheduledDate, dayAfter),
            gte(sql`COALESCE(${schema.jobs.scheduledEndDate}, ${schema.jobs.scheduledDate})`, dayBefore),
          ),
          sql`${schema.jobs.scheduledDates} @> ${JSON.stringify([nzDate])}::jsonb`,
        ),
      ),
    );

  const assignments = await db
    .select({
      jobId: schema.jobStaffAssignments.jobId,
      employeeId: schema.jobStaffAssignments.employeeId,
      startTime: schema.jobStaffAssignments.startTime,
      status: schema.jobStaffAssignments.status,
    })
    .from(schema.jobStaffAssignments)
    .where(
      and(
        eq(schema.jobStaffAssignments.businessId, businessId),
        gte(schema.jobStaffAssignments.startTime, windowStart),
        lt(schema.jobStaffAssignments.startTime, windowEnd),
      ),
    );

  const have = new Set(scheduled.map((row) => row.id));
  const missing = Array.from(new Set(assignments.map((row) => row.jobId))).filter((id) => !have.has(id));
  const extras =
    missing.length === 0
      ? []
      : await db
          .select(dayRowColumns)
          .from(schema.jobs)
          .leftJoin(schema.customers, eq(schema.jobs.customerId, schema.customers.id))
          .where(
            and(
              eq(schema.jobs.businessId, businessId),
              ne(schema.jobs.status, "archived"),
              inArray(schema.jobs.id, missing),
            ),
          );

  return { rows: [...scheduled, ...extras], assignments };
}

function toViewJob(row: DayRow, employeeIds: string[], startTime: string | null): BoardViewJob {
  const title = row.title?.trim() || (row.jobNumber?.trim() ? `Job ${row.jobNumber.trim()}` : "Job");
  const summaryLine = row.description?.trim().split("\n")[0]?.trim() ?? "";
  const hours = Number(row.estimatedDuration);
  return {
    id: row.id,
    jobNumber: row.jobNumber?.trim() || null,
    title,
    summary: summaryLine && summaryLine !== title ? summaryLine.slice(0, 140) : null,
    customerName: row.customerName?.trim() || null,
    address: row.address?.trim() || "No address",
    equipment: sanitizeJobEquipment(row.equipment ?? []),
    startTime,
    estimatedHours: hours > 0 ? hours : 2,
    assignedEmployeeIds: employeeIds,
    status: row.status,
  };
}

async function loadDay(businessId: string, nzDate: string): Promise<LoadedDay> {
  const [saved, fetched] = await Promise.all([
    loadSavedState(businessId, nzDate),
    rowsTouchingDate(businessId, nzDate),
  ]);
  const built = buildCrewBoardDay({
    nzDate,
    saved,
    jobs: fetched.rows.map((row) => ({
      id: row.id,
      startTime: row.scheduledStartTime,
      fallbackEmployeeIds: jobAssigneeIds(row),
      scheduledDate: row.scheduledDate,
      scheduledEndDate: row.scheduledEndDate,
      scheduledDates: row.scheduledDates,
      status: row.status,
    })),
    assignments: fetched.assignments,
  });
  const byId = new Map(fetched.rows.map((row) => [row.id, row]));
  const staffByJob = new Map(built.jobs.map((job) => [job.id, job.employeeIds]));
  const startByJob = new Map(built.jobs.map((job) => [job.id, job.startTime]));
  const rows = built.jobs
    .map((job) => byId.get(job.id))
    .filter((row): row is DayRow => row != null);
  return {
    state: built.state,
    derived: built.derived,
    rows,
    staffByJob,
    startByJob,
    viewJobs: rows.map((row) => toViewJob(row, staffByJob.get(row.id) ?? [], startByJob.get(row.id) ?? null)),
  };
}

/** First edit of an inferred day stores the crews so the ids the board is showing stay valid. */
async function ensureStored(businessId: string, nzDate: string): Promise<AllocationState> {
  const day = await loadDay(businessId, nzDate);
  if (!day.derived || day.state.crews.length === 0) return day.state;
  await db.insert(schema.crewDays).values(
    day.state.crews.map((crew) =>
      withTenant({
        id: crew.id,
        businessId,
        nzDate: crew.nzDate,
        name: crew.name,
        color: crew.color,
        sortOrder: crew.sortOrder,
      }),
    ),
  );
  if (day.state.members.length > 0) {
    await db.insert(schema.crewMembers).values(
      day.state.members.map((member) =>
        withTenant({
          id: member.id,
          businessId,
          crewDayId: member.crewDayId,
          employeeId: member.employeeId,
          fromTime: member.fromTime,
          toTime: member.toTime,
        }),
      ),
    );
  }
  return day.state;
}

async function boardPayload(businessId: string, nzDate: string) {
  const day = await loadDay(businessId, nzDate);
  return {
    date: nzDate,
    ...day.state,
    derived: day.derived,
    jobs: day.viewJobs,
    hasDefault: await hasDefault(businessId),
  };
}

function toAlloc(job: DayJob, employeeIds: string[], startTime: string | null): AllocJob {
  const hours = Number(job.estimatedDuration);
  return {
    id: job.id,
    startTime: startTime || job.scheduledStartTime || "07:30",
    estimatedHours: hours > 0 ? hours : 2,
    assignedEmployeeIds: employeeIds,
  };
}

async function replaceMembersAndMerges(businessId: string, state: AllocationState): Promise<void> {
  const crewIds = state.crews.map((crew) => crew.id);
  const nzDate = state.crews[0]?.nzDate;
  if (crewIds.length > 0) {
    await db
      .delete(schema.crewMembers)
      .where(and(eq(schema.crewMembers.businessId, businessId), inArray(schema.crewMembers.crewDayId, crewIds)));
  }
  if (nzDate) {
    await db
      .delete(schema.crewMerges)
      .where(and(eq(schema.crewMerges.businessId, businessId), eq(schema.crewMerges.nzDate, nzDate)));
  }
  if (state.members.length > 0) {
    await db.insert(schema.crewMembers).values(
      state.members.map((member) =>
        withTenant({
          id: member.id,
          businessId,
          crewDayId: member.crewDayId,
          employeeId: member.employeeId,
          fromTime: member.fromTime,
          toTime: member.toTime,
        }),
      ),
    );
  }
  if (state.merges.length > 0) {
    await db.insert(schema.crewMerges).values(
      state.merges.map((merge) =>
        withTenant({
          id: merge.id,
          businessId,
          nzDate: merge.nzDate,
          fromCrewDayId: merge.fromCrewDayId,
          intoCrewDayId: merge.intoCrewDayId,
          fromTime: merge.fromTime,
        }),
      ),
    );
  }
}

async function replaceDayWithTemplate(
  businessId: string,
  nzDate: string,
  template: CrewTemplateCrew[],
): Promise<void> {
  const existing = await db
    .select({ id: schema.crewDays.id })
    .from(schema.crewDays)
    .where(and(eq(schema.crewDays.businessId, businessId), eq(schema.crewDays.nzDate, nzDate)));
  if (existing.length > 0) {
    await db
      .delete(schema.crewDays)
      .where(and(eq(schema.crewDays.businessId, businessId), eq(schema.crewDays.nzDate, nzDate)));
  }
  const state = stateFromTemplate(nzDate, template, () => randomUUID());
  if (state.crews.length === 0) return;
  await db.insert(schema.crewDays).values(
    state.crews.map((crew) =>
      withTenant({
        id: crew.id,
        businessId,
        nzDate: crew.nzDate,
        name: crew.name,
        color: crew.color,
        sortOrder: crew.sortOrder,
      }),
    ),
  );
  if (state.members.length > 0) {
    await db.insert(schema.crewMembers).values(
      state.members.map((member) =>
        withTenant({
          id: member.id,
          businessId,
          crewDayId: member.crewDayId,
          employeeId: member.employeeId,
          fromTime: member.fromTime,
          toTime: member.toTime,
        }),
      ),
    );
  }
}

async function writeAssignees(
  job: DayJob,
  employeeIds: string[],
  nzDate: string,
  schedule: { startTime: string; durationHours: number } | null,
): Promise<JobPatch> {
  const startTime = schedule?.startTime || job.scheduledStartTime || "07:30";
  const durationHours = schedule
    ? Math.max(1, Math.round(schedule.durationHours))
    : Math.max(1, Math.round(Number(job.estimatedDuration) || 2));
  const endTime = schedule || !job.scheduledEndTime ? addHours(startTime, durationHours) : job.scheduledEndTime;
  const start = nzTimeToUTC(nzDate, startTime);
  const end = nzTimeToUTC(nzDate, endTime);
  const safeEnd = end.getTime() > start.getTime() ? end : new Date(start.getTime() + durationHours * 3_600_000);

  const patch: Partial<schema.InsertJob> = {
    assignedTo: employeeIds,
    assignedTeam: employeeIds,
    assignedStaffIds: employeeIds,
  };
  if (schedule) {
    patch.scheduledEndDate = null;
    patch.scheduledDates = null;
    const next = statusAfterBooking(job.status);
    // Date and number fields on InsertJob infer as arrays (the jobs table is
    // circular). Object.assign still writes the real column values.
    Object.assign(patch, {
      scheduledDate: start,
      scheduledStartTime: startTime,
      scheduledEndTime: utcToNZTime(safeEnd).time,
      estimatedDuration: durationHours,
      ...(next ? { status: next } : {}),
    });
  }

  await storage.updateJob(job.id, patch);
  const existingRows = await storage.getJobStaffAssignmentsByJob(job.id);
  for (const row of existingRows) {
    const onThisDay = !row.startTime || getNZDateString(new Date(row.startTime)) === nzDate;
    // A fresh drop makes this a one-day booking, so older days on the job go too.
    if (schedule || onThisDay) await storage.deleteJobStaffAssignment(row.id);
  }
  for (const employeeId of employeeIds) {
    await storage.createJobStaffAssignment({
      jobId: job.id,
      employeeId,
      startTime: start,
      endTime: safeEnd,
      status: "assigned",
      notes: "",
    });
  }
  try {
    await manHoursService.updateEstimatedManHours(job.id);
  } catch (error) {
    console.error("[crew-board] man-hours", error);
  }

  const clientPatch: Record<string, unknown> = {
    assignedTo: employeeIds,
    assignedTeam: employeeIds,
    assignedStaffIds: employeeIds,
  };
  if (schedule) {
    clientPatch.scheduledDate = start.toISOString();
    clientPatch.scheduledEndDate = null;
    clientPatch.scheduledDates = null;
    clientPatch.scheduledStartTime = startTime;
    clientPatch.scheduledEndTime = utcToNZTime(safeEnd).time;
    clientPatch.estimatedDuration = durationHours;
    if (patch.status) clientPatch.status = patch.status;
  }
  return { id: job.id, patch: clientPatch };
}

async function applyReassignments(
  businessId: string,
  nzDate: string,
  before: AllocationState,
  after: AllocationState,
): Promise<JobPatch[]> {
  const day = await loadDay(businessId, nzDate);
  const updates = planJobReassignments(
    before,
    after,
    day.rows.map((row) => toAlloc(row, day.staffByJob.get(row.id) ?? [], day.startByJob.get(row.id) ?? null)),
  );
  const patches: JobPatch[] = [];
  for (const update of updates) {
    const job = day.rows.find((row) => row.id === update.jobId);
    if (!job) continue;
    patches.push(await writeAssignees(job, update.employeeIds, nzDate, null));
  }
  return patches;
}

export function registerCrewBoardRoutes(app: Express): void {
  app.get("/api/crew-board", async (req: Request, res: Response) => {
    try {
      const businessId = requireOffice(req, res);
      if (!businessId) return;
      const nzDate = readDate(req.query.date) || getNZDateString(new Date());
      res.json({ success: true, data: await boardPayload(businessId, nzDate) });
    } catch (error) {
      fail(res, error);
    }
  });

  app.post("/api/crew-board/crews", async (req: Request, res: Response) => {
    try {
      const businessId = requireOffice(req, res);
      if (!businessId) return;
      const nzDate = readDate(req.body?.date);
      if (!nzDate) {
        res.status(400).json({ success: false, message: "Pick a day first." });
        return;
      }
      const state = await ensureStored(businessId, nzDate);
      if (state.crews.length >= 12) {
        res.status(400).json({ success: false, message: "Twelve crews is the limit for one day." });
        return;
      }
      const name = typeof req.body?.name === "string" && req.body.name.trim()
        ? req.body.name.trim().slice(0, 40)
        : nextCrewName(state.crews);
      await db.insert(schema.crewDays).values(
        withTenant({
          businessId,
          nzDate,
          name,
          color: nextCrewColor(state.crews),
          sortOrder: state.crews.length,
        }),
      );
      res.json({ success: true, data: await boardPayload(businessId, nzDate), jobPatches: [] });
    } catch (error) {
      fail(res, error);
    }
  });

  app.put("/api/crew-board/crews/:id", async (req: Request, res: Response) => {
    try {
      const businessId = requireOffice(req, res);
      if (!businessId) return;
      const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 40) : "";
      if (!name) {
        res.status(400).json({ success: false, message: "A crew needs a name." });
        return;
      }
      const nzDate = readDate(req.body?.date);
      if (nzDate) await ensureStored(businessId, nzDate);
      const [row] = await db
        .update(schema.crewDays)
        .set({ name, updatedAt: new Date() })
        .where(and(eq(schema.crewDays.id, req.params.id), eq(schema.crewDays.businessId, businessId)))
        .returning();
      if (!row) {
        res.status(404).json({ success: false, message: "That crew is not on this day." });
        return;
      }
      res.json({ success: true, data: await boardPayload(businessId, row.nzDate), jobPatches: [] });
    } catch (error) {
      fail(res, error);
    }
  });

  app.delete("/api/crew-board/crews/:id", async (req: Request, res: Response) => {
    try {
      const businessId = requireOffice(req, res);
      if (!businessId) return;
      const nzDate = readDate(req.query.date);
      if (nzDate) await ensureStored(businessId, nzDate);
      const [row] = await db
        .delete(schema.crewDays)
        .where(and(eq(schema.crewDays.id, req.params.id), eq(schema.crewDays.businessId, businessId)))
        .returning();
      if (!row) {
        res.status(404).json({ success: false, message: "That crew is not on this day." });
        return;
      }
      res.json({ success: true, data: await boardPayload(businessId, row.nzDate), jobPatches: [] });
    } catch (error) {
      fail(res, error);
    }
  });

  app.post("/api/crew-board/move-person", async (req: Request, res: Response) => {
    try {
      const businessId = requireOffice(req, res);
      if (!businessId) return;
      const nzDate = readDate(req.body?.date);
      const employeeId = typeof req.body?.employeeId === "string" ? req.body.employeeId : "";
      const toCrewDayId = typeof req.body?.toCrewDayId === "string" ? req.body.toCrewDayId : null;
      const fromTime = typeof req.body?.fromTime === "string" ? req.body.fromTime : null;
      if (!nzDate || !employeeId) {
        res.status(400).json({ success: false, message: "Pick a person and a day." });
        return;
      }
      if (fromTime && !isValidClock(fromTime)) {
        res.status(400).json({ success: false, message: "Pick a time like 1:00pm." });
        return;
      }
      const employee = await storage.getEmployee(employeeId);
      if (!employee || (employee.businessId && employee.businessId !== businessId)) {
        res.status(400).json({ success: false, message: "That person is not on the staff list." });
        return;
      }
      const before = await ensureStored(businessId, nzDate);
      const moved = movePerson(before, {
        employeeId,
        toCrewDayId,
        fromTime,
        idFactory: () => randomUUID(),
      });
      if (!moved.ok) {
        res.status(400).json({ success: false, message: moved.message });
        return;
      }
      await replaceMembersAndMerges(businessId, moved.state);
      const jobPatches = await applyReassignments(businessId, nzDate, before, moved.state);
      res.json({ success: true, data: await boardPayload(businessId, nzDate), jobPatches });
    } catch (error) {
      fail(res, error);
    }
  });

  app.post("/api/crew-board/join", async (req: Request, res: Response) => {
    try {
      const businessId = requireOffice(req, res);
      if (!businessId) return;
      const nzDate = readDate(req.body?.date);
      const fromCrewDayId = typeof req.body?.fromCrewDayId === "string" ? req.body.fromCrewDayId : "";
      const intoCrewDayId = typeof req.body?.intoCrewDayId === "string" ? req.body.intoCrewDayId : "";
      const fromTime = typeof req.body?.fromTime === "string" ? req.body.fromTime : "";
      if (!nzDate) {
        res.status(400).json({ success: false, message: "Pick a day first." });
        return;
      }
      const before = await ensureStored(businessId, nzDate);
      const joined = joinCrews(before, {
        fromCrewDayId,
        intoCrewDayId,
        fromTime,
        idFactory: () => randomUUID(),
      });
      if (!joined.ok) {
        res.status(400).json({ success: false, message: joined.message });
        return;
      }
      await replaceMembersAndMerges(businessId, joined.state);
      const jobPatches = await applyReassignments(businessId, nzDate, before, joined.state);
      res.json({ success: true, data: await boardPayload(businessId, nzDate), jobPatches });
    } catch (error) {
      fail(res, error);
    }
  });

  app.delete("/api/crew-board/merges/:id", async (req: Request, res: Response) => {
    try {
      const businessId = requireOffice(req, res);
      if (!businessId) return;
      const [row] = await db
        .select()
        .from(schema.crewMerges)
        .where(and(eq(schema.crewMerges.id, req.params.id), eq(schema.crewMerges.businessId, businessId)))
        .limit(1);
      if (!row) {
        res.status(404).json({ success: false, message: "That join is already gone." });
        return;
      }
      const before = await ensureStored(businessId, row.nzDate);
      const after = removeMerge(before, row.id);
      await replaceMembersAndMerges(businessId, after);
      const jobPatches = await applyReassignments(businessId, row.nzDate, before, after);
      res.json({ success: true, data: await boardPayload(businessId, row.nzDate), jobPatches });
    } catch (error) {
      fail(res, error);
    }
  });

  app.post("/api/crew-board/copy-yesterday", async (req: Request, res: Response) => {
    try {
      const businessId = requireOffice(req, res);
      if (!businessId) return;
      const nzDate = readDate(req.body?.date);
      if (!nzDate) {
        res.status(400).json({ success: false, message: "Pick a day first." });
        return;
      }
      const yesterday = await loadDay(businessId, shiftDate(nzDate, -1));
      const template = morningTemplate(yesterday.state);
      if (template.length === 0) {
        res.status(409).json({ success: false, message: "Yesterday has no crews to copy." });
        return;
      }
      await replaceDayWithTemplate(businessId, nzDate, template);
      res.json({ success: true, data: await boardPayload(businessId, nzDate), jobPatches: [] });
    } catch (error) {
      fail(res, error);
    }
  });

  app.post("/api/crew-board/save-default", async (req: Request, res: Response) => {
    try {
      const businessId = requireOffice(req, res);
      if (!businessId) return;
      const nzDate = readDate(req.body?.date);
      if (!nzDate) {
        res.status(400).json({ success: false, message: "Pick a day first." });
        return;
      }
      const day = await loadDay(businessId, nzDate);
      const crews = morningTemplate(day.state);
      if (crews.length === 0) {
        res.status(400).json({ success: false, message: "Add a crew before saving a usual setup." });
        return;
      }
      await db
        .insert(schema.crewDefaultSetups)
        .values(withTenant({ businessId, name: "Usual crews", crews }))
        .onConflictDoUpdate({
          target: schema.crewDefaultSetups.businessId,
          set: { crews, name: "Usual crews", updatedAt: new Date() },
        });
      res.json({ success: true, data: await boardPayload(businessId, nzDate), jobPatches: [] });
    } catch (error) {
      fail(res, error);
    }
  });

  app.post("/api/crew-board/apply-default", async (req: Request, res: Response) => {
    try {
      const businessId = requireOffice(req, res);
      if (!businessId) return;
      const nzDate = readDate(req.body?.date);
      if (!nzDate) {
        res.status(400).json({ success: false, message: "Pick a day first." });
        return;
      }
      const [row] = await db
        .select()
        .from(schema.crewDefaultSetups)
        .where(eq(schema.crewDefaultSetups.businessId, businessId))
        .limit(1);
      const template = row ? parseTemplate(row.crews) : null;
      if (!template || template.length === 0) {
        res.status(409).json({ success: false, message: "Save a usual crew setup first." });
        return;
      }
      await replaceDayWithTemplate(businessId, nzDate, template);
      res.json({ success: true, data: await boardPayload(businessId, nzDate), jobPatches: [] });
    } catch (error) {
      fail(res, error);
    }
  });

  app.post("/api/crew-board/assign-job", async (req: Request, res: Response) => {
    try {
      const businessId = requireOffice(req, res);
      if (!businessId) return;
      const nzDate = readDate(req.body?.date);
      const jobId = typeof req.body?.jobId === "string" ? req.body.jobId : "";
      const crewDayId = typeof req.body?.crewDayId === "string" ? req.body.crewDayId : "";
      const startTime = typeof req.body?.startTime === "string" ? req.body.startTime : "";
      if (!nzDate || !jobId || !crewDayId || !isValidClock(startTime)) {
        res.status(400).json({ success: false, message: "Pick a crew and a start time." });
        return;
      }
      const state = await ensureStored(businessId, nzDate);
      if (!state.crews.some((crew) => crew.id === crewDayId)) {
        res.status(404).json({ success: false, message: "That crew is not on this day." });
        return;
      }
      const people = assigneesAt(crewDayId, parseClock(startTime), state).employeeIds;
      if (people.length === 0) {
        res.status(400).json({ success: false, message: "Add someone to this crew before assigning a job." });
        return;
      }
      const job = await storage.getJob(jobId);
      if (!job || (job.businessId && job.businessId !== businessId)) {
        res.status(404).json({ success: false, message: "That job could not be found." });
        return;
      }
      const requested = Number(req.body?.durationHours);
      const existing = Number(job.estimatedDuration);
      const durationHours = requested > 0 ? requested : existing > 0 ? existing : 2;
      const dayJob: DayJob = {
        id: job.id,
        status: job.status,
        scheduledStartTime: job.scheduledStartTime,
        scheduledEndTime: job.scheduledEndTime,
        estimatedDuration: job.estimatedDuration,
        assignedTo: job.assignedTo,
        assignedTeam: job.assignedTeam,
        assignedStaffIds: job.assignedStaffIds,
        scheduledDate: job.scheduledDate,
        scheduledEndDate: job.scheduledEndDate,
        scheduledDates: job.scheduledDates,
      };
      const jobPatch = await writeAssignees(dayJob, people, nzDate, { startTime, durationHours });
      res.json({ success: true, data: await boardPayload(businessId, nzDate), jobPatches: [jobPatch] });
    } catch (error) {
      fail(res, error);
    }
  });
}
