/**
 * Run: node --experimental-strip-types --test shared/jobPhotoReminders.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PHOTO_REMINDER_NUDGE_INTERVAL_MS,
  diaryPhotoUrlsFromUpload,
  missingPhotoRole,
  nudgeStorageKey,
  photoReminderStatus,
  photoReminderStatusLabel,
  readNudgeState,
  readStartReminderDismissed,
  resolveNudgeIntervalMs,
  shouldFirePeriodicNudge,
  shouldShowRunningBanner,
  shouldShowStartBeforeReminder,
  shouldShowStopAfterReminder,
  startReminderStorageKey,
  writeNudgeState,
  writeStartReminderDismissed,
  type ReminderStore,
} from "./jobPhotoReminders.ts";

function memoryStore(initial: Record<string, string> = {}): ReminderStore {
  const data = { ...initial };
  return {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe("photo reminder detection", () => {
  it("treats empty or blank tagged lists as missing", () => {
    assert.deepEqual(photoReminderStatus({ beforePhotos: [], afterPhotos: ["", "  "] }), {
      hasBefore: false,
      hasAfter: false,
      complete: false,
    });
    assert.deepEqual(photoReminderStatus(null), {
      hasBefore: false,
      hasAfter: false,
      complete: false,
    });
  });

  it("detects tagged before and after photos independently", () => {
    const beforeOnly = photoReminderStatus({
      beforePhotos: ["/objects/photos/before.jpg"],
      afterPhotos: [],
    });
    assert.equal(beforeOnly.hasBefore, true);
    assert.equal(beforeOnly.hasAfter, false);
    assert.equal(beforeOnly.complete, false);
    assert.equal(missingPhotoRole(beforeOnly), "after");

    const both = photoReminderStatus({
      beforePhotos: ["/objects/photos/before.jpg"],
      afterPhotos: ["/objects/photos/after.jpg"],
    });
    assert.equal(both.complete, true);
    assert.equal(missingPhotoRole(both), null);
    assert.equal(photoReminderStatusLabel(both), "Before photo: done · After photo: done");
  });
});

describe("photo reminder decisions", () => {
  const missing = photoReminderStatus({});
  const beforeOnly = photoReminderStatus({ beforePhotos: ["/b.jpg"] });
  const both = photoReminderStatus({ beforePhotos: ["/b.jpg"], afterPhotos: ["/a.jpg"] });

  it("shows the start reminder only when Before is missing and this session has not dismissed it", () => {
    assert.equal(shouldShowStartBeforeReminder(missing, false), true);
    assert.equal(shouldShowStartBeforeReminder(missing, true), false);
    assert.equal(shouldShowStartBeforeReminder(beforeOnly, false), false);
  });

  it("shows the stop reminder only when After is missing", () => {
    assert.equal(shouldShowStopAfterReminder(missing), true);
    assert.equal(shouldShowStopAfterReminder(beforeOnly), true);
    assert.equal(shouldShowStopAfterReminder(both), false);
  });

  it("keeps the running banner up until both roles are tagged", () => {
    assert.equal(shouldShowRunningBanner(true, missing), true);
    assert.equal(shouldShowRunningBanner(true, beforeOnly), true);
    assert.equal(shouldShowRunningBanner(true, both), false);
    assert.equal(shouldShowRunningBanner(false, missing), false);
  });
});

describe("periodic nudge interval", () => {
  const missing = photoReminderStatus({});
  const both = photoReminderStatus({ beforePhotos: ["/b.jpg"], afterPhotos: ["/a.jpg"] });
  const startedAt = 1_000_000;

  it("defaults to 60 minutes and accepts a QA override of at least 1 second", () => {
    assert.equal(PHOTO_REMINDER_NUDGE_INTERVAL_MS, 60 * 60 * 1000);
    assert.equal(resolveNudgeIntervalMs(null), PHOTO_REMINDER_NUDGE_INTERVAL_MS);
    assert.equal(resolveNudgeIntervalMs("500"), PHOTO_REMINDER_NUDGE_INTERVAL_MS);
    assert.equal(resolveNudgeIntervalMs("5000"), 5000);
  });

  it("fires after the interval from timer start, then from the last nudge", () => {
    assert.equal(
      shouldFirePeriodicNudge({
        timerRunning: true,
        status: missing,
        dismissed: false,
        lastNudgeAt: null,
        now: startedAt + PHOTO_REMINDER_NUDGE_INTERVAL_MS - 1,
        intervalMs: PHOTO_REMINDER_NUDGE_INTERVAL_MS,
        timerStartedAt: startedAt,
      }),
      false,
    );
    assert.equal(
      shouldFirePeriodicNudge({
        timerRunning: true,
        status: missing,
        dismissed: false,
        lastNudgeAt: null,
        now: startedAt + PHOTO_REMINDER_NUDGE_INTERVAL_MS,
        intervalMs: PHOTO_REMINDER_NUDGE_INTERVAL_MS,
        timerStartedAt: startedAt,
      }),
      true,
    );
    assert.equal(
      shouldFirePeriodicNudge({
        timerRunning: true,
        status: missing,
        dismissed: false,
        lastNudgeAt: startedAt + PHOTO_REMINDER_NUDGE_INTERVAL_MS,
        now: startedAt + PHOTO_REMINDER_NUDGE_INTERVAL_MS + 10,
        intervalMs: PHOTO_REMINDER_NUDGE_INTERVAL_MS,
        timerStartedAt: startedAt,
      }),
      false,
    );
  });

  it("stops nudging when photos are complete, the timer is stopped, or the crew dismissed it", () => {
    const due = {
      timerRunning: true,
      status: missing,
      dismissed: false,
      lastNudgeAt: null,
      now: startedAt + PHOTO_REMINDER_NUDGE_INTERVAL_MS,
      intervalMs: PHOTO_REMINDER_NUDGE_INTERVAL_MS,
      timerStartedAt: startedAt,
    };
    assert.equal(shouldFirePeriodicNudge({ ...due, status: both }), false);
    assert.equal(shouldFirePeriodicNudge({ ...due, timerRunning: false }), false);
    assert.equal(shouldFirePeriodicNudge({ ...due, dismissed: true }), false);
  });
});

describe("photo reminder storage", () => {
  it("remembers a start-modal dismiss per job for the session store", () => {
    const store = memoryStore();
    assert.equal(readStartReminderDismissed(store, "job-1"), false);
    writeStartReminderDismissed(store, "job-1");
    assert.equal(readStartReminderDismissed(store, "job-1"), true);
    assert.equal(readStartReminderDismissed(store, "job-2"), false);
    assert.equal(startReminderStorageKey("job-1"), "job-photo-reminder:start-dismissed:job-1");
  });

  it("round-trips nudge time and dismiss, and ignores corrupt JSON", () => {
    const store = memoryStore();
    assert.deepEqual(readNudgeState(store, "job-1"), { lastNudgeAt: null, dismissed: false });
    writeNudgeState(store, "job-1", { lastNudgeAt: 42, dismissed: true });
    assert.deepEqual(readNudgeState(store, "job-1"), { lastNudgeAt: 42, dismissed: true });
    store.setItem(nudgeStorageKey("job-2"), "{not json");
    assert.deepEqual(readNudgeState(store, "job-2"), { lastNudgeAt: null, dismissed: false });
  });

  it("keeps last nudge time in the long-lived store payload", () => {
    const store = memoryStore();
    writeNudgeState(store, "job-1", { lastNudgeAt: 99, dismissed: false });
    assert.equal(readNudgeState(store, "job-1").lastNudgeAt, 99);
  });

  it("reads uploaded diary photo URLs from the existing diary-photos payload", () => {
    assert.deepEqual(
      diaryPhotoUrlsFromUpload({
        success: true,
        data: { photoUrl: "/objects/photos/a.jpg", photos: ["/objects/photos/a.jpg", "/objects/photos/b.jpg"] },
      }),
      ["/objects/photos/a.jpg", "/objects/photos/b.jpg"],
    );
    assert.deepEqual(
      diaryPhotoUrlsFromUpload({ data: { photoUrl: "/objects/photos/a.jpg" } }),
      ["/objects/photos/a.jpg"],
    );
    assert.deepEqual(diaryPhotoUrlsFromUpload({}), []);
  });
});
