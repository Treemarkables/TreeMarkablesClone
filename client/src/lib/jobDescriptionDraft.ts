/**
 * The job card description field (JobDetailsPanel) keeps what the user is
 * typing in its own state and only PUTs on blur. InvoiceBuilder used to read
 * the job form, which stays "" or the last saved value until that PUT comes
 * back. Publishing the field's current text here lets Invoice read it on the
 * same click, including text that has not been saved yet.
 *
 * Keyed by job id so a tab change that unmounts the field does not drop the
 * text before Invoice opens.
 */

const drafts = new Map<string, { text: string; dirty: boolean }>();

export interface JobDescriptionDraft {
  text: string;
  /**
   * True when the user typed this and it may not be on the server yet.
   * A mirror of the last server value, including an empty box, is not dirty.
   * That empty mirror must not hide a walkthrough link the server appended
   * after a video upload.
   */
  dirty: boolean;
}

export function publishJobDescriptionDraft(jobId: string, text: string, dirty = true): void {
  if (!jobId) return;
  drafts.set(jobId, { text, dirty });
}

export function readJobDescriptionDraft(jobId: string): JobDescriptionDraft | null {
  const row = drafts.get(jobId);
  if (!row) return null;
  return { text: row.text, dirty: row.dirty };
}

/** Unsaved typing wins over the job row. A non-dirty mirror does not. */
export function draftOverridesServer(
  draft: JobDescriptionDraft | null,
  server: string,
): boolean {
  return !!draft?.dirty && draft.text !== server;
}

export function clearJobDescriptionDraft(jobId: string): void {
  drafts.delete(jobId);
}
