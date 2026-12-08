/**
 * Treemarkables lookups for POST /api/integrations/email-jobs.
 * Every read filters to the Treemarkables business on the owner connection.
 * Writes run inside that business so the job number and business id stamp
 * land on Gisborne District Council's tenant, not on whoever called.
 */
import { and, eq, sql } from "drizzle-orm";
import { insertJobDiaryEntrySchema } from "@shared/schema";
import * as schema from "@shared/schema";
import { ownerDb } from "./db";
import { PhotoStorageService } from "./photoStorage";
import { storage } from "./storage";
import { runWithBusiness } from "./tenancy/tenantStore";
import {
  GDC_CUSTOMER_ID,
  TREEMARKABLES_BUSINESS_ID,
  type EmailJobCustomer,
  type EmailJobDiaryInput,
  type EmailJobRef,
} from "./emailJobCreate";
import type { EmailJobDeps } from "./emailJobRoutes";

export async function getEmailJobCustomer(id: string): Promise<EmailJobCustomer | undefined> {
  if (id !== GDC_CUSTOMER_ID) return undefined;
  const [row] = await ownerDb
    .select({
      id: schema.customers.id,
      name: schema.customers.name,
      address: schema.customers.address,
    })
    .from(schema.customers)
    .where(and(
      eq(schema.customers.businessId, TREEMARKABLES_BUSINESS_ID),
      eq(schema.customers.id, GDC_CUSTOMER_ID),
    ))
    .limit(1);
  return row;
}

export async function findEmailJobsByExternalId(externalId: string): Promise<EmailJobRef[]> {
  return ownerDb
    .select({
      id: schema.jobs.id,
      jobNumber: schema.jobs.jobNumber,
    })
    .from(schema.jobs)
    .where(and(
      eq(schema.jobs.businessId, TREEMARKABLES_BUSINESS_ID),
      eq(schema.jobs.externalId, externalId),
    ))
    .limit(5);
}

export async function emailJobMessageRecorded(jobId: string, gmailMessageId: string): Promise<boolean> {
  const [row] = await ownerDb
    .select({ id: schema.jobDiaryEntries.id })
    .from(schema.jobDiaryEntries)
    .where(and(
      eq(schema.jobDiaryEntries.businessId, TREEMARKABLES_BUSINESS_ID),
      eq(schema.jobDiaryEntries.jobId, jobId),
      sql`${schema.jobDiaryEntries.metadata}->>'gmailMessageId' = ${gmailMessageId}`,
    ))
    .limit(1);
  return !!row;
}

export function createEmailJobDeps(): EmailJobDeps {
  const photos = new PhotoStorageService();
  const deps: EmailJobDeps = {
    readSecret: () => process.env.INFLOW_EMAIL_JOBS_SECRET,
    getCustomer: getEmailJobCustomer,
    findJobsByExternalId: findEmailJobsByExternalId,
    messageAlreadyRecorded: emailJobMessageRecorded,
    nextJobNumber: () => runWithBusiness(TREEMARKABLES_BUSINESS_ID, () => storage.getNextJobNumber()),
    createJob: (body) => runWithBusiness(TREEMARKABLES_BUSINESS_ID, async () => {
      const job = await storage.createJob(body);
      return { id: job.id, jobNumber: job.jobNumber };
    }),
    createDiary: (entry: EmailJobDiaryInput) => runWithBusiness(TREEMARKABLES_BUSINESS_ID, async () => {
      const parsed = insertJobDiaryEntrySchema.safeParse(entry);
      if (!parsed.success) {
        throw new Error("Diary data was not accepted");
      }
      const metadata = parsed.data.metadata;
      const gmailMessageId = metadata && typeof metadata === "object" && !Array.isArray(metadata)
        ? (metadata as Record<string, unknown>).gmailMessageId
        : undefined;
      if (gmailMessageId !== entry.metadata.gmailMessageId) {
        throw new Error("Diary data dropped the Gmail message id");
      }
      const saved = await storage.createJobDiaryEntry(parsed.data);
      return { id: saved.id };
    }),
    // ownerDb, not storage.updateJob: the zod insert type for lastActivityAt
    // is not a Date, and this stamp must stay on the Treemarkables job only.
    touchJob: async (jobId) => {
      await ownerDb.update(schema.jobs)
        .set({ lastActivityAt: new Date(), updatedAt: new Date() })
        .where(and(
          eq(schema.jobs.id, jobId),
          eq(schema.jobs.businessId, TREEMARKABLES_BUSINESS_ID),
        ));
    },
    uploadPhoto: async (photo) => {
      const uploaded = await photos.uploadPhoto(photo.buffer, photo.filename, photo.mimeType);
      return { url: uploaded.url };
    },
  };
  return deps;
}
