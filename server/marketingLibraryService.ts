/**
 * Builds and updates Marketing Library items. Storage and image IO are injected
 * so the privacy rules and the pair idempotency can be tested without a database.
 */
import type { MarketingBrand } from "./marketingComposite";
import { composeMarketingLayouts } from "./marketingComposite";
import {
  acceptEditedCaption,
  applyPhotoRole,
  isJobPhotoUrl,
  resolveCaption,
  type CaptionJob,
  type PhotoRole,
  type PrivacyBlocklist,
} from "@shared/marketingCaption";
import {
  absolutePhotoUrl,
  parseMarketingStatus,
  type MarketingCaptionSource,
  type MarketingLibraryListItem,
  type MarketingLibraryStatus,
} from "@shared/marketingLibrary";

export interface MarketingRow {
  id: string;
  businessId: string;
  jobId: string;
  jobNumber: string;
  workType: string;
  suburb: string;
  caption: string;
  captionSource: MarketingCaptionSource;
  status: MarketingLibraryStatus;
  sideBySideUrl: string;
  stackedUrl: string;
  beforeOriginalUrl: string;
  afterOriginalUrl: string;
  beforeSourceUrl: string;
  afterSourceUrl: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface MarketingJob extends CaptionJob {
  id: string;
  businessId: string;
  jobNumber: string;
  address?: string | null;
  beforePhotos: string[];
  afterPhotos: string[];
}

export interface MarketingDeps {
  list(businessId: string, since: Date | null): Promise<MarketingRow[]>;
  findPair(businessId: string, beforeSourceUrl: string, afterSourceUrl: string): Promise<MarketingRow | null>;
  insert(row: Omit<MarketingRow, "createdAt" | "updatedAt">): Promise<MarketingRow>;
  update(
    businessId: string,
    id: string,
    patch: Partial<Pick<MarketingRow, "caption" | "captionSource" | "status" | "sideBySideUrl" | "stackedUrl" | "workType" | "suburb">>,
  ): Promise<MarketingRow | null>;
  get(businessId: string, id: string): Promise<MarketingRow | null>;
  loadBytes(url: string): Promise<Buffer | null>;
  uploadJpeg(buffer: Buffer, filename: string): Promise<string>;
  compose?: typeof composeMarketingLayouts;
  completeCaption?: (prompt: string) => Promise<string>;
  newId(): string;
}

export interface PhotoRoleResult {
  beforePhotos: string[];
  afterPhotos: string[];
  marketing: {
    status: "created" | "exists" | "waiting" | "failed";
    id?: string;
    message?: string;
  };
}

export function toPublicItem(row: MarketingRow, appUrl: string): MarketingLibraryListItem {
  const url = (photoPath: string) => absolutePhotoUrl(appUrl, photoPath);
  return {
    id: row.id,
    jobId: row.jobId,
    jobNumber: row.jobNumber,
    workType: row.workType,
    suburb: row.suburb,
    caption: row.caption,
    captionSource: row.captionSource,
    status: row.status,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
    images: {
      sideBySide: url(row.sideBySideUrl),
      stacked: url(row.stackedUrl),
      beforeOriginal: url(row.beforeOriginalUrl),
      afterOriginal: url(row.afterOriginalUrl),
    },
  };
}

function pgCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  if ("code" in error && typeof error.code === "string") return error.code;
  if ("cause" in error) return pgCode(error.cause);
  return undefined;
}

export function isMissingMarketingTable(error: unknown): boolean {
  return pgCode(error) === "42P01";
}

async function insertOrExisting(
  deps: MarketingDeps,
  row: Omit<MarketingRow, "createdAt" | "updatedAt">,
): Promise<{ row: MarketingRow; created: boolean }> {
  try {
    return { row: await deps.insert(row), created: true };
  } catch (error) {
    if (pgCode(error) !== "23505") throw error;
    const existing = await deps.findPair(row.businessId, row.beforeSourceUrl, row.afterSourceUrl);
    if (!existing) throw error;
    return { row: existing, created: false };
  }
}

