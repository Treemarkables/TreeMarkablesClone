/**
 * Live job timer — clock in / clock out on a job from the job card.
 *
 * Rendered inside JobDetailsPanel, so it appears on both JobCardMobile and
 * JobCardDesktop. Start opens a staff picker (checkbox list) so a foreman
 * can clock the whole crew in at once; each running timer is listed with
 * its own elapsed clock and Stop button, plus "Stop all" for end of day.
 *
 * One running timer per staff member (DB-enforced). Picking someone who is
 * clocked in on a different job shows an "on Job #N" badge — starting them
 * here finalizes that other timer first (server-side stop-and-switch).
 * Stopping writes a staffTimeEntries entry and recomputes labour cost,
 * back-costing and gross margin server-side.
 */
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Play, Square, Timer, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { getNZDateString } from "@shared/dateUtils";
import type { RoleKey } from "@/lib/crewRoles";
import { parseClockInRoles, rolesFromDayRolePayload } from "@shared/crewDayRoles";
import { RoleChips } from "@/components/crew/RoleChips";
import { StaffPickerList } from "@/components/crew/StaffPickerList";
import {
  ClockOutChecklistSheet,
  type OutstandingItem,
} from "@/components/crew/ClockOutChecklistSheet";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import {
  jhaAssessmentHref,
  type JobRiskAssessmentLink,
  type RiskAssessmentStatus,
} from "@shared/jhaJobRisk";
import {
  photoReminderStatus,
  shouldShowStartBeforeReminder,
} from "@shared/jobPhotoReminders";
import { requestJobPhotoReminder } from "@/lib/jobPhotoReminderBus";
import {
  dismissStartReminder,
  wasStartReminderDismissed,
} from "@/lib/jobPhotoReminderStorage";

interface RunningTimer {
  id: string;
  jobId: string;
  employeeId: string;
  employeeName: string;
  startedAt: string;
  jobNumber?: number | null;
}

interface EmployeeRow {
  id: string;
  firstName: string;
  lastName: string;
  isActive?: boolean;
}

// One-shot clock-in location for the crew-tracking stamp. Resolves null on
// denial, timeout, or missing API (e.g. the iOS webview before the location
// permission plist lands) — clock-in must never block on GPS.
function getClockInLocation(): Promise<{ lat: number; lng: number; accuracy: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    // Belt-and-braces: some webviews fire neither callback.
    const fallback = setTimeout(() => resolve(null), 6000);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(fallback);
        resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy });
      },
      () => { clearTimeout(fallback); resolve(null); },
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 60_000 },
    );
  });
}

