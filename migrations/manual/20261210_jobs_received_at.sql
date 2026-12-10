-- When a work order was received.
--
-- Email-job create (POST /api/integrations/email-jobs) stores the email Date
-- header here. If the caller omits receivedAt, that insert stores the same
-- instant as the job card's created_at. Older rows stay null; the council
-- turnaround report falls back to created_at. No backfill, no default.
--
-- Idempotent. Also applied at boot by the "jobs-received-at" migration in
-- server/schemaMigrations.ts.
--
-- Do not run db:push. Apply on dev, then production, only with the owner's
-- approval if boot migration is not how this database is updated.

ALTER TABLE jobs ADD COLUMN IF NOT EXISTS received_at timestamp;
