-- Warrant of Fitness expiry and Road User Charges distance tracking on equipment.
--
-- Adds wof_expiry_date plus pays_ruc / licence end km / current odometer on
-- equipment, an odometer reading history (pre-start, manual, RUC purchase),
-- and a ruc_purchases ledger. Idempotent. Also applied at boot by the
-- "vehicle-wof-ruc" migration in server/schemaMigrations.ts.
--
-- Do not run db:push. Apply this on dev, then production, only with the
-- owner's approval (Neon SQL editor is fine). Run as ONE block.

ALTER TABLE equipment ADD COLUMN IF NOT EXISTS wof_expiry_date timestamp;
ALTER TABLE equipment ADD COLUMN IF NOT EXISTS pays_ruc boolean NOT NULL DEFAULT false;
ALTER TABLE equipment ADD COLUMN IF NOT EXISTS ruc_licence_end_km integer;
ALTER TABLE equipment ADD COLUMN IF NOT EXISTS current_odometer_km integer;
ALTER TABLE equipment ADD COLUMN IF NOT EXISTS odometer_updated_at timestamp;

CREATE TABLE IF NOT EXISTS equipment_odometer_readings (
  business_id varchar,
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_id varchar NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  km integer NOT NULL,
  read_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  source text NOT NULL,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS equipment_odometer_readings_equipment_idx
  ON equipment_odometer_readings (equipment_id, read_at);

CREATE TABLE IF NOT EXISTS ruc_purchases (
  business_id varchar,
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_id varchar NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  licence_end_km integer NOT NULL,
  cost numeric(10, 2),
  purchase_date timestamp,
  odometer_km integer,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ruc_purchases_equipment_idx
  ON ruc_purchases (equipment_id, created_at);

ALTER TABLE equipment_odometer_readings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON equipment_odometer_readings;
CREATE POLICY tenant_isolation ON equipment_odometer_readings
  USING (business_id = nullif(current_setting('app.current_business', true), ''))
  WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''));

ALTER TABLE ruc_purchases ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON ruc_purchases;
CREATE POLICY tenant_isolation ON ruc_purchases
  USING (business_id = nullif(current_setting('app.current_business', true), ''))
  WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''));

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON equipment_odometer_readings TO app_tenant;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ruc_purchases TO app_tenant;
  END IF;
END $$;
