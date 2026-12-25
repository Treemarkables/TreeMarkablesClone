// ============================================================================
// Boot-time idempotent schema migrations ("self-healing schema").
//
// When a code change adds a new column or table, add the corresponding SQL here
// (use `IF NOT EXISTS` / pre-checks so it's safe to re-run). The runtime calls
// `ensureSchemaUpToDate()` once at startup, so a fresh deploy makes the production
// database catch up automatically — no manual Neon console step. This is what
// would have prevented the deposit-column and billing-table scrambles where the
// deployed code outran the prod DB schema.
//
// Rules:
// - Append-only. Past migrations stay; new ones are added at the bottom.
// - Strictly idempotent: re-running must be a no-op (every boot re-runs them).
// - Strictly additive: NO DROP, NO DELETE, NO type-changing ALTER COLUMN.
//   Anything destructive belongs in a manual one-shot script.
// - Each migration runs inside its own transaction.
// ============================================================================
import type { PoolClient } from "pg";
import { pool } from "./db";
import { TREEMARKABLES_BUSINESS_IDS } from "../shared/roleChecklistAccess";
import { planUntouchedDraftRefresh } from "../shared/quoteFollowUps";

interface Migration {
  // Stable name shown in logs. Append-only — do not rename existing entries.
  name: string;
  // Statements executed inside a single transaction, in order.
  statements: string[];
  // Optional follow-ups for things plain `IF NOT EXISTS` can't express
  // (RLS policies, FK constraints) — must be idempotent via pg_catalog pre-checks.
  postChecks?: (client: PoolClient) => Promise<void>;
}

