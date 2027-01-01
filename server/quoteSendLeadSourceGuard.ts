import { storage } from "./storage";
import {
  LEAD_SOURCE_REQUIRED_CODE,
  quoteSendLeadSourceBlock,
} from "@shared/quoteSendLeadSource";

export type QuoteSendLeadSourceRejection = {
  status: 400;
  body: {
    success: false;
    code: typeof LEAD_SOURCE_REQUIRED_CODE;
    message: string;
  };
};

/**
 * Load the job card and customer, then decide whether a quote/proposal send
 * must be blocked for a blank lead_source. No job means there is no card to fill.
 */
export async function rejectQuoteSendIfLeadSourceMissing(opts: {
  jobId?: string | null;
  customerId?: string | null;
}): Promise<QuoteSendLeadSourceRejection | null> {
  const job = opts.jobId ? await storage.getJob(opts.jobId) : null;
  if (!job) return null;

  const customerId = opts.customerId || job.customerId;
  const customer = customerId ? await storage.getCustomer(customerId) : null;
  const message = quoteSendLeadSourceBlock({
    job: {
      leadSource: job.leadSource,
      storedLeadSource: job.leadSource,
      billingNameOverride: job.billingNameOverride,
      customerName: customer?.name ?? null,
      jobContactEmail: job.jobContactEmail,
      billingContactEmail: job.billingContactEmail,
    },
    customer: customer
      ? {
          name: customer.name,
          email: customer.email,
          invoiceCcEmail: customer.invoiceCcEmail,
        }
      : null,
  });

  if (!message) return null;
  return {
    status: 400,
    body: {
      success: false,
      code: LEAD_SOURCE_REQUIRED_CODE,
      message,
    },
  };
}
