import {
  PHOTO_REMINDER_NUDGE_INTERVAL_OVERRIDE_KEY,
  readNudgeState,
  readStartReminderDismissed,
  resolveNudgeIntervalMs,
  writeNudgeState,
  writeStartReminderDismissed,
  type PhotoReminderNudgeState,
  type ReminderStore,
} from "@shared/jobPhotoReminders";

function safeStore(kind: "localStorage" | "sessionStorage"): ReminderStore {
  return {
    getItem(key) {
      try {
        return window[kind].getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        window[kind].setItem(key, value);
      } catch {
        /* private-mode Safari */
      }
    },
  };
}

export function sessionReminderStore(): ReminderStore {
  return safeStore("sessionStorage");
}

export function localReminderStore(): ReminderStore {
  return safeStore("localStorage");
}

export function wasStartReminderDismissed(jobId: string): boolean {
  return readStartReminderDismissed(sessionReminderStore(), jobId);
}

export function dismissStartReminder(jobId: string): void {
  writeStartReminderDismissed(sessionReminderStore(), jobId);
}

function nudgeDismissedKey(jobId: string): string {
  return `job-photo-reminder:nudge-dismissed:${jobId}`;
}

export function loadNudgeState(jobId: string): PhotoReminderNudgeState {
  const stored = readNudgeState(localReminderStore(), jobId);
  return {
    lastNudgeAt: stored.lastNudgeAt,
    dismissed: sessionReminderStore().getItem(nudgeDismissedKey(jobId)) === "1",
  };
}

export function saveNudgeState(jobId: string, state: PhotoReminderNudgeState): void {
  writeNudgeState(localReminderStore(), jobId, {
    lastNudgeAt: state.lastNudgeAt,
    dismissed: false,
  });
  if (state.dismissed) {
    sessionReminderStore().setItem(nudgeDismissedKey(jobId), "1");
  }
}

export function currentNudgeIntervalMs(): number {
  let override: string | null = null;
  try {
    override = window.sessionStorage.getItem(PHOTO_REMINDER_NUDGE_INTERVAL_OVERRIDE_KEY);
  } catch {
    override = null;
  }
  return resolveNudgeIntervalMs(override);
}
