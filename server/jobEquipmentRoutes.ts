/**
 * Equipment needed on a job: register items plus free-text other gear.
 * Every read and write is scoped to the signed-in business.
 */
import type { Express, Request, Response } from "express";
import { currentBusinessId } from "./tenancy/tenantStore";
import {
  JobEquipmentError,
  getJobEquipment,
  jobEquipmentOnDate,
  jobEquipmentWarnings,
  listRegisterEquipment,
  previewJobEquipment,
  replaceJobEquipment,
} from "./jobEquipmentService";

function businessId(req: Request, res: Response): string | null {
  if (!req.session.employeeId) {
    res.status(401).json({ success: false, message: "Not authenticated" });
    return null;
  }
  const id = currentBusinessId() || req.session.businessId;
  if (!id) {
    res.status(401).json({ success: false, message: "Not authenticated" });
    return null;
  }
  return id;
}

function sendError(res: Response, error: unknown, fallback: string) {
  const status = error instanceof JobEquipmentError ? error.status : 500;
  if (status >= 500) console.error(fallback, error);
  const message = error instanceof JobEquipmentError ? error.message : fallback;
  res.status(status).json({ success: false, message });
}

export function registerJobEquipmentRoutes(app: Express): void {
  app.get("/api/job-equipment/register", async (req: Request, res: Response) => {
    try {
      const id = businessId(req, res);
      if (!id) return;
      const equipment = await listRegisterEquipment(id);
      res.json({ success: true, data: equipment });
    } catch (error) {
      sendError(res, error, "Couldn't load the equipment register");
    }
  });

  app.get("/api/job-equipment/warnings", async (req: Request, res: Response) => {
    try {
      const id = businessId(req, res);
      if (!id) return;
      const jobs = await jobEquipmentWarnings(id);
      res.json({
        success: true,
        data: {
          jobs: jobs.map((job) => ({
            jobId: job.jobId,
            messages: job.messages,
          })),
        },
      });
    } catch (error) {
      sendError(res, error, "Couldn't load equipment warnings");
    }
  });

  app.get("/api/job-equipment/on-date", async (req: Request, res: Response) => {
    try {
      const id = businessId(req, res);
      if (!id) return;
      const date = typeof req.query.date === "string" ? req.query.date : "";
      const rows = await jobEquipmentOnDate(id, date);
      res.json({ success: true, data: { date, rows } });
    } catch (error) {
      sendError(res, error, "Couldn't load equipment for that day");
    }
  });

  app.post("/api/job-equipment/preview", async (req: Request, res: Response) => {
    try {
      const id = businessId(req, res);
      if (!id) return;
      const body = req.body ?? {};
      const jobDates = Array.isArray(body.jobDates)
        ? body.jobDates.filter((date: unknown): date is string => typeof date === "string")
        : [];
      const excludeJobId = typeof body.excludeJobId === "string" ? body.excludeJobId : undefined;
      const view = await previewJobEquipment(id, body, jobDates, excludeJobId);
      res.json({ success: true, data: view });
    } catch (error) {
      sendError(res, error, "Couldn't check that equipment");
    }
  });

  app.get("/api/jobs/:id/equipment", async (req: Request, res: Response) => {
    try {
      const id = businessId(req, res);
      if (!id) return;
      const view = await getJobEquipment(req.params.id, id);
      res.json({ success: true, data: view });
    } catch (error) {
      sendError(res, error, "Couldn't load equipment for this job");
    }
  });

  app.put("/api/jobs/:id/equipment", async (req: Request, res: Response) => {
    try {
      const id = businessId(req, res);
      if (!id) return;
      const view = await replaceJobEquipment(req.params.id, id, req.body ?? {});
      res.json({ success: true, data: view });
    } catch (error) {
      sendError(res, error, "Couldn't save equipment for this job");
    }
  });
}
