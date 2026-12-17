-- Daily crew board (Dispatch → Crews).
--
-- crew_days: one named, coloured crew for one Pacific/Auckland date.
-- crew_members: who is on that crew, optionally only between from_time and
--   to_time (HH:MM, to_time exclusive) so one person can change crews at 1pm.
-- crew_merges: "Crew 1 joins Crew 2 from 13:00".
-- crew_default_setups: one saved usual-crews layout per business.
--
-- Who is on a job is NOT stored here. Assigning a job still writes
-- jobs.assigned_to, jobs.assigned_team, jobs.assigned_staff_ids and
-- job_staff_assignments, which schedules, Today, and timesheets already read.
--
-- Idempotent. Also applied at boot by the "crew-board-tables" migration in
-- server/schemaMigrations.ts.
--
-- Do not run db:push. Boot migration applies this on deploy. Apply by hand
-- only with the owner's approval if boot migration is not how this database
-- is updated.

CREATE TABLE IF NOT EXISTS crew_days (
  business_id varchar,
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  nz_date text NOT NULL,
  name text NOT NULL,
  color text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS crew_members (
  business_id varchar,
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_day_id varchar NOT NULL REFERENCES crew_days(id) ON DELETE CASCADE,
  employee_id varchar NOT NULL,
  from_time text,
  to_time text,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE crew_members ADD COLUMN IF NOT EXISTS from_time text;
ALTER TABLE crew_members ADD COLUMN IF NOT EXISTS to_time text;

CREATE TABLE IF NOT EXISTS crew_merges (
  business_id varchar,
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  nz_date text NOT NULL,
  from_crew_day_id varchar NOT NULL REFERENCES crew_days(id) ON DELETE CASCADE,
  into_crew_day_id varchar NOT NULL REFERENCES crew_days(id) ON DELETE CASCADE,
  from_time text NOT NULL,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE crew_merges ADD COLUMN IF NOT EXISTS from_time text;

CREATE TABLE IF NOT EXISTS crew_default_setups (
  business_id varchar NOT NULL,
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL DEFAULT 'Usual crews',
  crews jsonb NOT NULL,
  updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS crew_days_business_date_idx ON crew_days (business_id, nz_date);
CREATE INDEX IF NOT EXISTS crew_members_crew_day_idx ON crew_members (crew_day_id);
CREATE INDEX IF NOT EXISTS crew_members_employee_idx ON crew_members (employee_id);
CREATE INDEX IF NOT EXISTS crew_merges_business_date_idx ON crew_merges (business_id, nz_date);
CREATE UNIQUE INDEX IF NOT EXISTS crew_default_setups_business_uniq ON crew_default_setups (business_id);
