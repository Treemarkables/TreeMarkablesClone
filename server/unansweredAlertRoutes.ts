import type { Express, Request, Response } from "express";
import { currentBusinessId } from "./tenancy/tenantStore";
import { storage } from "./storage";
import {
  listInboxUnanswered,
  scanBusinessUnanswered,
} from "./unansweredAlertService";

async function requireSignedIn(req: Request, res: Response): Promise<string | null> {
  const employeeId = (req.session as { employeeId?: string } | undefined)?.employeeId;
  if (!employeeId) {
    res.status(401).json({ success: false, message: "Please log in." });
    return null;
  }
  const businessId = currentBusinessId();
  if (!businessId) {
    res.status(403).json({ success: false, message: "No business on this session." });
    return null;
  }
  const employee = await storage.getEmployee(employeeId);
  if (!employee) {
    res.status(401).json({ success: false, message: "Please log in." });
    return null;
  }
  return businessId;
}

export function registerUnansweredAlertRoutes(app: Express): void {
  app.get("/api/unanswered-alerts", async (req: Request, res: Response) => {
    try {
      const businessId = await requireSignedIn(req, res);
      if (!businessId) return;
      const items = await listInboxUnanswered(businessId);
      res.json({ success: true, data: { items, count: items.length } });
    } catch (error) {
      console.error("[unansweredAlerts] list failed:", error);
      res.status(500).json({ success: false, message: "Could not load unanswered items" });
    }
  });

  app.post("/api/unanswered-alerts/preview", async (req: Request, res: Response) => {
    try {
      const businessId = await requireSignedIn(req, res);
      if (!businessId) return;
      const scan = await scanBusinessUnanswered(businessId, { dryRun: true });
      res.json({
        success: true,
        data: {
          items: scan.unanswered,
          count: scan.unanswered.length,
          slaMinutes: scan.slaMinutes,
          alertsEnabled: scan.alertsEnabled,
          withinSendWindow: scan.withinSendWindow,
          dryRun: true,
          sent: false,
        },
      });
    } catch (error) {
      console.error("[unansweredAlerts] preview failed:", error);
      res.status(500).json({ success: false, message: "Could not check unanswered items" });
    }
  });
}