function formatElapsed(startedAt: string): string {
  const totalSec = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function JobTimerControl({ jobId }: { jobId: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const [, navigate] = useLocation();

  const [pickerOpen, setPickerOpen] = useState(false);
  const [riskPromptOpen, setRiskPromptOpen] = useState(false);
  const [photoStartOpen, setPhotoStartOpen] = useState(false);
  const [awaitingBeforeCapture, setAwaitingBeforeCapture] = useState(false);
  const [pendingOutstanding, setPendingOutstanding] = useState<OutstandingItem[] | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [roles, setRoles] = useState<Record<string, RoleKey[]>>({});
  // True once a chip in this dialog is tapped. Prefill from today's roles must
  // not by itself enable "Save roles" — only an actual change should.
  const [rolesDirty, setRolesDirty] = useState(false);
  const [outstanding, setOutstanding] = useState<OutstandingItem[] | null>(null);
  // Backdated clock-in — "we started at 7:30 but forgot to press the button".
  const [useCustomTime, setUseCustomTime] = useState(false);
  const [customTime, setCustomTime] = useState("");

  // Timers running on THIS job — the card's main state.
  const { data: timersResp } = useQuery<{ data: RunningTimer[] }>({
    queryKey: ["/api/jobs", jobId, "timers"],
    enabled: !!jobId,
    staleTime: 15_000,
  });
  const timers = timersResp?.data ?? [];

  // Staff list + business-wide running timers — only fetched while the
  // picker is open (badges for people already clocked in elsewhere).
  // Roles for today, so the picker's chips arrive pre-filled — on the second job of
  // the day the foreman just hits Start.
  const { data: dayRolesResp } = useQuery<{ data: Array<{ employeeId: string; dayRole?: RoleKey | null; dayRoles?: RoleKey[] }> }>({
    queryKey: ["/api/day-roles"],
    staleTime: 60_000,
  });

  const { data: employeesResp } = useQuery<{ data: EmployeeRow[] }>({
    queryKey: ["/api/employees"],
    enabled: pickerOpen,
    staleTime: 60_000,
  });
  const { data: activeResp } = useQuery<{ data: RunningTimer[] }>({
    queryKey: ["/api/timers/active"],
    enabled: pickerOpen,
    staleTime: 15_000,
  });
  // Staff scheduled on this job — sorted to the top of the picker as the
  // likely selection. EVERY active staff member stays selectable regardless
  // (crews change on the day), scheduling is just the sort order.
  const { data: assignmentsResp } = useQuery<{ data: Array<{ employeeId: string }> }>({
    queryKey: ["/api/jobs", jobId, "staff-assignments"],
    queryFn: async () => {
      const res = await fetch(`/api/jobs/${jobId}/staff-assignments`);
      if (!res.ok) return { data: [] };
      return res.json();
    },
    enabled: pickerOpen && !!jobId,
    staleTime: 60_000,
  });
  const scheduledIds = new Set((assignmentsResp?.data ?? []).map((a) => a.employeeId));
  const employees = (employeesResp?.data ?? [])
    .filter((e) => e.isActive !== false)
    .sort((a, b) => {
      const aScheduled = scheduledIds.has(a.id) ? 0 : 1;
      const bScheduled = scheduledIds.has(b.id) ? 0 : 1;
      if (aScheduled !== bScheduled) return aScheduled - bScheduled;
      return `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`);
    });
  const activeTimers = activeResp?.data ?? [];
  const timerByEmployee = new Map(activeTimers.map((t) => [t.employeeId, t]));

  // 1s ticker while anything is running here.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (timers.length === 0) return;
    const interval = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(interval);
  }, [timers.length]);

  // Pre-select the logged-in user when the picker opens.
  const openPicker = () => {
    const preset = new Set<string>();
    if (currentUser?.id && !timers.some((t) => t.employeeId === currentUser.id)) {
      preset.add(currentUser.id);
    }
    setSelectedIds(preset);
    const existing: Record<string, RoleKey[]> = {};
    for (const r of dayRolesResp?.data ?? []) existing[r.employeeId] = rolesFromDayRolePayload(r);
    setRoles(existing);
    setRolesDirty(false);
    setUseCustomTime(false);
    setCustomTime("");
    setPickerOpen(true);
  };

  // Current local time as HH:MM for the time input's default.
  const nowHHMM = () => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const invalidateJob = (affectedJobId: string) => {
    queryClient.invalidateQueries({ queryKey: ["/api/jobs", affectedJobId] });
    queryClient.invalidateQueries({ queryKey: ["time-entries", affectedJobId] });
    queryClient.invalidateQueries({ queryKey: ["/api/jobs", affectedJobId, "back-costing"] });
    queryClient.invalidateQueries({ queryKey: ["/api/jobs", affectedJobId, "diary-timeline"] });
    queryClient.invalidateQueries({ queryKey: ["/api/jobs", affectedJobId, "timers"] });
  };
  const invalidateTimers = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/jobs", jobId, "timers"] });
    queryClient.invalidateQueries({ queryKey: ["/api/timers/active"] });
  };

  const startMutation = useMutation({
    mutationFn: async (payload: {
      employeeIds: string[];
      startedAt?: string;
      roles?: Record<string, RoleKey[]>;
    }) => {
      const location = await getClockInLocation();
      const res = await apiRequest("POST", `/api/jobs/${jobId}/timer/start`,
        location ? { ...payload, location } : payload);
      return (await res.json()) as { data?: { switchedJobIds?: string[] } };
    },
    onSuccess: (result) => {
      invalidateTimers();
      // Switched staff had timers finalized on other jobs — refresh those too.
      for (const switched of result?.data?.switchedJobIds ?? []) invalidateJob(switched);
      queryClient.invalidateQueries({ queryKey: ["/api/day-roles"] });
      queryClient.invalidateQueries({
        predicate: (q) =>
          Array.isArray(q.queryKey)
          && q.queryKey[0] === "/api/jobs"
          && q.queryKey[2] === "crew-today",
      });
      setPickerOpen(false);
    },
    onError: () => {
      invalidateTimers();
      toast({
        title: "Couldn't start timers",
        description: "Please try again.",
        variant: "destructive",
      });
    },
  });

  const stopMutation = useMutation({
    mutationFn: async (timerId: string) => {
      const res = await apiRequest("POST", "/api/timer/stop", { timerId });
      return (await res.json()) as { data?: { outstanding?: OutstandingItem[]; employeeId?: string } };
    },
    onSuccess: (result) => {
      invalidateJob(jobId);
      queryClient.invalidateQueries({ queryKey: ["/api/timers/active"] });
      requestJobPhotoReminder({ jobId, kind: "stop" });
      queryClient.invalidateQueries({
        predicate: (q) =>
          Array.isArray(q.queryKey)
          && q.queryKey[0] === "/api/jobs"
          && q.queryKey[2] === "crew-today",
      });
      // Only prompt the person who actually clocked out. A foreman stopping
      // someone else's timer shouldn't be handed that person's checklist.
      const outstanding = result?.data?.outstanding ?? [];
      if (outstanding.length > 0 && result?.data?.employeeId === currentUser?.id) {
        setPendingOutstanding(outstanding);
      }
    },
    onError: () => {
      invalidateTimers();
      toast({
        title: "Couldn't stop timer",
        description: "Please try again.",
        variant: "destructive",
      });
    },
  });

  const stopAllMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/jobs/${jobId}/timers/stop-all`, {});
      return (await res.json()) as { data?: { outstanding?: OutstandingItem[] } };
    },
    onSuccess: (result) => {
      invalidateJob(jobId);
      queryClient.invalidateQueries({ queryKey: ["/api/timers/active"] });
      requestJobPhotoReminder({ jobId, kind: "stop" });
      queryClient.invalidateQueries({
        predicate: (q) =>
          Array.isArray(q.queryKey)
          && q.queryKey[0] === "/api/jobs"
          && q.queryKey[2] === "crew-today",
      });
      // The server only returns the requester's own items here; the rest of the
      // crew get theirs as a push, and the foreman gets one digest line.
      const items = result?.data?.outstanding ?? [];
      if (items.length > 0) setPendingOutstanding(items);
    },
    onError: () => {
      invalidateTimers();
      toast({
        title: "Couldn't stop timers",
        description: "Please try again.",
        variant: "destructive",
      });
    },
  });

  const anyPending = startMutation.isPending || stopMutation.isPending || stopAllMutation.isPending;
  const lockedOnJob = timers.filter((t) => t.jobId === jobId).map((t) => t.employeeId);
  // Chips for people already clocked in are not in selectedIds. A tap that
  // leaves a role set is a real save; clearing every chip is "leave their
  // role alone" and must not leave a live button that does nothing.
  const canSaveLockedRoles = rolesDirty && lockedOnJob.some((id) => (roles[id]?.length ?? 0) > 0);

  const { data: jobResp } = useQuery<{
    data?: { riskAssessmentStatus?: RiskAssessmentStatus; riskAssessmentId?: string | null };
  }>({
    queryKey: ["/api/jobs", jobId],
    enabled: !!jobId,
    staleTime: 15_000,
  });

  const riskLink = (): JobRiskAssessmentLink => {
    const cached = queryClient.getQueryData<{
      data?: { riskAssessmentStatus?: RiskAssessmentStatus; riskAssessmentId?: string | null };
    }>(["/api/jobs", jobId]);
    const data = cached?.data ?? jobResp?.data;
    const status = data?.riskAssessmentStatus;
    if (status === "completed" || status === "draft" || status === "none") {
      return {
        riskAssessmentStatus: status,
        riskAssessmentId: data?.riskAssessmentId ?? null,
      };
    }
    return { riskAssessmentStatus: "none", riskAssessmentId: null };
  };

  const continueStartFlow = async () => {
    let link = riskLink();
    const known = queryClient.getQueryData<{
      data?: { riskAssessmentStatus?: RiskAssessmentStatus };
    }>(["/api/jobs", jobId])?.data?.riskAssessmentStatus;
    if (known !== "completed" && known !== "draft" && known !== "none") {
      try {
        const fresh = await queryClient.fetchQuery<{
          data?: { riskAssessmentStatus?: RiskAssessmentStatus; riskAssessmentId?: string | null };
        }>({ queryKey: ["/api/jobs", jobId] });
        const status = fresh?.data?.riskAssessmentStatus;
        if (status === "completed" || status === "draft" || status === "none") {
          link = {
            riskAssessmentStatus: status,
            riskAssessmentId: fresh?.data?.riskAssessmentId ?? null,
          };
        }
      } catch {
        link = { riskAssessmentStatus: "none", riskAssessmentId: null };
      }
    }
    if (link.riskAssessmentStatus === "completed") {
      openPicker();
      return;
    }
    setRiskPromptOpen(true);
  };

  const loadPhotoStatus = async () => {
    try {
      const photos = await queryClient.fetchQuery<{
        beforePhotos?: string[];
        afterPhotos?: string[];
      }>({
        queryKey: ["/api/jobs", jobId, "photos"],
        queryFn: async () => {
          const response = await fetch(`/api/jobs/${jobId}/photos`, { credentials: "include" });
          if (!response.ok) throw new Error("Could not load photo tags");
          return response.json();
        },
      });
      return photoReminderStatus(photos);
    } catch {
      return photoReminderStatus(null);
    }
  };

  // Soft reminder only. Continue still opens the same clock-in picker, so
  // pressing Start never loses the timer start action.
  const handleStartPress = async () => {
    if (timers.length === 0) {
      const status = await loadPhotoStatus();
      if (shouldShowStartBeforeReminder(status, wasStartReminderDismissed(jobId))) {
        setPhotoStartOpen(true);
        return;
      }
    }
    await continueStartFlow();
  };

  const proceedAfterPhotoStartReminder = () => {
    dismissStartReminder(jobId);
    setPhotoStartOpen(false);
    void continueStartFlow();
  };

  useEffect(() => {
    const onCaptureClosed = (event: Event) => {
      const detail = (event as CustomEvent<{ jobId?: string }>).detail;
      if (detail?.jobId !== jobId || !awaitingBeforeCapture) return;
      setAwaitingBeforeCapture(false);
      void continueStartFlow();
    };
    const onAfterReminderDone = (event: Event) => {
      const detail = (event as CustomEvent<{ jobId?: string }>).detail;
      if (detail?.jobId !== jobId) return;
      if (pendingOutstanding && pendingOutstanding.length > 0) {
        setOutstanding(pendingOutstanding);
        setPendingOutstanding(null);
      }
    };
    window.addEventListener("job-photo-capture-closed", onCaptureClosed);
    window.addEventListener("job-photo-after-reminder-done", onAfterReminderDone);
    return () => {
      window.removeEventListener("job-photo-capture-closed", onCaptureClosed);
      window.removeEventListener("job-photo-after-reminder-done", onAfterReminderDone);
    };
  }, [awaitingBeforeCapture, jobId, pendingOutstanding]);

  return (
    <div
      className="rounded-lg border border-border bg-card px-4 py-3"
      data-testid="job-timer-control"
    >
      {/* Header row */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`h-9 w-9 rounded-full grid place-items-center flex-shrink-0 ${
              timers.length > 0 ? "bg-emerald-100 text-emerald-600" : "bg-muted text-muted-foreground"
            }`}
          >
            <Timer className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold">Job timer</div>
            <div className="text-xs text-muted-foreground">
              {timers.length === 0
                ? "Clock staff in — time lands in this job's labour on stop"
                : `${timers.length} ${timers.length === 1 ? "person" : "people"} clocked in`}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {timers.length > 1 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => stopAllMutation.mutate()}
              disabled={anyPending}
              data-testid="button-timer-stop-all"
            >
              {stopAllMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Stop all"
              )}
            </Button>
          )}
          <Button size="sm" onClick={() => { void handleStartPress(); }} disabled={anyPending} data-testid="button-timer-start">
            <Play className="h-4 w-4 mr-1.5" />
            Start
          </Button>
        </div>
      </div>

      {/* Running timers on this job */}
      {timers.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {timers.map((t) => (
            <li
              key={t.id}
              className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2"
              data-testid={`timer-row-${t.employeeId}`}
            >
              <span className="text-sm font-medium truncate">{t.employeeName}</span>
              <span className="flex items-center gap-2 flex-shrink-0">
                <span className="text-sm tabular-nums text-muted-foreground">
                  {formatElapsed(t.startedAt)}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => stopMutation.mutate(t.id)}
                  disabled={anyPending}
                  aria-label={`Stop timer for ${t.employeeName}`}
                  data-testid={`button-timer-stop-${t.employeeId}`}
                >
                  <Square className="h-4 w-4 text-red-600" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* Staff picker */}
      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Clock in staff
            </DialogTitle>
            <DialogDescription>
              Select who is working on this job and give them their roles for the
              day. One person can hold more than one. Staff clocked in on another
              job will be switched here.
            </DialogDescription>
          </DialogHeader>

          <StaffPickerList
            employees={employees}
            selectedIds={selectedIds}
            onToggle={toggleSelected}
            lockedIds={new Set(
              timers.filter((t) => t.jobId === jobId).map((t) => t.employeeId),
            )}
            renderTrailing={(emp) => {
              const running = timerByEmployee.get(emp.id);
              if (running?.jobId === jobId) {
                return (
                  <span className="text-xs text-emerald-600 font-medium flex-shrink-0">
                    Clocked in
                  </span>
                );
              }
              if (running) {
                return (
                  <span className="text-xs text-amber-600 font-medium flex-shrink-0">
                    On Job {running.jobNumber ?? ""}
                  </span>
                );
              }
              return scheduledIds.has(emp.id) ? (
                <span className="text-xs text-muted-foreground flex-shrink-0">
                  Scheduled
                </span>
              ) : null;
            }}
            renderBelow={(emp, selected) =>
              selected ? (
                <RoleChips
                  size="sm"
                  value={roles[emp.id] ?? []}
                  onChange={(next) => {
                    setRolesDirty(true);
                    setRoles((r) => ({ ...r, [emp.id]: next }));
                  }}
                  disabled={startMutation.isPending}
                  testIdPrefix={`picker-role-${emp.id}`}
                />
              ) : null
            }
          />

          {/* Backdated start — pressed the button late? Set the real time. */}
          <div className="border-t border-border pt-3 space-y-2">
            <label
              className="flex items-center gap-3 cursor-pointer"
              data-testid="toggle-custom-start-time"
            >
              <Checkbox
                checked={useCustomTime}
                onCheckedChange={(checked) => {
                  const on = checked === true;
                  setUseCustomTime(on);
                  if (on && !customTime) setCustomTime(nowHHMM());
                }}
              />
              <span className="text-sm">Started earlier — set the actual start time</span>
            </label>
            {useCustomTime && (
              <div className="flex items-center gap-2 pl-7">
                <Input
                  type="time"
                  value={customTime}
                  onChange={(e) => setCustomTime(e.target.value)}
                  className="w-32"
                  aria-label="Custom start time"
                  data-testid="input-custom-start-time"
                />
                <span className="text-xs text-muted-foreground">today</span>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPickerOpen(false)}
              disabled={startMutation.isPending}
              data-testid="button-picker-cancel"
            >
              Cancel
            </Button>
            <Button
              onClick={() => {
                let startedAt: string | undefined;
                if (useCustomTime && customTime) {
                  const [h, m] = customTime.split(":").map(Number);
                  const d = new Date();
                  d.setHours(h, m, 0, 0);
                  if (d.getTime() > Date.now()) {
                    toast({
                      title: "Start time is in the future",
                      description: "Pick a time earlier than now, or untick the custom start time.",
                      variant: "destructive",
                    });
                    return;
                  }
                  startedAt = d.toISOString();
                }
                const employeeIds = Array.from(selectedIds);
                // Role chips also render for people already clocked in on this job.
                // They are locked out of selectedIds, so a role picked on that row
                // used to be dropped on Start — the timer request succeeded and the
                // checklist still showed the role empty. Send every chip that is set.
                // An empty chip still means "leave their role alone".
                const pickedRoles: Record<string, RoleKey[]> = {};
                for (const id of [...employeeIds, ...lockedOnJob]) {
                  const role = parseClockInRoles(roles[id]);
                  if (role) pickedRoles[id] = role;
                }
                // Role-only save when everyone is already clocked in: the server
                // skips a second timer for people already running here, and still
                // writes the roles above.
                const startIds = employeeIds.length > 0
                  ? employeeIds
                  : lockedOnJob.filter((id) => pickedRoles[id]);
                if (startIds.length === 0) return;
                startMutation.mutate({ employeeIds: startIds, startedAt, roles: pickedRoles });
              }}
              disabled={startMutation.isPending || (selectedIds.size === 0 && !canSaveLockedRoles)}
              data-testid="button-picker-start"
            >
              {startMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Starting...
                </>
              ) : selectedIds.size > 0 ? (
                `Start ${selectedIds.size}`
              ) : canSaveLockedRoles ? (
                "Save roles"
              ) : (
                "Start"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={photoStartOpen}
        onOpenChange={(open) => {
          if (!open && photoStartOpen && !awaitingBeforeCapture) {
            proceedAfterPhotoStartReminder();
            return;
          }
          setPhotoStartOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-md" data-testid="dialog-before-photo-reminder">
          <DialogHeader>
            <DialogTitle className="text-xl">Don't forget your Before & After photos!</DialogTitle>
            <DialogDescription className="text-base text-foreground">
              Snap Before photos now, before work starts. Take After photos once the job is finished.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              variant="outline"
              className="h-11"
              onClick={proceedAfterPhotoStartReminder}
              data-testid="button-before-photo-continue"
            >
              Already done / Continue
            </Button>
            <Button
              className="h-11"
              onClick={() => {
                dismissStartReminder(jobId);
                setPhotoStartOpen(false);
                setAwaitingBeforeCapture(true);
                requestJobPhotoReminder({ jobId, kind: "upload", role: "before" });
              }}
              data-testid="button-before-photo-upload"
            >
              Take Before photos
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={riskPromptOpen} onOpenChange={setRiskPromptOpen}>
        <AlertDialogContent data-testid="dialog-risk-reminder">
          <AlertDialogHeader>
            <AlertDialogTitle>Complete risk assessment for this job?</AlertDialogTitle>
            <AlertDialogDescription>
              The morning risk assessment for this job is not done yet. You can complete it now, or start and finish it later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => openPicker()}
              data-testid="button-risk-continue"
            >
              Continue anyway
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => navigate(jhaAssessmentHref(jobId, riskLink()))}
              data-testid="button-risk-do-now"
            >
              Do it now
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ClockOutChecklistSheet
        jobId={jobId}
        items={outstanding}
        onDismiss={() => setOutstanding(null)}
      />
    </div>
  );
}
