/**
 * Body for a job-card text save.
 *
 * An empty string on its own is ignored by PUT /api/jobs (see
 * shouldStripEmptyJobText). Naming the field in `_clearFields` is how a
 * deliberate clear is stored.
 */

export type JobTextField = "description" | "internalNotes";

export type JobTextPatch = {
  description?: string;
  internalNotes?: string;
  _clearFields?: JobTextField[];
};

export function jobTextPatch(field: JobTextField, value: string): JobTextPatch {
  if (value.trim() === "") {
    return { [field]: "", _clearFields: [field] };
  }
  return { [field]: value };
}
