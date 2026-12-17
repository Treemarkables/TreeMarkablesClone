/**
 * Clearing the job-card description (and internal notes) must persist.
 *
 * Run: node --experimental-strip-types --test client/src/lib/jobDescriptionClear.test.ts
 */
import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyJobVideoLinks, videoWalkthroughLine } from "../../../shared/videoJobDescription.ts";
import { shouldStripEmptyJobText } from "../../../shared/jobFieldPreserve.ts";
import { jobTextPatch } from "./jobTextPatch.ts";
import {
  forgetJobFieldClears,
  markJobFieldCleared,
  readJobFieldClearedAt,
  unmarkJobFieldCleared,
} from "./jobFieldClear.ts";
import { resolveClearedPlainText, resolveJobDescriptionField } from "./jobDescriptionEditor.ts";

const OLD = "I have some damaged macrocaroa trees to cut down and saw into rounds for splitting.";
const PROPOSAL = "Fell the damaged macrocaroa and the dying acacia.";
const WATCH = videoWalkthroughLine(
  "https://app.inflowapp.co.nz",
  "11111111-1111-4111-8111-111111111111",
);
const LOADED_AT = 1_000;
const CLEARED_AT = 2_000;
const LATER = 3_000;

/**
 * What PUT /api/jobs stores for description. Mirrors the route: strip an
 * empty value unless `_clearFields` names it, then force-null a clear and
 * re-apply customer video links (which do not restore the old paragraph).
 */
function descriptionStoredByPut(
  previous: string,
  body: Record<string, unknown>,
  videos: Array<{ id: string; showToCustomer: boolean }> = [],
): string {
  if (shouldStripEmptyJobText("description", body)) return previous;
  const clears = Array.isArray(body._clearFields) ? body._clearFields : [];
  if (clears.includes("description")) {
    return applyJobVideoLinks(null, videos, "https://app.inflowapp.co.nz");
  }
  const next = body.description;
  return typeof next === "string" ? next : previous;
}

afterEach(() => {
  forgetJobFieldClears();
});

describe("job text clear payload", () => {
  it("opts an empty description into _clearFields", () => {
    assert.deepEqual(jobTextPatch("description", ""), {
      description: "",
      _clearFields: ["description"],
    });
    assert.deepEqual(jobTextPatch("description", "   "), {
      description: "",
      _clearFields: ["description"],
    });
  });

  it("opts empty internal notes into _clearFields", () => {
    assert.deepEqual(jobTextPatch("internalNotes", ""), {
      internalNotes: "",
      _clearFields: ["internalNotes"],
    });
  });

  it("sends an edit without a clear", () => {
    assert.deepEqual(jobTextPatch("description", "Leave the rounds in the paddock."), {
      description: "Leave the rounds in the paddock.",
    });
  });
});

describe("server keeps a clear and ignores an accidental blank", () => {
  it("stores an empty description when the clear is explicit", () => {
    const body = jobTextPatch("description", "");
    assert.equal(shouldStripEmptyJobText("description", body), false);
    assert.equal(descriptionStoredByPut(OLD, body), "");
  });

  it("keeps the previous description when the empty string is not a clear", () => {
    const body = { description: "" };
    assert.equal(shouldStripEmptyJobText("description", body), true);
    assert.equal(descriptionStoredByPut(OLD, body), OLD);
  });

  it("keeps a customer video link and drops the paragraph on a clear", () => {
    const stored = descriptionStoredByPut(OLD, jobTextPatch("description", ""), [
      { id: "11111111-1111-4111-8111-111111111111", showToCustomer: true },
    ]);
    assert.equal(stored, WATCH);
    assert.equal(stored.includes("macrocaroa"), false);
  });

  it("stores an empty internal note when the clear is explicit", () => {
    const body = jobTextPatch("internalNotes", "");
    assert.equal(shouldStripEmptyJobText("internalNotes", body), false);
    assert.equal(shouldStripEmptyJobText("internalNotes", { internalNotes: "" }), true);
  });

  it("still saves a non-empty edit", () => {
    const next = "Only the acacia now.";
    assert.equal(descriptionStoredByPut(OLD, jobTextPatch("description", next)), next);
  });
});

