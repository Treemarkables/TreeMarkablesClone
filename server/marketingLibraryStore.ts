/**
 * Database-backed Marketing Library. Queries filter on the business id taken
 * from the session or the API key. They never take a business id from the body.
 *
 * The marketing_library_items table is created by the boot migration
 * "marketing-library-items". Until that migration is approved and the server
 * boots, reads return 503 and photo tags still save on the job.
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { and, desc, eq, gte } from "drizzle-orm";
import OpenAI from "openai";
import sharp from "sharp";
import heicConvert from "heic-convert";
import { marketingLibraryItems, type Job } from "@shared/schema";
import type { PrivacyBlocklist } from "@shared/marketingCaption";
import { APP_URL } from "./config/appUrl";
import { ownerDb } from "./db";
import { getBrandColors, getBusinessIdentity } from "./businessIdentity";
import { createChatCompletion } from "./openaiModels";
import { resolveRequestOpsAccess } from "./opsRoutes";
import { PhotoStorageService } from "./photoStorage";
import { storage } from "./storage";
import type { MarketingHttpDeps } from "./marketingLibraryRoutes";
import {
  editMarketingCaption,
  ensureLatestPair,
  isMissingMarketingTable,
  planPhotoRole,
  regenerateMarketingCaption,
  setMarketingStatus,
  createMarketingItem,
  type MarketingDeps,
  type MarketingJob,
  type MarketingRow,
} from "./marketingLibraryService";
import type { MarketingBrand } from "./marketingComposite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const photosDir = path.join(root, "uploads", "photos");

function asDate(value: Date | string | null | undefined): Date {
  if (value instanceof Date) return value;
  const parsed = new Date(value ?? 0);
  return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
}

function toRow(record: typeof marketingLibraryItems.$inferSelect): MarketingRow {
  return {
    id: record.id,
    businessId: record.businessId,
    jobId: record.jobId,
    jobNumber: record.jobNumber,
    workType: record.workType,
    suburb: record.suburb,
    caption: record.caption,
    captionSource: record.captionSource === "ai" || record.captionSource === "edited" ? record.captionSource : "template",
    status: record.status === "approved" || record.status === "used" ? record.status : "new",
    sideBySideUrl: record.sideBySideUrl,
    stackedUrl: record.stackedUrl,
    beforeOriginalUrl: record.beforeOriginalUrl,
    afterOriginalUrl: record.afterOriginalUrl,
    beforeSourceUrl: record.beforeSourceUrl,
    afterSourceUrl: record.afterSourceUrl,
    createdAt: asDate(record.createdAt),
    updatedAt: asDate(record.updatedAt),
  };
}

async function normalizeJpeg(buffer: Buffer): Promise<Buffer> {
  try {
    return await sharp(buffer, { failOn: "none" }).rotate().jpeg({ quality: 90 }).toBuffer();
  } catch {
    const jpeg = await heicConvert({ buffer, format: "JPEG", quality: 0.9 });
    return sharp(Buffer.from(jpeg)).rotate().jpeg({ quality: 90 }).toBuffer();
  }
}

async function loadBytes(url: string): Promise<Buffer | null> {
  if (url.startsWith("/objects/photos/")) {
    const data = await new PhotoStorageService().downloadPhotoBuffer(url);
    return data?.buffer ?? null;
  }
  if (!url.startsWith("/photos/")) return null;
  const fileName = url.slice("/photos/".length);
  if (!fileName || fileName.includes("..") || fileName.includes("/") || fileName.includes("\\")) return null;
  const filePath = path.join(photosDir, fileName);
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath);
}

async function uploadJpeg(buffer: Buffer, filename: string): Promise<string> {
  const jpeg = await normalizeJpeg(buffer);
  const safeName = filename.toLowerCase().endsWith(".jpg") ? filename : "marketing.jpg";
  const uploaded = await new PhotoStorageService().uploadPhoto(jpeg, safeName, "image/jpeg");
  return uploaded.url;
}

async function loadLogo(logoUrl: string | null | undefined): Promise<Buffer | null> {
  const url = logoUrl?.trim();
  if (!url || url.includes("..")) return null;
  if (url.startsWith("/objects/photos/")) return loadBytes(url);
  const relative = url.startsWith("/") ? url.slice(1) : url;
  const candidates = [
    path.join(root, "uploads", relative),
    path.join(root, "client", "public", relative),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return fs.readFileSync(candidate);
  }
  return null;
}

function lineItemDescriptions(job: Job): string[] {
  if (!Array.isArray(job.lineItems)) return [];
  return job.lineItems.flatMap((item: { description?: unknown }) =>
    item && typeof item.description === "string" && item.description.trim() ? [item.description] : [],
  );
}

function toMarketingJob(job: Job): MarketingJob {
  return {
    id: job.id,
    businessId: job.businessId ?? "",
    jobNumber: job.jobNumber,
    title: job.title,
    description: job.description,
    address: job.address,
    lineItemDescriptions: lineItemDescriptions(job),
    beforePhotos: job.beforePhotos ?? [],
    afterPhotos: job.afterPhotos ?? [],
  };
}

async function blocklistFor(job: Job): Promise<PrivacyBlocklist> {
  const streetAddress = job.address;
  if (!job.customerId) return { streetAddress };
  const customer = await storage.getCustomer(job.customerId);
  if (!customer || (customer.businessId && job.businessId && customer.businessId !== job.businessId)) {
    return { streetAddress };
  }
  return {
    customerName: customer.name,
    phones: [customer.phone, customer.mobile],
    emails: [customer.email],
    streetAddress,
  };
}

async function brandFor(businessId: string): Promise<MarketingBrand> {
  const settings = await storage.getBusinessSettingsForBusiness(businessId);
  const identity = getBusinessIdentity(settings);
  const colors = getBrandColors(settings);
  const tagline = [identity.name, identity.tagline].filter(Boolean).join(" · ");
  return {
    companyName: identity.name,
    tagline,
    accentColor: colors.accentColor,
    headerColor: colors.headerColor,
    logo: await loadLogo(settings?.businessLogo),
  };
}

function dbDeps(): MarketingDeps {
  return {
    newId: () => randomUUID(),
    completeCaption: process.env.OPENAI_API_KEY
      ? async (prompt: string) => {
          const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
          const completion = await createChatCompletion(client, {
            messages: [
              {
                role: "system",
                content: "You write short public marketing captions for trade businesses in New Zealand. You never include a person's name, phone number, email, or street address.",
              },
              { role: "user", content: prompt },
            ],
            json: true,
            maxCompletionTokens: 200,
          });
          return completion.choices[0]?.message?.content ?? "";
        }
      : undefined,
    async list(businessId, since) {
      const where = since
        ? and(eq(marketingLibraryItems.businessId, businessId), gte(marketingLibraryItems.updatedAt, since))
        : eq(marketingLibraryItems.businessId, businessId);
      const rows = await ownerDb
        .select()
        .from(marketingLibraryItems)
        .where(where)
        .orderBy(desc(marketingLibraryItems.updatedAt));
      return rows.map(toRow);
    },
    async findPair(businessId, beforeSourceUrl, afterSourceUrl) {
      const [row] = await ownerDb
        .select()
        .from(marketingLibraryItems)
        .where(and(
          eq(marketingLibraryItems.businessId, businessId),
          eq(marketingLibraryItems.beforeSourceUrl, beforeSourceUrl),
          eq(marketingLibraryItems.afterSourceUrl, afterSourceUrl),
        ))
        .limit(1);
      return row ? toRow(row) : null;
    },
    async insert(row) {
      const [created] = await ownerDb.insert(marketingLibraryItems).values({
        id: row.id,
        businessId: row.businessId,
        jobId: row.jobId,
        jobNumber: row.jobNumber,
        workType: row.workType,
        suburb: row.suburb,
        caption: row.caption,
        captionSource: row.captionSource,
        status: row.status,
        sideBySideUrl: row.sideBySideUrl,
        stackedUrl: row.stackedUrl,
        beforeOriginalUrl: row.beforeOriginalUrl,
        afterOriginalUrl: row.afterOriginalUrl,
        beforeSourceUrl: row.beforeSourceUrl,
        afterSourceUrl: row.afterSourceUrl,
      }).returning();
      return toRow(created);
    },
    async update(businessId, id, patch) {
      const [updated] = await ownerDb
        .update(marketingLibraryItems)
        .set({ ...patch, updatedAt: new Date() })
        .where(and(eq(marketingLibraryItems.businessId, businessId), eq(marketingLibraryItems.id, id)))
        .returning();
      return updated ? toRow(updated) : null;
    },
    async get(businessId, id) {
      const [row] = await ownerDb
        .select()
        .from(marketingLibraryItems)
        .where(and(eq(marketingLibraryItems.businessId, businessId), eq(marketingLibraryItems.id, id)))
        .limit(1);
      return row ? toRow(row) : null;
    },
    loadBytes,
    uploadJpeg,
  };
}

function staffError(error: unknown): { ok: false; status: number; message: string } {
  if (isMissingMarketingTable(error)) {
    return {
      ok: false,
      status: 503,
      message: "Marketing library storage is not ready yet. The new table needs approval before it can be created.",
    };
  }
  const message = error instanceof Error && error.message.startsWith("The saved before")
    ? error.message
    : "Could not update the marketing image";
  return { ok: false, status: 500, message };
}

export function createMarketingHttpDeps(): MarketingHttpDeps {
  const deps = dbDeps();
  return {
    appUrl: APP_URL,
    resolveAccess: (req) => resolveRequestOpsAccess(req),
    list: (businessId, since) => deps.list(businessId, since),
    async setPhotoRole(input) {
      const job = await storage.getJob(input.jobId);
      if (!job?.businessId || job.businessId !== input.businessId) {
        return { ok: false, status: 404, message: "Job not found" };
      }
      const snapshot = toMarketingJob(job);
      const planned = planPhotoRole(snapshot, input.photoUrl, input.role);
      if (!planned.ok) return { ok: false, status: 400, message: planned.message };
      await storage.updateJob(job.id, {
        beforePhotos: planned.beforePhotos,
        afterPhotos: planned.afterPhotos,
      });
      try {
        const marketing = await ensureLatestPair(deps, {
          job: { ...snapshot, beforePhotos: planned.beforePhotos, afterPhotos: planned.afterPhotos },
          block: await blocklistFor(job),
          brand: await brandFor(job.businessId),
        });
        return {
          ok: true,
          photoRole: {
            beforePhotos: planned.beforePhotos,
            afterPhotos: planned.afterPhotos,
            marketing: { status: marketing.status, id: marketing.id, message: marketing.message },
          },
        };
      } catch (error) {
        console.error("Marketing library generation failed after tagging:", error instanceof Error ? error.message : error);
        return {
          ok: true,
          photoRole: {
            beforePhotos: planned.beforePhotos,
            afterPhotos: planned.afterPhotos,
            marketing: {
              status: "failed",
              message: isMissingMarketingTable(error)
                ? "Marketing library storage is not ready yet. The photo tag was saved."
                : "Could not build the marketing image. The photo tag was saved.",
            },
          },
        };
      }
    },
    async editCaption(input) {
      if (typeof input.caption !== "string") {
        return { ok: false, status: 400, message: "Caption must be text" };
      }
      try {
        const row = await deps.get(input.businessId, input.id);
        if (!row) return { ok: false, status: 404, message: "Marketing image not found" };
        const job = await storage.getJob(row.jobId);
        const block = job && job.businessId === input.businessId ? await blocklistFor(job) : {};
        const result = await editMarketingCaption(deps, {
          businessId: input.businessId,
          id: input.id,
          caption: input.caption,
          block,
          brand: await brandFor(input.businessId),
        });
        return result.ok ? { ok: true, row: result.row } : result;
      } catch (error) {
        return staffError(error);
      }
    },
    async regenerateCaption(input) {
      try {
        const row = await deps.get(input.businessId, input.id);
        if (!row) return { ok: false, status: 404, message: "Marketing image not found" };
        const job = await storage.getJob(row.jobId);
        const snapshot = job && job.businessId === input.businessId
          ? toMarketingJob(job)
          : {
              id: row.jobId,
              businessId: input.businessId,
              jobNumber: row.jobNumber,
              title: row.workType,
              description: "",
              address: row.suburb,
              lineItemDescriptions: [],
              beforePhotos: [],
              afterPhotos: [],
            };
        const block = job && job.businessId === input.businessId ? await blocklistFor(job) : {};
        const result = await regenerateMarketingCaption(deps, {
          businessId: input.businessId,
          id: input.id,
          job: snapshot,
          block,
          brand: await brandFor(input.businessId),
        });
        return result.ok ? { ok: true, row: result.row } : result;
      } catch (error) {
        return staffError(error);
      }
    },
    async setStatus(input) {
      try {
        const result = await setMarketingStatus(deps, input);
        return result.ok ? { ok: true, row: result.row } : result;
      } catch (error) {
        return staffError(error);
      }
    },
  };
}

export async function ensureMarketingLibraryForJob(jobId: string): Promise<void> {
  const job = await storage.getJob(jobId);
  if (!job?.businessId) return;
  if (!(job.beforePhotos?.length && job.afterPhotos?.length)) return;
  const deps = dbDeps();
  await ensureLatestPair(deps, {
    job: toMarketingJob(job),
    block: await blocklistFor(job),
    brand: await brandFor(job.businessId),
  });
}

export async function ingestMarketingPairUploads(input: {
  jobId: string;
  before: { buffer: Buffer; filename: string };
  after: { buffer: Buffer; filename: string };
}): Promise<void> {
  const job = await storage.getJob(input.jobId);
  if (!job?.businessId) return;
  const beforeSourceUrl = await uploadJpeg(input.before.buffer, "marketing-before.jpg");
  const afterSourceUrl = await uploadJpeg(input.after.buffer, "marketing-after.jpg");
  const beforePhotos = [...(job.beforePhotos ?? [])];
  const afterPhotos = [...(job.afterPhotos ?? [])];
  if (!beforePhotos.includes(beforeSourceUrl)) beforePhotos.push(beforeSourceUrl);
  if (!afterPhotos.includes(afterSourceUrl)) afterPhotos.push(afterSourceUrl);
  await storage.updateJob(job.id, { beforePhotos, afterPhotos });
  const deps = dbDeps();
  await createMarketingItem(deps, {
    job: { ...toMarketingJob(job), beforePhotos, afterPhotos },
    block: await blocklistFor(job),
    brand: await brandFor(job.businessId),
    before: { buffer: input.before.buffer, sourceUrl: beforeSourceUrl },
    after: { buffer: input.after.buffer, sourceUrl: afterSourceUrl },
  });
}