export async function createMarketingItem(
  deps: MarketingDeps,
  input: {
    job: MarketingJob;
    block: PrivacyBlocklist;
    before: { buffer: Buffer; sourceUrl: string };
    after: { buffer: Buffer; sourceUrl: string };
    brand: MarketingBrand;
  },
): Promise<{ created: boolean; item: MarketingLibraryListItem; row: MarketingRow }> {
  const existing = await deps.findPair(input.job.businessId, input.before.sourceUrl, input.after.sourceUrl);
  if (existing) {
    return { created: false, item: toPublicItem(existing, ""), row: existing };
  }
  const resolved = await resolveCaption({
    job: input.job,
    address: input.job.address,
    block: input.block,
    complete: deps.completeCaption,
  });
  const compose = deps.compose ?? composeMarketingLayouts;
  const composed = await compose(input.before.buffer, input.after.buffer, {
    caption: resolved.caption,
    brand: input.brand,
  });
  const [beforeOriginalUrl, afterOriginalUrl, sideBySideUrl, stackedUrl] = await Promise.all([
    deps.uploadJpeg(input.before.buffer, "marketing-before.jpg"),
    deps.uploadJpeg(input.after.buffer, "marketing-after.jpg"),
    deps.uploadJpeg(composed.sideBySide, "marketing-side.jpg"),
    deps.uploadJpeg(composed.stacked, "marketing-stacked.jpg"),
  ]);
  const now = new Date();
  const inserted = await insertOrExisting(deps, {
    id: deps.newId(),
    businessId: input.job.businessId,
    jobId: input.job.id,
    jobNumber: input.job.jobNumber,
    workType: resolved.workType,
    suburb: resolved.suburb,
    caption: resolved.caption,
    captionSource: resolved.source,
    status: "new",
    sideBySideUrl,
    stackedUrl,
    beforeOriginalUrl,
    afterOriginalUrl,
    beforeSourceUrl: input.before.sourceUrl,
    afterSourceUrl: input.after.sourceUrl,
  });
  if (!inserted.row.createdAt) inserted.row.createdAt = now;
  if (!inserted.row.updatedAt) inserted.row.updatedAt = now;
  return { created: inserted.created, item: toPublicItem(inserted.row, ""), row: inserted.row };
}

export async function ensureLatestPair(
  deps: MarketingDeps,
  input: {
    job: MarketingJob;
    block: PrivacyBlocklist;
    brand: MarketingBrand;
  },
): Promise<PhotoRoleResult["marketing"] & { row?: MarketingRow }> {
  const beforeUrl = input.job.beforePhotos[input.job.beforePhotos.length - 1];
  const afterUrl = input.job.afterPhotos[input.job.afterPhotos.length - 1];
  if (!beforeUrl || !afterUrl) return { status: "waiting" };
  const existing = await deps.findPair(input.job.businessId, beforeUrl, afterUrl);
  if (existing) return { status: "exists", id: existing.id, row: existing };
  const [beforeBuffer, afterBuffer] = await Promise.all([
    deps.loadBytes(beforeUrl),
    deps.loadBytes(afterUrl),
  ]);
  if (!beforeBuffer || !afterBuffer) {
    return { status: "failed", message: "Could not read the before or after photo" };
  }
  try {
    const created = await createMarketingItem(deps, {
      job: input.job,
      block: input.block,
      brand: input.brand,
      before: { buffer: beforeBuffer, sourceUrl: beforeUrl },
      after: { buffer: afterBuffer, sourceUrl: afterUrl },
    });
    return {
      status: created.created ? "created" : "exists",
      id: created.row.id,
      row: created.row,
    };
  } catch (error) {
    if (isMissingMarketingTable(error)) {
      return {
        status: "failed",
        message: "Marketing library storage is not ready yet. The photo tag was saved.",
      };
    }
    console.error("Marketing library generation failed:", error instanceof Error ? error.message : error);
    return { status: "failed", message: "Could not build the marketing image. The photo tag was saved." };
  }
}