const MIGRATIONS: Migration[] = [
  {
    // Proposal-deposit feature columns (shipped in code; missing on prod until now).
    name: "business-settings-deposit-columns",
    statements: [
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS default_deposit_type text DEFAULT 'none'`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS default_deposit_value numeric(10,2) DEFAULT '0.00'`,
    ],
  },
  {
    // Subscription billing schema (plans + add-ons catalog, tenant-scoped subscriptions).
    name: "subscription-billing-tables",
    statements: [
      `CREATE TABLE IF NOT EXISTS subscription_plans (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        key text NOT NULL UNIQUE, name text NOT NULL,
        stripe_price_id text, price_nzd numeric(10,2) NOT NULL DEFAULT 0,
        interval text NOT NULL DEFAULT 'month', active_job_cap integer,
        sms_cap integer, ai_action_cap integer,
        is_active boolean NOT NULL DEFAULT true, sort_order integer NOT NULL DEFAULT 0,
        created_at timestamp DEFAULT now())`,
      `CREATE TABLE IF NOT EXISTS add_ons (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        key text NOT NULL UNIQUE, name text NOT NULL, stripe_price_id text,
        price_nzd numeric(10,2), billing_type text NOT NULL DEFAULT 'flat',
        is_active boolean NOT NULL DEFAULT true)`,
      `CREATE TABLE IF NOT EXISTS subscriptions (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        business_id varchar NOT NULL REFERENCES businesses(id),
        plan_id varchar REFERENCES subscription_plans(id),
        stripe_customer_id text, stripe_subscription_id text,
        status text NOT NULL DEFAULT 'active', current_period_end timestamp,
        cancel_at_period_end boolean NOT NULL DEFAULT false, trial_end timestamp,
        created_at timestamp DEFAULT now(), updated_at timestamp DEFAULT now())`,
      `CREATE TABLE IF NOT EXISTS business_add_ons (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        business_id varchar NOT NULL REFERENCES businesses(id),
        add_on_id varchar REFERENCES add_ons(id),
        status text NOT NULL DEFAULT 'active', stripe_subscription_item_id text,
        activated_at timestamp DEFAULT now())`,
      `INSERT INTO subscription_plans (key, name, stripe_price_id, price_nzd, active_job_cap, sms_cap, ai_action_cap, sort_order) VALUES
        ('freemium','Freemium', NULL, 0, 15, 0, 0, 0),
        ('crew','Crew', 'price_1Tf0Z6LboGXT31TYwrPjNonb', 89, 75, 200, 75, 1),
        ('business','Business', 'price_1Tf0Z7LboGXT31TYR2GirPLw', 150, NULL, 600, 250, 2)
        ON CONFLICT (key) DO NOTHING`,
    ],
    postChecks: async (client) => {
      // RLS isolation + grants only when the app_tenant role exists (RLS-enabled
      // deployments). Each step is guarded so the whole thing re-runs as a no-op.
      const role = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      if (role.rowCount === 0) return;
      await client.query(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON subscription_plans, add_ons, subscriptions, business_add_ons TO app_tenant`,
      );
      for (const t of ["subscriptions", "business_add_ons"]) {
        await client.query(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
        const pol = await client.query(
          `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = $1::regclass LIMIT 1`,
          [t],
        );
        if (pol.rowCount === 0) {
          await client.query(
            `CREATE POLICY tenant_isolation ON ${t}
               USING (business_id = nullif(current_setting('app.current_business', true), ''))
               WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
          );
        }
      }
    },
  },
  {
    // AI voice agent (inbound IVR triage) settings + add-on catalog entry.
    name: "business-settings-voice-agent-columns",
    statements: [
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_enabled boolean DEFAULT false`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_greeting text DEFAULT 'Thanks for calling {businessName}. For a quick quote with our A.I. assistant, press 1. To speak to {ownerName}, press 2.'`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_voice text DEFAULT 'marin'`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_extra_instructions text DEFAULT ''`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_max_minutes integer DEFAULT 10`,
      `INSERT INTO add_ons (key, name, billing_type) VALUES ('voice_agent', 'AI Voice Agent', 'flat')
        ON CONFLICT (key) DO NOTHING`,
    ],
  },
  {
    // Shared AI knowledge document (Settings → AI Knowledge), injected into
    // AI prompts via buildBusinessKnowledgeBlock().
    name: "business-settings-ai-knowledge-column",
    statements: [
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS ai_knowledge text DEFAULT ''`,
    ],
  },
  {
    // Call recording add-on catalog entry — first gated add-on (calls sidebar/page/API
    // gate on addon:call_recording). Purchase path ships later; comped businesses get
    // it via resolveEntitlements.
    name: "add-on-call-recording",
    statements: [
      `INSERT INTO add_ons (key, name, billing_type) VALUES ('call_recording', 'Call Recording', 'flat')
        ON CONFLICT (key) DO NOTHING`,
    ],
  },
  {
    // ServiceM8 migration (Settings → Import & Migration): job-level import
    // provenance + source id so re-running an import dedups instead of duplicating.
    // Mirrors the columns customers has had since the original TM import.
    name: "jobs-import-source-columns",
    statements: [
      `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS import_source text DEFAULT 'manual'`,
      `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS external_id text`,
    ],
  },
  {
    // ServiceM8 import run lock + progress, shared across app instances.
    // The app runs 2 instances — an in-memory guard let overlapping runs start
    // (each blind to the other's), which duplicated every record ~11x on the
    // first real migration. One row per business: `running` is the lock,
    // `progress` the live state the status endpoint reports.
    name: "servicem8-import-runs-table",
    statements: [
      `CREATE TABLE IF NOT EXISTS servicem8_import_runs (
        business_id varchar PRIMARY KEY REFERENCES businesses(id),
        running boolean NOT NULL DEFAULT false,
        progress jsonb,
        started_at timestamp,
        finished_at timestamp,
        updated_at timestamp DEFAULT now()
      )`,
    ],
    postChecks: async (client) => {
      const role = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      if (role.rowCount === 0) return;
      await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON servicem8_import_runs TO app_tenant`);
      await client.query(`ALTER TABLE servicem8_import_runs ENABLE ROW LEVEL SECURITY`);
      const pol = await client.query(
        `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = 'servicem8_import_runs'::regclass LIMIT 1`,
      );
      if (pol.rowCount === 0) {
        await client.query(
          `CREATE POLICY tenant_isolation ON servicem8_import_runs
             USING (business_id = nullif(current_setting('app.current_business', true), ''))
             WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
        );
      }
    },
  },
  {
    // Per-tenant job numbering (owner decision 2026-07-13): job numbers become
    // unique PER BUSINESS instead of globally, so one tenant's activity (or a
    // bulk migration) no longer inflates everyone else's numbers. The composite
    // index goes in FIRST; only then is the legacy global constraint dropped in
    // postChecks (globally-unique data always satisfies the composite, so the
    // create can't fail and there is never a window without uniqueness).
    // NOTE: the drop is a deliberate exception to the "strictly additive" rule —
    // it removes a CONSTRAINT (schema shape), never data, and is guarded +
    // idempotent via pg_catalog discovery (the constraint's name varies by how
    // the DB was provisioned).
    name: "jobs-per-tenant-numbering",
    statements: [
      `CREATE UNIQUE INDEX IF NOT EXISTS jobs_business_job_number_uniq ON jobs (business_id, job_number)`,
    ],
    postChecks: async (client) => {
      // Unique CONSTRAINTS on exactly (job_number)
      const cons = await client.query(`
        SELECT c.conname FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        WHERE t.relname = 'jobs' AND c.contype = 'u' AND array_length(c.conkey, 1) = 1
          AND (SELECT a.attname FROM pg_attribute a WHERE a.attrelid = t.oid AND a.attnum = c.conkey[1]) = 'job_number'
      `);
      for (const row of cons.rows) {
        await client.query(`ALTER TABLE jobs DROP CONSTRAINT "${row.conname}"`);
      }
      // Plain unique INDEXES on exactly (job_number) not backed by a constraint
      const idx = await client.query(`
        SELECT i.relname FROM pg_index x
        JOIN pg_class i ON i.oid = x.indexrelid
        JOIN pg_class t ON t.oid = x.indrelid
        WHERE t.relname = 'jobs' AND x.indisunique AND x.indnatts = 1
          AND i.relname <> 'jobs_business_job_number_uniq'
          AND (SELECT a.attname FROM pg_attribute a WHERE a.attrelid = t.oid AND a.attnum = x.indkey[0]) = 'job_number'
          AND NOT EXISTS (SELECT 1 FROM pg_constraint pc WHERE pc.conindid = x.indexrelid)
      `);
      for (const row of idx.rows) {
        await client.query(`DROP INDEX "${row.relname}"`);
      }
    },
  },
  {
    // Per-business job-number floor (gap-fill). A row here switches a business's
    // numberer from max+1 to "lowest free number ≥ floor", so numbering can
    // resume from a known-good point after the old shared sequence inflated it —
    // without renumbering real jobs already sent to customers. Only businesses
    // that need it get a row (set manually); everyone else is unaffected.
    name: "job-number-floors-table",
    statements: [
      `CREATE TABLE IF NOT EXISTS job_number_floors (
        business_id varchar PRIMARY KEY REFERENCES businesses(id),
        floor integer NOT NULL,
        note text,
        created_at timestamp DEFAULT now()
      )`,
    ],
    postChecks: async (client) => {
      const role = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      if (role.rowCount === 0) return;
      await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON job_number_floors TO app_tenant`);
      await client.query(`ALTER TABLE job_number_floors ENABLE ROW LEVEL SECURITY`);
      const pol = await client.query(
        `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = 'job_number_floors'::regclass LIMIT 1`,
      );
      if (pol.rowCount === 0) {
        await client.query(
          `CREATE POLICY tenant_isolation ON job_number_floors
             USING (business_id = nullif(current_setting('app.current_business', true), ''))
             WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
        );
      }
    },
  },
  {
    // Per-tenant quote + invoice numbering (mirrors jobs-per-tenant-numbering).
    // Quote numbers come from getNextQuoteNumber (now per-business); invoice
    // numbers derive from the job number (already per-tenant since #417), so two
    // tenants can legitimately share "4048". Composite indexes go in FIRST, then
    // the legacy global unique constraints/indexes are dropped (globally-unique
    // data always satisfies the composite → no unprotected window). The drops are
    // the same documented exception to additive-only as the jobs migration, and
    // are guarded + idempotent via pg_catalog discovery (constraint names vary).
    name: "quotes-invoices-per-tenant-numbering",
    statements: [
      `CREATE UNIQUE INDEX IF NOT EXISTS quotes_business_quote_number_uniq ON quotes (business_id, quote_number)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS invoices_business_invoice_number_uniq ON invoices (business_id, invoice_number)`,
    ],
    postChecks: async (client) => {
      for (const [tbl, col, keep] of [
        ["quotes", "quote_number", "quotes_business_quote_number_uniq"],
        ["invoices", "invoice_number", "invoices_business_invoice_number_uniq"],
      ] as const) {
        // Drop unique CONSTRAINTS on exactly (col)
        const cons = await client.query(
          `SELECT c.conname FROM pg_constraint c
           JOIN pg_class t ON t.oid = c.conrelid
           WHERE t.relname = $1 AND c.contype = 'u' AND array_length(c.conkey, 1) = 1
             AND (SELECT a.attname FROM pg_attribute a WHERE a.attrelid = t.oid AND a.attnum = c.conkey[1]) = $2`,
          [tbl, col],
        );
        for (const row of cons.rows) {
          await client.query(`ALTER TABLE ${tbl} DROP CONSTRAINT "${row.conname}"`);
        }
        // Drop plain unique INDEXES on exactly (col) not backed by a constraint
        const idx = await client.query(
          `SELECT i.relname FROM pg_index x
           JOIN pg_class i ON i.oid = x.indexrelid
           JOIN pg_class t ON t.oid = x.indrelid
           WHERE t.relname = $1 AND x.indisunique AND x.indnatts = 1
             AND i.relname <> $3
             AND (SELECT a.attname FROM pg_attribute a WHERE a.attrelid = t.oid AND a.attnum = x.indkey[0]) = $2
             AND NOT EXISTS (SELECT 1 FROM pg_constraint pc WHERE pc.conindid = x.indexrelid)`,
          [tbl, col, keep],
        );
        for (const row of idx.rows) {
          await client.query(`DROP INDEX "${row.relname}"`);
        }
      }
    },
  },
  {
    // Safety-module tenant isolation (2026-07-14 audit H3). These tables hold
    // SWMS docs, worker signatures, licence PII and notifiable-injury records;
    // under the blanket app_tenant GRANT a missing policy means cross-tenant
    // read/write. Their policies today exist only as live DB state (applied by
    // hand in the Neon console) — nothing in the repo recreates them, so a
    // fresh or lagging database boots wide open. This converges any DB to
    // covered: ENABLE RLS + create the standard tenant_isolation policy where
    // missing. Deliberately create-if-absent (no DROP/replace) so tables with
    // a deliberately different policy shape (e.g. the built-in-library
    // read/write split from #405) are left untouched. Rows with NULL
    // business_id become invisible to tenants under a newly created policy —
    // fail-closed is the intent. The four *library* tables
    // (swms_templates/toolbox_talk_topics/prestart_checklist_templates/
    // competency_types) are excluded: index.ts owns their split policies.
    name: "safety-tables-tenant-isolation",
    statements: [],
    postChecks: async (client) => {
      const tables = [
        "safety_incidents",
        "induction_templates", "induction_checklist_items",
        "equipment_inductions", "induction_responses",
        "near_miss_reports", "near_miss_attachments",
        "near_miss_witnesses", "near_miss_actions",
        "toolbox_talks", "toolbox_talk_attendees",
        "prestart_checklists",
        "safety_assets", "asset_inspections",
        "swms_documents", "swms_steps", "swms_signatures",
        "notifiable_events",
      ];
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      for (const t of tables) {
        const exists = await client.query(`SELECT to_regclass($1) AS oid`, [`public.${t}`]);
        if (!exists.rows[0]?.oid) continue;
        await client.query(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
        const pol = await client.query(
          `SELECT 1 FROM pg_policy WHERE polrelid = $1::regclass LIMIT 1`,
          [t],
        );
        if (pol.rowCount === 0) {
          await client.query(
            `CREATE POLICY tenant_isolation ON ${t}
               USING (business_id = nullif(current_setting('app.current_business', true), ''))
               WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
          );
          console.log(`[schema] created tenant_isolation policy on ${t}`);
        }
        if (hasRole.rowCount && hasRole.rowCount > 0) {
          await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${t} TO app_tenant`);
        }
      }
    },
  },
  {
    // Global knowledge (how-to) videos are written business_id = NULL by design
    // (#233: one shared library every tenant sees, read via the owner client).
    // But the legacy tenancy migration left videos.business_id with NOT NULL +
    // a Treemarkables-id DEFAULT (live DB state only — schema.ts has the column
    // nullable, no default), so the very first knowledge-video upload failed
    // with a not-null violation. Relax the column to match the code: drop the
    // default (every code path stamps business_id explicitly — withTenant for
    // job videos, explicit NULL for knowledge) and drop NOT NULL. Both are
    // constraint relaxations, not data changes, and are no-ops on re-run. The
    // UPDATE un-stamps any knowledge row that got mis-stamped (e.g. a job video
    // re-tagged into the library keeps its old stamp) back to global — same
    // treatment the safety-library built-ins got.
    name: "videos-business-id-global-knowledge",
    statements: [
      `ALTER TABLE videos ALTER COLUMN business_id DROP DEFAULT`,
      `ALTER TABLE videos ALTER COLUMN business_id DROP NOT NULL`,
      `UPDATE videos SET business_id = NULL WHERE kind = 'knowledge' AND business_id IS NOT NULL`,
    ],
  },
  {
    // Supplier-invoice ingestion (Phase 1): suppliers email bills to a
    // per-supplier address, the pipeline extracts + validates, and a human
    // assigns each one to a job from a triage queue. Extends the existing
    // supplier_invoices ledger (job_id becomes nullable while unassigned) and
    // adds the connection / raw-receipt / lines / allocations tables. The
    // lines + allocations tables exist now so Phase 2 line-splitting is an
    // edit, not a backfill of live cost data.
    name: "supplier-invoice-ingestion",
    statements: [
      `ALTER TABLE supplier_invoices ALTER COLUMN job_id DROP NOT NULL`,
      `ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual'`,
      `ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS inbound_document_id varchar`,
      `ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS supplier_connection_id varchar`,
      `ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS document_type text NOT NULL DEFAULT 'invoice'`,
      `ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS customer_account_ref text`,
      `ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS po_or_job_reference text`,
      `ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS branch text`,
      `ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS arithmetic_valid boolean`,
      `ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS confidence numeric(3,2)`,
      `ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS validation_issues jsonb DEFAULT '[]'::jsonb`,
      `ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS dedupe_hash text`,
      `ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS assigned_by_user_id varchar`,
      `ALTER TABLE supplier_invoices ADD COLUMN IF NOT EXISTS assigned_at timestamp`,
      // Suppliers resend, users forward the same PDF twice — silently duplicated
      // costs corrupt back-costing in a way nobody notices for months.
      `CREATE UNIQUE INDEX IF NOT EXISTS supplier_invoices_dedupe_uidx
         ON supplier_invoices (business_id, dedupe_hash)
         WHERE dedupe_hash IS NOT NULL AND status <> 'rejected'`,
      `CREATE INDEX IF NOT EXISTS supplier_invoices_business_status_idx
         ON supplier_invoices (business_id, status, created_at DESC)`,
      `CREATE TABLE IF NOT EXISTS supplier_connections (
        business_id varchar NOT NULL,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        supplier_name text NOT NULL,
        inbound_token text NOT NULL UNIQUE,
        inbound_address text NOT NULL UNIQUE,
        allowed_sender_domains text[] NOT NULL DEFAULT '{}'::text[],
        pending_sender_domain text,
        status text NOT NULL DEFAULT 'pending_first_email',
        extraction_hint text,
        created_at timestamp DEFAULT now(),
        updated_at timestamp DEFAULT now())`,
      `CREATE INDEX IF NOT EXISTS supplier_connections_business_idx ON supplier_connections (business_id)`,
      `CREATE TABLE IF NOT EXISTS inbound_documents (
        business_id varchar NOT NULL,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        supplier_connection_id varchar,
        resend_email_id text NOT NULL UNIQUE,
        from_address text,
        to_address text,
        subject text,
        spf_pass boolean,
        dkim_pass boolean,
        attachment_refs jsonb DEFAULT '[]'::jsonb,
        status text NOT NULL DEFAULT 'received',
        failure_reason text,
        created_at timestamp DEFAULT now(),
        updated_at timestamp DEFAULT now())`,
      `CREATE INDEX IF NOT EXISTS inbound_documents_business_idx ON inbound_documents (business_id)`,
      `CREATE TABLE IF NOT EXISTS supplier_invoice_lines (
        business_id varchar NOT NULL,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        supplier_invoice_id varchar NOT NULL REFERENCES supplier_invoices(id) ON DELETE CASCADE,
        line_number integer NOT NULL,
        description text NOT NULL DEFAULT '',
        sku text,
        quantity numeric(12,3) NOT NULL DEFAULT 1,
        unit text,
        unit_cost_ex_gst numeric(12,4) NOT NULL DEFAULT 0,
        line_total_ex_gst numeric(12,2) NOT NULL DEFAULT 0,
        gst_rate numeric(4,3) NOT NULL DEFAULT 0.150,
        created_at timestamp DEFAULT now())`,
      `CREATE INDEX IF NOT EXISTS supplier_invoice_lines_invoice_idx ON supplier_invoice_lines (supplier_invoice_id)`,
      `CREATE TABLE IF NOT EXISTS invoice_job_allocations (
        business_id varchar NOT NULL,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        supplier_invoice_line_id varchar NOT NULL REFERENCES supplier_invoice_lines(id) ON DELETE CASCADE,
        job_id varchar NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        job_phase_id varchar,
        allocated_amount_ex_gst numeric(12,2) NOT NULL DEFAULT 0,
        created_at timestamp DEFAULT now())`,
      `CREATE INDEX IF NOT EXISTS invoice_job_allocations_line_idx ON invoice_job_allocations (supplier_invoice_line_id)`,
      `CREATE INDEX IF NOT EXISTS invoice_job_allocations_job_idx ON invoice_job_allocations (job_id)`,
    ],
    postChecks: async (client) => {
      const tables = ["supplier_connections", "inbound_documents", "supplier_invoice_lines", "invoice_job_allocations"];
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      for (const t of tables) {
        await client.query(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
        const pol = await client.query(
          `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = $1::regclass LIMIT 1`,
          [t],
        );
        if (pol.rowCount === 0) {
          await client.query(
            `CREATE POLICY tenant_isolation ON ${t}
               USING (business_id = nullif(current_setting('app.current_business', true), ''))
               WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
          );
          console.log(`[schema] created tenant_isolation policy on ${t}`);
        }
        if (hasRole.rowCount && hasRole.rowCount > 0) {
          await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${t} TO app_tenant`);
        }
      }
    },
  },
  {
    // Hazard-tree GPS pin register (golf courses / large sites). Site-persistent
    // pins — DISTINCT from job-scoped tree_markers. Empty until HAZARD_TREE_PINS
    // is enabled. Additive; no changes to jobs/quotes/tree_markers.
    // Mirrors migrations/manual/20260909_hazard_tree_pins.sql.
    name: "hazard-tree-pins",
    statements: [
      `CREATE TABLE IF NOT EXISTS customer_sites (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        customer_id varchar NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        name text NOT NULL,
        address text,
        latitude numeric(10, 7),
        longitude numeric(10, 7),
        notes text,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE INDEX IF NOT EXISTS customer_sites_customer_id_idx ON customer_sites (customer_id)`,
      `CREATE TABLE IF NOT EXISTS tree_pins (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        customer_id varchar NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        site_id varchar NOT NULL REFERENCES customer_sites(id) ON DELETE RESTRICT,
        latitude numeric(10, 7) NOT NULL,
        longitude numeric(10, 7) NOT NULL,
        gps_accuracy real,
        risk_rating text NOT NULL,
        recommended_work_type text NOT NULL,
        status text NOT NULL DEFAULT 'assessed',
        photo_urls text[] DEFAULT '{}',
        species text,
        size_notes text,
        access_notes text,
        notes text,
        created_by varchar,
        archived_at timestamp,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE INDEX IF NOT EXISTS tree_pins_customer_id_idx ON tree_pins (customer_id)`,
      `CREATE INDEX IF NOT EXISTS tree_pins_site_id_idx ON tree_pins (site_id)`,
      `CREATE INDEX IF NOT EXISTS tree_pins_status_idx ON tree_pins (status)`,
      `CREATE TABLE IF NOT EXISTS tree_pin_work_links (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        pin_id varchar NOT NULL REFERENCES tree_pins(id) ON DELETE CASCADE,
        job_id varchar REFERENCES jobs(id) ON DELETE SET NULL,
        quote_id varchar REFERENCES quotes(id) ON DELETE SET NULL,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE INDEX IF NOT EXISTS tree_pin_work_links_pin_id_idx ON tree_pin_work_links (pin_id)`,
      `CREATE INDEX IF NOT EXISTS tree_pin_work_links_job_id_idx ON tree_pin_work_links (job_id)`,
      `CREATE INDEX IF NOT EXISTS tree_pin_work_links_quote_id_idx ON tree_pin_work_links (quote_id)`,
    ],
    postChecks: async (client) => {
      const tables = ["customer_sites", "tree_pins", "tree_pin_work_links"];
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      for (const t of tables) {
        await client.query(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
        const pol = await client.query(
          `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = $1::regclass LIMIT 1`,
          [t],
        );
        if (pol.rowCount === 0) {
          await client.query(
            `CREATE POLICY tenant_isolation ON ${t}
               USING (business_id = nullif(current_setting('app.current_business', true), ''))
               WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
          );
          console.log(`[schema] created tenant_isolation policy on ${t}`);
        }
        if (hasRole.rowCount && hasRole.rowCount > 0) {
          await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${t} TO app_tenant`);
        }
      }
    },
  },
  {
    // Per-person, per-day crew role (Kaitiaki / Kaiwhangai / Kaitirotiro) for the
    // job card's role checklist. Replaces job_staff_assignments.day_role as the
    // read source: that column is a per-person-per-day fact stored per-booking, so
    // it had to be fanned out across every assignment row for the day, and anyone
    // clocked in without an assignment row had nowhere to hold a role at all.
    // day_role keeps being written for one release; it is NOT dropped here.
    // Mirrors migrations/manual/20260914_job_day_roles.sql.
    name: "job-day-roles",
    statements: [
      `CREATE TABLE IF NOT EXISTS job_day_roles (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        employee_id varchar NOT NULL,
        nz_date text NOT NULL,
        role_key text NOT NULL,
        set_by_employee_id varchar,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT job_day_roles_employee_date_uniq UNIQUE (employee_id, nz_date))`,
      `CREATE INDEX IF NOT EXISTS job_day_roles_date_idx ON job_day_roles (nz_date)`,
      // Backfill from the legacy column. Re-runs every boot. DISTINCT ON keeps the
      // most recently updated row when a person's assignments disagree for the same
      // NZ day. Skip a person-day that already has any job_day_roles row — that
      // matches the old ON CONFLICT (employee, date) DO NOTHING, and it must not
      // name that constraint: a later migration drops it so one person can hold
      // more than one role. Naming it would fail every boot after that drop, and
      // a per-role NOT EXISTS would re-insert a stale single day_role beside roles
      // the crew had already set.
      `INSERT INTO job_day_roles (business_id, employee_id, nz_date, role_key)
         SELECT business_id, employee_id, nz_date, day_role
           FROM (
             SELECT DISTINCT ON (employee_id, nz_date) business_id, employee_id, nz_date, day_role
               FROM (
                 SELECT business_id,
                        employee_id,
                        to_char((start_time AT TIME ZONE 'UTC' AT TIME ZONE 'Pacific/Auckland')::date, 'YYYY-MM-DD') AS nz_date,
                        day_role,
                        updated_at
                   FROM job_staff_assignments
                  WHERE day_role IN ('A', 'B', 'C', 'R')
               ) src
              ORDER BY employee_id, nz_date, updated_at DESC
           ) picked
          WHERE NOT EXISTS (
            SELECT 1 FROM job_day_roles existing
             WHERE existing.employee_id = picked.employee_id
               AND existing.nz_date = picked.nz_date
          )`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      await client.query(`ALTER TABLE job_day_roles ENABLE ROW LEVEL SECURITY`);
      const pol = await client.query(
        `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = $1::regclass LIMIT 1`,
        ["job_day_roles"],
      );
      if (pol.rowCount === 0) {
        await client.query(
          `CREATE POLICY tenant_isolation ON job_day_roles
             USING (business_id = nullif(current_setting('app.current_business', true), ''))
             WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
        );
        console.log(`[schema] created tenant_isolation policy on job_day_roles`);
      }
      if (hasRole.rowCount && hasRole.rowCount > 0) {
        await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON job_day_roles TO app_tenant`);
      }
    },
  },
  {
    // Frozen snapshot of each person's role-checklist completion, written when a
    // job closes. role_checklist_tasks is editable from Settings, so recomputing
    // on read would let a task added next month retroactively drop every past job
    // below 100%. Freezing the denominator at close is what makes the trend honest.
    // Mirrors migrations/manual/20260914_job_role_completions.sql.
    name: "job-role-completions",
    statements: [
      `CREATE TABLE IF NOT EXISTS job_role_completions (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        job_id varchar NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        employee_id varchar NOT NULL,
        nz_date text NOT NULL,
        role_key text NOT NULL,
        items_done integer NOT NULL,
        items_expected integer NOT NULL,
        expected_item_ids jsonb,
        done_item_ids jsonb,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT job_role_completions_job_employee_uniq UNIQUE (job_id, employee_id))`,
      `CREATE INDEX IF NOT EXISTS job_role_completions_employee_idx ON job_role_completions (employee_id)`,
      `CREATE INDEX IF NOT EXISTS job_role_completions_date_idx ON job_role_completions (nz_date)`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      await client.query(`ALTER TABLE job_role_completions ENABLE ROW LEVEL SECURITY`);
      const pol = await client.query(
        `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = $1::regclass LIMIT 1`,
        ["job_role_completions"],
      );
      if (pol.rowCount === 0) {
        await client.query(
          `CREATE POLICY tenant_isolation ON job_role_completions
             USING (business_id = nullif(current_setting('app.current_business', true), ''))
             WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
        );
        console.log(`[schema] created tenant_isolation policy on job_role_completions`);
      }
      if (hasRole.rowCount && hasRole.rowCount > 0) {
        await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON job_role_completions TO app_tenant`);
      }
    },
  },
  {
    // In-app bug / feedback reports (text + voice + photos + video) with
    // per-tenant RLS. Read cross-tenant by the platform operator only.
    name: "bug-reports",
    statements: [
      `CREATE TABLE IF NOT EXISTS bug_reports (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        reporter_employee_id varchar NOT NULL,
        status text NOT NULL DEFAULT 'draft',
        severity text NOT NULL DEFAULT 'minor',
        title text,
        description text NOT NULL DEFAULT '',
        transcript text,
        page_url text,
        user_agent text,
        platform text,
        screen_size text,
        app_build text,
        extra_context jsonb,
        operator_notes text,
        resolved_at timestamp,
        submitted_at timestamp,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE INDEX IF NOT EXISTS bug_reports_status_idx ON bug_reports (status, created_at DESC)`,
      `CREATE TABLE IF NOT EXISTS bug_report_attachments (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        report_id varchar NOT NULL REFERENCES bug_reports(id) ON DELETE CASCADE,
        kind text NOT NULL,
        url text NOT NULL,
        thumbnail_url text,
        mime_type text,
        size_bytes integer,
        original_name text,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
      `CREATE INDEX IF NOT EXISTS bug_report_attachments_report_idx ON bug_report_attachments (report_id)`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      for (const table of ["bug_reports", "bug_report_attachments"]) {
        await client.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
        const pol = await client.query(
          `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = $1::regclass LIMIT 1`,
          [table],
        );
        if (pol.rowCount === 0) {
          await client.query(
            `CREATE POLICY tenant_isolation ON ${table}
               USING (business_id = nullif(current_setting('app.current_business', true), ''))
               WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
          );
          console.log(`[schema] created tenant_isolation policy on ${table}`);
        }
        if ((hasRole.rowCount ?? 0) > 0) {
          await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_tenant`);
        }
      }
    },
  },
  {
    // Concierge "comp for life" flag (beta testers / partners): replaces the
    // INFLOW_COMPED_BUSINESS_IDS env var (which needed a redeploy per tester).
    // Read by server/tenancy/comped.ts → entitlements + usage caps.
    name: "businesses-comped-at",
    statements: [
      `ALTER TABLE businesses ADD COLUMN IF NOT EXISTS comped_at timestamp`,
    ],
  },
  {
    // Notification de-dup + bell reads used to full-scan `notifications` (155k
    // rows on prod). These back the targeted hasNotificationSince() lookups,
    // the bounded bell list/summary, and the retention sweep (dbHygiene.ts).
    name: "notifications-dedupe-indexes",
    statements: [
      `CREATE INDEX IF NOT EXISTS notifications_type_job_created_idx
         ON notifications (type, job_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS notifications_type_quote_created_idx
         ON notifications (type, quote_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS notifications_archived_created_idx
         ON notifications (archived, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS notifications_email_message_id_idx
         ON notifications ((metadata->>'emailMessageId'))
         WHERE metadata ? 'emailMessageId'`,
      `CREATE INDEX IF NOT EXISTS notifications_message_id_idx
         ON notifications ((metadata->>'messageId'))
         WHERE metadata ? 'messageId'`,
      `CREATE INDEX IF NOT EXISTS invoices_job_id_idx ON invoices (job_id)`,
      `CREATE INDEX IF NOT EXISTS jobs_status_completed_date_idx ON jobs (status, completed_date)`,
    ],
  },
  {
    // Shared rate-limit counters (login throttle + public write limits).
    // Global, not tenant-scoped — same class as `session`. No RLS / no
    // app_tenant grant: both app instances read/write via the owner pool.
    name: "rate-limits-table",
    statements: [
      `CREATE TABLE IF NOT EXISTS rate_limits (
        key text PRIMARY KEY,
        count integer NOT NULL DEFAULT 0,
        reset_at timestamptz NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS rate_limits_reset_at_idx ON rate_limits (reset_at)`,
    ],
  },
  {
    // Wave 2: optional TOTP MFA per employee + org enforce-later switch.
    // Secrets are AES-GCM ciphertext. Recovery codes are HMAC hashes.
    // Default mfa_enforcement='optional' so unenrolled field login is unchanged.
    name: "employee-mfa",
    statements: [
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS mfa_enforcement text NOT NULL DEFAULT 'optional'`,
      `CREATE TABLE IF NOT EXISTS employee_mfa (
        employee_id varchar PRIMARY KEY REFERENCES employees(id) ON DELETE CASCADE,
        business_id varchar,
        totp_secret_ciphertext text NOT NULL,
        enabled boolean NOT NULL DEFAULT false,
        enrolled_at timestamp,
        last_verified_at timestamp,
        last_used_counter integer,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE INDEX IF NOT EXISTS employee_mfa_business_idx ON employee_mfa (business_id)`,
      `CREATE TABLE IF NOT EXISTS employee_mfa_recovery_codes (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        employee_id varchar NOT NULL REFERENCES employee_mfa(employee_id) ON DELETE CASCADE,
        business_id varchar,
        code_hash text NOT NULL,
        used_at timestamp,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE INDEX IF NOT EXISTS employee_mfa_recovery_employee_idx ON employee_mfa_recovery_codes (employee_id)`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      for (const table of ["employee_mfa", "employee_mfa_recovery_codes"]) {
        await client.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
        const pol = await client.query(
          `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = $1::regclass LIMIT 1`,
          [table],
        );
        if (pol.rowCount === 0) {
          await client.query(
            `CREATE POLICY tenant_isolation ON ${table}
               USING (business_id = nullif(current_setting('app.current_business', true), ''))
               WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
          );
          console.log(`[schema] created tenant_isolation policy on ${table}`);
        }
        if ((hasRole.rowCount ?? 0) > 0) {
          await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_tenant`);
        }
      }
    },
  },
  {
    // Wave 3: auth audit trail. Table may already exist in Neon — CREATE IF
    // NOT EXISTS + ADD COLUMN IF NOT EXISTS, never ALTER a primary key.
    // Writes go through ownerDb (login is an owner-path) and fail-open.
    name: "audit-log-table",
    statements: [
      `CREATE TABLE IF NOT EXISTS audit_log (
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        business_id varchar,
        actor_employee_id varchar,
        target_employee_id varchar,
        action text NOT NULL,
        success boolean NOT NULL DEFAULT true,
        ip text,
        user_agent text,
        metadata jsonb,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS business_id varchar`,
      `ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS actor_employee_id varchar`,
      `ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS target_employee_id varchar`,
      `ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS action text`,
      `ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS success boolean DEFAULT true`,
      `ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS ip text`,
      `ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS user_agent text`,
      `ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS metadata jsonb`,
      `ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS created_at timestamp DEFAULT CURRENT_TIMESTAMP`,
      `CREATE INDEX IF NOT EXISTS audit_log_business_created_idx ON audit_log (business_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS audit_log_actor_created_idx ON audit_log (actor_employee_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS audit_log_action_created_idx ON audit_log (action, created_at DESC)`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      await client.query(`ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY`);
      const pol = await client.query(
        `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = 'audit_log'::regclass LIMIT 1`,
      );
      if (pol.rowCount === 0) {
        await client.query(
          `CREATE POLICY tenant_isolation ON audit_log
             USING (business_id = nullif(current_setting('app.current_business', true), ''))
             WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
        );
        console.log(`[schema] created tenant_isolation policy on audit_log`);
      }
      if ((hasRole.rowCount ?? 0) > 0) {
        await client.query(`GRANT SELECT, INSERT ON audit_log TO app_tenant`);
      }
    },
  },
  {
    // Today page extra instructions (ops notes for a person or a whole crew
    // on an NZ calendar day). Sits next to daily_job_notes; does not store
    // job equipment / kit.
    name: "daily-ops-notes-table",
    statements: [
      `CREATE TABLE IF NOT EXISTS daily_ops_notes (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        date text NOT NULL,
        scope text NOT NULL,
        person_id varchar,
        crew_id varchar,
        note text NOT NULL,
        created_by varchar,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE INDEX IF NOT EXISTS daily_ops_notes_business_date_idx ON daily_ops_notes (business_id, date)`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      await client.query(`ALTER TABLE daily_ops_notes ENABLE ROW LEVEL SECURITY`);
      const pol = await client.query(
        `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = 'daily_ops_notes'::regclass LIMIT 1`,
      );
      if (pol.rowCount === 0) {
        await client.query(
          `CREATE POLICY tenant_isolation ON daily_ops_notes
             USING (business_id = nullif(current_setting('app.current_business', true), ''))
             WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
        );
        console.log(`[schema] created tenant_isolation policy on daily_ops_notes`);
      }
      if ((hasRole.rowCount ?? 0) > 0) {
        await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON daily_ops_notes TO app_tenant`);
      }
    },
  },
  {
    // One-shot Treemarkables seed: daily revenue KPI 4000 NZD exc. GST.
    // schema_data_seeds records that the seed ran, so a later choice of 3500
    // is not overwritten on the next boot. Other businesses keep their stored
    // value (column default 3500 when they have never set one).
    name: "treemarkables-daily-revenue-target-4000",
    statements: [
      `CREATE TABLE IF NOT EXISTS schema_data_seeds (
        name text PRIMARY KEY,
        applied_at timestamp NOT NULL DEFAULT now()
      )`,
    ],
    postChecks: async (client) => {
      const inserted = await client.query(
        `INSERT INTO schema_data_seeds (name)
         VALUES ('treemarkables-daily-revenue-target-4000')
         ON CONFLICT (name) DO NOTHING
         RETURNING name`,
      );
      if ((inserted.rowCount ?? 0) === 0) return;
      await client.query(
        `UPDATE business_settings
            SET daily_revenue_target = 4000,
                updated_at = now()
          WHERE (
            business_name ILIKE 'treemarkables'
            OR id = 'default'
            OR business_id = ANY($1::text[])
          )
          AND (daily_revenue_target IS NULL OR daily_revenue_target = 3500)`,
        [[...TREEMARKABLES_BUSINESS_IDS]],
      );
    },
  },
  {
    // One person can hold more than one checklist role on the same day. The
    // original unique (employee_id, nz_date) made a second role overwrite the
    // first. Dropping that constraint deletes no rows and changes no column
    // types: every existing row already has one role_key, so it still satisfies
    // unique (employee_id, nz_date, role_key). The same widening on
    // job_role_completions lets a close snapshot freeze each role they held.
    // A historical one-role snapshot stays one row.
    name: "job-day-roles-multi-per-person",
    statements: [
      `ALTER TABLE job_day_roles DROP CONSTRAINT IF EXISTS job_day_roles_employee_date_uniq`,
      `DO $$
       BEGIN
         IF NOT EXISTS (
           SELECT 1 FROM pg_constraint WHERE conname = 'job_day_roles_employee_date_role_uniq'
         ) THEN
           ALTER TABLE job_day_roles
             ADD CONSTRAINT job_day_roles_employee_date_role_uniq
             UNIQUE (employee_id, nz_date, role_key);
         END IF;
       END $$`,
      `ALTER TABLE job_role_completions DROP CONSTRAINT IF EXISTS job_role_completions_job_employee_uniq`,
      `DO $$
       BEGIN
         IF NOT EXISTS (
           SELECT 1 FROM pg_constraint WHERE conname = 'job_role_completions_job_employee_role_uniq'
         ) THEN
           ALTER TABLE job_role_completions
             ADD CONSTRAINT job_role_completions_job_employee_role_uniq
             UNIQUE (job_id, employee_id, role_key);
         END IF;
       END $$`,
    ],
  },
  {
    // Quote follow-up queue. One row per quote and nudge step so the hourly
    // detector cannot draft the same step twice. Step 0 is the expiry re-quote.
    // revised_from_quote_id points a new draft quote at the original; the
    // original row is never updated by the clone.
    name: "quote-follow-up-workflow",
    statements: [
      `ALTER TABLE quotes ADD COLUMN IF NOT EXISTS revised_from_quote_id varchar`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS quote_followup_workflow_enabled boolean DEFAULT true`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS quote_followup_nudge_days jsonb DEFAULT '[3, 7, 14]'::jsonb`,
      `CREATE TABLE IF NOT EXISTS quote_follow_ups (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        quote_id varchar NOT NULL,
        job_id varchar,
        customer_id varchar,
        kind text NOT NULL,
        nudge_step integer NOT NULL,
        channel text NOT NULL DEFAULT 'sms',
        status text NOT NULL DEFAULT 'draft',
        subject text,
        message text NOT NULL DEFAULT '',
        recipient_name text,
        recipient_phone text,
        recipient_email text,
        source_type text NOT NULL DEFAULT 'quote',
        requote_id varchar,
        snooze_until timestamp,
        sent_at timestamp,
        diary_entry_id varchar,
        cancel_reason text,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS quote_follow_ups_quote_step_uniq ON quote_follow_ups (business_id, quote_id, nudge_step)`,
      `CREATE INDEX IF NOT EXISTS quote_follow_ups_business_status_idx ON quote_follow_ups (business_id, status)`,
      `ALTER TABLE quote_follow_ups ADD COLUMN IF NOT EXISTS source_type text NOT NULL DEFAULT 'quote'`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      await client.query(`ALTER TABLE quote_follow_ups ENABLE ROW LEVEL SECURITY`);
      const pol = await client.query(
        `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = 'quote_follow_ups'::regclass LIMIT 1`,
      );
      if (pol.rowCount === 0) {
        await client.query(
          `CREATE POLICY tenant_isolation ON quote_follow_ups
             USING (business_id = nullif(current_setting('app.current_business', true), ''))
             WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
        );
        console.log(`[schema] created tenant_isolation policy on quote_follow_ups`);
      }
      if ((hasRole.rowCount ?? 0) > 0) {
        await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON quote_follow_ups TO app_tenant`);
      }
    },
  },
  {
    // Invoices sent to the customer but missing from Xero. One row per invoice
    // so the hourly detector cannot queue the same invoice twice. Nothing in
    // this migration talks to Xero.
    name: "invoices-not-in-xero",
    statements: [
      `CREATE TABLE IF NOT EXISTS invoice_xero_follow_ups (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        invoice_id varchar NOT NULL,
        job_id varchar,
        customer_id varchar,
        status text NOT NULL DEFAULT 'draft',
        snooze_until timestamp,
        last_error text,
        synced_at timestamp,
        diary_entry_id varchar,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS invoice_xero_follow_ups_invoice_uniq ON invoice_xero_follow_ups (business_id, invoice_id)`,
      `CREATE INDEX IF NOT EXISTS invoice_xero_follow_ups_business_status_idx ON invoice_xero_follow_ups (business_id, status)`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      await client.query(`ALTER TABLE invoice_xero_follow_ups ENABLE ROW LEVEL SECURITY`);
      const pol = await client.query(
        `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = 'invoice_xero_follow_ups'::regclass LIMIT 1`,
      );
      if (pol.rowCount === 0) {
        await client.query(
          `CREATE POLICY tenant_isolation ON invoice_xero_follow_ups
             USING (business_id = nullif(current_setting('app.current_business', true), ''))
             WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
        );
        console.log(`[schema] created tenant_isolation policy on invoice_xero_follow_ups`);
      }
      if ((hasRole.rowCount ?? 0) > 0) {
        await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON invoice_xero_follow_ups TO app_tenant`);
      }
    },
  },
  {
    // Completed jobs with no invoice, or an invoice that has not been sent.
    // One row per job. A sent invoice missing from Xero stays on
    // invoice_xero_follow_ups. Nothing here creates or sends an invoice.
    name: "completed-jobs-not-billed",
    statements: [
      `CREATE TABLE IF NOT EXISTS job_billing_follow_ups (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        job_id varchar NOT NULL,
        customer_id varchar,
        invoice_id varchar,
        step text NOT NULL,
        channel text NOT NULL DEFAULT 'sms',
        status text NOT NULL DEFAULT 'draft',
        subject text,
        message text NOT NULL DEFAULT '',
        recipient_name text,
        recipient_phone text,
        recipient_email text,
        snooze_until timestamp,
        last_error text,
        completed_at timestamp,
        diary_entry_id varchar,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS job_billing_follow_ups_job_uniq ON job_billing_follow_ups (business_id, job_id)`,
      `CREATE INDEX IF NOT EXISTS job_billing_follow_ups_business_status_idx ON job_billing_follow_ups (business_id, status)`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      await client.query(`ALTER TABLE job_billing_follow_ups ENABLE ROW LEVEL SECURITY`);
      const pol = await client.query(
        `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = 'job_billing_follow_ups'::regclass LIMIT 1`,
      );
      if (pol.rowCount === 0) {
        await client.query(
          `CREATE POLICY tenant_isolation ON job_billing_follow_ups
             USING (business_id = nullif(current_setting('app.current_business', true), ''))
             WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
        );
        console.log(`[schema] created tenant_isolation policy on job_billing_follow_ups`);
      }
      if ((hasRole.rowCount ?? 0) > 0) {
        await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON job_billing_follow_ups TO app_tenant`);
      }
    },
  },
  {
    // Follow-up drafts were stored with proposals.proposal_number (PROP-<timestamp>).
    // Rewrite only pending rows that still equal the generated default. A saved
    // edit sets draft_edited_at and is left alone. Sent rows are not updated.
    name: "quote-follow-up-customer-number",
    statements: [
      `ALTER TABLE quote_follow_ups ADD COLUMN IF NOT EXISTS draft_edited_at timestamp`,
    ],
    postChecks: async (client) => {
      await refreshUntouchedQuoteFollowUpDrafts(client);
    },
  },
  {
    // Push failures record sync_status on the connection (the table already
    // has last_error). Additive so a deploy can persist "Calendar sync broken"
    // without a manual Neon step.
    name: "google-calendar-connection-sync-status",
    statements: [
      `DO $$ BEGIN
         IF EXISTS (
           SELECT 1 FROM information_schema.tables
           WHERE table_schema = 'public' AND table_name = 'google_calendar_connections'
         ) THEN
           ALTER TABLE google_calendar_connections ADD COLUMN IF NOT EXISTS sync_status text NOT NULL DEFAULT 'synced';
         END IF;
       END $$`,
    ],
  },
  {
    // Stripe payouts plus the charges, refunds, and fees inside each one.
    // Xero payment ids live on the line so a second post cannot double-pay.
    // Same SQL as migrations/manual/20261026_stripe_payouts.sql.
    name: "stripe-payouts",
    statements: [
      `ALTER TABLE xero_settings ADD COLUMN IF NOT EXISTS stripe_clearing_account_code text DEFAULT '640'`,
      `ALTER TABLE xero_settings ADD COLUMN IF NOT EXISTS stripe_fees_account_code text`,
      `UPDATE xero_settings SET stripe_clearing_account_code = '640' WHERE stripe_clearing_account_code IS NULL`,
      `CREATE TABLE IF NOT EXISTS stripe_payouts (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        stripe_payout_id text NOT NULL,
        stripe_account_id text,
        amount numeric(12, 2) NOT NULL,
        currency text NOT NULL DEFAULT 'NZD',
        status text NOT NULL,
        arrival_date timestamp,
        created_stripe timestamp,
        description text,
        fee_total numeric(12, 2) NOT NULL DEFAULT 0,
        charge_total numeric(12, 2) NOT NULL DEFAULT 0,
        refund_total numeric(12, 2) NOT NULL DEFAULT 0,
        xero_fee_id text,
        xero_fee_kind text,
        xero_fee_message text,
        xero_posted_at timestamp,
        xero_posting_at timestamp,
        xero_summary jsonb,
        fetched_at timestamp DEFAULT now(),
        created_at timestamp DEFAULT now(),
        updated_at timestamp DEFAULT now()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS stripe_payouts_business_payout_uniq ON stripe_payouts (business_id, stripe_payout_id)`,
      `CREATE INDEX IF NOT EXISTS stripe_payouts_business_arrival_idx ON stripe_payouts (business_id, arrival_date)`,
      `CREATE TABLE IF NOT EXISTS stripe_payout_lines (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        payout_id varchar NOT NULL REFERENCES stripe_payouts(id) ON DELETE CASCADE,
        balance_transaction_id text NOT NULL,
        stripe_type text,
        kind text NOT NULL,
        amount numeric(12, 2) NOT NULL,
        fee numeric(12, 2) NOT NULL DEFAULT 0,
        net numeric(12, 2) NOT NULL DEFAULT 0,
        currency text NOT NULL DEFAULT 'NZD',
        description text,
        stripe_source_id text,
        stripe_charge_id text,
        stripe_payment_id text,
        match_status text NOT NULL DEFAULT 'unmatched',
        payment_id varchar,
        job_id varchar,
        invoice_id varchar,
        customer_id varchar,
        xero_payment_id text,
        xero_credit_note_id text,
        xero_refund_payment_id text,
        xero_status text,
        xero_message text,
        created_at timestamp DEFAULT now(),
        updated_at timestamp DEFAULT now()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS stripe_payout_lines_payout_bt_uniq ON stripe_payout_lines (payout_id, balance_transaction_id)`,
      `CREATE INDEX IF NOT EXISTS stripe_payout_lines_payout_idx ON stripe_payout_lines (payout_id)`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      for (const table of ["stripe_payouts", "stripe_payout_lines"]) {
        await client.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
        const pol = await client.query(
          `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = '${table}'::regclass LIMIT 1`,
        );
        if (pol.rowCount === 0) {
          await client.query(
            `CREATE POLICY tenant_isolation ON ${table}
               USING (business_id = nullif(current_setting('app.current_business', true), ''))
               WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
          );
          console.log(`[schema] created tenant_isolation policy on ${table}`);
        }
        if ((hasRole.rowCount ?? 0) > 0) {
          await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_tenant`);
        }
      }
    },
  },
  {
    // Vehicle Warrant of Fitness date plus Road User Charges distance tracking.
    // Same SQL as migrations/manual/20261130_vehicle_wof_ruc.sql.
    name: "vehicle-wof-ruc",
    statements: [
      `ALTER TABLE equipment ADD COLUMN IF NOT EXISTS wof_expiry_date timestamp`,
      `ALTER TABLE equipment ADD COLUMN IF NOT EXISTS pays_ruc boolean NOT NULL DEFAULT false`,
      `ALTER TABLE equipment ADD COLUMN IF NOT EXISTS ruc_licence_end_km integer`,
      `ALTER TABLE equipment ADD COLUMN IF NOT EXISTS current_odometer_km integer`,
      `ALTER TABLE equipment ADD COLUMN IF NOT EXISTS odometer_updated_at timestamp`,
      `CREATE TABLE IF NOT EXISTS equipment_odometer_readings (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        equipment_id varchar NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
        km integer NOT NULL,
        read_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        source text NOT NULL,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE INDEX IF NOT EXISTS equipment_odometer_readings_equipment_idx ON equipment_odometer_readings (equipment_id, read_at)`,
      `CREATE TABLE IF NOT EXISTS ruc_purchases (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        equipment_id varchar NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
        licence_end_km integer NOT NULL,
        cost numeric(10, 2),
        purchase_date timestamp,
        odometer_km integer,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE INDEX IF NOT EXISTS ruc_purchases_equipment_idx ON ruc_purchases (equipment_id, created_at)`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      for (const table of ["equipment_odometer_readings", "ruc_purchases"]) {
        await client.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
        const pol = await client.query(
          `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = '${table}'::regclass LIMIT 1`,
        );
        if (pol.rowCount === 0) {
          await client.query(
            `CREATE POLICY tenant_isolation ON ${table}
               USING (business_id = nullif(current_setting('app.current_business', true), ''))
               WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
          );
          console.log(`[schema] created tenant_isolation policy on ${table}`);
        }
        if ((hasRole.rowCount ?? 0) > 0) {
          await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_tenant`);
        }
      }
    },
  },
  {
    // Work-order received time (council email Date header). Nullable.
    // Same SQL as migrations/manual/20261210_jobs_received_at.sql.
    // Readers fall back to created_at when this is null. No backfill.
    name: "jobs-received-at",
    statements: [
      `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS received_at timestamp`,
    ],
  },
  {
    // Whole-invoice discount. Nullable, no backfill. Same SQL as
    // migrations/manual/20261211_invoices_discount.sql. Per-line discounts
    // live in the items JSON and need no column.
    name: "invoices-discount",
    statements: [
      `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_amount numeric(10, 2)`,
      `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_type text`,
      `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_value numeric(10, 2)`,
    ],
  },
  {
    // Dispatch crew board. Per-day crews, timed membership, and a join
    // ("Crew 1 joins Crew 2 from 13:00"). Usual crews is one JSON row per
    // business. Who is on a job stays on the existing assignment columns.
    // Same SQL as migrations/manual/20261211_crew_board.sql.
    name: "crew-board-tables",
    statements: [
      `CREATE TABLE IF NOT EXISTS crew_days (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        nz_date text NOT NULL,
        name text NOT NULL,
        color text NOT NULL,
        sort_order integer NOT NULL DEFAULT 0,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS crew_members (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        crew_day_id varchar NOT NULL REFERENCES crew_days(id) ON DELETE CASCADE,
        employee_id varchar NOT NULL,
        from_time text,
        to_time text,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `ALTER TABLE crew_members ADD COLUMN IF NOT EXISTS from_time text`,
      `ALTER TABLE crew_members ADD COLUMN IF NOT EXISTS to_time text`,
      `CREATE TABLE IF NOT EXISTS crew_merges (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        nz_date text NOT NULL,
        from_crew_day_id varchar NOT NULL REFERENCES crew_days(id) ON DELETE CASCADE,
        into_crew_day_id varchar NOT NULL REFERENCES crew_days(id) ON DELETE CASCADE,
        from_time text NOT NULL,
        created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `ALTER TABLE crew_merges ADD COLUMN IF NOT EXISTS from_time text`,
      `CREATE TABLE IF NOT EXISTS crew_default_setups (
        business_id varchar NOT NULL,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        name text NOT NULL DEFAULT 'Usual crews',
        crews jsonb NOT NULL,
        updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE INDEX IF NOT EXISTS crew_days_business_date_idx ON crew_days (business_id, nz_date)`,
      `CREATE INDEX IF NOT EXISTS crew_members_crew_day_idx ON crew_members (crew_day_id)`,
      `CREATE INDEX IF NOT EXISTS crew_members_employee_idx ON crew_members (employee_id)`,
      `CREATE INDEX IF NOT EXISTS crew_merges_business_date_idx ON crew_merges (business_id, nz_date)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS crew_default_setups_business_uniq ON crew_default_setups (business_id)`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      for (const table of ["crew_days", "crew_members", "crew_merges", "crew_default_setups"]) {
        await client.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
        const pol = await client.query(
          `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = '${table}'::regclass LIMIT 1`,
        );
        if (pol.rowCount === 0) {
          await client.query(
            `CREATE POLICY tenant_isolation ON ${table}
               USING (business_id = nullif(current_setting('app.current_business', true), ''))
               WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
          );
          console.log(`[schema] created tenant_isolation policy on ${table}`);
        }
        if ((hasRole.rowCount ?? 0) > 0) {
          await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ${table} TO app_tenant`);
        }
      }
    },
  },
  {
    // Marketing Library: branded before/after masters. Empty table, no backfill,
    // no customer columns. Same SQL as migrations/manual/20261218_marketing_library.sql.
    // Runs on server boot once this ships. Needs owner approval before merge
    // because main autodeploys and this creates the table in production.
    name: "marketing-library-items",
    statements: [
      `CREATE TABLE IF NOT EXISTS marketing_library_items (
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
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS marketing_library_pair_uniq
        ON marketing_library_items (business_id, before_source_url, after_source_url)`,
      `CREATE INDEX IF NOT EXISTS marketing_library_business_updated_idx
        ON marketing_library_items (business_id, updated_at)`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      await client.query(`ALTER TABLE marketing_library_items ENABLE ROW LEVEL SECURITY`);
      const pol = await client.query(
        `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = 'marketing_library_items'::regclass LIMIT 1`,
      );
      if (pol.rowCount === 0) {
        await client.query(
          `CREATE POLICY tenant_isolation ON marketing_library_items
             USING (business_id = nullif(current_setting('app.current_business', true), ''))
             WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
        );
        console.log(`[schema] created tenant_isolation policy on marketing_library_items`);
      }
      if ((hasRole.rowCount ?? 0) > 0) {
        await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON marketing_library_items TO app_tenant`);
      }
    },
  },
  {
    // Per-business AI receptionist: answer mode, hours, slot rules, urgent SMS,
    // service area, and target Google Calendar. Defaults keep the existing IVR.
    name: "business-settings-voice-receptionist-columns",
    statements: [
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_answer_mode text DEFAULT 'ivr'`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_timezone text DEFAULT 'Pacific/Auckland'`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_business_hours jsonb DEFAULT '{"sun":{"enabled":false,"start":"08:00","end":"17:00"},"mon":{"enabled":true,"start":"08:00","end":"17:00"},"tue":{"enabled":true,"start":"08:00","end":"17:00"},"wed":{"enabled":true,"start":"08:00","end":"17:00"},"thu":{"enabled":true,"start":"08:00","end":"17:00"},"fri":{"enabled":true,"start":"08:00","end":"17:00"},"sat":{"enabled":false,"start":"08:00","end":"17:00"}}'::jsonb`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_quote_hours jsonb DEFAULT '{"sun":{"enabled":false,"start":"08:00","end":"17:00"},"mon":{"enabled":true,"start":"08:00","end":"17:00"},"tue":{"enabled":true,"start":"08:00","end":"17:00"},"wed":{"enabled":true,"start":"08:00","end":"17:00"},"thu":{"enabled":true,"start":"08:00","end":"17:00"},"fri":{"enabled":true,"start":"08:00","end":"17:00"},"sat":{"enabled":false,"start":"08:00","end":"17:00"}}'::jsonb`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_slot_minutes integer DEFAULT 30`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_travel_buffer_minutes integer DEFAULT 15`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_urgent_alert_phone text DEFAULT ''`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_service_area_note text DEFAULT ''`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS voice_agent_calendar_id text DEFAULT 'primary'`,
    ],
  },
  {
    // Website UTM / click-ID attribution. Nullable, no backfill. Same SQL as
    // migrations/manual/20261220_jobs_attribution.sql. conversations.lead_source
    // stores the mapped standard key; conversations.attribution stores the
    // validated enquiry payload for staff carry-through onto the job card.
    name: "jobs-conversations-attribution",
    statements: [
      `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS utm_source text`,
      `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS utm_medium text`,
      `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS utm_campaign text`,
      `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS utm_content text`,
      `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS utm_term text`,
      `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS gclid text`,
      `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS fbclid text`,
      `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS landing_page_url text`,
      `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS source_conversation_id varchar`,
      `ALTER TABLE conversations ADD COLUMN IF NOT EXISTS lead_source text`,
      `ALTER TABLE conversations ADD COLUMN IF NOT EXISTS attribution jsonb`,
    ],
  },
  {
    // Unanswered lead / inbox alerts. Columns default off so existing tenants
    // stay silent until they opt in. The log table is additive and unique on
    // (business, conversation, inbound message) so two app instances cannot
    // double-send. Lead-only rows use a partial unique index.
    // RLS postChecks re-run every boot so a table that already exists without
    // a tenant_isolation policy (the 2026-12-25 TENANT_RLS_STRICT crash) is
    // covered before assertTenantTablesHaveRlsPolicies() runs.
    name: "unanswered-lead-inbox-alerts",
    statements: [
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS unanswered_alerts_enabled boolean DEFAULT false`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS unanswered_alert_sla_minutes integer DEFAULT 120`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS unanswered_alert_channel text DEFAULT 'email'`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS unanswered_alert_email text DEFAULT ''`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS unanswered_alert_phone text DEFAULT ''`,
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS unanswered_alert_hours jsonb DEFAULT '{"sun":{"enabled":false,"start":"08:00","end":"18:00"},"mon":{"enabled":true,"start":"08:00","end":"18:00"},"tue":{"enabled":true,"start":"08:00","end":"18:00"},"wed":{"enabled":true,"start":"08:00","end":"18:00"},"thu":{"enabled":true,"start":"08:00","end":"18:00"},"fri":{"enabled":true,"start":"08:00","end":"18:00"},"sat":{"enabled":false,"start":"08:00","end":"18:00"}}'::jsonb`,
      `CREATE TABLE IF NOT EXISTS unanswered_alert_log (
         id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
         business_id varchar NOT NULL,
         conversation_id varchar,
         lead_id varchar,
         inbound_message_id varchar,
         alerted_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
       )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS unanswered_alert_log_conv_inbound_uidx
         ON unanswered_alert_log (business_id, conversation_id, inbound_message_id)
         WHERE conversation_id IS NOT NULL AND inbound_message_id IS NOT NULL`,
      `CREATE UNIQUE INDEX IF NOT EXISTS unanswered_alert_log_lead_uidx
         ON unanswered_alert_log (business_id, lead_id)
         WHERE lead_id IS NOT NULL AND conversation_id IS NULL`,
      `CREATE INDEX IF NOT EXISTS unanswered_alert_log_business_idx
         ON unanswered_alert_log (business_id, alerted_at DESC)`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      await client.query(`ALTER TABLE unanswered_alert_log ENABLE ROW LEVEL SECURITY`);
      const pol = await client.query(
        `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = 'unanswered_alert_log'::regclass LIMIT 1`,
      );
      if (pol.rowCount === 0) {
        await client.query(
          `CREATE POLICY tenant_isolation ON unanswered_alert_log
             USING (business_id = nullif(current_setting('app.current_business', true), ''))
             WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
        );
        console.log(`[schema] created tenant_isolation policy on unanswered_alert_log`);
      }
      if ((hasRole.rowCount ?? 0) > 0) {
        await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON unanswered_alert_log TO app_tenant`);
      }
    },
  },
  {
    // Native auto-send quote follow-ups and unpaid invoice reminders.
    // Config lives on business_settings so both toggles stay off until a
    // business opts in. The send log unique key stops the same step going
    // out twice, including across the two app instances.
    name: "customer-chase-automations",
    statements: [
      `ALTER TABLE business_settings ADD COLUMN IF NOT EXISTS customer_chase_config jsonb`,
      `CREATE TABLE IF NOT EXISTS customer_chase_sends (
        business_id varchar,
        id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
        kind text NOT NULL,
        source_id varchar NOT NULL,
        source_type text NOT NULL DEFAULT 'quote',
        job_id varchar,
        customer_id varchar,
        nudge_step integer NOT NULL,
        channel text NOT NULL DEFAULT 'email',
        status text NOT NULL DEFAULT 'sending',
        subject text,
        message text NOT NULL DEFAULT '',
        recipient_phone text,
        recipient_email text,
        diary_entry_id varchar,
        error text,
        sent_at timestamp,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now()
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS customer_chase_sends_step_uniq ON customer_chase_sends (business_id, kind, source_id, nudge_step)`,
      `CREATE INDEX IF NOT EXISTS customer_chase_sends_business_status_idx ON customer_chase_sends (business_id, status)`,
    ],
    postChecks: async (client) => {
      const hasRole = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'app_tenant' LIMIT 1`);
      await client.query(`ALTER TABLE customer_chase_sends ENABLE ROW LEVEL SECURITY`);
      const pol = await client.query(
        `SELECT 1 FROM pg_policy WHERE polname = 'tenant_isolation' AND polrelid = 'customer_chase_sends'::regclass LIMIT 1`,
      );
      if (pol.rowCount === 0) {
        await client.query(
          `CREATE POLICY tenant_isolation ON customer_chase_sends
             USING (business_id = nullif(current_setting('app.current_business', true), ''))
             WITH CHECK (business_id = nullif(current_setting('app.current_business', true), ''))`,
        );
        console.log(`[schema] created tenant_isolation policy on customer_chase_sends`);
      }
      if ((hasRole.rowCount ?? 0) > 0) {
        await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON customer_chase_sends TO app_tenant`);
      }
    },
  },
];

function textOrNull(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function editedAt(value: unknown): string | Date | null {
  if (value instanceof Date) return value;
  if (typeof value === "string" && value.trim()) return value;
  return null;
}

/**
 * Rewrites pending follow-up drafts that still match the generated default so
 * the customer number is the short one. User-edited drafts get draft_edited_at
 * and are not changed. Safe to run on every boot.
 */
async function refreshUntouchedQuoteFollowUpDrafts(client: PoolClient): Promise<void> {
  const found = await client.query(
    `SELECT
       f.id,
       f.status,
       f.kind,
       f.channel,
       f.message,
       f.subject,
       f.recipient_name,
       f.draft_edited_at,
       CASE
         WHEN f.source_type = 'proposal' THEN p.proposal_number
         WHEN f.source_type = 'job' THEN j.job_number
         ELSE q.quote_number
       END AS document_number,
       j.job_number,
       j.address AS job_address,
       CASE
         WHEN f.source_type = 'quote' THEN rq.quote_number
         ELSE rp.proposal_number
       END AS new_document_number,
       (
         SELECT bs.business_name
         FROM business_settings bs
         WHERE bs.business_id = f.business_id
         ORDER BY bs.updated_at DESC NULLS LAST
         LIMIT 1
       ) AS business_name
     FROM quote_follow_ups f
     LEFT JOIN quotes q ON f.source_type = 'quote' AND q.id = f.quote_id
     LEFT JOIN proposals p ON f.source_type = 'proposal' AND p.id = f.quote_id
     LEFT JOIN quotes rq ON f.source_type = 'quote' AND rq.id = f.requote_id
     LEFT JOIN proposals rp ON f.source_type <> 'quote' AND rp.id = f.requote_id
     LEFT JOIN jobs j ON j.id = COALESCE(
       f.job_id,
       CASE WHEN f.source_type = 'job' THEN f.quote_id END,
       q.job_id,
       p.job_id
     )
     WHERE f.status IN ('draft', 'snoozed')
       AND f.draft_edited_at IS NULL`,
  );
  let rewritten = 0;
  let marked = 0;
  for (const row of found.rows) {
    const id = textOrNull(row.id);
    if (!id) continue;
    const plan = planUntouchedDraftRefresh({
      status: textOrNull(row.status) ?? "",
      draftEditedAt: editedAt(row.draft_edited_at),
      kind: textOrNull(row.kind) ?? "",
      channel: textOrNull(row.channel) ?? "sms",
      message: textOrNull(row.message) ?? "",
      subject: textOrNull(row.subject),
      recipientName: textOrNull(row.recipient_name),
      businessName: textOrNull(row.business_name) ?? "",
      documentNumber: textOrNull(row.document_number),
      jobNumber: textOrNull(row.job_number),
      jobAddress: textOrNull(row.job_address),
      newDocumentNumber: textOrNull(row.new_document_number),
    });
    if (plan.action === "rewrite") {
      const updated = await client.query(
        `UPDATE quote_follow_ups
            SET message = $2, subject = $3, updated_at = now()
          WHERE id = $1
            AND status IN ('draft', 'snoozed')
            AND draft_edited_at IS NULL
            AND message IS DISTINCT FROM $2`,
        [id, plan.message, plan.subject],
      );
      rewritten += updated.rowCount ?? 0;
    } else if (plan.action === "mark_edited") {
      const updated = await client.query(
        `UPDATE quote_follow_ups
            SET draft_edited_at = now()
          WHERE id = $1
            AND status IN ('draft', 'snoozed')
            AND draft_edited_at IS NULL`,
        [id],
      );
      marked += updated.rowCount ?? 0;
    }
  }
  if (rewritten > 0 || marked > 0) {
    console.log(`[schema] quote follow-up numbers: rewrote ${rewritten} untouched draft(s), left ${marked} edited`);
  }
}

/** Boot migrations, exported so tests can re-run one entry against a fixture DB. */
export const SCHEMA_MIGRATIONS: ReadonlyArray<Migration> = MIGRATIONS;

let migrationPromise: Promise<void> | null = null;

export function ensureSchemaUpToDate(): Promise<void> {
  if (!migrationPromise) {
    migrationPromise = (async () => {
      const client = await pool.connect();
      try {
        for (const migration of MIGRATIONS) {
          await client.query("BEGIN");
          try {
            for (const stmt of migration.statements) {
              await client.query(stmt);
            }
            if (migration.postChecks) await migration.postChecks(client);
            await client.query("COMMIT");
            console.log(`[schema] ok: ${migration.name}`);
          } catch (err) {
            await client.query("ROLLBACK").catch(() => {});
            throw new Error(
              `Schema migration "${migration.name}" failed: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }
      } catch (err) {
        // Reset so a later call can retry (e.g. transient Neon connectivity).
        migrationPromise = null;
        throw err;
      } finally {
        client.release();
      }
    })();
  }
  return migrationPromise;
}
