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
