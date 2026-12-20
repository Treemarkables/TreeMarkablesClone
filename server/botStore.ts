/**
 * Database-backed Bot API. Every query is filtered by the business id bound
 * to the API key. Session-less callers run on the owner connection, so an
 * unscoped lookup would otherwise see every tenant.
 */
import { and, desc, eq, gte, inArray, lte, ne, or, sql } from "drizzle-orm";
import { getNZDateString } from "@shared/dateUtils";
import * as schema from "@shared/schema";
import type { InsertJob } from "@shared/schema";
import { customerSearchWhere } from "./customerSearchSql";
import { ownerDb } from "./db";
import { storage } from "./storage";
import { runWithBusiness } from "./tenancy/tenantStore";
import type { BotDeps } from "./botRoutes";
import type { BotCustomer, BotEmployee, BotInvoiceRecord, BotJobRecord } from "./botApi";
import { belongsToBusiness } from "./botApi";
import { BOT_SOURCE } from "./botGuards";

const customerColumns = {
  id: schema.customers.id,
  name: schema.customers.name,
  email: schema.customers.email,
  phone: schema.customers.phone,
  mobile: schema.customers.mobile,
  address: schema.customers.address,
  city: schema.customers.city,
  region: schema.customers.region,
  notes: schema.customers.notes,
  isActive: schema.customers.isActive,
  source: schema.customers.source,
};

function asCustomer(row: BotCustomer): BotCustomer {
  return row;
}

function asJob(row: typeof schema.jobs.$inferSelect, customerName?: string | null): BotJobRecord {
  return {
    id: row.id,
    businessId: row.businessId,
    customerId: row.customerId,
    quoteId: row.quoteId,
    jobNumber: row.jobNumber,
    title: row.title,
    description: row.description,
    address: row.address,
    status: row.status,
    priority: row.priority,
    notes: row.notes,
    internalNotes: row.internalNotes,
    scheduledDate: row.scheduledDate,
    scheduledEndDate: row.scheduledEndDate,
    scheduledDates: row.scheduledDates ?? null,
    scheduledStartTime: row.scheduledStartTime,
    scheduledEndTime: row.scheduledEndTime,
    assignedTo: row.assignedTo,
    assignedStaffIds: row.assignedStaffIds,
    assignedTeam: row.assignedTeam,
    lineItems: row.lineItems,
    subtotal: row.subtotal,
    gstAmount: row.gstAmount,
    totalIncludingGst: row.totalIncludingGst,
    totalAmount: row.totalAmount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    customerName: customerName ?? null,
    importSource: row.importSource,
    jobContactEmail: row.jobContactEmail,
    jobContactPhone: row.jobContactPhone,
    jobContactMobile: row.jobContactMobile,
  };
}

async function customerNameMap(businessId: string, ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return names;
  const rows = await ownerDb
    .select({ id: schema.customers.id, name: schema.customers.name })
    .from(schema.customers)
    .where(and(eq(schema.customers.businessId, businessId), inArray(schema.customers.id, unique)));
  for (const row of rows) names.set(row.id, row.name);
  return names;
}

async function withCustomerNames(businessId: string, rows: Array<typeof schema.jobs.$inferSelect>): Promise<BotJobRecord[]> {
  const names = await customerNameMap(businessId, rows.map((row) => row.customerId ?? ""));
  return rows.map((row) => asJob(row, row.customerId ? names.get(row.customerId) ?? null : null));
}

function jobSearchWhere(query: string) {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return undefined;
  return and(...tokens.map((token) => {
    const term = `%${token}%`;
    return or(
      sql`LOWER(${schema.jobs.jobNumber}) LIKE ${term}`,
      sql`LOWER(COALESCE(${schema.jobs.title}, '')) LIKE ${term}`,
      sql`LOWER(COALESCE(${schema.jobs.description}, '')) LIKE ${term}`,
      sql`LOWER(${schema.jobs.address}) LIKE ${term}`,
      sql`LOWER(COALESCE(${schema.jobs.notes}, '')) LIKE ${term}`,
      sql`EXISTS (
        SELECT 1 FROM customers
        WHERE customers.id = ${schema.jobs.customerId}
          AND (
            LOWER(customers.name) LIKE ${term}
            OR LOWER(COALESCE(customers.email, '')) LIKE ${term}
            OR LOWER(COALESCE(customers.phone, '')) LIKE ${term}
          )
      )`,
    );
  }));
}

