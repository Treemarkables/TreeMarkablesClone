/**
 * Run:
 *   DATABASE_URL=postgresql://inflow:inflow@127.0.0.1:5432/inflow_test \
 *   DATABASE_DRIVER=pg \
 *   npx tsx --test server/unansweredAlertRlsMigration.test.ts
 *
 * Source checks always run. The live migration cases need DATABASE_URL and skip
 * otherwise so a checkout without Postgres still typechecks the rest of the suite.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import pg from "pg";

const migrationsSrc = readFileSync(new URL("./schemaMigrations.ts", import.meta.url), "utf8");
const manualSql = readFileSync(
  new URL("../migrations/manual/20261220_unanswered_alerts.sql", import.meta.url),
  "utf8",
);

function migrationBlock(source: string, name: string): string {
  const start = source.indexOf(`name: "${name}"`);
  assert.notEqual(start, -1, `missing migration ${name}`);
  const next = source.indexOf(`name: "`, start + 1);
  return next === -1 ? source.slice(start) : source.slice(start, next);
}

function createdBusinessIdTables(source: string): string[] {
  const tables: string[] = [];
  const re = /CREATE TABLE IF NOT EXISTS (\w+) \(/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    const from = match.index;
    const end = source.indexOf("`", from);
    const body = end === -1 ? source.slice(from) : source.slice(from, end);
    if (/\bbusiness_id\b/.test(body)) tables.push(match[1]);
  }
  return tables;
}

describe("unanswered_alert_log RLS source coverage", () => {
  it("boot migration enables RLS, creates tenant_isolation, and grants app_tenant", () => {
    const block = migrationBlock(migrationsSrc, "unanswered-lead-inbox-alerts");
    assert.match(block, /postChecks:/);
    assert.match(block, /ALTER TABLE unanswered_alert_log ENABLE ROW LEVEL SECURITY/);
    assert.match(block, /CREATE POLICY tenant_isolation ON unanswered_alert_log/);
    assert.match(
      block,
      /business_id = nullif\(current_setting\('app.current_business', true\), ''\)/,
    );
    assert.match(block, /GRANT SELECT, INSERT, UPDATE, DELETE ON unanswered_alert_log TO app_tenant/);
  });

  it("manual SQL matches the boot RLS postChecks", () => {
    assert.match(manualSql, /ALTER TABLE unanswered_alert_log ENABLE ROW LEVEL SECURITY/);
    assert.match(manualSql, /CREATE POLICY tenant_isolation ON unanswered_alert_log/);
    assert.match(
      manualSql,
      /business_id = nullif\(current_setting\('app.current_business', true\), ''\)/,
    );
    assert.match(manualSql, /GRANT SELECT, INSERT, UPDATE, DELETE ON unanswered_alert_log TO app_tenant/);
  });

  it("every boot-created business_id table has RLS enablement in schemaMigrations", () => {
    const tables = createdBusinessIdTables(migrationsSrc);
    assert.ok(tables.includes("unanswered_alert_log"));
    assert.ok(tables.includes("customer_chase_sends"));
    assert.ok(tables.includes("marketing_library_items"));
    const missing = tables.filter((table) => {
      const enabledDirectly = migrationsSrc.includes(
        `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`,
      );
      // Loop-based postChecks quote the table name, e.g. for (const t of ["crew_days", ...]).
      const enabledInLoop = new RegExp(`["']${table}["']`).test(migrationsSrc);
      return !enabledDirectly && !enabledInLoop;
    });
    assert.deepEqual(missing, []);
  });
});

const DATABASE_URL = process.env.DATABASE_URL;
const live = DATABASE_URL ? describe : describe.skip;

live("unanswered_alert_log RLS boot migration", () => {
  const pool = new pg.Pool({ connectionString: DATABASE_URL, ssl: false });

  async function rlsState() {
    const res = await pool.query(`
      SELECT c.relrowsecurity AS rls_on,
             EXISTS(
               SELECT 1 FROM pg_policy p
                WHERE p.polrelid = c.oid AND p.polname = 'tenant_isolation'
             ) AS has_policy
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
       WHERE c.relname = 'unanswered_alert_log'`);
    return res.rows[0] as { rls_on: boolean; has_policy: boolean } | undefined;
  }

  async function runUnansweredMigration() {
    const { SCHEMA_MIGRATIONS } = await import("./schemaMigrations.ts");
    const migration = SCHEMA_MIGRATIONS.find((m) => m.name === "unanswered-lead-inbox-alerts");
    assert.ok(migration, "unanswered-lead-inbox-alerts migration missing");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const stmt of migration.statements) {
        await client.query(stmt);
      }
      if (migration.postChecks) await migration.postChecks(client);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  before(async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS business_settings (id serial PRIMARY KEY)`);
    await pool.query(`DROP TABLE IF EXISTS unanswered_alert_log`);
    await pool.query(`
      CREATE TABLE unanswered_alert_log (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        business_id varchar NOT NULL,
        conversation_id varchar,
        lead_id varchar,
        inbound_message_id varchar,
        alerted_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`);
    await pool.query(`ALTER TABLE unanswered_alert_log DISABLE ROW LEVEL SECURITY`);
  });

  after(async () => {
    await pool.end();
  });

  it("covers an existing table that shipped without RLS, matching the production crash", async () => {
    const before = await rlsState();
    assert.equal(before?.rls_on, false);
    assert.equal(before?.has_policy, false);

    await runUnansweredMigration();

    const after = await rlsState();
    assert.equal(after?.rls_on, true);
    assert.equal(after?.has_policy, true);

    const grant = await pool.query(`
      SELECT 1
        FROM information_schema.role_table_grants
       WHERE table_schema = 'public'
         AND table_name = 'unanswered_alert_log'
         AND grantee = 'app_tenant'
         AND privilege_type = 'SELECT'`);
    assert.equal(grant.rowCount, 1);
  });

  it("is idempotent on a second boot", async () => {
    await runUnansweredMigration();
    const after = await rlsState();
    assert.equal(after?.rls_on, true);
    assert.equal(after?.has_policy, true);

    const policies = await pool.query(`
      SELECT polname FROM pg_policy
       WHERE polrelid = 'unanswered_alert_log'::regclass`);
    assert.equal(policies.rowCount, 1);
    assert.equal(policies.rows[0].polname, "tenant_isolation");
  });

  it("also isolates a fresh CREATE TABLE on an empty database", async () => {
    await pool.query(`DROP TABLE IF EXISTS unanswered_alert_log`);
    await runUnansweredMigration();
    const after = await rlsState();
    assert.equal(after?.rls_on, true);
    assert.equal(after?.has_policy, true);
  });

  it("manual SQL enables RLS on an existing table and is safe to re-run", async () => {
    await pool.query(`DROP TABLE IF EXISTS unanswered_alert_log`);
    await pool.query(`
      CREATE TABLE unanswered_alert_log (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        business_id varchar NOT NULL,
        conversation_id varchar,
        lead_id varchar,
        inbound_message_id varchar,
        alerted_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`);
    const before = await rlsState();
    assert.equal(before?.rls_on, false);
    assert.equal(before?.has_policy, false);

    await pool.query(manualSql);
    await pool.query(manualSql);

    const after = await rlsState();
    assert.equal(after?.rls_on, true);
    assert.equal(after?.has_policy, true);
  });
});
