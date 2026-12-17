// Shared sequence for the job-card "job's done" buttons.
//
// "Complete & Invoice" marks the job complete, creates the invoice if needed,
// and emails it. It does not talk to Xero — the dialog still asks afterwards.
//
// "Complete, Invoice & Xero" runs that same sequence, then sends the invoice
// to Xero. A Xero failure (or a known reason not to call Xero) is reported
// back here and does not undo the completed job or the emailed invoice.

import { jobAlreadySentToXero } from "@shared/jobPaymentDisplay";

export const COMPLETE_INVOICE_PROGRESS = {
  complete: "Marking job complete...",
  create: "Creating invoice...",
  email: "Emailing invoice...",
  xero: "Sending to Xero...",
} as const;

export type XeroSkipReason = "not_connected" | "already_sent" | "no_access";

export type XeroSendPlan =
  | { attempt: true }
  | { attempt: false; reason: XeroSkipReason };

/**
 * Whether the 3-step button should call the Xero send.
 *
 * `connected === false` is a definite "not connected" from /api/xero/status.
 * `connected === undefined` means the check failed or hasn't landed — try the
 * send and let the existing endpoint say what happened.
 * Already-sent jobs are not sent again (that endpoint would refuse anyway).
 * `canSendToXero` is the same plan gate as the 2-step "Send to Xero as well?" step.
 */
export function planXeroSend(input: {
  canSendToXero: boolean;
  connected: boolean | undefined;
  xeroStatus?: string | null;
  xeroInvoiceId?: string | null;
}): XeroSendPlan {
  if (!input.canSendToXero) return { attempt: false, reason: "no_access" };
  if (jobAlreadySentToXero(input.xeroStatus, input.xeroInvoiceId)) {
    return { attempt: false, reason: "already_sent" };
  }
  if (input.connected === false) return { attempt: false, reason: "not_connected" };
  return { attempt: true };
}

export function xeroSkipMessage(reason: XeroSkipReason): string {
  switch (reason) {
    case "not_connected":
      return "Xero isn't connected, so the invoice was not sent there. Connect Xero in Settings, then use Send to Xero.";
    case "already_sent":
      return "This invoice is already in Xero, so it was not sent again.";
    case "no_access":
      return "Xero sync isn't available on this account, so the invoice was not sent there.";
  }
}

