-- Marketing Library: branded before/after masters.
-- Empty table. No backfill. No customer name, phone, or street address columns.
-- The same statements are in server/schemaMigrations.ts ("marketing-library-items")
-- and run on server boot. Do not apply this against production until approved.
-- This file is the review copy. Do not run db:push for it.

CREATE TABLE IF NOT EXISTS marketing_library_items (
  business_id varchar NOT NULL,
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id varchar NOT NULL,
  job_number text NOT NULL DEFAULT '',
  work_type text NOT NULL DEFAULT '',
  suburb text NOT NULL DEFAULT '',
  caption text NOT NULL DEFAULT '',
  caption_source text NOT NULL DEFAULT 'template',
  status text NOT NULL DEFAULT 'new',
  side_by_side_url text NOT NULL,
  stacked_url text NOT NULL,
  before_original_url text NOT NULL,
  after_original_url text NOT NULL,
  before_source_url text NOT NULL,
  after_source_url text NOT NULL,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS marketing_library_pair_uniq
  ON marketing_library_items (business_id, before_source_url, after_source_url);

CREATE INDEX IF NOT EXISTS marketing_library_business_updated_idx
  ON marketing_library_items (business_id, updated_at);
