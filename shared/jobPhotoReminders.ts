/**
 * Before/after photo reminders tied to the job-card timer.
 *
 * Detection uses the same tagged URL lists the job card already stores
 * (`jobs.beforePhotos` / `jobs.afterPhotos`, returned by GET /api/jobs/:id/photos).
 * Reminder dismissal lives in browser storage so a refresh does not spam the crew
 * and no schema change is required.
 */

/** How often a running timer nudges if Before or After photos are still missing. */
export const PHOTO_REMINDER_NUDGE_INTERVAL_MS = 60 * 60 * 1000;

export const PHOTO_REMINDER_NUDGE_INTERVAL_OVERRIDE_KEY =
  "job-photo-reminder:nudge-interval-ms";

export type JobPhotoRoleLists = {
  beforePhotos?: readonly string[] | null;
  afterPhotos?: readonly string[] | null;
};

export type PhotoReminderStatus = {
  hasBefore: boolean;
  hasAfter: boolean;
  complete: boolean;
};

export type ReminderStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type PhotoReminderNudgeState = {
  lastNudgeAt: number | null;
  dismissed: boolean;
};

function taggedUrls(urls: readonly string[] | null | undefined): string[] {
  if (!urls) return [];
  return urls.filter((url) => typeof url === "string" && url.trim().length > 0);
}

export function photoReminderStatus(photos: JobPhotoRoleLists | null | undefined): PhotoReminderStatus {
  const hasBefore = taggedUrls(photos?.beforePhotos).length > 0;
  const hasAfter = taggedUrls(photos?.afterPhotos).length > 0;
  return { hasBefore, hasAfter, complete: hasBefore && hasAfter };
}

export function photoReminderStatusLabel(status: PhotoReminderStatus): string {
  const before = status.hasBefore ? "Before photo: done" : "Before photo: missing";
  const after = status.hasAfter ? "After photo: done" : "After photo: missing";
  return `${before} · ${after}`;
}

export function shouldShowStartBeforeReminder(
  status: PhotoReminderStatus,
  dismissedThisSession: boolean,
): boolean {
  return !status.hasBefore && !dismissedThisSession;
}

export function shouldShowStopAfterReminder(status: PhotoReminderStatus): boolean {
  return !status.hasAfter;
}

export function shouldShowRunningBanner(
  timerRunning: boolean,
  status: PhotoReminderStatus,
): boolean {
  return timerRunning && !status.complete;
}

export function missingPhotoRole(status: PhotoReminderStatus): "before" | "after" | null {
  if (!status.hasBefore) return "before";
  if (!status.hasAfter) return "after";
  return null;
}

export function resolveNudgeIntervalMs(overrideRaw: string | null | undefined): number {
  if (overrideRaw == null || overrideRaw.trim() === "") {
    return PHOTO_REMINDER_NUDGE_INTERVAL_MS;
  }
  const parsed = Number(overrideRaw);
  if (!Number.isFinite(parsed) || parsed < 1000) {
    return PHOTO_REMINDER_NUDGE_INTERVAL_MS;
  }
  return Math.floor(parsed);
}

export function shouldFirePeriodicNudge(input: {
  timerRunning: boolean;
  status: PhotoReminderStatus;
  dismissed: boolean;
  lastNudgeAt: number | null;
  now: number;
  intervalMs: number;
  timerStartedAt: number | null;
}): boolean {
  if (!input.timerRunning || input.status.complete || input.dismissed) return false;
  const anchor = input.lastNudgeAt ?? input.timerStartedAt;
  if (anchor == null) return false;
  return input.now - anchor >= input.intervalMs;
}

export function startReminderStorageKey(jobId: string): string {
  return `job-photo-reminder:start-dismissed:${jobId}`;
}

export function nudgeStorageKey(jobId: string): string {
  return `job-photo-reminder:nudge:${jobId}`;
}

export function readStartReminderDismissed(store: ReminderStore, jobId: string): boolean {
  return store.getItem(startReminderStorageKey(jobId)) === "1";
}

export function writeStartReminderDismissed(store: ReminderStore, jobId: string): void {
  store.setItem(startReminderStorageKey(jobId), "1");
}

export function readNudgeState(store: ReminderStore, jobId: string): PhotoReminderNudgeState {
  const raw = store.getItem(nudgeStorageKey(jobId));
  if (!raw) return { lastNudgeAt: null, dismissed: false };
  try {
    const parsed = JSON.parse(raw) as { lastNudgeAt?: unknown; dismissed?: unknown };
    const lastNudgeAt =
      typeof parsed.lastNudgeAt === "number" && Number.isFinite(parsed.lastNudgeAt)
        ? parsed.lastNudgeAt
        : null;
    return { lastNudgeAt, dismissed: parsed.dismissed === true };
  } catch {
    return { lastNudgeAt: null, dismissed: false };
  }
}

export function writeNudgeState(
  store: ReminderStore,
  jobId: string,
  state: PhotoReminderNudgeState,
): void {
  store.setItem(nudgeStorageKey(jobId), JSON.stringify(state));
}

export function diaryPhotoUrlsFromUpload(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];
  const data = (payload as { data?: unknown }).data;
  if (!data || typeof data !== "object") return [];
  const entry = data as { photos?: unknown; photoUrl?: unknown };
  const fromList = Array.isArray(entry.photos)
    ? entry.photos.filter((url): url is string => typeof url === "string" && url.trim().length > 0)
    : [];
  if (fromList.length > 0) return fromList;
  return typeof entry.photoUrl === "string" && entry.photoUrl.trim().length > 0
    ? [entry.photoUrl]
    : [];
}
