/**
 * POST /api/integrations/email-jobs
 *
 * A trusted automation files one Gisborne District Council work request as a
 * Treemarkables work order. The secret is INFLOW_EMAIL_JOBS_SECRET (server
 * env only). dryRun: true returns the read-back and writes nothing.
 */
import type { Express, Request, Response } from "express";
import { insertJobSchema, type InsertJob } from "@shared/schema";
import {
  EMAIL_JOB_IMPORT_SOURCE,
  GDC_CUSTOMER_ID,
  TREEMARKABLES_BUSINESS_ID,
  buildEmailDiaryEntry,
  buildEmailJobInsert,
  composeJobDescription,
  decodeEmailJobPhotos,
  emailJobAuth,
  gmailExternalId,
  parseEmailJobBody,
  type DecodedEmailPhoto,
  type EmailJobCustomer,
  type EmailJobDiaryInput,
  type EmailJobRef,
  type ParsedEmailJob,
} from "./emailJobCreate";

export interface EmailJobDeps {
  readSecret(): string | undefined;
  getCustomer(id: string): Promise<EmailJobCustomer | undefined>;
  findJobsByExternalId(externalId: string): Promise<EmailJobRef[]>;
  messageAlreadyRecorded(jobId: string, gmailMessageId: string): Promise<boolean>;
  nextJobNumber(): Promise<string>;
  createJob(body: InsertJob): Promise<EmailJobRef>;
  createDiary(entry: EmailJobDiaryInput): Promise<{ id: string }>;
  touchJob(jobId: string): Promise<void>;
  uploadPhoto(photo: DecodedEmailPhoto): Promise<{ url: string }>;
}

function envelope(
  fields: Record<string, unknown>,
): Record<string, unknown> {
  return {
    success: false,
    jobId: null,
    jobNumber: null,
    created: false,
    wrote: false,
    businessId: TREEMARKABLES_BUSINESS_ID,
    customerId: GDC_CUSTOMER_ID,
    ...fields,
  };
}

function readbackFor(
  parsed: ParsedEmailJob,
  customer: EmailJobCustomer,
  address: string,
  action: "create" | "append",
  photos: readonly DecodedEmailPhoto[],
  externalId: string,
): Record<string, unknown> {
  return {
    action,
    businessId: TREEMARKABLES_BUSINESS_ID,
    customerId: GDC_CUSTOMER_ID,
    customerName: customer.name,
    address,
    title: "",
    description: composeJobDescription(parsed.locationLine, parsed.description),
    diaryDescription: buildEmailDiaryEntry({
      jobId: "pending",
      parsed,
      photoUrls: photos.map(() => "/objects/photos/pending"),
    }).description,
    status: "work_order",
    unscheduled: true,
    priority: parsed.priority ?? null,
    notes: parsed.notes ?? null,
    externalId,
    importSource: EMAIL_JOB_IMPORT_SOURCE,
    gmailThreadId: parsed.gmailThreadId,
    gmailMessageId: parsed.gmailMessageId,
    receivedAt: action === "create" ? (parsed.receivedAt?.toISOString() ?? null) : null,
    receivedAtSource: action === "create"
      ? (parsed.receivedAt ? "email" : "created")
      : "unchanged",
    photoCount: photos.length,
    photos: photos.map((photo) => ({
      filename: photo.filename,
      mimeType: photo.mimeType,
      bytes: photo.buffer.length,
    })),
  };
}

