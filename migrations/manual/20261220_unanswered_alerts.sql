-- Unanswered lead / inbox alerts. Additive only. Defaults keep the feature off.
-- Boot migration "unanswered-lead-inbox-alerts" in server/schemaMigrations.ts
-- applies the same SQL on startup.
--
-- Do not run db:push. Apply on production only with the owner's approval if
-- boot migration is not how this database is updated.

ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS unanswered_alerts_enabled boolean DEFAULT false;
ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS unanswered_alert_sla_minutes integer DEFAULT 120;
ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS unanswered_alert_channel text DEFAULT 'email';
ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS unanswered_alert_email text DEFAULT '';
ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS unanswered_alert_phone text DEFAULT '';
ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS unanswered_alert_hours jsonb DEFAULT '{"sun":{"enabled":false,"start":"08:00","end":"18:00"},"mon":{"enabled":true,"start":"08:00","end":"18:00"},"tue":{"enabled":true,"start":"08:00","end":"18:00"},"wed":{"enabled":true,"start":"08:00","end":"18:00"},"thu":{"enabled":true,"start":"08:00","end":"18:00"},"fri":{"enabled":true,"start":"08:00","end":"18:00"},"sat":{"enabled":false,"start":"08:00","end":"18:00"}}'::jsonb;

CREATE TABLE IF NOT EXISTS unanswered_alert_log (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id varchar NOT NULL,
  conversation_id varchar,
  lead_id varchar,
  inbound_message_id varchar,
  alerted_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS unanswered_alert_log_conv_inbound_uidx
  ON unanswered_alert_log (business_id, conversation_id, inbound_message_id)
  WHERE conversation_id IS NOT NULL AND inbound_message_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS unanswered_alert_log_lead_uidx
  ON unanswered_alert_log (business_id, lead_id)
  WHERE lead_id IS NOT NULL AND conversation_id IS NULL;

CREATE INDEX IF NOT EXISTS unanswered_alert_log_business_idx
  ON unanswered_alert_log (business_id, alerted_at DESC);

-- Tenant isolation. Same postChecks as the boot migration: ENABLE (not FORCE)
-- RLS + the standard tenant_isolation policy, and grant app_tenant when that
-- role exists. Idempotent so a table that already exists without RLS is covered.
ALTER TABLE unanswered_alert_log ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy
     WHERE polname = 'tenant_isolation'
       AND polrelid = 'unanswered_alert_log'::regclass
  ) THEN
    CREATE POLICY tenant_isolation ON unanswered_alert_log
      USING (business_id = nullif(current_setting('app.current_business', true), ''))
      WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''));
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON unanswered_alert_log TO app_tenant;
  END IF;
END $$;
