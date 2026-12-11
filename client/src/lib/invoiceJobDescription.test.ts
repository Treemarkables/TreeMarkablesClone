/**
 * Job description → invoice, including a click that happens before blur-save.
 *
 * Run: node --experimental-strip-types --test client/src/lib/invoiceJobDescription.test.ts
 */
import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  customerFacingInvoiceDescription,
  invoiceDescriptionFromSources,
  invoiceDescriptionIsLocked,
  invoiceJobDescription,
  invoiceJobDescriptionFromDraft,
  resolveCurrentJobDescription,
  savedInvoiceDescriptionText,
  shouldPromptJobDescriptionChange,
} from "./invoiceJobDescription.ts";
import {
  clearJobDescriptionDraft,
  publishJobDescriptionDraft,
  readJobDescriptionDraft,
} from "./jobDescriptionDraft.ts";

const FULL = "Fell the gum at the fence.\n\nChip all brush and leave the site tidy.";
const FIRST_LINE = "Fell the gum at the fence.";
const JOB_ID = "job-synthetic-invoice-desc";

function oldFormSnapshot(formDescription: string | null | undefined, saved: string | null | undefined) {
  // What GlobalJobCard passed before this fix. `??` keeps "".
  return formDescription ?? saved ?? "";
}

afterEach(() => {
  clearJobDescriptionDraft(JOB_ID);
});

describe("invoice description carry-over", () => {
  it("carries the full multiline description on an immediate invoice click", () => {
    // New work order: form is still the initial "" and nothing is saved yet.
    assert.equal(oldFormSnapshot("", ""), "");

    publishJobDescriptionDraft(JOB_ID, FULL);
    const carried = invoiceJobDescriptionFromDraft(readJobDescriptionDraft(JOB_ID), "", "");
    assert.equal(carried, FULL);
    assert.equal(carried.includes("\n\n"), true);
  });

  it("carries text typed after an earlier save, not just the saved prefix", () => {
    // First paragraph was saved and synced into the form. The second was not.
    assert.equal(oldFormSnapshot(FIRST_LINE, FIRST_LINE), FIRST_LINE);
    assert.notEqual(oldFormSnapshot(FIRST_LINE, FIRST_LINE), FULL);

    const carried = invoiceJobDescription({
      hasLiveDraft: true,
      liveDraft: FULL,
      formDescription: FIRST_LINE,
      savedDescription: FIRST_LINE,
    });
    assert.equal(carried, FULL);
  });

  it("keeps a saved multiline description when the field is not mounted", () => {
    const carried = invoiceJobDescription({
      hasLiveDraft: false,
      formDescription: "",
      savedDescription: FULL,
    });
    assert.equal(carried, FULL);
  });

  it("keeps a saved description that the form has already caught up to", () => {
    const carried = invoiceJobDescription({
      hasLiveDraft: true,
      liveDraft: FULL,
      formDescription: FULL,
      savedDescription: FULL,
    });
    assert.equal(carried, FULL);
  });

  it("uses an unsaved draft over the last saved value", () => {
    const unsaved = `${FULL}\nStack the logs on the drive.`;
    const carried = invoiceJobDescription({
      hasLiveDraft: true,
      liveDraft: unsaved,
      formDescription: FULL,
      savedDescription: FULL,
    });
    assert.equal(carried, unsaved);
  });

  it("keeps an intentional clear instead of restoring the saved description", () => {
    const carried = invoiceJobDescription({
      hasLiveDraft: true,
      liveDraft: "",
      formDescription: "",
      savedDescription: FULL,
    });
    assert.equal(carried, "");
  });

  it("does not let an empty server-mirror hide a walkthrough link saved on the job", () => {
    publishJobDescriptionDraft(JOB_ID, "", false);
    const carried = invoiceJobDescriptionFromDraft(
      readJobDescriptionDraft(JOB_ID),
      "",
      "Watch the on-site walkthrough: https://app.example.com/watch/00000000-0000-4000-8000-000000000001",
    );
    assert.match(carried, /\/watch\/00000000-0000-4000-8000-000000000001/);
  });
});

