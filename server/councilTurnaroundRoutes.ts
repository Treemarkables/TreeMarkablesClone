/**
 * GET /api/reports/council-turnaround
 *
 * Logged-in admin of one company. Rows are that company's Gisborne District
 * Council jobs only. format=csv downloads the same report.
 */
import type { Express, Request, Response } from "express";
import { councilTurnaroundCsv, parseReportDate } from "@shared/councilTurnaround";
import { storage } from "./storage";
import { loadCouncilTurnaround } from "./councilTurnaroundService";

async function reportBusinessId(req: Request, res: Response): Promise<string | null> {
  const employeeId = req.session.employeeId;
  if (!employeeId) {
    res.status(401).json({ success: false, message: "Not authenticated" });
    return null;
  }
  const employee = await storage.getEmployee(employeeId);
  if (!employee || employee.role !== "admin") {
    res.status(403).json({ success: false, message: "Admin access required" });
    return null;
  }
  if (!employee.businessId) {
    res.status(403).json({ success: false, message: "Your account is not linked to a company." });
    return null;
  }
  if (req.session.businessId && req.session.businessId !== employee.businessId) {
    res.status(403).json({ success: false, message: "Your account is not linked to a company." });
    return null;
  }
  return employee.businessId;
}

function queryDate(value: unknown): string | null | "invalid" {
  if (Array.isArray(value)) return "invalid";
  return parseReportDate(value);
}

export function missingReceivedColumn(error: unknown): boolean {
  const text = error instanceof Error ? error.message : "";
  return /received_at/.test(text) && /does not exist/i.test(text);
}

export function registerCouncilTurnaroundRoutes(app: Express): void {
  app.get("/api/reports/council-turnaround", async (req: Request, res: Response) => {
    const businessId = await reportBusinessId(req, res);
    if (!businessId) return;

    const from = queryDate(req.query.from);
    const to = queryDate(req.query.to);
    if (from === "invalid" || to === "invalid") {
      res.status(400).json({ success: false, message: "from and to must be YYYY-MM-DD" });
      return;
    }
    if (from && to && from > to) {
      res.status(400).json({ success: false, message: "from must be on or before to" });
      return;
    }
    if (req.query.format != null && req.query.format !== "csv") {
      res.status(400).json({ success: false, message: "format must be csv" });
      return;
    }

    try {
      const report = await loadCouncilTurnaround(businessId, { from, to });
      if (req.query.format === "csv") {
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", 'attachment; filename="council-turnaround.csv"');
        res.send(councilTurnaroundCsv(report));
        return;
      }
      res.json({ success: true, data: report });
    } catch (error) {
      if (missingReceivedColumn(error)) {
        res.status(503).json({
          success: false,
          message: "The received time column is not on this database yet.",
        });
        return;
      }
      console.error("[council-turnaround]", error instanceof Error ? error.message : "unknown");
      res.status(500).json({ success: false, message: "Couldn't load the council turnaround report." });
    }
  });
}
