import type { JobDescriptionDraft } from "./jobDescriptionDraft";

/**
 * Text to copy onto a new invoice from the job card.
 *
 * `formDescription ?? savedDescription` is wrong here: the form is reset to
 * "" and only catches up after the blur PUT returns, and `??` keeps that
 * empty string. A second paragraph typed after the first save has landed
 * is also missing, because the form still holds the shorter saved value.
 * The live field wins, including "" when the user has cleared it.
 */
export function invoiceJobDescription(input: {
  liveDraft?: string | null;
  hasLiveDraft: boolean;
  formDescription?: string | null;
  savedDescription?: string | null;
}): string {
  if (input.hasLiveDraft) return input.liveDraft ?? "";
  const form = input.formDescription ?? "";
  if (form.length > 0) return form;
  return input.savedDescription ?? "";
}

export function invoiceJobDescriptionFromDraft(
  draft: JobDescriptionDraft | null,
  formDescription: string | null | undefined,
  savedDescription: string | null | undefined,
): string {
  return invoiceJobDescription({
    liveDraft: draft?.text ?? null,
    // A non-dirty draft is only a mirror of the field. An empty mirror must
    // not wipe a description the server updated (the video walkthrough link).
    hasLiveDraft: draft != null && draft.dirty !== false,
    formDescription,
    savedDescription,
  });
}

/**
 * Which description the invoice editor shows first.
 * A saved invoice description wins so reopening does not stomp edits made
 * on the invoice. Otherwise the same order InvoiceBuilder already used:
 * proposal introduction, then quote description, then the job description.
 * The job description is returned whole — newlines included — when it is
 * the one that applies.
 */
export function invoiceDescriptionFromSources(input: {
  existingInvoiceDescription?: string | null;
  hasProposal: boolean;
  proposalIntroduction?: string | null;
  hasQuote: boolean;
  quoteDescription?: string | null;
  jobDescription?: string | null;
}): string {
  const existing = input.existingInvoiceDescription ?? "";
  if (existing.trim()) return existing;
  if (input.hasProposal) {
    return input.proposalIntroduction || input.jobDescription || "";
  }
  if (input.hasQuote) {
    return input.quoteDescription || input.jobDescription || "";
  }
  return input.jobDescription || "";
}

/**
 * Text the PDF, the invoice email attachment, and the customer pages show.
 * A saved invoice description wins. An empty one falls through to the live
 * job description, then to notes kept on older invoices.
 */
export function customerFacingInvoiceDescription(input: {
  invoiceDescription?: string | null;
  jobDescription?: string | null;
  notes?: string | null;
}): string {
  return input.invoiceDescription || input.jobDescription || input.notes || "";
}

/** Description stored on the invoice, including notes on older rows. */
export function savedInvoiceDescriptionText(invoice: {
  description?: string | null;
  notes?: string | null;
} | null | undefined): string {
  if (!invoice) return "";
  const saved = invoice.description ?? invoice.notes ?? "";
  return saved.trim() ? saved : "";
}

/** Sent or paid invoices keep the description that was sent. */
export function invoiceDescriptionIsLocked(input: {
  sentDate?: string | Date | null;
  status?: string | null;
}): boolean {
  if (input.sentDate) return true;
  const status = (input.status ?? "").trim().toLowerCase();
  return status === "sent" || status === "paid";
}

/**
 * Job description to offer on an open invoice.
 * Until the modal's refetch settles, the description passed in from the job
 * card is all we have. After that, a saved edit that the card's 60s cache
 * missed wins when the passed text is still the invoice's old copy, or when
 * the passed text is empty. An unsaved card draft that already differs from
 * the invoice is kept.
 */
export function resolveCurrentJobDescription(input: {
  passedDescription?: string | null;
  fetchedDescription?: string | null;
  fetchSettled: boolean;
  invoiceDescription?: string | null;
}): string {
  const passed = input.passedDescription ?? "";
  if (!input.fetchSettled) return passed;
  const fetched = input.fetchedDescription ?? "";
  if (passed === fetched) return passed;
  if (!passed.trim() && fetched.trim()) return fetched;
  const invoice = (input.invoiceDescription ?? "").trim();
  if (passed.trim() === invoice && fetched.trim() !== invoice) return fetched;
  return passed;
}

/**
 * Banner on an unsent, unpaid invoice whose job description changed after
 * the invoice was made. Hidden once the editor already shows that job text,
 * or after Keep invoice text.
 */
export function shouldPromptJobDescriptionChange(input: {
  hasExistingInvoice: boolean;
  sentDate?: string | Date | null;
  status?: string | null;
  savedDescription?: string | null;
  jobDescription?: string | null;
  editorDescription?: string | null;
  dismissed?: boolean;
}): boolean {
  if (!input.hasExistingInvoice || input.dismissed) return false;
  if (invoiceDescriptionIsLocked(input)) return false;
  const job = (input.jobDescription ?? "").trim();
  if (!job) return false;
  if (job === (input.savedDescription ?? "").trim()) return false;
  if (job === (input.editorDescription ?? "").trim()) return false;
  return true;
}
