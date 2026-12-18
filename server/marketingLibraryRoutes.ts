/**
 * Marketing Library HTTP.
 *
 * GET /api/ops/marketing-library is read-only. Auth is the ops pattern: a
 * logged-in employee, or a Bearer API key that already has a business id.
 * The caller never supplies a business id. `since` is an ISO timestamp;
 * items created or updated at or after that time are returned.
 *
 * Staff edits (caption, status, photo tags, regenerate) require a session.
 * An API key cannot change library items.
 */
import type { Express, Request, Response } from "express";
import type { PhotoRole } from "@shared/marketingCaption";
import { parseSince } from "@shared/marketingLibrary";
import type { OpsAccess } from "./opsAccess";
import {
  isMissingMarketingTable,
  toPublicItem,
  type MarketingRow,
  type PhotoRoleResult,
} from "./marketingLibraryService";

interface StaffResult<T> {
  ok: true;
  row?: T;
  photoRole?: PhotoRoleResult;
}

interface StaffFailure {
  ok: false;
  status: number;
  message: string;
}

export interface MarketingHttpDeps {
  appUrl: string;
  resolveAccess(req: Request): Promise<OpsAccess>;
  list(businessId: string, since: Date | null): Promise<MarketingRow[]>;
  setPhotoRole(input: {
    businessId: string;
    jobId: string;
    photoUrl: string;
    role: PhotoRole;
  }): Promise<StaffResult<MarketingRow> & { photoRole?: PhotoRoleResult } | StaffFailure>;
  editCaption(input: { businessId: string; id: string; caption: string }): Promise<StaffResult<MarketingRow> | StaffFailure>;
  regenerateCaption(input: { businessId: string; id: string }): Promise<StaffResult<MarketingRow> | StaffFailure>;
  setStatus(input: { businessId: string; id: string; status: unknown }): Promise<StaffResult<MarketingRow> | StaffFailure>;
}

function staffBusiness(req: Request): string | null {
  const session = req.session as { employeeId?: string; businessId?: string } | undefined;
  if (!session?.employeeId || !session.businessId) return null;
  return session.businessId;
}

function send(res: Response, status: number, body: Record<string, unknown>): void {
  res.status(status).json(body);
}

function storageFailure(error: unknown): { status: number; message: string } | null {
  if (!isMissingMarketingTable(error)) return null;
  return {
    status: 503,
    message: "Marketing library storage is not ready yet. The new table needs approval before it can be created.",
  };
}

export function registerMarketingLibraryRoutes(app: Express, deps: MarketingHttpDeps): void {
  app.get("/api/ops/marketing-library", async (req: Request, res: Response) => {
    const access = await deps.resolveAccess(req);
    if (!access.ok) {
      send(res, access.status, { success: false, message: access.message });
      return;
    }
    const since = parseSince(req.query.since);
    if (!since.ok) {
      send(res, 400, { success: false, message: since.message });
      return;
    }
    try {
      const rows = await deps.list(access.businessId, since.since);
      send(res, 200, {
        success: true,
        data: { items: rows.map((row) => toPublicItem(row, deps.appUrl)) },
      });
    } catch (error) {
      const missing = storageFailure(error);
      if (missing) {
        send(res, missing.status, { success: false, message: missing.message });
        return;
      }
      console.error("Error listing marketing library:", error instanceof Error ? error.message : error);
      send(res, 500, { success: false, message: "Could not list marketing images" });
    }
  });

  app.post("/api/jobs/:jobId/photo-role", async (req: Request, res: Response) => {
    const businessId = staffBusiness(req);
    if (!businessId) {
      send(res, 401, { success: false, message: "Authentication required" });
      return;
    }
    const role = req.body?.role;
    if (role !== "before" && role !== "after" && role !== "none") {
      send(res, 400, { success: false, message: 'Role must be "before", "after", or "none"' });
      return;
    }
    try {
      const result = await deps.setPhotoRole({
        businessId,
        jobId: req.params.jobId,
        photoUrl: req.body?.photoUrl,
        role,
      });
      if (!result.ok || !result.photoRole) {
        const failure = result as StaffFailure;
        send(res, failure.status ?? 500, { success: false, message: failure.message ?? "Could not update the photo" });
        return;
      }
      send(res, 200, { success: true, ...result.photoRole });
    } catch (error) {
      const missing = storageFailure(error);
      if (missing) {
        send(res, missing.status, { success: false, message: missing.message });
        return;
      }
      console.error("Error setting photo role:", error instanceof Error ? error.message : error);
      send(res, 500, { success: false, message: "Could not update the photo" });
    }
  });

  app.patch("/api/marketing-library/:id", async (req: Request, res: Response) => {
    const businessId = staffBusiness(req);
    if (!businessId) {
      send(res, 401, { success: false, message: "Authentication required" });
      return;
    }
    const id = req.params.id;
    try {
      const hasCaption = Object.prototype.hasOwnProperty.call(req.body ?? {}, "caption");
      const hasStatus = Object.prototype.hasOwnProperty.call(req.body ?? {}, "status");
      if (!hasCaption && !hasStatus) {
        send(res, 400, { success: false, message: "Provide a caption or a status" });
        return;
      }
      if (hasCaption && hasStatus) {
        send(res, 400, { success: false, message: "Update the caption or the status, one at a time" });
        return;
      }
      const result = hasCaption
        ? await deps.editCaption({ businessId, id, caption: req.body.caption })
        : await deps.setStatus({ businessId, id, status: req.body.status });
      if (!result.ok || !result.row) {
        const failure = result as StaffFailure;
        send(res, failure.status ?? 500, { success: false, message: failure.message ?? "Could not update the marketing image" });
        return;
      }
      send(res, 200, { success: true, data: toPublicItem(result.row, deps.appUrl) });
    } catch (error) {
      const missing = storageFailure(error);
      if (missing) {
        send(res, missing.status, { success: false, message: missing.message });
        return;
      }
      console.error("Error updating marketing library item:", error instanceof Error ? error.message : error);
      send(res, 500, { success: false, message: "Could not update the marketing image" });
    }
  });

  app.post("/api/marketing-library/:id/regenerate", async (req: Request, res: Response) => {
    const businessId = staffBusiness(req);
    if (!businessId) {
      send(res, 401, { success: false, message: "Authentication required" });
      return;
    }
    try {
      const result = await deps.regenerateCaption({ businessId, id: req.params.id });
      if (!result.ok || !result.row) {
        const failure = result as StaffFailure;
        send(res, failure.status ?? 500, { success: false, message: failure.message ?? "Could not regenerate the caption" });
        return;
      }
      send(res, 200, { success: true, data: toPublicItem(result.row, deps.appUrl) });
    } catch (error) {
      const missing = storageFailure(error);
      if (missing) {
        send(res, missing.status, { success: false, message: missing.message });
        return;
      }
      console.error("Error regenerating marketing caption:", error instanceof Error ? error.message : error);
      send(res, 500, { success: false, message: "Could not regenerate the caption" });
    }
  });
}
