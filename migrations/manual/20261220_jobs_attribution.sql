-- UTM / click-ID attribution on jobs, plus mapped lead source on conversations.
--
-- Additive only. Existing rows stay null. Boot migration
-- "jobs-conversations-attribution" in server/schemaMigrations.ts applies the
-- same SQL on startup.
--
-- Do not run db:push. Apply on production only with the owner's approval if
-- boot migration is not how this database is updated.

ALTER TABLE jobs ADD COLUMN IF NOT EXISTS utm_source text;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS utm_medium text;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS utm_campaign text;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS utm_content text;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS utm_term text;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS gclid text;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS fbclid text;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS landing_page_url text;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS source_conversation_id varchar;

ALTER TABLE conversations ADD COLUMN IF NOT EXISTS lead_source text;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS attribution jsonb;
