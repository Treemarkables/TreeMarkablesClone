-- Link job cards to the Equipment register.
--
-- job_equipment stores the gear a job needs: a register row (equipment_id)
-- or free-text gear that is not in the register (other_label). One of those
-- is set, never both. jobs.equipment_links_backfilled marks jobs whose links
-- are the full set, so older text on jobs.equipment is not put back after
-- someone clears it.
--
-- Idempotent. The same DDL runs at boot from the "job-equipment-links"
-- migration in server/schemaMigrations.ts. That boot step also copies
-- existing jobs.equipment / equipment_checklist text into job_equipment
-- (exact name, exact rego, or a unique whole-phrase name; everything else
-- stays as other_label). This file is the DDL only.
--
-- Do not run db:push. Apply on dev, then production, only with the owner's
-- approval. Run as ONE block.

ALTER TABLE jobs ADD COLUMN IF NOT EXISTS equipment_links_backfilled boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS job_equipment (
  business_id varchar,
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id varchar NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  equipment_id varchar REFERENCES equipment(id) ON DELETE CASCADE,
  other_label text,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'job_equipment_target_chk'
  ) THEN
    ALTER TABLE job_equipment ADD CONSTRAINT job_equipment_target_chk CHECK (
      (equipment_id IS NOT NULL AND other_label IS NULL)
      OR (equipment_id IS NULL AND other_label IS NOT NULL AND length(btrim(other_label)) > 0)
    );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS job_equipment_job_idx ON job_equipment (job_id);
CREATE INDEX IF NOT EXISTS job_equipment_equipment_idx ON job_equipment (equipment_id);
CREATE INDEX IF NOT EXISTS job_equipment_business_idx ON job_equipment (business_id);

CREATE UNIQUE INDEX IF NOT EXISTS job_equipment_job_item_uniq
  ON job_equipment (job_id, equipment_id)
  WHERE equipment_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS job_equipment_job_other_uniq
  ON job_equipment (job_id, lower(other_label))
  WHERE other_label IS NOT NULL;

ALTER TABLE job_equipment ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON job_equipment;
CREATE POLICY tenant_isolation ON job_equipment
  USING (business_id = nullif(current_setting('app.current_business', true), ''))
  WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''));

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON job_equipment TO app_tenant;
  END IF;
END $$;