describe("invoice description from proposal, quote, and existing invoice", () => {
  it("uses the full job description when there is no proposal or quote", () => {
    assert.equal(
      invoiceDescriptionFromSources({
        hasProposal: false,
        hasQuote: false,
        jobDescription: FULL,
      }),
      FULL,
    );
  });

  it("keeps a non-empty invoice description so a reopen does not create a second copy", () => {
    assert.equal(
      invoiceDescriptionFromSources({
        existingInvoiceDescription: "Already on the invoice.",
        hasProposal: true,
        proposalIntroduction: "Short intro",
        hasQuote: false,
        jobDescription: FULL,
      }),
      "Already on the invoice.",
    );
  });

  it("fills an empty saved invoice description from the full job description", () => {
    assert.equal(
      invoiceDescriptionFromSources({
        existingInvoiceDescription: "",
        hasProposal: false,
        hasQuote: false,
        jobDescription: FULL,
      }),
      FULL,
    );
  });

  it("still prefers a proposal introduction when the job description is only the fallback", () => {
    assert.equal(
      invoiceDescriptionFromSources({
        hasProposal: true,
        proposalIntroduction: "Proposal intro",
        hasQuote: true,
        quoteDescription: "Quote text",
        jobDescription: FULL,
      }),
      "Proposal intro",
    );
  });
});

describe("job description changed since the invoice was made", () => {
  const saved = "Fell the gum at the fence.";
  const updated = "Fell the gum at the fence.\n\nChip all brush and leave the site tidy.";

  it("prompts when an unsent invoice still has the old description", () => {
    assert.equal(
      shouldPromptJobDescriptionChange({
        hasExistingInvoice: true,
        status: "draft",
        savedDescription: saved,
        jobDescription: updated,
        editorDescription: saved,
      }),
      true,
    );
  });

  it("does not prompt when the job description is empty or only whitespace", () => {
    assert.equal(
      shouldPromptJobDescriptionChange({
        hasExistingInvoice: true,
        status: "pending",
        savedDescription: saved,
        jobDescription: "   ",
        editorDescription: saved,
      }),
      false,
    );
  });

  it("does not prompt when the texts match aside from surrounding space", () => {
    assert.equal(
      shouldPromptJobDescriptionChange({
        hasExistingInvoice: true,
        status: "pending",
        savedDescription: `  ${saved}  `,
        jobDescription: saved,
        editorDescription: saved,
      }),
      false,
    );
  });

  it("does not prompt once the editor already shows the job description", () => {
    assert.equal(
      shouldPromptJobDescriptionChange({
        hasExistingInvoice: true,
        status: "pending",
        savedDescription: saved,
        jobDescription: updated,
        editorDescription: updated,
      }),
      false,
    );
  });

  it("does not prompt after Keep invoice text", () => {
    assert.equal(
      shouldPromptJobDescriptionChange({
        hasExistingInvoice: true,
        status: "pending",
        savedDescription: saved,
        jobDescription: updated,
        editorDescription: saved,
        dismissed: true,
      }),
      false,
    );
  });

  it("does not prompt for a new invoice or a sent or paid one", () => {
    assert.equal(
      shouldPromptJobDescriptionChange({
        hasExistingInvoice: false,
        savedDescription: saved,
        jobDescription: updated,
        editorDescription: saved,
      }),
      false,
    );
    for (const status of ["sent", "SENT", "paid", "Paid"]) {
      assert.equal(
        shouldPromptJobDescriptionChange({
          hasExistingInvoice: true,
          status,
          savedDescription: saved,
          jobDescription: updated,
          editorDescription: saved,
        }),
        false,
        status,
      );
    }
    assert.equal(invoiceDescriptionIsLocked({ sentDate: "2026-12-01T00:00:00.000Z", status: "draft" }), true);
    assert.equal(invoiceDescriptionIsLocked({ sentDate: new Date("2026-12-01"), status: "pending" }), true);
    assert.equal(invoiceDescriptionIsLocked({ status: "overdue" }), false);
    assert.equal(
      shouldPromptJobDescriptionChange({
        hasExistingInvoice: true,
        sentDate: "2026-12-01",
        status: "draft",
        savedDescription: saved,
        jobDescription: updated,
        editorDescription: saved,
      }),
      false,
    );
  });

  it("reads the saved description from the invoice column, then notes", () => {
    assert.equal(savedInvoiceDescriptionText({ description: saved, notes: "old notes" }), saved);
    assert.equal(savedInvoiceDescriptionText({ description: null, notes: "old notes" }), "old notes");
    assert.equal(savedInvoiceDescriptionText({ description: "   ", notes: "old notes" }), "");
    assert.equal(savedInvoiceDescriptionText(null), "");
  });

  it("uses a just-fetched job description when the passed text is still the invoice copy", () => {
    assert.equal(
      resolveCurrentJobDescription({
        passedDescription: saved,
        fetchedDescription: updated,
        fetchSettled: true,
        invoiceDescription: saved,
      }),
      updated,
    );
  });

  it("keeps an unsaved card draft that already differs from the invoice", () => {
    const draft = `${updated}\nStack the logs on the drive.`;
    assert.equal(
      resolveCurrentJobDescription({
        passedDescription: draft,
        fetchedDescription: updated,
        fetchSettled: true,
        invoiceDescription: saved,
      }),
      draft,
    );
  });

  it("waits for the refetch before replacing the passed description", () => {
    assert.equal(
      resolveCurrentJobDescription({
        passedDescription: saved,
        fetchedDescription: updated,
        fetchSettled: false,
        invoiceDescription: saved,
      }),
      saved,
    );
  });

  it("uses a fetched description when the card passed an empty one", () => {
    assert.equal(
      resolveCurrentJobDescription({
        passedDescription: "",
        fetchedDescription: updated,
        fetchSettled: true,
        invoiceDescription: saved,
      }),
      updated,
    );
  });
});