export async function applyEmailJob(
  deps: EmailJobDeps,
  authorization: string | undefined,
  body: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const auth = emailJobAuth(authorization, deps.readSecret());
  if (!auth.ok) {
    return {
      status: auth.status,
      body: envelope({
        businessId: undefined,
        customerId: undefined,
        message: auth.message,
      }),
    };
  }

  const parsed = parseEmailJobBody(body);
  if (!parsed.ok) {
    return { status: parsed.status, body: envelope({ message: parsed.message }) };
  }
  const request = parsed.value;
  const externalId = gmailExternalId(request.gmailThreadId);

  let customer: EmailJobCustomer | undefined;
  let existing: EmailJobRef | undefined;
  let recorded = false;
  try {
    customer = await deps.getCustomer(GDC_CUSTOMER_ID);
    const matches = await deps.findJobsByExternalId(externalId);
    if (matches.length > 1) {
      return {
        status: 409,
        body: envelope({
          externalId,
          message: "More than one job is already filed for this Gmail thread. Nothing was saved.",
        }),
      };
    }
    existing = matches[0];
    if (existing) {
      recorded = await deps.messageAlreadyRecorded(existing.id, request.gmailMessageId);
    }
  } catch (error) {
    console.error("[email-jobs] lookup failed:", error instanceof Error ? error.message : "unknown");
    return { status: 500, body: envelope({ externalId, message: "Error looking up the job" }) };
  }

  if (!customer || customer.id !== GDC_CUSTOMER_ID) {
    return {
      status: 404,
      body: envelope({
        externalId,
        message: "Gisborne District Council was not found in Treemarkables. Nothing was saved.",
      }),
    };
  }
  const address = customer.address?.trim() ?? "";
  if (!existing && !address) {
    return {
      status: 409,
      body: envelope({
        externalId,
        message: "Gisborne District Council has no address on file. Nothing was saved.",
      }),
    };
  }

  if (recorded && existing) {
    return {
      status: 200,
      body: envelope({
        success: true,
        jobId: existing.id,
        jobNumber: existing.jobNumber,
        created: false,
        wrote: false,
        skipped: true,
        externalId,
        message: "This Gmail message is already on the job.",
        readback: { action: "skip", externalId, gmailMessageId: request.gmailMessageId },
      }),
    };
  }

  const photos = decodeEmailJobPhotos(request.photos);
  if (!photos.ok) {
    return { status: 400, body: envelope({ externalId, message: photos.message }) };
  }

  const action = existing ? "append" : "create";
  const readback = readbackFor(request, customer, address, action, photos.value, externalId);
  if (request.dryRun) {
    return {
      status: 200,
      body: envelope({
        success: true,
        jobId: existing?.id ?? null,
        jobNumber: existing?.jobNumber ?? null,
        created: false,
        wrote: false,
        dryRun: true,
        externalId,
        readback,
      }),
    };
  }

  let createdJob: EmailJobRef | undefined;
  try {
    if (!existing) {
      const again = await deps.findJobsByExternalId(externalId);
      if (again.length > 1) {
        return {
          status: 409,
          body: envelope({
            externalId,
            message: "More than one job is already filed for this Gmail thread. Nothing was saved.",
          }),
        };
      }
      if (again.length === 1) {
        existing = again[0];
        if (await deps.messageAlreadyRecorded(existing.id, request.gmailMessageId)) {
          return {
            status: 200,
            body: envelope({
              success: true,
              jobId: existing.id,
              jobNumber: existing.jobNumber,
              created: false,
              wrote: false,
              skipped: true,
              externalId,
              message: "This Gmail message is already on the job.",
            }),
          };
        }
      }
    }

    let created = false;
    const now = new Date();
    const storedReceivedAt = request.receivedAt ?? now;
    if (!existing) {
      const jobNumber = await deps.nextJobNumber();
      const insert = insertJobSchema.safeParse(buildEmailJobInsert({
        jobNumber,
        address,
        description: composeJobDescription(request.locationLine, request.description),
        priority: request.priority,
        notes: request.notes,
        externalId,
        now,
        receivedAt: request.receivedAt,
      }));
      if (!insert.success) {
        console.error("[email-jobs] job schema:", JSON.stringify(insert.error.issues));
        return { status: 500, body: envelope({ externalId, message: "Job data was not accepted" }) };
      }
      // receivedAt is omitted from insertJobSchema so the job card cannot clear it.
      createdJob = await deps.createJob(Object.assign({}, insert.data, { receivedAt: storedReceivedAt }));
      existing = createdJob;
      created = true;
    }

    const photoUrls: string[] = [];
    for (const photo of photos.value) {
      const uploaded = await deps.uploadPhoto(photo);
      if (!uploaded.url.startsWith("/objects/photos/")) {
        throw new Error("Photo storage returned an unexpected path");
      }
      photoUrls.push(uploaded.url);
    }

    if (await deps.messageAlreadyRecorded(existing.id, request.gmailMessageId)) {
      return {
        status: 200,
        body: envelope({
          success: true,
          jobId: existing.id,
          jobNumber: existing.jobNumber,
          created,
          wrote: created,
          skipped: true,
          externalId,
          message: "This Gmail message is already on the job.",
        }),
      };
    }

    const diary = await deps.createDiary(buildEmailDiaryEntry({
      jobId: existing.id,
      parsed: request,
      photoUrls,
      followUp: !created,
    }));
    try {
      await deps.touchJob(existing.id);
    } catch (touchError) {
      console.error("[email-jobs] activity stamp failed:", touchError instanceof Error ? touchError.message : "unknown");
    }

    console.log(`[email-jobs] ${created ? "created" : "updated"} job ${existing.jobNumber} ${externalId} photos=${photoUrls.length}`);
    return {
      status: 200,
      body: envelope({
        success: true,
        jobId: existing.id,
        jobNumber: existing.jobNumber,
        created,
        wrote: true,
        externalId,
        diaryEntryId: diary.id,
        photoCount: photoUrls.length,
        ...(created ? { receivedAt: storedReceivedAt.toISOString() } : {}),
        readback: {
          ...readback,
          action: created ? "create" : "append",
          ...(created
            ? {
                receivedAt: storedReceivedAt.toISOString(),
                receivedAtSource: request.receivedAt ? "email" : "created",
              }
            : { receivedAtSource: "unchanged" }),
        },
      }),
    };
  } catch (error) {
    console.error("[email-jobs] write failed:", error instanceof Error ? error.message : "unknown");
    if (createdJob) {
      return {
        status: 500,
        body: envelope({
          success: false,
          jobId: createdJob.id,
          jobNumber: createdJob.jobNumber,
          created: true,
          wrote: true,
          diarySaved: false,
          externalId,
          message: "The job was created but the diary note or photos did not save. Send this Gmail message again to attach them. A second job will not be created.",
        }),
      };
    }
    return { status: 500, body: envelope({ externalId, message: "Error filing the email job" }) };
  }
}

export function registerEmailJobRoutes(app: Express, deps: EmailJobDeps): void {
  app.post("/api/integrations/email-jobs", async (req: Request, res: Response) => {
    const result = await applyEmailJob(deps, req.header("authorization"), req.body);
    res.status(result.status).json(result.body);
  });
}
