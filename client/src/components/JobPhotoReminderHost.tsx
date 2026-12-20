/**
 * Before/after photo reminders for an open job card.
 *
 * Mounted on JobCardMobile and JobCardDesktop so the banner, periodic nudge,
 * and After-photo prompt stay available even when the Details tab (and the
 * timer) is not on screen. Start still happens in JobTimerControl — this host
 * only reminds, and never blocks clock-in or clock-out.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PhotoCaptureModal } from "@/components/PhotoCaptureModal";
import { useToast } from "@/hooks/use-toast";
import {
  JOB_PHOTO_REMINDER_EVENT,
  notifyAfterPhotoReminderDone,
  notifyPhotoCaptureClosed,
  type JobPhotoReminderDetail,
} from "@/lib/jobPhotoReminderBus";
import {
  currentNudgeIntervalMs,
  loadNudgeState,
  saveNudgeState,
} from "@/lib/jobPhotoReminderStorage";
import {
  missingPhotoRole,
  photoReminderStatus,
  photoReminderStatusLabel,
  shouldFirePeriodicNudge,
  shouldShowRunningBanner,
  shouldShowStopAfterReminder,
} from "@shared/jobPhotoReminders";

type PhotoRoleResponse = {
  beforePhotos?: string[];
  afterPhotos?: string[];
};

type RunningTimer = {
  id: string;
  startedAt: string;
};

export function JobPhotoReminderHost({ jobId }: { jobId: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [afterOpen, setAfterOpen] = useState(false);
  const [captureRole, setCaptureRole] = useState<"before" | "after" | null>(null);
  const [nudgeVisible, setNudgeVisible] = useState(false);

  const { data: photos } = useQuery<PhotoRoleResponse>({
    queryKey: ["/api/jobs", jobId, "photos"],
    enabled: !!jobId,
    queryFn: async () => {
      const response = await fetch(`/api/jobs/${jobId}/photos`, { credentials: "include" });
      if (!response.ok) throw new Error("Could not load photo tags");
      return response.json() as Promise<PhotoRoleResponse>;
    },
    staleTime: 10_000,
  });

  const { data: timersResp } = useQuery<{ data: RunningTimer[] }>({
    queryKey: ["/api/jobs", jobId, "timers"],
    enabled: !!jobId,
    staleTime: 15_000,
  });

  const timers = timersResp?.data ?? [];
  const timerRunning = timers.length > 0;
  const status = useMemo(() => photoReminderStatus(photos), [photos]);
  const timerStartedAt = useMemo(() => {
    if (timers.length === 0) return null;
    return Math.min(...timers.map((timer) => new Date(timer.startedAt).getTime()));
  }, [timers]);

  const openCapture = useCallback((role: "before" | "after") => {
    setCaptureRole(role);
  }, []);

  const maybeShowAfterReminder = useCallback(async (requireTimersStopped: boolean) => {
    try {
      if (requireTimersStopped) {
        const timersRes = await fetch(`/api/jobs/${jobId}/timers`, { credentials: "include" });
        const timersFresh = timersRes.ok
          ? ((await timersRes.json()) as { data?: RunningTimer[] })
          : { data: [] };
        queryClient.setQueryData(["/api/jobs", jobId, "timers"], timersFresh);
        if ((timersFresh?.data ?? []).length > 0) {
          notifyAfterPhotoReminderDone(jobId);
          return;
        }
      }
      const fresh = await queryClient.fetchQuery<PhotoRoleResponse>({
        queryKey: ["/api/jobs", jobId, "photos"],
        queryFn: async () => {
          const response = await fetch(`/api/jobs/${jobId}/photos`, { credentials: "include" });
          if (!response.ok) throw new Error("Could not load photo tags");
          return response.json() as Promise<PhotoRoleResponse>;
        },
      });
      if (shouldShowStopAfterReminder(photoReminderStatus(fresh))) {
        setAfterOpen(true);
        return;
      }
    } catch {
      if (shouldShowStopAfterReminder(status)) {
        setAfterOpen(true);
        return;
      }
    }
    notifyAfterPhotoReminderDone(jobId);
  }, [jobId, queryClient, status]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<JobPhotoReminderDetail>).detail;
      if (!detail || detail.jobId !== jobId) return;
      if (detail.kind === "upload" && (detail.role === "before" || detail.role === "after")) {
        openCapture(detail.role);
        return;
      }
      if (detail.kind === "stop") {
        void maybeShowAfterReminder(true);
        return;
      }
      if (detail.kind === "complete") {
        void maybeShowAfterReminder(false);
      }
    };
    window.addEventListener(JOB_PHOTO_REMINDER_EVENT, handler);
    return () => window.removeEventListener(JOB_PHOTO_REMINDER_EVENT, handler);
  }, [jobId, maybeShowAfterReminder, openCapture]);

  useEffect(() => {
    if (!timerRunning || status.complete) {
      setNudgeVisible(false);
      return;
    }
    const tick = () => {
      const nudge = loadNudgeState(jobId);
      const intervalMs = currentNudgeIntervalMs();
      if (
        shouldFirePeriodicNudge({
          timerRunning: true,
          status,
          dismissed: nudge.dismissed,
          lastNudgeAt: nudge.lastNudgeAt,
          now: Date.now(),
          intervalMs,
          timerStartedAt,
        })
      ) {
        saveNudgeState(jobId, { lastNudgeAt: Date.now(), dismissed: false });
        setNudgeVisible(true);
        toast({
          title: "Before & After photos",
          description: photoReminderStatusLabel(status),
          duration: 12_000,
        });
      }
    };
    tick();
    const id = window.setInterval(tick, 15_000);
    return () => window.clearInterval(id);
  }, [jobId, status, timerRunning, timerStartedAt, toast]);

  const bannerVisible = shouldShowRunningBanner(timerRunning, status);
  const nextRole = missingPhotoRole(status);

  const dismissNudge = () => {
    saveNudgeState(jobId, { lastNudgeAt: Date.now(), dismissed: true });
    setNudgeVisible(false);
  };

  return (
    <>
      {bannerVisible && (
        <div
          className="mx-3 mb-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-50"
          data-testid="banner-photo-reminder"
        >
          <div className="flex items-start gap-2">
            <Camera className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">Before & After photos</div>
              <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                    status.hasBefore
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-100"
                      : "bg-white/80 text-amber-900 dark:bg-black/20 dark:text-amber-50"
                  }`}
                  data-testid="pill-before-photo-status"
                >
                  {status.hasBefore ? <Check className="h-3 w-3" /> : null}
                  Before photo: {status.hasBefore ? "done" : "missing"}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                    status.hasAfter
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-100"
                      : "bg-white/80 text-amber-900 dark:bg-black/20 dark:text-amber-50"
                  }`}
                  data-testid="pill-after-photo-status"
                >
                  {status.hasAfter ? <Check className="h-3 w-3" /> : null}
                  After photo: {status.hasAfter ? "done" : "missing"}
                </span>
              </div>
            </div>
            {nextRole && (
              <Button
                size="sm"
                className="h-9 flex-shrink-0"
                onClick={() => openCapture(nextRole)}
                data-testid="button-photo-reminder-upload"
              >
                {nextRole === "before" ? "Add Before" : "Add After"}
              </Button>
            )}
          </div>
        </div>
      )}

      {nudgeVisible && bannerVisible && (
        <div
          className="mx-3 mb-2 flex items-start gap-2 rounded-xl border border-border bg-card px-3 py-2.5 shadow-sm"
          data-testid="banner-photo-nudge"
        >
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">Still need job photos</div>
            <div className="text-xs text-muted-foreground">
              {photoReminderStatusLabel(status)}. Snap them while you are on site.
            </div>
          </div>
          {nextRole && (
            <Button
              size="sm"
              variant="outline"
              className="h-9 flex-shrink-0"
              onClick={() => openCapture(nextRole)}
              data-testid="button-photo-nudge-upload"
            >
              Upload
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            className="h-9 w-9 flex-shrink-0"
            onClick={dismissNudge}
            aria-label="Dismiss photo reminder"
            data-testid="button-photo-nudge-dismiss"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      <Dialog open={afterOpen} onOpenChange={setAfterOpen}>
        <DialogContent className="sm:max-w-md" data-testid="dialog-after-photo-reminder">
          <DialogHeader>
            <DialogTitle className="text-xl">Snap your After photos!</DialogTitle>
            <DialogDescription className="text-base text-foreground">
              This job does not have an After photo tagged yet. Take the finished-site
              shots now, or skip and finish.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              variant="outline"
              className="h-11"
              onClick={() => {
                setAfterOpen(false);
                notifyAfterPhotoReminderDone(jobId);
              }}
              data-testid="button-after-photo-skip"
            >
              Skip / Finish
            </Button>
            <Button
              className="h-11"
              onClick={() => {
                setAfterOpen(false);
                notifyAfterPhotoReminderDone(jobId);
                openCapture("after");
              }}
              data-testid="button-after-photo-upload"
            >
              Upload After photo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {captureRole && (
        <PhotoCaptureModal
          isOpen={!!captureRole}
          onClose={() => {
            setCaptureRole(null);
            notifyPhotoCaptureClosed(jobId);
          }}
          jobId={jobId}
          photoRole={captureRole}
          acceptImagesOnly
        />
      )}
    </>
  );
}