export function createBotStore(input: {
  createJob: BotDeps["createJob"];
  sendJobSms: BotDeps["sendJobSms"];
  sendJobEmail: BotDeps["sendJobEmail"];
}): BotDeps {
  return {
    readSecret: () => process.env.INFLOW_BOT_API_KEY,
    readBusinessId: () => process.env.INFLOW_BOT_BUSINESS_ID,
    createJob: input.createJob,
    sendJobSms: input.sendJobSms,
    sendJobEmail: input.sendJobEmail,

    async searchCustomers(businessId, query, limit) {
      const where = customerSearchWhere(query);
      if (!where) return [];
      const rows = await ownerDb
        .select(customerColumns)
        .from(schema.customers)
        .where(and(
          eq(schema.customers.businessId, businessId),
          where,
          sql`${schema.customers.isActive} IS DISTINCT FROM false`,
        ))
        .limit(limit);
      return rows.map(asCustomer);
    },

    async listCustomers(businessId, limit) {
      const rows = await ownerDb
        .select(customerColumns)
        .from(schema.customers)
        .where(and(
          eq(schema.customers.businessId, businessId),
          sql`${schema.customers.isActive} IS DISTINCT FROM false`,
        ))
        .orderBy(schema.customers.name)
        .limit(limit);
      return rows.map(asCustomer);
    },

    async getCustomer(businessId, id) {
      const [row] = await ownerDb
        .select(customerColumns)
        .from(schema.customers)
        .where(and(eq(schema.customers.businessId, businessId), eq(schema.customers.id, id)))
        .limit(1);
      return row ? asCustomer(row) : undefined;
    },

    async findCustomerMatches(businessId, query) {
      const clauses = [];
      if (query.name?.trim()) {
        clauses.push(sql`TRIM(LOWER(REGEXP_REPLACE(${schema.customers.name}, '\\s+', ' ', 'g'))) = ${query.name.trim().toLowerCase().replace(/\s+/g, " ")}`);
      }
      if (query.email?.trim()) {
        clauses.push(sql`LOWER(${schema.customers.email}) = ${query.email.trim().toLowerCase()}`);
      }
      if (query.phone?.trim()) {
        const digits = query.phone.replace(/\D/g, "");
        if (digits) {
          clauses.push(sql`(
            ${schema.customers.normalizedPhone} = ${digits}
            OR regexp_replace(coalesce(${schema.customers.phone}, ''), '[^0-9]', '', 'g') = ${digits}
            OR regexp_replace(coalesce(${schema.customers.mobile}, ''), '[^0-9]', '', 'g') = ${digits}
          )`);
        }
      }
      if (clauses.length === 0) return [];
      const rows = await ownerDb
        .select(customerColumns)
        .from(schema.customers)
        .where(and(eq(schema.customers.businessId, businessId), or(...clauses)));
      return rows.map(asCustomer);
    },

    async findCustomerByName(businessId, name) {
      const key = name.trim().toLowerCase().replace(/\s+/g, " ");
      const [row] = await ownerDb
        .select(customerColumns)
        .from(schema.customers)
        .where(and(
          eq(schema.customers.businessId, businessId),
          sql`TRIM(LOWER(REGEXP_REPLACE(${schema.customers.name}, '\\s+', ' ', 'g'))) = ${key}`,
        ))
        .limit(1);
      return row ? asCustomer(row) : undefined;
    },

    async createCustomer(businessId, values) {
      return runWithBusiness(businessId, async () => {
        const created = await storage.createCustomer({
          name: values.name,
          email: values.email,
          phone: values.phone,
          mobile: values.mobile,
          address: values.address,
          notes: values.notes,
          source: BOT_SOURCE,
        });
        return asCustomer(created);
      });
    },

    async listJobs(businessId, filter) {
      const conditions = [
        eq(schema.jobs.businessId, businessId),
        ne(schema.jobs.status, "archived"),
      ];
      if (filter.status) conditions.push(eq(schema.jobs.status, filter.status));
      if (filter.statuses?.length) conditions.push(inArray(schema.jobs.status, filter.statuses));
      if (filter.customerId) conditions.push(eq(schema.jobs.customerId, filter.customerId));
      if (filter.q) {
        const search = jobSearchWhere(filter.q);
        if (search) conditions.push(search);
      }
      if (filter.crew) {
        conditions.push(sql`(
          ${filter.crew} = ANY(COALESCE(${schema.jobs.assignedTo}, ARRAY[]::text[]))
          OR ${filter.crew} = ANY(COALESCE(${schema.jobs.assignedStaffIds}, ARRAY[]::text[]))
          OR EXISTS (
            SELECT 1 FROM employees
            WHERE employees.business_id = ${businessId}
              AND employees.id = ANY(COALESCE(${schema.jobs.assignedTo}, ARRAY[]::text[]) || COALESCE(${schema.jobs.assignedStaffIds}, ARRAY[]::text[]))
              AND (
                LOWER(employees.first_name || ' ' || employees.last_name) LIKE ${`%${filter.crew.toLowerCase()}%`}
                OR LOWER(employees.first_name) LIKE ${`%${filter.crew.toLowerCase()}%`}
              )
          )
        )`);
      }
      if (filter.from || filter.to) {
        const from = filter.from ?? filter.to!;
        const to = filter.to ?? filter.from!;
        const slackStart = new Date(`${from}T00:00:00Z`);
        slackStart.setUTCDate(slackStart.getUTCDate() - 1);
        const slackEnd = new Date(`${to}T23:59:59Z`);
        slackEnd.setUTCDate(slackEnd.getUTCDate() + 1);
        conditions.push(or(
          and(
            lte(schema.jobs.scheduledDate, slackEnd),
            gte(sql`COALESCE(${schema.jobs.scheduledEndDate}, ${schema.jobs.scheduledDate})`, slackStart),
          ),
          sql`${schema.jobs.scheduledDates} IS NOT NULL`,
        )!);
      }
      const rows = await ownerDb
        .select()
        .from(schema.jobs)
        .where(and(...conditions))
        .orderBy(desc(schema.jobs.updatedAt), desc(schema.jobs.createdAt))
        .limit(filter.from || filter.to ? 200 : filter.limit);
      let jobs = await withCustomerNames(businessId, rows);
      if (filter.from || filter.to) {
        const from = filter.from ?? filter.to!;
        const to = filter.to ?? filter.from!;
        jobs = jobs.filter((job) => {
          const dates: string[] = [];
          if (Array.isArray(job.scheduledDates) && job.scheduledDates.length > 0) {
            dates.push(...job.scheduledDates);
          } else if (job.scheduledDate) {
            const start = getNZDateString(job.scheduledDate);
            const end = job.scheduledEndDate ? getNZDateString(job.scheduledEndDate) : start;
            dates.push(start, end);
          }
          return dates.some((date) => date >= from && date <= to);
        }).slice(0, filter.limit);
      }
      return jobs;
    },

    async getJob(businessId, idOrNumber) {
      const byId = await ownerDb
        .select()
        .from(schema.jobs)
        .where(and(eq(schema.jobs.businessId, businessId), eq(schema.jobs.id, idOrNumber)))
        .limit(1);
      const row = byId[0] ?? (await ownerDb
        .select()
        .from(schema.jobs)
        .where(and(eq(schema.jobs.businessId, businessId), eq(schema.jobs.jobNumber, idOrNumber)))
        .limit(1))[0];
      if (!row || !belongsToBusiness(row.businessId, businessId)) return undefined;
      const [job] = await withCustomerNames(businessId, [row]);
      return job;
    },

    async updateJob(businessId, id, updates) {
      const existing = await this.getJob(businessId, id);
      if (!existing) return undefined;
      const updated = await runWithBusiness(businessId, () => storage.updateJob(id, updates as Partial<InsertJob>));
      if (!updated || !belongsToBusiness(updated.businessId, businessId)) return undefined;
      const [job] = await withCustomerNames(businessId, [updated]);
      return job;
    },

    async addNote(businessId, jobId, note) {
      return runWithBusiness(businessId, async () => {
        const entry = await storage.createJobDiaryEntry({
          jobId,
          entryType: "note",
          title: "Note",
          description: note,
          content: note,
          authorName: "Grok Bot",
          authorRole: "assistant",
          metadata: { source: BOT_SOURCE },
        });
        await ownerDb
          .update(schema.jobs)
          .set({ lastActivityAt: new Date() })
          .where(and(eq(schema.jobs.id, jobId), eq(schema.jobs.businessId, businessId)));
        return { id: entry.id };
      });
    },

    async listEmployees(businessId) {
      const rows = await ownerDb
        .select({
          id: schema.employees.id,
          firstName: schema.employees.firstName,
          lastName: schema.employees.lastName,
        })
        .from(schema.employees)
        .where(eq(schema.employees.businessId, businessId));
      return rows as BotEmployee[];
    },

    async listOpenQuotes(businessId, limit) {
      const rows = await ownerDb
        .select()
        .from(schema.jobs)
        .where(and(
          eq(schema.jobs.businessId, businessId),
          inArray(schema.jobs.status, ["quote", "lead"]),
        ))
        .orderBy(desc(schema.jobs.updatedAt))
        .limit(limit);
      return withCustomerNames(businessId, rows);
    },

    async listOverdueInvoices(businessId, limit) {
      const now = new Date();
      const rows = await ownerDb
        .select({
          id: schema.invoices.id,
          invoiceNumber: schema.invoices.invoiceNumber,
          customerId: schema.invoices.customerId,
          jobId: schema.invoices.jobId,
          status: schema.invoices.status,
          amount: schema.invoices.amount,
          dueDate: schema.invoices.dueDate,
          customerName: schema.customers.name,
        })
        .from(schema.invoices)
        .leftJoin(schema.customers, eq(schema.invoices.customerId, schema.customers.id))
        .where(and(
          eq(schema.invoices.businessId, businessId),
          ne(schema.invoices.status, "paid"),
          ne(schema.invoices.status, "cancelled"),
          or(
            eq(schema.invoices.status, "overdue"),
            lte(schema.invoices.dueDate, now),
          ),
        ))
        .orderBy(schema.invoices.dueDate)
        .limit(limit);
      return rows.map((row) => ({
        id: row.id,
        invoiceNumber: row.invoiceNumber,
        customerId: row.customerId,
        jobId: row.jobId,
        status: row.status,
        amount: String(row.amount),
        dueDate: row.dueDate,
        customerName: row.customerName,
      })) as BotInvoiceRecord[];
    },
  };
}