/** Shown on the review step, before anything is sent. */
export function xeroPlanReviewLine(plan: XeroSendPlan): string {
  if (plan.attempt) return "This will also send the invoice to Xero.";
  switch (plan.reason) {
    case "not_connected":
      return "Xero isn't connected. The job will still be completed and the invoice emailed. Nothing will be sent to Xero.";
    case "already_sent":
      return "This invoice is already in Xero, so it won't be sent again.";
    case "no_access":
      return "Xero sync isn't available on this account. The invoice will still be emailed.";
  }
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

/** Same wording the job card's Send to Xero toast uses, so a failure reads the same in both places. */
export function xeroFailureMessage(error: unknown): string {
  const record =
    error && typeof error === "object" ? (error as Record<string, unknown>) : null;
  const bodyValue = record?.body ?? record;
  const body =
    bodyValue && typeof bodyValue === "object"
      ? (bodyValue as Record<string, unknown>)
      : null;
  const details =
    body?.details && typeof body.details === "object"
      ? (body.details as Record<string, unknown>)
      : null;

  if (body?.errorCode === "ALREADY_SENT") {
    return (
      readString(body.message) ||
      'This invoice is already in Xero. Use "Reset Xero Sync" first if you need to re-send it.'
    );
  }
  if (body?.errorCode === "DUPLICATE_INVOICE_NUMBER") {
    return (
      readString(details?.suggestion) ||
      readString(body.message) ||
      "That invoice number is already in use in Xero."
    );
  }
  if (body?.missingField === "address") {
    return (
      readString(body.message) ||
      "This job needs a valid address before it can go to Xero."
    );
  }
  const suggestion = readString(details?.suggestion);
  if (suggestion) return suggestion;
  return (
    readString(body?.message) ||
    readString(record?.message) ||
    "Failed to send invoice to Xero. Please try again."
  );
}

export interface CreatedInvoiceRef {
  id: string;
  invoiceNumber?: string;
}

export interface InvoiceCreateBody {
  invoiceType: "full";
  customData: Record<string, unknown>;
}

export interface CompleteInvoiceEmail {
  /** Set when a draft invoice already exists. Otherwise the create body is posted first. */
  existingInvoice: CreatedInvoiceRef | null;
  to: string;
  cc?: string;
  businessName: string;
}

export type XeroStep =
  | { action: "omit" }
  | { action: "skip"; reason: XeroSkipReason }
  | { action: "send"; send: () => Promise<unknown> };

export interface XeroOutcome {
  status: "sent" | "failed" | "skipped";
  message: string;
  /** Set when status is "skipped", so the dialog can tell "already in Xero" from a real miss. */
  reason?: XeroSkipReason;
}

export interface CompleteInvoiceRunResult {
  emailedTo: string | null;
  xero: XeroOutcome | null;
}

export interface JsonResponse {
  json: () => Promise<unknown>;
}

function createdInvoiceFrom(payload: unknown): CreatedInvoiceRef {
  const created =
    payload && typeof payload === "object"
      ? (payload as { success?: boolean; message?: string; data?: { id?: unknown; invoiceNumber?: unknown } })
      : null;
  const id = created?.data?.id;
  if (!created?.success || typeof id !== "string" || !id) {
    throw new Error(created?.message || "Failed to create the invoice.");
  }
  const invoiceNumber = created.data?.invoiceNumber;
  return {
    id,
    invoiceNumber: typeof invoiceNumber === "string" ? invoiceNumber : undefined,
  };
}

/**
 * Complete the job, create + email the invoice, and optionally send to Xero.
 * Throws only when complete / create / email fails — those are safe to retry.
 * A Xero failure is returned on `xero` and does not throw, so the caller can
 * leave the completed job and the sent invoice in place.
 */
export async function runCompleteAndInvoice(input: {
  jobId: string;
  markComplete: boolean;
  createInvoice: InvoiceCreateBody | null;
  email: CompleteInvoiceEmail | null;
  xero: XeroStep;
  request: (method: string, url: string, body?: unknown) => Promise<JsonResponse>;
  onProgress?: (message: string) => void;
}): Promise<CompleteInvoiceRunResult> {
  const progress = input.onProgress ?? (() => {});

  if (input.markComplete) {
    progress(COMPLETE_INVOICE_PROGRESS.complete);
    await input.request("PUT", `/api/jobs/${input.jobId}`, { status: "completed" });
  }

  let emailedTo: string | null = null;
  if (input.email) {
    let invoice = input.email.existingInvoice;
    if (!invoice) {
      progress(COMPLETE_INVOICE_PROGRESS.create);
      const res = await input.request(
        "POST",
        `/api/jobs/${input.jobId}/convert-to-invoice`,
        input.createInvoice,
      );
      invoice = createdInvoiceFrom(await res.json());
    }

    progress(COMPLETE_INVOICE_PROGRESS.email);
    const businessName = input.email.businessName;
    await input.request("POST", `/api/invoices/${invoice.id}/send-email`, {
      to: input.email.to,
      cc: input.email.cc,
      subject: `Invoice ${invoice.invoiceNumber}${businessName ? ` from ${businessName}` : ""}`,
    });
    emailedTo = input.email.to;
  }

  if (input.xero.action === "omit") {
    return { emailedTo, xero: null };
  }
  if (input.xero.action === "skip") {
    return {
      emailedTo,
      xero: {
        status: "skipped",
        reason: input.xero.reason,
        message: xeroSkipMessage(input.xero.reason),
      },
    };
  }

  progress(COMPLETE_INVOICE_PROGRESS.xero);
  try {
    await input.xero.send();
    return {
      emailedTo,
      xero: { status: "sent", message: "The invoice was sent to Xero." },
    };
  } catch (error) {
    return {
      emailedTo,
      xero: { status: "failed", message: xeroFailureMessage(error) },
    };
  }
}

export function confirmButtonLabel(input: {
  working: boolean;
  progress: string;
  alsoSendToXero: boolean;
  alreadyIssued: boolean;
  jobStatus?: string | null;
  willSendToXero: boolean;
}): string {
  if (input.working) return input.progress;
  if (!input.alsoSendToXero || !input.willSendToXero) {
    if (!input.alreadyIssued) return "Send invoice";
    if (input.jobStatus === "completed") return "Continue";
    return "Mark complete";
  }
  if (!input.alreadyIssued) return "Send invoice & Xero";
  if (input.jobStatus === "completed") return "Send to Xero";
  return "Complete & send to Xero";
}

export function flowResultCopy(input: {
  emailedTo: string | null;
  invoiceNumber: string;
  xero: XeroOutcome | null;
}): { title: string; lines: string[] } {
  const invoiceLine = input.emailedTo
    ? `Invoice ${input.invoiceNumber} was emailed to ${input.emailedTo}.`
    : `Invoice ${input.invoiceNumber} had already been sent to the customer.`;
  const jobLine = "The job is marked complete.";

  if (!input.xero) {
    return {
      title: input.emailedTo ? "Invoice sent" : "Job complete",
      lines: [invoiceLine],
    };
  }
  if (input.xero.status === "sent") {
    return {
      title: "Sent to Xero",
      lines: [jobLine, invoiceLine, "The invoice was sent to Xero."],
    };
  }
  if (input.xero.status === "skipped") {
    return {
      title: input.emailedTo ? "Invoice sent" : "Job complete",
      lines: [jobLine, invoiceLine, input.xero.message],
    };
  }
  return {
    title: "Invoice sent, Xero didn't",
    lines: [
      jobLine,
      invoiceLine,
      `Sending to Xero failed: ${input.xero.message}`,
      "The job and the customer invoice were left as they are. Use Send to Xero to try again.",
    ],
  };
}