export function planPhotoRole(
  job: MarketingJob,
  photoUrl: string,
  role: PhotoRole,
): { ok: true; beforePhotos: string[]; afterPhotos: string[] } | { ok: false; message: string } {
  if (!isJobPhotoUrl(photoUrl)) return { ok: false, message: "Photo reference is not valid" };
  if (role !== "before" && role !== "after" && role !== "none") {
    return { ok: false, message: 'Role must be "before", "after", or "none"' };
  }
  return { ok: true, ...applyPhotoRole(job.beforePhotos, job.afterPhotos, photoUrl, role) };
}

async function reburn(
  deps: MarketingDeps,
  row: MarketingRow,
  caption: string,
  captionSource: MarketingCaptionSource,
  brand: MarketingBrand,
  work?: { workType: string; suburb: string },
): Promise<MarketingRow | null> {
  const [before, after] = await Promise.all([
    deps.loadBytes(row.beforeOriginalUrl),
    deps.loadBytes(row.afterOriginalUrl),
  ]);
  if (!before || !after) {
    throw new Error("The saved before and after photos are no longer available");
  }
  const compose = deps.compose ?? composeMarketingLayouts;
  const composed = await compose(before, after, { caption, brand });
  const [sideBySideUrl, stackedUrl] = await Promise.all([
    deps.uploadJpeg(composed.sideBySide, "marketing-side.jpg"),
    deps.uploadJpeg(composed.stacked, "marketing-stacked.jpg"),
  ]);
  return deps.update(row.businessId, row.id, {
    caption,
    captionSource,
    sideBySideUrl,
    stackedUrl,
    workType: work?.workType ?? row.workType,
    suburb: work?.suburb ?? row.suburb,
  });
}

export async function editMarketingCaption(
  deps: MarketingDeps,
  input: { businessId: string; id: string; caption: string; block: PrivacyBlocklist; brand: MarketingBrand },
): Promise<{ ok: true; row: MarketingRow } | { ok: false; status: number; message: string }> {
  const accepted = acceptEditedCaption(input.caption, input.block);
  if (!accepted.ok) return { ok: false, status: 400, message: accepted.message };
  const row = await deps.get(input.businessId, input.id);
  if (!row) return { ok: false, status: 404, message: "Marketing image not found" };
  const updated = await reburn(deps, row, accepted.caption, "edited", input.brand);
  if (!updated) return { ok: false, status: 404, message: "Marketing image not found" };
  return { ok: true, row: updated };
}

export async function regenerateMarketingCaption(
  deps: MarketingDeps,
  input: { businessId: string; id: string; job: MarketingJob; block: PrivacyBlocklist; brand: MarketingBrand },
): Promise<{ ok: true; row: MarketingRow } | { ok: false; status: number; message: string }> {
  const row = await deps.get(input.businessId, input.id);
  if (!row) return { ok: false, status: 404, message: "Marketing image not found" };
  const resolved = await resolveCaption({
    job: input.job,
    address: input.job.address,
    block: input.block,
    complete: deps.completeCaption,
  });
  const updated = await reburn(deps, row, resolved.caption, resolved.source, input.brand, {
    workType: resolved.workType,
    suburb: resolved.suburb,
  });
  if (!updated) return { ok: false, status: 404, message: "Marketing image not found" };
  return { ok: true, row: updated };
}

export async function setMarketingStatus(
  deps: MarketingDeps,
  input: { businessId: string; id: string; status: unknown },
): Promise<{ ok: true; row: MarketingRow } | { ok: false; status: number; message: string }> {
  const status = parseMarketingStatus(input.status);
  if (!status) return { ok: false, status: 400, message: "Status must be new, approved, or used" };
  const updated = await deps.update(input.businessId, input.id, { status });
  if (!updated) return { ok: false, status: 404, message: "Marketing image not found" };
  return { ok: true, row: updated };
}
