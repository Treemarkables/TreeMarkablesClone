/**
 * Quote / proposal send gate for jobs.lead_source.
 *
 * Staff must fill Lead Source before sending a quote, except Gisborne District
 * Council jobs (Jullian's standing rule: GDC is not tracked in lead_source).
 * Any non-empty stored value is accepted so legacy keys on older jobs still send.
 */

import { isGisborneDistrictCouncilJob } from "./councilJobFilter.ts";
import { orgOnlyBillingName } from "./orgOnlyBilling.ts";

export const LEAD_SOURCE_REQUIRED_CODE = "LEAD_SOURCE_REQUIRED";

export const LEAD_SOURCE_REQUIRED_MESSAGE =
  "Lead Source is required before sending a quote. Select a lead source, then send again.";

export type QuoteSendLeadSourceJob = {
  leadSource?: string | null;
  storedLeadSource?: string | null;
  billingNameOverride?: string | null;
  customerName?: string | null;
  customerEmail?: string | null;
  jobContactEmail?: string | null;
  billingContactEmail?: string | null;
} | null | undefined;

export type QuoteSendLeadSourceCustomer = {
  name?: string | null;
  email?: string | null;
  invoiceCcEmail?: string | null;
  billingContactEmail?: string | null;
  jobContactEmail?: string | null;
} | null | undefined;

export function hasFilledLeadSource(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/** Stored jobs.lead_source, ignoring the display-only "repeat" default on GET. */
export function storedLeadSourceOf(job: QuoteSendLeadSourceJob): string | null {
  if (!job) return null;
  if ("storedLeadSource" in job) {
    const stored = job.storedLeadSource;
    return typeof stored === "string" ? stored : stored ?? null;
  }
  return job.leadSource ?? null;
}

export function isGisborneDistrictCouncilQuoteSend(input: {
  job?: QuoteSendLeadSourceJob;
  customer?: QuoteSendLeadSourceCustomer;
}): boolean {
  const job = input.job;
  const customer = input.customer;
  const customerName = customer?.name || job?.customerName || null;
  const emails = [
    customer?.email,
    customer?.invoiceCcEmail,
    customer?.billingContactEmail,
    customer?.jobContactEmail,
    job?.customerEmail,
    job?.jobContactEmail,
    job?.billingContactEmail,
  ];

  if (
    isGisborneDistrictCouncilJob({
      customerName,
      billingNameOverride: job?.billingNameOverride,
      emails,
    })
  ) {
    return true;
  }

  return (
    orgOnlyBillingName(
      customer
        ? {
            name: customer.name,
            email: customer.email,
            invoiceCcEmail: customer.invoiceCcEmail,
            billingContactEmail: customer.billingContactEmail,
            jobContactEmail: customer.jobContactEmail,
          }
        : null,
      job
        ? {
            name: job.customerName,
            email: job.customerEmail,
            billingContactEmail: job.billingContactEmail,
            jobContactEmail: job.jobContactEmail,
          }
        : null,
      job?.billingNameOverride
        ? { name: job.billingNameOverride }
        : null,
    ) !== null
  );
}

export function quoteSendRequiresLeadSource(input: {
  job?: QuoteSendLeadSourceJob;
  customer?: QuoteSendLeadSourceCustomer;
}): boolean {
  if (!input.job) return false;
  if (isGisborneDistrictCouncilQuoteSend(input)) return false;
  return !hasFilledLeadSource(storedLeadSourceOf(input.job));
}

export function quoteSendLeadSourceBlock(input: {
  job?: QuoteSendLeadSourceJob;
  customer?: QuoteSendLeadSourceCustomer;
}): string | null {
  return quoteSendRequiresLeadSource(input) ? LEAD_SOURCE_REQUIRED_MESSAGE : null;
}
