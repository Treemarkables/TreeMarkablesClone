/**
 * Session routes for native quote follow-up and invoice reminder automations.
 * Preview is a dry run: it never sends email or SMS.
 */
import type { Express, Request, Response } from "express";
import { storage } from "./storage";
import { currentBusinessId } from "./tenancy/tenantStore";
import {
  getCustomerChaseConfigForSession,
  httpStatus,
  previewCustomerChaseForSession,
  saveCustomerChaseConfigForSession,
  setJobChasePausedForSession,
} from "./customerChaseService";

async function requireAdminBusiness(req: Request, res: Response): Promise<string | null> {
  if (!req.session.employeeId) {
    res.status(401).json({ success: false, message: "Not authenticated" });
    return null;
  }
  const id = currentBusinessId();
  if (!id) {
    res.status(401).json({ success: false, message: "Not authenticated" });
    return null;
  }
  const employee = await storage.getEmployee(req.session.employeeId);
  if (!employee || employee.role !== "admin") {
    res.status(403).json({ success: false, message: "Admin access required" });
    return null;
  }
  return id;
}

export function registerCustomerChaseRoutes(app: Express): void {
  app.get("/api/customer-chase/settings", async (req: Request, res: Response) => {
    try {
      if (!await requireAdminBusiness(req, res)) return;
      const data = await getCustomerChaseConfigForSession();
      res.json({ success: true, data });
    } catch (error) {
      console.error("Error loading customer chase settings:", error);
      res.status(httpStatus(error)).json({ success: false, message: "Couldn't load chase settings." });
    }
  });

  app.put("/api/customer-chase/settings", async (req: Request, res: Response) => {
    try {
      if (!await requireAdminBusiness(req, res)) return;
      const data = await saveCustomerChaseConfigForSession(req.body ?? {});
      res.json({ success: true, data });
    } catch (error) {
      console.error("Error saving customer chase settings:", error);
      res.status(httpStatus(error)).json({ success: false, message: "Couldn't save chase settings." });
    }
  });

  app.get("/api/customer-chase/preview", async (req: Request, res: Response) => {
    try {
      if (!await requireAdminBusiness(req, res)) return;
      const data = await previewCustomerChaseForSession();
      res.json({ success: true, data });
    } catch (error) {
      console.error("Error previewing customer chase:", error);
      res.status(httpStatus(error)).json({ success: false, message: "Couldn't preview due reminders." });
    }
  });

  app.post("/api/customer-chase/jobs/:jobId/pause", async (req: Request, res: Response) => {
    try {
      if (!await requireAdminBusiness(req, res)) return;
      const paused = req.body?.paused !== false;
      const data = await setJobChasePausedForSession(req.params.jobId, paused);
      res.json({ success: true, data });
    } catch (error) {
      console.error("Error pausing job chase:", error);
      res.status(httpStatus(error)).json({ success: false, message: "Couldn't update the job pause." });
    }
  });
}