describe("customer-facing invoice description", () => {
  it("prefers the saved invoice description, then the job, then notes", () => {
    assert.equal(
      customerFacingInvoiceDescription({
        invoiceDescription: "On the invoice",
        jobDescription: "On the job",
        notes: "Older notes",
      }),
      "On the invoice",
    );
    assert.equal(
      customerFacingInvoiceDescription({
        invoiceDescription: "",
        jobDescription: "On the job",
        notes: "Older notes",
      }),
      "On the job",
    );
    assert.equal(
      customerFacingInvoiceDescription({
        invoiceDescription: null,
        jobDescription: "",
        notes: "Older notes",
      }),
      "Older notes",
    );
    assert.equal(
      customerFacingInvoiceDescription({
        invoiceDescription: null,
        jobDescription: null,
        notes: null,
      }),
      "",
    );
  });
});

describe("invoice wiring", () => {
  const builder = readFileSync(new URL("../components/InvoiceBuilder.tsx", import.meta.url), "utf8");
  const card = readFileSync(new URL("../components/GlobalJobCard.tsx", import.meta.url), "utf8");
  const details = readFileSync(new URL("../components/JobDetailsPanel.tsx", import.meta.url), "utf8");
  const routes = readFileSync(new URL("../../../server/routes.ts", import.meta.url), "utf8");
  const viewer = readFileSync(new URL("../pages/InvoiceViewer.tsx", import.meta.url), "utf8");
  const view = readFileSync(new URL("../pages/InvoiceView.tsx", import.meta.url), "utf8");

  it("reads the live draft into the invoice and still passes line items and totals", () => {
    assert.match(card, /invoiceJobDescriptionFromDraft/);
    assert.match(card, /readJobDescriptionDraft/);
    assert.match(card, /lineItems:/);
    assert.match(card, /totalAmount:/);
    assert.match(details, /publishJobDescriptionDraft/);
    assert.match(details, /e\.target\.value/);
    assert.match(builder, /invoiceDescriptionFromSources/);
    // Prices stay ex-GST at save. Description text is not turned into a line.
    assert.match(builder, /toStoredExGst/);
    assert.match(builder, /No final fallback/);
  });

  it("does not create a second invoice when one already exists", () => {
    assert.match(builder, /isCreatingRef/);
    assert.match(builder, /Existing invoice detected, updating instead of creating new/);
    assert.match(routes, /Invoice already exists for this job/);
    assert.match(routes, /res\.status\(409\)/);
  });

  it("refetches the job on open and offers the new description without writing it yet", () => {
    assert.match(builder, /Fetch existing invoices for this job[\s\S]*?staleTime: 0/);
    assert.match(builder, /refetchOnMount: "always"/);
    assert.match(builder, /shouldPromptJobDescriptionChange/);
    assert.match(builder, /The job description has changed since this invoice was made/);
    assert.match(builder, /Use job description/);
    assert.match(builder, /Keep invoice text/);
    assert.match(builder, /Refresh from job/);
    assert.match(builder, /button-use-job-description/);
    assert.match(builder, /button-refresh-description-from-job/);
  });

  it("shows the saved invoice description on the PDF and both customer pages", () => {
    assert.match(routes, /customerFacingInvoiceDescription\(/);
    assert.doesNotMatch(routes, /const description = job\?\.description \|\| invoiceData\.notes/);
    assert.match(viewer, /customerFacingInvoiceDescription/);
    assert.match(view, /customerFacingInvoiceDescription/);
    assert.doesNotMatch(viewer, /job\?\.description \|\| invoice\.notes/);
  });
});
