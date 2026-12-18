/**
 * What the Job Description box should show after a server payload arrives.
 *
 * Unsaved typing wins. A clear wins over the paragraph that was just deleted,
 * over a stale refetch of that paragraph, and over the proposal-section
 * fallback that fills a blank job. A customer walkthrough link the server
 * kept is still shown. A newer non-empty save replaces the clear.
 */

import {
  appendMissingWatchLines,
  descriptionWithoutWatchLines,
} from "../../../shared/videoJobDescription.ts";
import type { JobDescriptionDraft } from "./jobDescriptionDraft.ts";
import { jobUpdatedAtMs } from "./jobFieldClear.ts";

export interface ResolvedJobDescription {
  /** Leave the textarea alone (the user is still editing). */
  action: "keep" | "set";
  text: string;
  fromProposal: boolean;
  /** The draft is ahead of the job row. */
  markDirty: boolean;
  /** Publish the shown text as a dirty draft (a walkthrough line was added). */
  republishDirty: boolean;
  /** A save newer than the clear stored real description text. */
  dropClear: boolean;
}

export function resolveJobDescriptionField(input: {
  serverDescription: string | null | undefined;
  serverUpdatedAt?: string | Date | number | null;
  proposalDescription?: string | null;
  draft: JobDescriptionDraft | null;
  locallyDirty: boolean;
  clearedAt: number | null;
}): ResolvedJobDescription {
  const server = input.serverDescription ?? "";
  const proposal = (input.proposalDescription ?? "").trim();
  const existing = input.draft;
  const serverMs = jobUpdatedAtMs(input.serverUpdatedAt);
  const clearedAt = input.clearedAt;

  if (existing?.dirty && existing.text !== server) {
    const shown = appendMissingWatchLines(existing.text, server);
    return {
      action: "set",
      text: shown,
      fromProposal: false,
      markDirty: true,
      republishDirty: shown !== existing.text,
      dropClear: false,
    };
  }
  if (input.locallyDirty) {
    return {
      action: "keep",
      text: "",
      fromProposal: false,
      markDirty: false,
      republishDirty: false,
      dropClear: false,
    };
  }

  const serverBody = descriptionWithoutWatchLines(server);
  if (clearedAt != null) {
    // Only a payload strictly newer than the row the user cleared can put
    // real text back. The same timestamp is that row (or our own clear),
    // so a clock-skewed updatedAt cannot resurrect the paragraph.
    const newerWithText = serverMs != null && serverMs > clearedAt && serverBody.trim().length > 0;
    if (newerWithText) {
      return {
        action: "set",
        text: server,
        fromProposal: false,
        markDirty: false,
        republishDirty: false,
        dropClear: true,
      };
    }
    const shown = serverBody.trim() ? "" : appendMissingWatchLines("", server);
    return {
      action: "set",
      text: shown,
      fromProposal: false,
      markDirty: false,
      republishDirty: false,
      dropClear: false,
    };
  }

  if (!serverBody && proposal) {
    const merged = appendMissingWatchLines(proposal, server);
    return {
      action: "set",
      text: merged,
      fromProposal: true,
      markDirty: false,
      republishDirty: false,
      dropClear: false,
    };
  }
  if (server.trim()) {
    return {
      action: "set",
      text: server,
      fromProposal: false,
      markDirty: false,
      republishDirty: false,
      dropClear: false,
    };
  }
  return {
    action: "set",
    text: "",
    fromProposal: false,
    markDirty: false,
    republishDirty: false,
    dropClear: false,
  };
}

/**
 * Internal Notes has the same clear/refetch problem and no proposal or
 * video-link merge. Empty stays empty until a newer payload has text.
 */
export function resolveClearedPlainText(input: {
  serverText: string | null | undefined;
  serverUpdatedAt?: string | Date | number | null;
  clearedAt: number | null;
  locallyDirty: boolean;
}): { action: "keep" | "set"; text: string; dropClear: boolean } {
  if (input.locallyDirty) return { action: "keep", text: "", dropClear: false };
  const server = input.serverText ?? "";
  const serverMs = jobUpdatedAtMs(input.serverUpdatedAt);
  if (input.clearedAt != null) {
    const replaced = serverMs != null && serverMs > input.clearedAt && server.trim().length > 0;
    if (replaced) return { action: "set", text: server, dropClear: true };
    return { action: "set", text: "", dropClear: false };
  }
  return { action: "set", text: server, dropClear: false };
}
