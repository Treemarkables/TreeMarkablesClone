/**
 * Remembers that the user cleared a job-card text field.
 *
 * The mark is kept in this browser (localStorage) so a remount, a reload,
 * or another tab cannot paint the old paragraph back from a persisted
 * React Query snapshot or from the proposal-section fallback. A job
 * payload newer than the mark — someone saved real text after the clear —
 * wins and the mark is dropped.
 */

export type ClearableJobTextField = "description" | "internalNotes";

const memory = new Map<string, number>();

function storageKey(jobId: string, field: ClearableJobTextField): string {
  return `inflow.jobFieldCleared.v1.${jobId}.${field}`;
}

function readStored(key: string): number | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const ms = Number(raw);
    return Number.isFinite(ms) ? ms : null;
  } catch {
    return null;
  }
}

function writeStored(key: string, at: number | null): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (at == null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(at));
  } catch {
    // Private mode and some webviews throw. The in-memory mark still
    // covers this tab until reload.
  }
}

export function jobUpdatedAtMs(value: string | Date | number | null | undefined): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function markJobFieldCleared(
  jobId: string,
  field: ClearableJobTextField,
  at = Date.now(),
): void {
  if (!jobId || !Number.isFinite(at)) return;
  const key = storageKey(jobId, field);
  memory.set(key, at);
  writeStored(key, at);
}

export function unmarkJobFieldCleared(jobId: string, field: ClearableJobTextField): void {
  if (!jobId) return;
  const key = storageKey(jobId, field);
  memory.delete(key);
  writeStored(key, null);
}

export function readJobFieldClearedAt(
  jobId: string,
  field: ClearableJobTextField,
): number | null {
  if (!jobId) return null;
  const key = storageKey(jobId, field);
  const cached = memory.get(key);
  if (cached != null) return cached;
  const stored = readStored(key);
  if (stored != null) memory.set(key, stored);
  return stored;
}

/** Test helper. Production code leaves the marks in place for the tab. */
export function forgetJobFieldClears(): void {
  memory.clear();
  try {
    if (typeof localStorage === "undefined") return;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith("inflow.jobFieldCleared.v1.")) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    // ignore
  }
}
