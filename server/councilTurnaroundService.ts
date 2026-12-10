/**
 * Loads Gisborne District Council jobs for the signed-in company only.
 * The SQL prefilter is wider than the shared name match; buildCouncilTurnaround
 * applies the same council rules as the dispatch filter, including the
 * Kiwa Pools and Recovery Emergency Management exclusions.
 */
import { and, eq, inArray, or, sql } from "drizzle-orm";
import {
  buildCouncilTurnaround,
  type CouncilTurnaroundInvoice,
  type CouncilTurnaroundReport,
  type CouncilTurnaroundSourceJob,
} from "@shared/councilTurnaround";
import * as schema from "@shared/schema";
import { db } from "./db";

export async function loadCouncilTurnaround(
  businessId: string,
  range: { from: string | null; to: string | null },
): Promise<CouncilTurnaroundReport> {
  const rows = await db
    .select({
      id: schema.jobs.id,
      businessId: schema.jobs.businessId,
      jobNumber: schema.jobs.jobNumber,
      status: schema.jobs.status,
      address: schema.jobs.address,
      description: schema.jobs.description,
      importSource: schema.jobs.importSource,
      billingNameOverride: schema.jobs.billingNameOverride,
      jobContactEmail: schema.jobs.jobContactEmail,
      billingContactEmail: schema.jobs.billingContactEmail,
      receivedAt: schema.jobs.receivedAt,
      createdAt: schema.jobs.createdAt,
      completedDate: schema.jobs.completedDate,
      customerName: schema.customers.name,
      customerEmail: schema.customers.email,
      invoiceCcEmail: schema.customers.invoiceCcEmail,
    })
    .from(schema.jobs)
    .innerJoin(schema.customers, eq(schema.jobs.customerId, schema.customers.id))
    .where(and(
      eq(schema.jobs.businessId, businessId),
      eq(schema.customers.businessId, businessId),
      or(
        sql`lower(${schema.customers.name}) like '%gisborne%' and lower(${schema.customers.name}) like '%council%'`,
        sql`lower(coalesce(${schema.jobs.billingNameOverride}, '')) like '%gisborne%' and lower(coalesce(${schema.jobs.billingNameOverride}, '')) like '%council%'`,
        sql`lower(coalesce(${schema.customers.email}, '')) like '%@gdc.govt.nz%'`,
        sql`lower(coalesce(${schema.customers.invoiceCcEmail}, '')) like '%@gdc.govt.nz%'`,
        sql`lower(coalesce(${schema.jobs.jobContactEmail}, '')) like '%@gdc.govt.nz%'`,
        sql`lower(coalesce(${schema.jobs.billingContactEmail}, '')) like '%@gdc.govt.nz%'`,
      ),
    ));

  const ids = rows.map((row) => row.id);
  const invoiceRows = ids.length === 0
    ? []
    : await db
      .select({
        jobId: schema.invoices.jobId,
        businessId: schema.invoices.businessId,
        status: schema.invoices.status,
        createdAt: schema.invoices.createdAt,
        sentDate: schema.invoices.sentDate,
        paidAt: schema.invoices.paidAt,
      })
      .from(schema.invoices)
      .where(and(
        eq(schema.invoices.businessId, businessId),
        inArray(schema.invoices.jobId, ids),
      ));

  const invoicesByJob = new Map<string, CouncilTurnaroundInvoice[]>();
  for (const invoice of invoiceRows) {
    if (!invoice.jobId || invoice.businessId !== businessId) continue;
    const list = invoicesByJob.get(invoice.jobId) ?? [];
    list.push({
      status: invoice.status,
      createdAt: invoice.createdAt,
      sentDate: invoice.sentDate,
      paidAt: invoice.paidAt,
    });
    invoicesByJob.set(invoice.jobId, list);
  }

  const jobs: CouncilTurnaroundSourceJob[] = rows.map((row) => ({
    id: row.id,
    businessId: row.businessId,
    jobNumber: row.jobNumber,
    status: row.status,
    address: row.address,
    description: row.description,
    importSource: row.importSource,
    customerName: row.customerName,
    billingNameOverride: row.billingNameOverride,
    emails: [row.customerEmail, row.invoiceCcEmail, row.jobContactEmail, row.billingContactEmail],
    receivedAt: row.receivedAt,
    createdAt: row.createdAt,
    completedDate: row.completedDate,
    invoices: invoicesByJob.get(row.id) ?? [],
  }));

  return buildCouncilTurnaround({
    businessId,
    from: range.from,
    to: range.to,
    jobs,
  });
}
