/**
 * PUT /api/jobs drops an empty description, internal notes, or contact
 * field unless the client lists it in `_clearFields`.
 *
 * A partial save used to blank those columns by accident (a form reset
 * sent ""). The safeguard keeps the stored text in that case. A deliberate
 * clear — the user deleted the Job Description — must opt in, or the next
 * refetch paints the old paragraph back into the box.
 */

export function shouldStripEmptyJobText(
  field: string,
  body: { _clearFields?: unknown } & Record<string, unknown>,
): boolean {
  const clears = Array.isArray(body._clearFields) ? body._clearFields : [];
  if (clears.includes(field)) return false;
  if (!Object.prototype.hasOwnProperty.call(body, field)) return false;
  const raw = body[field];
  return raw === "" || raw === null || raw === undefined;
}
