/**
 * Job delete must succeed when diary entries are linked from photos
 * (and the other NO ACTION children of jobs / job_diary_entries).
 *
 * Run:
 *   DATABASE_URL=postgresql://inflow:inflow@127.0.0.1:5432/inflow_test \
 *   DATABASE_DRIVER=pg npx tsx --test server/jobDelete.test.ts
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import pg from "pg";

const deleteSrc = readFileSync(new URL("./jobDelete.ts", import.meta.url), "utf8");
const storageSrc = readFileSync(new URL("./storage.ts", import.meta.url), "utf8");
const diaryDeleteSrc = storageSrc.slice(
  storageSrc.indexOf("async deleteJobDiaryEntry"),
  storageSrc.indexOf("async getJobDiaryEntriesByJob"),
);

function indexOfStmt(src: string, snippet: string): number {
  const idx = src.indexOf(snippet);
  assert.notEqual(idx, -1, `missing statement: ${snippet}`);
  return idx;
}

describe("job delete dependency order", () => {
  it("clears diary-linked photos, videos, and call records before diary entries", () => {
    const photos = indexOfStmt(deleteSrc, "await db.delete(schema.photos)");
    const videos = indexOfStmt(deleteSrc, "await db.delete(schema.videos)");
    const calls = indexOfStmt(deleteSrc, "await db.delete(schema.callRecords)");
    const diary = indexOfStmt(deleteSrc, "await db.delete(schema.jobDiaryEntries)");
    const proposals = indexOfStmt(deleteSrc, "await db.delete(schema.proposals)");
    assert.ok(photos < diary, "photos must be deleted before job_diary_entries");
    assert.ok(videos < diary, "videos must be deleted before job_diary_entries");
    assert.ok(calls < diary, "call_records must be deleted before job_diary_entries");
    assert.ok(photos < proposals, "photos must be deleted before proposals");
    assert.ok(videos < proposals, "videos must be deleted before proposals");
  });

  it("clears review submissions, JHA children, and jobs.quote_id before their parents", () => {
    const submissions = indexOfStmt(deleteSrc, "await db.delete(schema.reviewSubmissions)");
    const requests = indexOfStmt(deleteSrc, "await db.delete(schema.reviewRequests)");
    const jhaControls = indexOfStmt(deleteSrc, "await db.delete(schema.jhaStepControls)");
    const jhaSteps = indexOfStmt(deleteSrc, "await db.delete(schema.jhaSteps)");
    const jhaSignatures = indexOfStmt(deleteSrc, "await db.delete(schema.jhaSignatures)");
    const jha = indexOfStmt(deleteSrc, "await db.delete(schema.jhaAssessments)");
    const nullQuote = indexOfStmt(deleteSrc, ".set({ quoteId: null })");
    const quotes = indexOfStmt(deleteSrc, "await db.delete(schema.quotes)");
    assert.ok(submissions < requests, "review_submissions must be deleted before review_requests");
    assert.ok(jhaControls < jhaSteps && jhaSteps < jha, "JHA step controls/steps must go before assessments");
    assert.ok(jhaSignatures < jha, "JHA signatures must go before assessments");
    assert.ok(nullQuote < quotes, "jobs.quote_id must be nulled before quotes are deleted");
  });

  it("nulls videos.job_diary_entry_id before deleting a diary entry", () => {
    const videos = indexOfStmt(diaryDeleteSrc, "schema.videos");
    const diary = indexOfStmt(diaryDeleteSrc, "await db.delete(schema.jobDiaryEntries)");
    assert.ok(videos < diary, "videos must be unlinked before the diary entry is deleted");
    assert.match(diaryDeleteSrc, /schema\.photos/);
    assert.match(diaryDeleteSrc, /schema\.callRecords/);
  });

  it("routes single and bulk deletes through storage.deleteJob", () => {
    assert.match(storageSrc, /return await deleteJobRecords\(id\)/);
    assert.match(storageSrc, /const success = await this\.deleteJob\(jobId\)/);
  });
});

const TEST_DATABASE_URL =
  process.env.JOB_DELETE_TEST_DATABASE_URL ||
  "postgresql://inflow:inflow@127.0.0.1:5432/inflow_test";

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS jobs (
  id varchar PRIMARY KEY,
  business_id varchar,
  quote_id varchar,
  job_number text NOT NULL DEFAULT '0',
  address text NOT NULL DEFAULT 'Address not specified',
  status text NOT NULL DEFAULT 'quote'
);
CREATE TABLE IF NOT EXISTS quotes (
  id varchar PRIMARY KEY,
  business_id varchar,
  job_id varchar REFERENCES jobs(id)
);
ALTER TABLE jobs DROP CONSTRAINT IF EXISTS jobs_quote_id_quotes_id_fk;
ALTER TABLE jobs ADD CONSTRAINT jobs_quote_id_quotes_id_fk
  FOREIGN KEY (quote_id) REFERENCES quotes(id);
CREATE TABLE IF NOT EXISTS proposals (
  id varchar PRIMARY KEY,
  job_id varchar REFERENCES jobs(id),
  quote_id varchar REFERENCES quotes(id)
);
CREATE TABLE IF NOT EXISTS proposal_sections (
  id varchar PRIMARY KEY,
  proposal_id varchar REFERENCES proposals(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS invoices (
  id varchar PRIMARY KEY,
  job_id varchar REFERENCES jobs(id)
);
CREATE TABLE IF NOT EXISTS payments (
  id varchar PRIMARY KEY,
  job_id varchar REFERENCES jobs(id),
  proposal_id varchar REFERENCES proposals(id),
  invoice_id varchar REFERENCES invoices(id)
);
CREATE TABLE IF NOT EXISTS conversations (
  id varchar PRIMARY KEY,
  converted_to_quote_id varchar REFERENCES quotes(id)
);
CREATE TABLE IF NOT EXISTS tasks (
  id varchar PRIMARY KEY,
  linked_job_id varchar REFERENCES jobs(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS job_diary_entries (
  id varchar PRIMARY KEY,
  business_id varchar,
  job_id varchar NOT NULL REFERENCES jobs(id),
  entry_type text,
  title text,
  description text,
  content text,
  author_name text,
  author_role text,
  photos text[],
  photo_url text,
  weather_conditions text,
  equipment_used text[],
  time_spent integer,
  progress integer,
  tags text[],
  location text,
  is_private boolean,
  metadata jsonb,
  created_at timestamp,
  updated_at timestamp
);
CREATE TABLE IF NOT EXISTS photos (
  id varchar PRIMARY KEY,
  business_id varchar,
  job_id varchar REFERENCES jobs(id),
  job_diary_entry_id varchar REFERENCES job_diary_entries(id),
  proposal_section_id varchar REFERENCES proposal_sections(id)
);
CREATE TABLE IF NOT EXISTS videos (
  id varchar PRIMARY KEY,
  business_id varchar,
  job_id varchar REFERENCES jobs(id),
  job_diary_entry_id varchar REFERENCES job_diary_entries(id),
  proposal_section_id varchar REFERENCES proposal_sections(id)
);
CREATE TABLE IF NOT EXISTS call_records (
  id varchar PRIMARY KEY,
  business_id varchar,
  job_id varchar REFERENCES jobs(id),
  job_diary_entry_id varchar REFERENCES job_diary_entries(id)
);
CREATE TABLE IF NOT EXISTS job_staff_assignments (id varchar PRIMARY KEY, job_id varchar NOT NULL);
CREATE TABLE IF NOT EXISTS communications (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS activities (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS daily_job_notes (id varchar PRIMARY KEY, job_id varchar NOT NULL REFERENCES jobs(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS equipment_checkouts (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS generated_documents (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS inventory_transactions (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS jha_assessments (
  id varchar PRIMARY KEY,
  job_id varchar REFERENCES jobs(id)
);
CREATE TABLE IF NOT EXISTS jha_steps (
  id varchar PRIMARY KEY,
  assessment_id varchar NOT NULL REFERENCES jha_assessments(id)
);
CREATE TABLE IF NOT EXISTS jha_step_controls (
  id varchar PRIMARY KEY,
  step_id varchar NOT NULL REFERENCES jha_steps(id)
);
CREATE TABLE IF NOT EXISTS jha_signatures (
  id varchar PRIMARY KEY,
  assessment_id varchar NOT NULL REFERENCES jha_assessments(id)
);
CREATE TABLE IF NOT EXISTS review_requests (
  id varchar PRIMARY KEY,
  job_id varchar NOT NULL REFERENCES jobs(id)
);
CREATE TABLE IF NOT EXISTS review_submissions (
  id varchar PRIMARY KEY,
  request_id varchar NOT NULL REFERENCES review_requests(id),
  job_id varchar NOT NULL REFERENCES jobs(id)
);
CREATE TABLE IF NOT EXISTS reviews (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS risk_assessments (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS safety_incidents (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS tree_markers (id varchar PRIMARY KEY, job_id varchar NOT NULL REFERENCES jobs(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS pending_outbound_messages (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS near_miss_reports (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS near_miss_attachments (id varchar PRIMARY KEY, report_id varchar REFERENCES near_miss_reports(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS near_miss_witnesses (id varchar PRIMARY KEY, report_id varchar REFERENCES near_miss_reports(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS near_miss_actions (id varchar PRIMARY KEY, report_id varchar REFERENCES near_miss_reports(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS toolbox_talks (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS toolbox_talk_attendees (id varchar PRIMARY KEY, talk_id varchar REFERENCES toolbox_talks(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS prestart_checklists (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS swms_documents (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS swms_steps (id varchar PRIMARY KEY, swms_id varchar REFERENCES swms_documents(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS swms_signatures (id varchar PRIMARY KEY, swms_id varchar REFERENCES swms_documents(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS notifiable_events (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id));
CREATE TABLE IF NOT EXISTS invoice_job_allocations (id varchar PRIMARY KEY, job_id varchar NOT NULL REFERENCES jobs(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS supplier_invoices (id varchar PRIMARY KEY, job_id varchar REFERENCES jobs(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS job_site_maps (job_id varchar PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS job_timeline_links (job_id varchar PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS active_timers (id varchar PRIMARY KEY, job_id varchar NOT NULL REFERENCES jobs(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS job_checklist_completions (id varchar PRIMARY KEY, job_id varchar NOT NULL REFERENCES jobs(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS job_quoting_process_completions (id varchar PRIMARY KEY, job_id varchar NOT NULL REFERENCES jobs(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS job_role_completions (id varchar PRIMARY KEY, job_id varchar NOT NULL REFERENCES jobs(id) ON DELETE CASCADE);
`;

async function canConnect(): Promise<boolean> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  try {
    await client.connect();
    await client.query("select 1");
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

describe("job delete with diary photos", { skip: false }, () => {
  let pool: pg.Pool | undefined;
  let storage: typeof import("./storage.ts").storage | undefined;
  let dbReady = false;

  before(async () => {
    dbReady = await canConnect();
    if (!dbReady) return;

    process.env.DATABASE_URL = TEST_DATABASE_URL;
    process.env.DATABASE_DRIVER = "pg";

    pool = new pg.Pool({ connectionString: TEST_DATABASE_URL });
    await pool.query(SCHEMA_SQL);

    ({ storage } = await import("./storage.ts"));
  });

  after(async () => {
    await pool?.end();
  });

  async function resetJobGraph(ids: {
    jobId: string;
    diaryId: string;
    photoId: string;
    videoId: string;
    callId: string;
    quoteId: string;
    proposalId: string;
    sectionId: string;
    reviewRequestId: string;
    reviewSubmissionId: string;
    jhaId: string;
    jhaStepId: string;
    jhaControlId: string;
    jhaSignatureId: string;
  }) {
    assert.ok(pool);
    await pool.query("DELETE FROM photos");
    await pool.query("DELETE FROM videos");
    await pool.query("DELETE FROM call_records");
    await pool.query("DELETE FROM job_diary_entries");
    await pool.query("DELETE FROM review_submissions");
    await pool.query("DELETE FROM review_requests");
    await pool.query("DELETE FROM jha_step_controls");
    await pool.query("DELETE FROM jha_steps");
    await pool.query("DELETE FROM jha_signatures");
    await pool.query("DELETE FROM jha_assessments");
    await pool.query("DELETE FROM proposal_sections");
    await pool.query("DELETE FROM proposals");
    await pool.query("UPDATE jobs SET quote_id = NULL");
    await pool.query("DELETE FROM quotes");
    await pool.query("DELETE FROM jobs");

    await pool.query(
      `INSERT INTO jobs (id, job_number, quote_id) VALUES ($1, '4313', NULL)`,
      [ids.jobId],
    );
    await pool.query(`INSERT INTO quotes (id, job_id) VALUES ($1, $2)`, [ids.quoteId, ids.jobId]);
    await pool.query(`UPDATE jobs SET quote_id = $1 WHERE id = $2`, [ids.quoteId, ids.jobId]);
    await pool.query(
      `INSERT INTO job_diary_entries (id, job_id) VALUES ($1, $2)`,
      [ids.diaryId, ids.jobId],
    );
    await pool.query(
      `INSERT INTO proposals (id, job_id, quote_id) VALUES ($1, $2, $3)`,
      [ids.proposalId, ids.jobId, ids.quoteId],
    );
    await pool.query(
      `INSERT INTO proposal_sections (id, proposal_id) VALUES ($1, $2)`,
      [ids.sectionId, ids.proposalId],
    );
    await pool.query(
      `INSERT INTO photos (id, job_id, job_diary_entry_id, proposal_section_id)
       VALUES ($1, $2, $3, $4)`,
      [ids.photoId, ids.jobId, ids.diaryId, ids.sectionId],
    );
    await pool.query(
      `INSERT INTO videos (id, job_id, job_diary_entry_id) VALUES ($1, $2, $3)`,
      [ids.videoId, ids.jobId, ids.diaryId],
    );
    await pool.query(
      `INSERT INTO call_records (id, job_id, job_diary_entry_id) VALUES ($1, $2, $3)`,
      [ids.callId, ids.jobId, ids.diaryId],
    );
    await pool.query(
      `INSERT INTO review_requests (id, job_id) VALUES ($1, $2)`,
      [ids.reviewRequestId, ids.jobId],
    );
    await pool.query(
      `INSERT INTO review_submissions (id, request_id, job_id) VALUES ($1, $2, $3)`,
      [ids.reviewSubmissionId, ids.reviewRequestId, ids.jobId],
    );
    await pool.query(`INSERT INTO jha_assessments (id, job_id) VALUES ($1, $2)`, [ids.jhaId, ids.jobId]);
    await pool.query(`INSERT INTO jha_steps (id, assessment_id) VALUES ($1, $2)`, [ids.jhaStepId, ids.jhaId]);
    await pool.query(
      `INSERT INTO jha_step_controls (id, step_id) VALUES ($1, $2)`,
      [ids.jhaControlId, ids.jhaStepId],
    );
    await pool.query(
      `INSERT INTO jha_signatures (id, assessment_id) VALUES ($1, $2)`,
      [ids.jhaSignatureId, ids.jhaId],
    );
  }

  it("deletes a job whose photo, video, and call record point at a diary entry", async (t) => {
    if (!dbReady || !storage || !pool) {
      t.skip("local Postgres test database is not available");
      return;
    }

    const ids = {
      jobId: "job-diary-photo",
      diaryId: "diary-1",
      photoId: "photo-1",
      videoId: "video-1",
      callId: "call-1",
      quoteId: "quote-1",
      proposalId: "proposal-1",
      sectionId: "section-1",
      reviewRequestId: "review-req-1",
      reviewSubmissionId: "review-sub-1",
      jhaId: "jha-1",
      jhaStepId: "jha-step-1",
      jhaControlId: "jha-control-1",
      jhaSignatureId: "jha-sig-1",
    };
    await resetJobGraph(ids);

    const deleted = await storage.deleteJob(ids.jobId);
    assert.equal(deleted, true);

    const remaining = await pool.query(
      `SELECT
         (SELECT count(*) FROM jobs WHERE id = $1) AS jobs,
         (SELECT count(*) FROM job_diary_entries WHERE job_id = $1) AS diary,
         (SELECT count(*) FROM photos WHERE id = $2) AS photos,
         (SELECT count(*) FROM videos WHERE id = $3) AS videos,
         (SELECT count(*) FROM call_records WHERE id = $4) AS calls`,
      [ids.jobId, ids.photoId, ids.videoId, ids.callId],
    );
    assert.deepEqual(remaining.rows[0], {
      jobs: "0",
      diary: "0",
      photos: "0",
      videos: "0",
      calls: "0",
    });
  });

  it("bulk-deletes a job that has a diary-linked photo", async (t) => {
    if (!dbReady || !storage || !pool) {
      t.skip("local Postgres test database is not available");
      return;
    }

    const ids = {
      jobId: "job-bulk-diary-photo",
      diaryId: "diary-bulk-1",
      photoId: "photo-bulk-1",
      videoId: "video-bulk-1",
      callId: "call-bulk-1",
      quoteId: "quote-bulk-1",
      proposalId: "proposal-bulk-1",
      sectionId: "section-bulk-1",
      reviewRequestId: "review-req-bulk-1",
      reviewSubmissionId: "review-sub-bulk-1",
      jhaId: "jha-bulk-1",
      jhaStepId: "jha-step-bulk-1",
      jhaControlId: "jha-control-bulk-1",
      jhaSignatureId: "jha-sig-bulk-1",
    };
    await resetJobGraph(ids);

    const result = await storage.bulkDeleteJobs([ids.jobId]);
    assert.equal(result.failed, 0, result.errors.join("; "));
    assert.equal(result.deleted, 1);

    const remaining = await pool.query(`SELECT count(*) AS jobs FROM jobs WHERE id = $1`, [ids.jobId]);
    assert.equal(remaining.rows[0].jobs, "0");
  });

  it("deletes a diary entry after unlinking a photo that still points at it", async (t) => {
    if (!dbReady || !storage || !pool) {
      t.skip("local Postgres test database is not available");
      return;
    }

    const jobId = "job-diary-entry-delete";
    const diaryId = "diary-entry-delete";
    const photoId = "photo-diary-entry-delete";
    await pool.query("DELETE FROM photos");
    await pool.query("DELETE FROM videos");
    await pool.query("DELETE FROM call_records");
    await pool.query("DELETE FROM job_diary_entries");
    await pool.query("DELETE FROM jobs WHERE id = $1", [jobId]);
    await pool.query(`INSERT INTO jobs (id, job_number) VALUES ($1, '9001')`, [jobId]);
    await pool.query(`INSERT INTO job_diary_entries (id, job_id) VALUES ($1, $2)`, [diaryId, jobId]);
    await pool.query(
      `INSERT INTO photos (id, job_id, job_diary_entry_id) VALUES ($1, $2, $3)`,
      [photoId, jobId, diaryId],
    );
    await pool.query(
      `INSERT INTO videos (id, job_id, job_diary_entry_id) VALUES ($1, $2, $3)`,
      ["video-diary-entry-delete", jobId, diaryId],
    );

    const deleted = await storage.deleteJobDiaryEntry(diaryId);
    assert.equal(deleted, true);

    const photo = await pool.query(
      `SELECT job_diary_entry_id FROM photos WHERE id = $1`,
      [photoId],
    );
    const video = await pool.query(
      `SELECT job_diary_entry_id FROM videos WHERE id = $1`,
      ["video-diary-entry-delete"],
    );
    assert.equal(photo.rows[0].job_diary_entry_id, null);
    assert.equal(video.rows[0].job_diary_entry_id, null);
  });
});
