/**
 * Job-card photo reminder bus.
 *
 * The timer lives on the Details tab, Mark Complete lives on the card chrome,
 * and the diary can be on another tab. A tiny window event lets those surfaces
 * ask the reminder host (mounted on the open job card) to show a prompt
 * without threading callbacks through JobDetailsPanel.
 */

export const JOB_PHOTO_REMINDER_EVENT = "job-photo-reminder";

export type JobPhotoReminderKind = "start-continue" | "stop" | "complete" | "upload";

export type JobPhotoReminderDetail = {
  jobId: string;
  kind: JobPhotoReminderKind;
  role?: "before" | "after";
};

export function requestJobPhotoReminder(detail: JobPhotoReminderDetail) {
  if (!detail.jobId || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(JOB_PHOTO_REMINDER_EVENT, { detail }));
}

export function requestAfterPhotoReminder(jobId: string) {
  requestJobPhotoReminder({ jobId, kind: "complete" });
}

export function notifyPhotoCaptureClosed(jobId: string) {
  if (!jobId || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("job-photo-capture-closed", { detail: { jobId } }));
}

export function notifyAfterPhotoReminderDone(jobId: string) {
  if (!jobId || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("job-photo-after-reminder-done", { detail: { jobId } }));
}
