/**
 * Run: npx tsx --test server/emailJobCreate.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express, { type Express } from "express";
import type { Server } from "node:http";
import { insertJobDiaryEntrySchema, insertJobSchema, type InsertJob } from "@shared/schema";
import {
  EMAIL_JOB_LIMITS,
  GDC_CUSTOMER_ID,
  TREEMARKABLES_BUSINESS_ID,
  composeJobDescription,
  decodeEmailJobPhotos,
  gmailExternalId,
  photoBudgetMessage,
  safePhotoFilename,
} from "./emailJobCreate.ts";
import {
  registerEmailJobRoutes,
  type EmailJobDeps,
} from "./emailJobRoutes.ts";
import type { EmailJobCustomer, EmailJobDiaryInput } from "./emailJobCreate.ts";

const TINY_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const ADDRESS = "PO Box 747, Gisborne 4040";
const LOCATION = "Gladstone Road outside 12";
const WORK = "Remove the hanging limb over the footpath";

const customer: EmailJobCustomer = {
  id: GDC_CUSTOMER_ID,
  name: "Gisborne District Council",
  address: ADDRESS,
};

function listen(app: Express): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server: Server = app.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("no port");
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((done, reject) => {
          server.close((error) => (error ? reject(error) : done()));
        }),
      });
    });
  });
}

function harness(options?: {
  secret?: string;
  customer?: EmailJobCustomer | undefined;
  failUploads?: boolean;
}) {
  const secret = options?.secret === undefined ? "test-secret" : options.secret;
  const row = options && "customer" in options ? options.customer : customer;
  const state: {
    jobs: { id: string; jobNumber: string; externalId: string; body?: InsertJob }[];
    diaries: EmailJobDiaryInput[];
    uploads: { filename: string; mimeType: string; bytes: number }[];
    touches: string[];
  } = { jobs: [], diaries: [], uploads: [], touches: [] };
  let numbers = 4300;
  const deps: EmailJobDeps = {
    readSecret: () => secret,
    getCustomer: async (id) => (row && row.id === id ? row : undefined),
    findJobsByExternalId: async (externalId) => state.jobs
      .filter((job) => job.externalId === externalId)
      .map((job) => ({ id: job.id, jobNumber: job.jobNumber })),
    messageAlreadyRecorded: async (jobId, gmailMessageId) => state.diaries.some((entry) =>
      entry.jobId === jobId && entry.metadata.gmailMessageId === gmailMessageId),
    nextJobNumber: async () => {
      numbers += 1;
      return String(numbers);
    },
    createJob: async (body) => {
      const job = {
        id: `job-${state.jobs.length + 1}`,
        jobNumber: body.jobNumber,
        externalId: body.externalId ?? "",
        body,
      };
      state.jobs.push(job);
      return { id: job.id, jobNumber: job.jobNumber };
    },
    createDiary: async (entry) => {
      state.diaries.push(entry);
      return { id: `diary-${state.diaries.length}` };
    },
    touchJob: async (jobId) => {
      state.touches.push(jobId);
    },
    uploadPhoto: async (photo) => {
      if (options?.failUploads) throw new Error("storage down");
      state.uploads.push({
        filename: photo.filename,
        mimeType: photo.mimeType,
        bytes: photo.buffer.length,
      });
      return { url: `/objects/photos/saved-${state.uploads.length}.jpg` };
    },
  };
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  registerEmailJobRoutes(app, deps);
  return { app, state, deps };
}

async function post(
  url: string,
  body: unknown,
  authorization?: string,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(authorization ? { authorization } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: await response.json() as Record<string, unknown> };
}

const base = {
  gmailThreadId: "18f3a2b4c5d6e7f8",
  gmailMessageId: "18f3a2b4c5d6e7f9",
  locationLine: LOCATION,
  description: WORK,
};

describe("email job endpoint", () => {
  it("returns a read-back and writes nothing when dryRun is true", async () => {
    const { app, state } = harness();
    const server = await listen(app);
    try {
      const preview = await post(
        `${server.url}/api/integrations/email-jobs`,
        {
          ...base,
          priority: "high",
          notes: "Gate code 1234",
          dryRun: true,
          photos: [{ filename: "limb.png", mimeType: "image/png", base64: TINY_PNG }],
        },
        "Bearer test-secret",
      );
      assert.equal(preview.status, 200);
      assert.equal(preview.json.created, false);
      assert.equal(preview.json.wrote, false);
      assert.equal(preview.json.dryRun, true);
      assert.equal(preview.json.jobId, null);
      assert.equal(preview.json.jobNumber, null);
      const readback = preview.json.readback as Record<string, unknown>;
      assert.equal(readback.action, "create");
      assert.equal(readback.address, ADDRESS);
      assert.equal(readback.title, "");
      assert.equal(readback.description, `${LOCATION}\n\n${WORK}`);
      assert.equal(readback.status, "work_order");
      assert.equal(readback.unscheduled, true);
      assert.equal(readback.priority, "high");
      assert.equal(readback.externalId, "gmail:18f3a2b4c5d6e7f8");
      assert.equal(readback.importSource, "email");
      assert.equal(readback.photoCount, 1);
      assert.equal(state.jobs.length, 0);
      assert.equal(state.diaries.length, 0);
      assert.equal(state.uploads.length, 0);
    } finally {
      await server.close();
    }
  });

  it("creates an unscheduled work order and one diary entry for the photos", async () => {
    const { app, state } = harness();
    const server = await listen(app);
    try {
      const created = await post(
        `${server.url}/api/integrations/email-jobs`,
        {
          ...base,
          priority: "urgent",
          notes: "School gate",
          photos: [
            { filename: "../limb.png", mimeType: "image/png", base64: TINY_PNG },
            { filename: "second.png", mimeType: "image/png", base64: `data:image/png;base64,${TINY_PNG}` },
          ],
        },
        "Bearer test-secret",
      );
      assert.equal(created.status, 200, JSON.stringify(created.json));
      assert.equal(created.json.created, true);
      assert.equal(created.json.wrote, true);
      assert.equal(created.json.jobId, "job-1");
      assert.equal(created.json.jobNumber, "4301");
      assert.equal(created.json.photoCount, 2);
      assert.equal(state.jobs.length, 1);
      const job = state.jobs[0].body;
      assert.ok(job);
      assert.equal(job.customerId, GDC_CUSTOMER_ID);
      assert.equal(job.address, ADDRESS);
      assert.equal(job.title, "");
      assert.equal(job.description, composeJobDescription(LOCATION, WORK));
      assert.equal(job.status, "work_order");
      assert.equal(job.scheduledDate, null);
      assert.equal(job.priority, "urgent");
      assert.equal(job.notes, "School gate");
      assert.equal(job.externalId, gmailExternalId(base.gmailThreadId));
      assert.equal(job.importSource, "email");
      assert.equal(job.leadSource, "repeat");
      assert.deepEqual(job.lineItems, []);
      const parsed = insertJobSchema.safeParse(job);
      assert.equal(parsed.success, true);
      assert.equal(state.uploads.map((photo) => photo.filename).join(","), "limb.png,second.png");
      assert.equal(state.diaries.length, 1);
      const diary = state.diaries[0];
      assert.equal(diary.entryType, "photo");
      assert.equal(diary.title, "2 Photos Added");
      assert.equal(diary.authorName, "Email");
      assert.deepEqual(diary.photos, ["/objects/photos/saved-1.jpg", "/objects/photos/saved-2.jpg"]);
      assert.equal(diary.metadata.gmailMessageId, base.gmailMessageId);
      assert.equal(diary.metadata.source, "email-jobs");
      const diaryParsed = insertJobDiaryEntrySchema.safeParse(diary);
      assert.equal(diaryParsed.success, true, JSON.stringify(diaryParsed.success ? {} : diaryParsed.error.issues));
      if (diaryParsed.success) {
        const metadata = diaryParsed.data.metadata as { gmailMessageId?: string };
        assert.equal(metadata.gmailMessageId, base.gmailMessageId);
      }
    } finally {
      await server.close();
    }
  });

  it("appends a diary note for a later message and skips a repeated message", async () => {
    const { app, state } = harness();
    const server = await listen(app);
    try {
      const first = await post(
        `${server.url}/api/integrations/email-jobs`,
        base,
        "Bearer test-secret",
      );
      assert.equal(first.json.created, true);
      assert.equal(state.diaries[0].title, "Email work request");
      assert.equal(state.diaries[0].entryType, "note");

      const second = await post(
        `${server.url}/api/integrations/email-jobs`,
        {
          ...base,
          gmailMessageId: "18f3a2b4c5d6e800",
          description: "More branches came down overnight",
          notes: "Same site",
          photos: [{ filename: "more.png", mimeType: "image/png", base64: TINY_PNG }],
        },
        "Bearer test-secret",
      );
      assert.equal(second.status, 200);
      assert.equal(second.json.created, false);
      assert.equal(second.json.wrote, true);
      assert.equal(second.json.jobId, "job-1");
      assert.equal(second.json.jobNumber, "4301");
      assert.equal(state.jobs.length, 1);
      assert.equal(state.jobs[0].body?.notes, null);
      assert.equal(state.diaries.length, 2);
      assert.equal(state.diaries[1].title, "Photo Added");
      assert.match(state.diaries[1].description, /More branches came down overnight/);
      assert.match(state.diaries[1].description, /Notes: Same site/);
      assert.equal(state.uploads.length, 1);

      const repeat = await post(
        `${server.url}/api/integrations/email-jobs`,
        {
          ...base,
          gmailMessageId: "18f3a2b4c5d6e800",
          photos: [{ filename: "broken.png", mimeType: "image/png", base64: "!!!!" }],
        },
        "Bearer test-secret",
      );
      assert.equal(repeat.status, 200);
      assert.equal(repeat.json.created, false);
      assert.equal(repeat.json.skipped, true);
      assert.equal(repeat.json.wrote, false);
      assert.equal(state.jobs.length, 1);
      assert.equal(state.diaries.length, 2);
      assert.equal(state.uploads.length, 1);
    } finally {
      await server.close();
    }
  });

  it("returns the job id when the card was created but the photo save failed", async () => {
    const failed = harness({ failUploads: true });
    const failedServer = await listen(failed.app);
    try {
      const result = await post(
        `${failedServer.url}/api/integrations/email-jobs`,
        { ...base, photos: [{ filename: "limb.png", mimeType: "image/png", base64: TINY_PNG }] },
        "Bearer test-secret",
      );
      assert.equal(result.status, 500);
      assert.equal(result.json.created, true);
      assert.equal(result.json.jobId, "job-1");
      assert.equal(result.json.diarySaved, false);
      assert.equal(failed.state.diaries.length, 0);
    } finally {
      await failedServer.close();
    }

    const { app, state } = harness();
    state.jobs.push(failed.state.jobs[0]);
    const server = await listen(app);
    try {
      const retry = await post(
        `${server.url}/api/integrations/email-jobs`,
        { ...base, photos: [{ filename: "limb.png", mimeType: "image/png", base64: TINY_PNG }] },
        "Bearer test-secret",
      );
      assert.equal(retry.status, 200);
      assert.equal(retry.json.created, false);
      assert.equal(retry.json.wrote, true);
      assert.equal(state.jobs.length, 1);
      assert.equal(state.diaries.length, 1);
      assert.equal(state.diaries[0].metadata.gmailMessageId, base.gmailMessageId);
    } finally {
      await server.close();
    }
  });

  it("refuses another business, another customer, a bad photo, and a missing secret", async () => {
    const { app, state } = harness();
    const closed = harness({ secret: "" });
    const openServer = await listen(app);
    const closedServer = await listen(closed.app);
    try {
      const otherBusiness = await post(
        `${openServer.url}/api/integrations/email-jobs`,
        { ...base, businessId: "someone-else" },
        "Bearer test-secret",
      );
      assert.equal(otherBusiness.status, 403);
      const otherCustomer = await post(
        `${openServer.url}/api/integrations/email-jobs`,
        { ...base, customerId: "11111111-1111-1111-1111-111111111111" },
        "Bearer test-secret",
      );
      assert.equal(otherCustomer.status, 403);
      const unauth = await post(`${openServer.url}/api/integrations/email-jobs`, base);
      assert.equal(unauth.status, 401);
      const wrong = await post(
        `${openServer.url}/api/integrations/email-jobs`,
        base,
        "Bearer not-the-secret",
      );
      assert.equal(wrong.status, 401);
      const quotedDryRun = await post(
        `${openServer.url}/api/integrations/email-jobs`,
        { ...base, dryRun: "true" },
        "Bearer test-secret",
      );
      assert.equal(quotedDryRun.status, 400);
      const tooMany = await post(
        `${openServer.url}/api/integrations/email-jobs`,
        {
          ...base,
          photos: Array.from({ length: EMAIL_JOB_LIMITS.maxPhotos + 1 }, () => ({
            filename: "limb.png",
            mimeType: "image/png",
            base64: TINY_PNG,
          })),
        },
        "Bearer test-secret",
      );
      assert.equal(tooMany.status, 400);
      const notAnImage = await post(
        `${openServer.url}/api/integrations/email-jobs`,
        {
          ...base,
          photos: [{
            filename: "notes.jpg",
            mimeType: "image/jpeg",
            base64: Buffer.from("hello").toString("base64"),
          }],
        },
        "Bearer test-secret",
      );
      assert.equal(notAnImage.status, 400);
      const unconfigured = await post(
        `${closedServer.url}/api/integrations/email-jobs`,
        base,
        "Bearer test-secret",
      );
      assert.equal(unconfigured.status, 503);
      assert.equal(state.jobs.length, 0);
      assert.equal(closed.state.jobs.length, 0);
    } finally {
      await openServer.close();
      await closedServer.close();
    }
  });

  it("does not invent an address when the council customer is missing or blank", async () => {
    const missing = harness({ customer: undefined });
    const blank = harness({ customer: { ...customer, address: "  " } });
    const missingServer = await listen(missing.app);
    const blankServer = await listen(blank.app);
    try {
      const notFound = await post(`${missingServer.url}/api/integrations/email-jobs`, base, "Bearer test-secret");
      assert.equal(notFound.status, 404);
      assert.equal(notFound.json.created, false);
      const noAddress = await post(`${blankServer.url}/api/integrations/email-jobs`, base, "Bearer test-secret");
      assert.equal(noAddress.status, 409);
      assert.equal(noAddress.json.wrote, false);
      assert.equal(missing.state.jobs.length, 0);
      assert.equal(blank.state.jobs.length, 0);

      blank.state.jobs.push({
        id: "job-filed",
        jobNumber: "4100",
        externalId: gmailExternalId(base.gmailThreadId),
      });
      const followUp = await post(
        `${blankServer.url}/api/integrations/email-jobs`,
        { ...base, gmailMessageId: "18f3a2b4c5d6e801", description: "A second email on the same thread" },
        "Bearer test-secret",
      );
      assert.equal(followUp.status, 200);
      assert.equal(followUp.json.created, false);
      assert.equal(followUp.json.jobId, "job-filed");
      assert.equal(blank.state.jobs.length, 1);
      assert.equal(blank.state.diaries.length, 1);
    } finally {
      await missingServer.close();
      await blankServer.close();
    }
  });

  it("does not pick a job when the thread is already filed twice", async () => {
    const { app, state } = harness();
    const externalId = gmailExternalId(base.gmailThreadId);
    state.jobs.push(
      { id: "job-a", jobNumber: "100", externalId },
      { id: "job-b", jobNumber: "101", externalId },
    );
    const server = await listen(app);
    try {
      const result = await post(`${server.url}/api/integrations/email-jobs`, base, "Bearer test-secret");
      assert.equal(result.status, 409);
      assert.equal(result.json.wrote, false);
      assert.equal(state.jobs.length, 2);
      assert.equal(state.diaries.length, 0);
    } finally {
      await server.close();
    }
  });
});

describe("email job received time", () => {
  it("stores the email Date header on the new job", async () => {
    const { app, state } = harness();
    const server = await listen(app);
    try {
      const created = await post(
        `${server.url}/api/integrations/email-jobs`,
        { ...base, receivedAt: "2026-12-10T09:15:00+13:00" },
        "Bearer test-secret",
      );
      assert.equal(created.status, 200, JSON.stringify(created.json));
      assert.equal(created.json.created, true);
      assert.equal(created.json.receivedAt, "2026-12-09T20:15:00.000Z");
      const job = state.jobs[0].body;
      assert.ok(job);
      assert.ok(job.receivedAt instanceof Date);
      assert.equal(job.receivedAt.toISOString(), "2026-12-09T20:15:00.000Z");
      const parsed = insertJobSchema.safeParse(job);
      assert.equal(parsed.success, true, JSON.stringify(parsed.success ? {} : parsed.error.issues));
      const readback = created.json.readback as Record<string, unknown>;
      assert.equal(readback.receivedAt, "2026-12-09T20:15:00.000Z");
      assert.equal(readback.receivedAtSource, "email");
    } finally {
      await server.close();
    }
  });

  it("stores the create time when receivedAt is omitted", async () => {
    const { app, state } = harness();
    const server = await listen(app);
    try {
      const before = Date.now();
      const created = await post(
        `${server.url}/api/integrations/email-jobs`,
        base,
        "Bearer test-secret",
      );
      const after = Date.now();
      assert.equal(created.status, 200, JSON.stringify(created.json));
      const job = state.jobs[0].body;
      assert.ok(job?.receivedAt instanceof Date);
      assert.ok(job.receivedAt.getTime() >= before && job.receivedAt.getTime() <= after);
      assert.equal(job.receivedAt.toISOString(), created.json.receivedAt);
      const readback = created.json.readback as Record<string, unknown>;
      assert.equal(readback.receivedAtSource, "created");
    } finally {
      await server.close();
    }
  });

  it("rejects a receivedAt that is not an ISO timestamp and writes nothing", async () => {
    const { app, state } = harness();
    const server = await listen(app);
    try {
      const rejected = await post(
        `${server.url}/api/integrations/email-jobs`,
        { ...base, receivedAt: "10 Dec 2026 09:15 +1300" },
        "Bearer test-secret",
      );
      assert.equal(rejected.status, 400);
      assert.equal(rejected.json.message, "receivedAt must be an ISO timestamp");
      assert.equal(state.jobs.length, 0);
      const empty = await post(
        `${server.url}/api/integrations/email-jobs`,
        { ...base, receivedAt: "" },
        "Bearer test-secret",
      );
      assert.equal(empty.status, 200, JSON.stringify(empty.json));
      assert.equal(state.jobs.length, 1);
    } finally {
      await server.close();
    }
  });

  it("does not change receivedAt when a later message is appended", async () => {
    const { app, state } = harness();
    const server = await listen(app);
    try {
      const first = await post(
        `${server.url}/api/integrations/email-jobs`,
        { ...base, receivedAt: "2026-12-01T01:00:00Z" },
        "Bearer test-secret",
      );
      assert.equal(first.json.created, true);
      const second = await post(
        `${server.url}/api/integrations/email-jobs`,
        {
          ...base,
          gmailMessageId: "18f3a2b4c5d6e800",
          receivedAt: "2026-12-09T01:00:00Z",
          description: "More branches came down",
        },
        "Bearer test-secret",
      );
      assert.equal(second.status, 200, JSON.stringify(second.json));
      assert.equal(second.json.created, false);
      assert.equal(second.json.receivedAt, undefined);
      const readback = second.json.readback as Record<string, unknown>;
      assert.equal(readback.receivedAtSource, "unchanged");
      assert.equal(state.jobs.length, 1);
      assert.equal(state.jobs[0].body?.receivedAt instanceof Date, true);
      assert.equal(state.jobs[0].body?.receivedAt?.toISOString(), "2026-12-01T01:00:00.000Z");
    } finally {
      await server.close();
    }
  });

  it("echoes the email time on a dry run and writes nothing", async () => {
    const { app, state } = harness();
    const server = await listen(app);
    try {
      const preview = await post(
        `${server.url}/api/integrations/email-jobs`,
        { ...base, dryRun: true, receivedAt: "2026-12-10T09:15:00Z" },
        "Bearer test-secret",
      );
      assert.equal(preview.status, 200);
      assert.equal(preview.json.wrote, false);
      const readback = preview.json.readback as Record<string, unknown>;
      assert.equal(readback.receivedAt, "2026-12-10T09:15:00.000Z");
      assert.equal(readback.receivedAtSource, "email");
      assert.equal(state.jobs.length, 0);
    } finally {
      await server.close();
    }
  });
});

describe("email job photo rules", () => {
  it("keeps image filenames and rejects the wrong bytes", () => {
    assert.equal(safePhotoFilename("../../limb.PNG", "image/png"), "limb.PNG");
    assert.equal(safePhotoFilename("tree photo", "image/jpeg"), "tree_photo.jpg");
    const png = decodeEmailJobPhotos([{ filename: "limb.png", mimeType: "image/png", base64: TINY_PNG }]);
    assert.equal(png.ok, true);
    const text = decodeEmailJobPhotos([{
      filename: "notes.jpg",
      mimeType: "image/jpeg",
      base64: Buffer.from("not a photo").toString("base64"),
    }]);
    assert.equal(text.ok, false);
    const heic = Buffer.alloc(16);
    heic.write("ftyp", 4, "ascii");
    heic.write("heic", 8, "ascii");
    const accepted = decodeEmailJobPhotos([{
      filename: "phone",
      mimeType: "image/heic",
      base64: heic.toString("base64"),
    }]);
    assert.equal(accepted.ok, true);
    if (accepted.ok) assert.equal(accepted.value[0].filename, "phone.heic");
  });

  it("caps the photo count and the combined size", () => {
    assert.equal(photoBudgetMessage(Array.from({ length: 16 }, () => 1)), "At most 15 photos");
    assert.match(photoBudgetMessage([EMAIL_JOB_LIMITS.maxPhotoBytes + 1]) ?? "", /10MB/);
    const underTheFileCap = EMAIL_JOB_LIMITS.maxPhotoBytes;
    assert.match(photoBudgetMessage([
      underTheFileCap,
      underTheFileCap,
      underTheFileCap,
      underTheFileCap,
    ]) ?? "", /32MB/);
    assert.equal(photoBudgetMessage([1024, 2048]), null);
    assert.equal(TREEMARKABLES_BUSINESS_ID, "a985f349-b6aa-4ef9-a6f9-70aa00e1dcb2");
    assert.equal(GDC_CUSTOMER_ID, "3688046e-c407-4485-b38b-9af6a649e9a1");
  });
});