describe("editor does not put the cleared description back", () => {
  it("keeps a dirty clear ahead of the saved paragraph", () => {
    const resolved = resolveJobDescriptionField({
      serverDescription: OLD,
      serverUpdatedAt: LOADED_AT,
      proposalDescription: PROPOSAL,
      draft: { text: "", dirty: true },
      locallyDirty: true,
      clearedAt: CLEARED_AT,
    });
    assert.equal(resolved.text, "");
    assert.equal(resolved.fromProposal, false);
    assert.equal(resolved.text.includes("macrocaroa"), false);
  });

  it("shows only a walkthrough line from the saved paragraph while the clear is unsaved", () => {
    const resolved = resolveJobDescriptionField({
      serverDescription: `${OLD}\n\n${WATCH}`,
      serverUpdatedAt: LOADED_AT,
      draft: { text: "", dirty: true },
      locallyDirty: true,
      clearedAt: CLEARED_AT,
    });
    assert.equal(resolved.text, WATCH);
    assert.equal(resolved.text.includes("macrocaroa"), false);
  });

  it("does not restore the paragraph when the payload is the same row the user cleared", () => {
    const resolved = resolveJobDescriptionField({
      serverDescription: OLD,
      serverUpdatedAt: CLEARED_AT,
      proposalDescription: PROPOSAL,
      draft: { text: "", dirty: false },
      locallyDirty: false,
      clearedAt: CLEARED_AT,
    });
    assert.equal(resolved.text, "");
    assert.equal(resolved.dropClear, false);
    assert.equal(resolved.fromProposal, false);
  });

  it("does not restore the paragraph from a stale refetch after the clear", () => {
    const resolved = resolveJobDescriptionField({
      serverDescription: OLD,
      serverUpdatedAt: LOADED_AT,
      proposalDescription: PROPOSAL,
      draft: { text: "", dirty: false },
      locallyDirty: false,
      clearedAt: CLEARED_AT,
    });
    assert.equal(resolved.action, "set");
    assert.equal(resolved.text, "");
    assert.equal(resolved.fromProposal, false);
    assert.equal(resolved.dropClear, false);
  });

  it("stays empty after the clear is saved, even when a proposal section has the old scope", () => {
    const resolved = resolveJobDescriptionField({
      serverDescription: "",
      serverUpdatedAt: CLEARED_AT,
      proposalDescription: PROPOSAL,
      draft: { text: "", dirty: false },
      locallyDirty: false,
      clearedAt: CLEARED_AT,
    });
    assert.equal(resolved.text, "");
    assert.equal(resolved.fromProposal, false);
  });

  it("still fills an unset description from the proposal", () => {
    const resolved = resolveJobDescriptionField({
      serverDescription: null,
      serverUpdatedAt: LOADED_AT,
      proposalDescription: PROPOSAL,
      draft: null,
      locallyDirty: false,
      clearedAt: null,
    });
    assert.equal(resolved.text, PROPOSAL);
    assert.equal(resolved.fromProposal, true);
  });

  it("shows a walkthrough link the server kept on the cleared description", () => {
    const resolved = resolveJobDescriptionField({
      serverDescription: WATCH,
      serverUpdatedAt: CLEARED_AT,
      proposalDescription: PROPOSAL,
      draft: { text: "", dirty: false },
      locallyDirty: false,
      clearedAt: CLEARED_AT,
    });
    assert.equal(resolved.text, WATCH);
    assert.equal(resolved.dropClear, false);
    assert.equal(resolved.fromProposal, false);
  });

  it("accepts a description saved after the clear", () => {
    const next = "Customer called back: only the acacia.";
    const resolved = resolveJobDescriptionField({
      serverDescription: next,
      serverUpdatedAt: LATER,
      proposalDescription: PROPOSAL,
      draft: { text: "", dirty: false },
      locallyDirty: false,
      clearedAt: CLEARED_AT,
    });
    assert.equal(resolved.text, next);
    assert.equal(resolved.dropClear, true);
  });

  it("does not let a refetch replace text the user is still editing", () => {
    const resolved = resolveJobDescriptionField({
      serverDescription: OLD,
      serverUpdatedAt: LATER,
      draft: { text: "Only the acacia", dirty: true },
      locallyDirty: true,
      clearedAt: null,
    });
    assert.equal(resolved.action, "set");
    assert.equal(resolved.text, "Only the acacia");
    assert.equal(resolved.markDirty, true);
  });
});

describe("internal notes clear", () => {
  it("does not restore notes from a stale payload", () => {
    const resolved = resolveClearedPlainText({
      serverText: "Gate code 1234",
      serverUpdatedAt: LOADED_AT,
      clearedAt: CLEARED_AT,
      locallyDirty: false,
    });
    assert.equal(resolved.text, "");
    assert.equal(resolved.dropClear, false);
  });

  it("keeps notes the user is typing", () => {
    const resolved = resolveClearedPlainText({
      serverText: "Gate code 1234",
      serverUpdatedAt: LATER,
      clearedAt: null,
      locallyDirty: true,
    });
    assert.equal(resolved.action, "keep");
  });

  it("shows notes saved after the clear", () => {
    const resolved = resolveClearedPlainText({
      serverText: "New gate code",
      serverUpdatedAt: LATER,
      clearedAt: CLEARED_AT,
      locallyDirty: false,
    });
    assert.equal(resolved.text, "New gate code");
    assert.equal(resolved.dropClear, true);
  });
});

describe("job card wiring", () => {
  const panel = readFileSync(new URL("../components/JobDetailsPanel.tsx", import.meta.url), "utf8");
  const routes = readFileSync(new URL("../../../server/routes.ts", import.meta.url), "utf8");

  it("saves a cleared description and internal notes with _clearFields", () => {
    assert.match(panel, /jobTextPatch\("description"/);
    assert.match(panel, /jobTextPatch\("internalNotes"/);
    assert.match(panel, /markJobFieldCleared\(jobId, "description"\)/);
    assert.match(panel, /resolveJobDescriptionField/);
    assert.match(panel, /resolveClearedPlainText/);
  });

  it("the job update route still strips an empty description unless the clear is explicit", () => {
    assert.match(routes, /shouldStripEmptyJobText\(contactField, req\.body\)/);
    assert.match(routes, /description', 'internalNotes'/);
  });
});

describe("clear mark", () => {
  it("remembers a clear for the job and forgets it when text is saved again", () => {
    assert.equal(readJobFieldClearedAt("job-1", "description"), null);
    markJobFieldCleared("job-1", "description", CLEARED_AT);
    assert.equal(readJobFieldClearedAt("job-1", "description"), CLEARED_AT);
    assert.equal(readJobFieldClearedAt("job-1", "internalNotes"), null);
    unmarkJobFieldCleared("job-1", "description");
    assert.equal(readJobFieldClearedAt("job-1", "description"), null);
  });
});
