import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, MapPin, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrewSnapshot, SNAPSHOT_LOOKS, type SnapshotLook } from "./CrewSnapshot";
import { CrewVoiceBar } from "./CrewVoiceBar";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CREW_DAY_CAPACITY_HOURS,
  CREW_DAY_END_MINUTES,
  CREW_DAY_START_MINUTES,
  blockGeometry,
  bookedHoursForCrew,
  displayCrewId,
  formatClock,
  formatClockLabel,
  suggestStart,
  unassignedStaffIds,
  type AllocationState,
  type CrewMemberSegment,
} from "@shared/crewAllocation";

export interface CrewStaff {
  id: string;
  firstName: string;
  lastName?: string;
}

export interface CrewBoardJob {
  id: string;
  title: string;
  address: string;
  startTime: string | null;
  estimatedHours: number;
  assignedEmployeeIds: string[];
  /** Not booked on the day currently open. */
  unscheduled: boolean;
  jobNumber?: string | null;
  customerName?: string | null;
  /** One-line work summary. The title is used when this is empty. */
  summary?: string | null;
  equipment?: string[];
}

type Panel =
  | { kind: "join" }
  | { kind: "move"; employeeId: string }
  | { kind: "assign"; jobId: string };

const HALF_HOURS: string[] = [];
for (let minutes = CREW_DAY_START_MINUTES; minutes < CREW_DAY_END_MINUTES; minutes += 30) {
  HALF_HOURS.push(formatClock(minutes));
}

const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];

function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px)").matches : true,
  );
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setDesktop(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return desktop;
}

function clockFromClientX(clientX: number, rect: DOMRect): string {
  const ratio = rect.width <= 0 ? 0 : Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  const span = CREW_DAY_END_MINUTES - CREW_DAY_START_MINUTES;
  const minutes = CREW_DAY_START_MINUTES + ratio * span;
  const snapped = Math.round(minutes / 30) * 30;
  const clamped = Math.min(CREW_DAY_END_MINUTES - 30, Math.max(CREW_DAY_START_MINUTES, snapped));
  return formatClock(clamped);
}

function staffNames(staff: CrewStaff[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const person of staff) {
    const first = person.firstName.trim() || "Staff";
    counts.set(first, (counts.get(first) ?? 0) + 1);
  }
  const names = new Map<string, string>();
  for (const person of staff) {
    const first = person.firstName.trim() || "Staff";
    const last = (person.lastName ?? "").trim();
    names.set(person.id, (counts.get(first) ?? 0) > 1 && last ? `${first} ${last.charAt(0)}` : first);
  }
  return names;
}

function initial(name: string): string {
  return (name.trim().charAt(0) || "?").toUpperCase();
}

function hintFor(segments: CrewMemberSegment[]): string {
  const segment = segments[0];
  if (!segment || (!segment.fromTime && !segment.toTime)) return "";
  if (segment.fromTime && !segment.toTime) return `from ${formatClockLabel(segment.fromTime)}`;
  if (!segment.fromTime && segment.toTime) return `until ${formatClockLabel(segment.toTime)}`;
  return `${formatClockLabel(segment.fromTime ?? "")}–${formatClockLabel(segment.toTime ?? "")}`;
}

export function CrewBoardView({
  dateLabel,
  staff,
  jobs,
  state,
  hasDefault,
  pending,
  showJobRail,
  initialLook = "whiteboard",
  onPreviousDay,
  onNextDay,
  onToday,
  onCreateCrew,
  onRenameCrew,
  onDeleteCrew,
  onMovePerson,
  onAssignJob,
  onJoin,
  onRemoveMerge,
  onCopyYesterday,
  onSaveDefault,
  onApplyDefault,
}: {
  dateLabel: string;
  staff: CrewStaff[];
  jobs: CrewBoardJob[];
  state: AllocationState;
  hasDefault: boolean;
  pending: boolean;
  showJobRail: boolean;
  initialLook?: SnapshotLook;
  onPreviousDay: () => void;
  onNextDay: () => void;
  onToday: () => void;
  onCreateCrew: () => void;
  onRenameCrew: (crewId: string, name: string) => void;
  onDeleteCrew: (crewId: string) => void;
  onMovePerson: (employeeId: string, toCrewDayId: string | null, fromTime: string | null) => void;
  onAssignJob: (jobId: string, crewDayId: string, startTime: string) => void;
  onJoin: (fromCrewDayId: string, intoCrewDayId: string, fromTime: string) => void;
  onRemoveMerge: (mergeId: string) => void;
  onCopyYesterday: () => void;
  onSaveDefault: () => void;
  onApplyDefault: () => void;
}) {
  const desktop = useIsDesktop();
  const names = useMemo(() => staffNames(staff), [staff]);
  const nameOf = (id: string) => names.get(id) ?? "Staff";
  const scheduled = jobs.filter((job) => !job.unscheduled);
  const loose = jobs.filter((job) => job.unscheduled);
  const totalHours = Math.round(scheduled.reduce((sum, job) => sum + (job.estimatedHours || 0), 0) * 10) / 10;
  const capacity = Math.max(state.crews.length, 1) * CREW_DAY_CAPACITY_HOURS;
  const unassigned = unassignedStaffIds(staff.map((person) => person.id), state.members);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [dropHint, setDropHint] = useState<{ crewId: string; startTime: string } | null>(null);
  const [joinFrom, setJoinFrom] = useState("");
  const [joinInto, setJoinInto] = useState("");
  const [joinTime, setJoinTime] = useState("13:00");
  const [choiceCrew, setChoiceCrew] = useState("unassigned");
  const [choiceTime, setChoiceTime] = useState("07:30");
  const dragRef = useRef<{ kind: "job" | "person"; id: string; hours: number } | null>(null);
  const [layout, setLayout] = useState<"snapshot" | "timeline">("snapshot");
  const [look, setLook] = useState<SnapshotLook>(initialLook);

  useEffect(() => {
    if (!panel) return;
    if (panel.kind === "join") {
      setJoinFrom(state.crews[0]?.id ?? "");
      setJoinInto(state.crews[1]?.id ?? state.crews[0]?.id ?? "");
      setJoinTime("13:00");
    } else if (panel.kind === "assign") {
      const job = jobs.find((item) => item.id === panel.jobId);
      const crewId = state.crews[0]?.id ?? "";
      setChoiceCrew(crewId);
      setChoiceTime(crewId ? suggestStart(crewId, scheduled.map(asAlloc), state) : "07:30");
      if (job?.startTime) setChoiceTime(job.startTime);
    } else {
      const current = state.members.find((segment) => segment.employeeId === panel.employeeId);
      setChoiceCrew(current?.crewDayId ?? "unassigned");
      setChoiceTime("all");
    }
  }, [panel]); // eslint-disable-line react-hooks/exhaustive-deps

  function asAlloc(job: CrewBoardJob) {
    return {
      id: job.id,
      startTime: job.unscheduled ? null : job.startTime,
      estimatedHours: job.estimatedHours,
      assignedEmployeeIds: job.assignedEmployeeIds,
    };
  }

  function commitName(crewId: string) {
    const name = draftName.trim();
    setEditingId(null);
    if (name) onRenameCrew(crewId, name);
  }

  function onTrackOver(event: React.DragEvent, crewId: string) {
    event.preventDefault();
    const kind = dragRef.current?.kind
      ?? (Array.from(event.dataTransfer.types).some((type) => type.toLowerCase() === "jobid" || type.toLowerCase() === "text/crew-job")
        ? "job"
        : null);
    if (kind !== "job") return;
    const rect = event.currentTarget.getBoundingClientRect();
    setDropHint({ crewId, startTime: clockFromClientX(event.clientX, rect) });
  }

  function onTrackDrop(event: React.DragEvent, crewId: string) {
    event.preventDefault();
    const startTime = clockFromClientX(event.clientX, event.currentTarget.getBoundingClientRect());
    const jobId = event.dataTransfer.getData("jobId") || event.dataTransfer.getData("text/crew-job") || (dragRef.current?.kind === "job" ? dragRef.current.id : "");
    const employeeId = event.dataTransfer.getData("text/crew-employee") || (dragRef.current?.kind === "person" ? dragRef.current.id : "");
    setDropHint(null);
    dragRef.current = null;
    if (jobId) onAssignJob(jobId, crewId, startTime);
    else if (employeeId) onMovePerson(employeeId, crewId, null);
  }

  function onCrewDrop(event: React.DragEvent, crewId: string) {
    event.preventDefault();
    const jobId = event.dataTransfer.getData("jobId") || event.dataTransfer.getData("text/crew-job") || (dragRef.current?.kind === "job" ? dragRef.current.id : "");
    const employeeId = event.dataTransfer.getData("text/crew-employee") || (dragRef.current?.kind === "person" ? dragRef.current.id : "");
    setDropHint(null);
    dragRef.current = null;
    if (employeeId) onMovePerson(employeeId, crewId, null);
    else if (jobId) onAssignJob(jobId, crewId, suggestStart(crewId, scheduled.map(asAlloc), state));
  }

  const allocJobs = scheduled.map(asAlloc);
  const stray = scheduled.filter((job) => displayCrewId(asAlloc(job), state) == null);

  const panelJob = panel?.kind === "assign" ? jobs.find((job) => job.id === panel.jobId) : undefined;
  const panelPerson = panel?.kind === "move" ? nameOf(panel.employeeId) : "";

  const form = panel?.kind === "join" ? (
    <div className="space-y-3" data-testid="join-form">
      <div>
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">From</div>
        <Select value={joinFrom || state.crews[0]?.id} onValueChange={setJoinFrom}>
          <SelectTrigger data-testid="join-from"><SelectValue /></SelectTrigger>
          <SelectContent>
            {state.crews.map((crew) => (
              <SelectItem key={crew.id} value={crew.id}>{crew.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Joins</div>
        <Select value={joinInto || state.crews[1]?.id} onValueChange={setJoinInto}>
          <SelectTrigger data-testid="join-into"><SelectValue /></SelectTrigger>
          <SelectContent>
            {state.crews.map((crew) => (
              <SelectItem key={crew.id} value={crew.id}>{crew.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">From time</div>
        <div className="flex flex-wrap gap-1.5">
          {HALF_HOURS.filter((_, index) => index % 2 === 0).map((time) => (
            <Button
              key={time}
              type="button"
              size="sm"
              variant={joinTime === time ? "default" : "outline"}
              onClick={() => setJoinTime(time)}
              data-testid={`join-time-${time}`}
            >
              {formatClockLabel(time)}
            </Button>
          ))}
        </div>
      </div>
      <Button
        type="button"
        className="w-full bg-brand-lime text-brand-lime-foreground border border-brand-lime-border"
        disabled={pending || !joinFrom || !joinInto}
        data-testid="button-join-confirm"
        onClick={() => {
          onJoin(joinFrom, joinInto, joinTime);
          setPanel(null);
        }}
      >
        Join crews from {formatClockLabel(joinTime)}
      </Button>
    </div>
  ) : panel ? (
    <div className="space-y-3" data-testid={panel.kind === "assign" ? "assign-sheet" : "move-sheet"}>
      <div>
        <div className="text-lg font-semibold tracking-tight">
          {panel.kind === "assign" ? panelJob?.title ?? "Job" : panelPerson}
        </div>
        {panel.kind === "assign" && panelJob && (
          <div className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="h-3.5 w-3.5" />
            <span className="truncate">{panelJob.address} · {panelJob.estimatedHours} h</span>
          </div>
        )}
      </div>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {panel.kind === "assign" ? "Crew" : "Move to"}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {panel.kind === "move" && (
          <button
            type="button"
            data-testid="crew-choice-unassigned"
            onClick={() => setChoiceCrew("unassigned")}
            className={`rounded-2xl border p-2 text-left ${choiceCrew === "unassigned" ? "border-2 border-foreground bg-[#FBFFEA]" : "border-border bg-card"}`}
          >
            <span className="block text-sm font-semibold">Unassigned</span>
            <span className="text-xs text-muted-foreground">Off the crews</span>
          </button>
        )}
        {state.crews.map((crew) => (
          <button
            key={crew.id}
            type="button"
            data-testid={`crew-choice-${crew.id}`}
            onClick={() => {
              setChoiceCrew(crew.id);
              if (panel.kind === "assign") setChoiceTime(suggestStart(crew.id, allocJobs, state));
            }}
            className={`rounded-2xl border p-2 text-left ${choiceCrew === crew.id ? "border-2 border-foreground bg-[#FBFFEA]" : "border-border bg-card"}`}
          >
            <span className="mb-1 inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: crew.color }} />
            <span className="block text-sm font-semibold">{crew.name}</span>
            <span className="line-clamp-2 text-xs text-muted-foreground">
              {state.members.filter((segment) => segment.crewDayId === crew.id).map((segment) => nameOf(segment.employeeId)).filter((value, index, list) => list.indexOf(value) === index).join(" · ") || "Nobody yet"}
            </span>
          </button>
        ))}
      </div>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {panel.kind === "assign" ? "Start time" : "From"}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {panel.kind === "move" && (
          <Button type="button" size="sm" variant={choiceTime === "all" ? "default" : "outline"} onClick={() => setChoiceTime("all")} data-testid="time-choice-all">
            All day
          </Button>
        )}
        {HALF_HOURS.map((time) => (
          <Button
            key={time}
            type="button"
            size="sm"
            variant={choiceTime === time ? "default" : "outline"}
            onClick={() => setChoiceTime(time)}
            data-testid={`time-choice-${time}`}
          >
            {formatClockLabel(time)}
          </Button>
        ))}
      </div>
      <Button
        type="button"
        className="w-full bg-brand-lime text-brand-lime-foreground border border-brand-lime-border"
        disabled={pending || (panel.kind === "assign" && !choiceCrew)}
        data-testid={panel.kind === "assign" ? "button-assign-confirm" : "button-move-confirm"}
        onClick={() => {
          if (panel.kind === "assign" && choiceCrew && choiceCrew !== "unassigned") {
            onAssignJob(panel.jobId, choiceCrew, choiceTime);
          } else if (panel.kind === "move") {
            onMovePerson(panel.employeeId, choiceCrew === "unassigned" ? null : choiceCrew, choiceTime === "all" ? null : choiceTime);
          }
          setPanel(null);
        }}
      >
        {panel.kind === "assign"
          ? `Assign · ${formatClockLabel(choiceTime)}`
          : choiceTime === "all"
            ? "Move for the whole day"
            : `Move from ${formatClockLabel(choiceTime)}`}
      </Button>
    </div>
  ) : null;

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-background text-foreground"
      data-testid="crew-board"
      onDragEnd={() => {
        dragRef.current = null;
        setDropHint(null);
      }}
    >
      <div className="flex flex-wrap items-center gap-2 border-b bg-card px-3 py-2">
        <div className="text-base font-semibold tracking-tight">Crews</div>
        <Button type="button" variant="ghost" size="icon" onClick={onPreviousDay} aria-label="Previous day" data-testid="crew-prev-day">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-[9.5rem] text-center text-sm font-semibold" data-testid="crew-date-label">{dateLabel}</div>
        <Button type="button" variant="ghost" size="icon" onClick={onNextDay} aria-label="Next day" data-testid="crew-next-day">
          <ChevronRight className="h-4 w-4" />
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onToday} data-testid="crew-today">Today</Button>
        <div className="flex w-full flex-wrap gap-1.5 lg:ml-auto lg:w-auto lg:flex-nowrap">
          <Button type="button" size="sm" variant={layout === "snapshot" ? "default" : "outline"} onClick={() => setLayout("snapshot")} data-testid="button-layout-snapshot">Snapshot</Button>
          <Button type="button" size="sm" variant={layout === "timeline" ? "default" : "outline"} onClick={() => setLayout("timeline")} data-testid="button-layout-timeline">Timeline</Button>
          {layout === "snapshot" && SNAPSHOT_LOOKS.map((item) => (
            <Button
              key={item.id}
              type="button"
              size="sm"
              variant={look === item.id ? "default" : "outline"}
              onClick={() => setLook(item.id)}
              data-testid={`button-look-${item.id}`}
            >
              {item.label}
            </Button>
          ))}
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={onCopyYesterday} data-testid="button-copy-yesterday">Copy yesterday</Button>
          <Button type="button" variant="outline" size="sm" disabled={pending || !hasDefault} onClick={onApplyDefault} data-testid="button-usual-crews">Usual crews</Button>
          <Button type="button" variant="outline" size="sm" disabled={pending || state.crews.length === 0} onClick={onSaveDefault} data-testid="button-save-usual">Save as usual</Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending || state.crews.length < 2}
            data-testid="button-join-crews"
            onClick={() => {
              setJoinFrom(state.crews[0]?.id ?? "");
              setJoinInto(state.crews[1]?.id ?? "");
              setJoinTime("13:00");
              setPanel({ kind: "join" });
            }}
          >
            Join crews
          </Button>
          <Button
            type="button"
            size="sm"
            className="border border-brand-lime-border bg-brand-lime text-brand-lime-foreground"
            disabled={pending}
            onClick={onCreateCrew}
            data-testid="button-add-crew"
          >
            <Plus className="h-4 w-4" />
            Add crew
          </Button>
        </div>
      </div>

      {layout === "snapshot" && (
        <p className="px-3 pt-2 text-xs font-medium text-muted-foreground" data-testid="look-blurb">
          {SNAPSHOT_LOOKS.find((item) => item.id === look)?.blurb}
        </p>
      )}

      {layout !== "snapshot" && <div className="grid grid-cols-3 gap-2 px-3 py-2">
        <div className="rounded-2xl border bg-card px-3 py-2">
          <div className="text-[11px] font-semibold text-muted-foreground">Jobs today</div>
          <div className="text-lg font-semibold">{scheduled.length}</div>
        </div>
        <div className="rounded-2xl border bg-card px-3 py-2">
          <div className="text-[11px] font-semibold text-muted-foreground">Crew hours</div>
          <div className="text-lg font-semibold">{totalHours} / {state.crews.length === 0 ? CREW_DAY_CAPACITY_HOURS : capacity} h</div>
        </div>
        <div className="rounded-2xl border bg-card px-3 py-2">
          <div className="text-[11px] font-semibold text-muted-foreground">Unassigned</div>
          <div className="text-lg font-semibold">{unassigned.length}</div>
        </div>
      </div>}

      {layout === "snapshot" ? (
        <CrewSnapshot
          look={look}
          staff={staff}
          jobs={jobs}
          state={state}
          onOpenAssign={(jobId) => setPanel({ kind: "assign", jobId })}
          voice={(
            <CrewVoiceBar
              staff={staff}
              jobs={jobs}
              state={state}
              pending={pending}
              tone={look === "dispatch" ? "inline" : "bar"}
              onMovePerson={onMovePerson}
              onAssignJob={onAssignJob}
              onJoin={onJoin}
            />
          )}
        />
      ) : (
        <CrewVoiceBar
          staff={staff}
          jobs={jobs}
          state={state}
          pending={pending}
          onMovePerson={onMovePerson}
          onAssignJob={onAssignJob}
          onJoin={onJoin}
        />
      )}

      <div className={layout === "timeline" ? "hidden min-h-0 flex-1 lg:flex" : "hidden"}>
        <div className="flex min-w-0 flex-1 flex-col px-3 pb-3">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-card">
            <div className="relative h-8 border-b" style={{ marginLeft: 168 }}>
              {HOURS.map((hour) => {
                const left = ((hour * 60 - CREW_DAY_START_MINUTES) / (CREW_DAY_END_MINUTES - CREW_DAY_START_MINUTES)) * 100;
                return (
                  <span
                    key={hour}
                    className="absolute top-2 text-[11px] font-semibold text-muted-foreground"
                    style={{ left: `${left}%`, transform: hour === 17 ? "translateX(-100%)" : "translateX(-50%)" }}
                  >
                    {formatClockLabel(formatClock(hour * 60))}
                  </span>
                );
              })}
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {state.crews.length === 0 && (
                <div className="px-6 py-10 text-sm text-muted-foreground">
                  No crews yet. Add a crew, copy yesterday, or use usual crews.
                </div>
              )}
              {state.crews.map((crew) => {
                const people = groupPeople(crew.id, state.members);
                const outgoing = state.merges.find((merge) => merge.fromCrewDayId === crew.id);
                const incoming = state.merges.filter((merge) => merge.intoCrewDayId === crew.id);
                const crewJobs = scheduled.filter((job) => displayCrewId(asAlloc(job), state) === crew.id);
                const booked = bookedHoursForCrew(crew.id, allocJobs, state);
                const pct = Math.min(100, Math.round((booked / CREW_DAY_CAPACITY_HOURS) * 100));
                const joinLeft = outgoing
                  ? ((parseMinutes(outgoing.fromTime) - CREW_DAY_START_MINUTES) / (CREW_DAY_END_MINUTES - CREW_DAY_START_MINUTES)) * 100
                  : 0;
                return (
                  <div key={crew.id} className="flex min-h-[104px] border-b last:border-b-0" data-testid={`crew-row-${crew.id}`}>
                    <div
                      className="flex w-[168px] shrink-0 flex-col gap-1 border-r bg-muted/40 p-2"
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => onCrewDrop(event, crew.id)}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: crew.color }} />
                        {editingId === crew.id ? (
                          <Input
                            autoFocus
                            value={draftName}
                            className="h-7 text-sm"
                            onChange={(event) => setDraftName(event.target.value)}
                            onBlur={() => commitName(crew.id)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") commitName(crew.id);
                              if (event.key === "Escape") setEditingId(null);
                            }}
                          />
                        ) : (
                          <button type="button" className="truncate text-left text-sm font-semibold" onClick={() => { setEditingId(crew.id); setDraftName(crew.name); }}>
                            {crew.name}
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {people.map((person) => (
                          <PersonChip
                            key={person.employeeId}
                            id={person.employeeId}
                            label={nameOf(person.employeeId)}
                            hint={hintFor(person.segments)}
                            color={crew.color}
                            onDragStart={() => { dragRef.current = { kind: "person", id: person.employeeId, hours: 0 }; }}
                            onOpen={() => setPanel({ kind: "move", employeeId: person.employeeId })}
                          />
                        ))}
                      </div>
                      {incoming.map((merge) => (
                        <div key={merge.id} className="text-[11px] font-medium text-muted-foreground">
                          {state.crews.find((item) => item.id === merge.fromCrewDayId)?.name} joins {formatClockLabel(merge.fromTime)}
                        </div>
                      ))}
                      <div className="mt-auto text-[11px] text-muted-foreground">{booked} / {CREW_DAY_CAPACITY_HOURS} h</div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: crew.color }} />
                      </div>
                      <Button type="button" variant="ghost" size="sm" className="h-6 px-1 text-xs" onClick={() => onDeleteCrew(crew.id)}>
                        Remove
                      </Button>
                    </div>
                    <div
                      className="relative min-w-0 flex-1"
                      data-testid={`crew-track-${crew.id}`}
                      style={{
                        backgroundImage: "repeating-linear-gradient(90deg, transparent 0, transparent calc(10% - 1px), #EEF1F4 calc(10% - 1px), #EEF1F4 10%)",
                      }}
                      onDragOver={(event) => onTrackOver(event, crew.id)}
                      onDrop={(event) => onTrackDrop(event, crew.id)}
                    >
                      {outgoing && (
                        <div
                          className="pointer-events-none absolute bottom-2 top-2 z-0 flex items-center justify-center rounded-xl border-2 border-dashed text-xs font-semibold"
                          style={{
                            left: `calc(${Math.max(0, joinLeft)}% + 6px)`,
                            right: 8,
                            borderColor: crew.color,
                            background: "repeating-linear-gradient(45deg,#fff,#fff 6px,#F3F9DD 6px,#F3F9DD 12px)",
                          }}
                        >
                          <span>
                            Joins {state.crews.find((item) => item.id === outgoing.intoCrewDayId)?.name} from {formatClockLabel(outgoing.fromTime)}
                          </span>
                          <Button type="button" variant="ghost" size="sm" className="pointer-events-auto ml-2 h-6" onClick={() => onRemoveMerge(outgoing.id)} data-testid={`button-undo-join-${outgoing.id}`}>
                            Undo
                          </Button>
                        </div>
                      )}
                      {incoming.map((merge) => {
                        const left = ((parseMinutes(merge.fromTime) - CREW_DAY_START_MINUTES) / (CREW_DAY_END_MINUTES - CREW_DAY_START_MINUTES)) * 100;
                        return (
                          <div key={merge.id} className="absolute bottom-0 top-0 w-0.5 bg-foreground" style={{ left: `${left}%` }}>
                            <span className="absolute left-1 top-1 whitespace-nowrap text-[10px] font-semibold">
                              {state.crews.find((item) => item.id === merge.fromCrewDayId)?.name} joins
                            </span>
                          </div>
                        );
                      })}
                      {crewJobs.map((job) => {
                        const geometry = blockGeometry(job.startTime || "07:30", job.estimatedHours);
                        return (
                          <div
                            key={job.id}
                            data-testid={`crew-job-${job.id}`}
                            className="absolute top-3 bottom-3 z-10 overflow-hidden rounded-xl border-l-[5px] px-2 py-1 shadow-sm"
                            style={{
                              left: `${geometry.left}%`,
                              width: `${geometry.width}%`,
                              borderLeftColor: crew.color,
                              backgroundColor: `${crew.color}22`,
                            }}
                          >
                            <div className="truncate text-[12.5px] font-semibold">{job.title}</div>
                            <div className="truncate text-[11px] text-muted-foreground">{job.address}</div>
                            <div className="mt-1 flex items-center gap-1 text-[11px] font-semibold">
                              <span className="truncate">{formatClockLabel(job.startTime || "07:30")} · {job.estimatedHours} h</span>
                              <span className="ml-auto flex shrink-0">
                                {job.assignedEmployeeIds.slice(0, 6).map((id) => (
                                  <span
                                    key={id}
                                    className="-ml-1 flex h-4 w-4 items-center justify-center rounded-full border border-white text-[8px] font-semibold text-white first:ml-0"
                                    style={{ backgroundColor: crew.color }}
                                    title={nameOf(id)}
                                  >
                                    {initial(nameOf(id))}
                                  </span>
                                ))}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                      {dropHint?.crewId === crew.id && (
                        <div
                          className="pointer-events-none absolute top-3 bottom-3 rounded-xl border-2 border-dashed border-[#8DB800] px-2 py-1 text-xs font-semibold"
                          style={{
                            ...(() => {
                              const geometry = blockGeometry(dropHint.startTime, dragRef.current?.hours || 2);
                              return { left: `${geometry.left}%`, width: `${geometry.width}%` };
                            })(),
                            background: "repeating-linear-gradient(45deg,#fff,#fff 6px,#F3F9DD 6px,#F3F9DD 12px)",
                          }}
                          data-testid="crew-drop-hint"
                        >
                          Drop here · {formatClockLabel(dropHint.startTime)}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              <div
                className="flex min-h-[72px] items-start gap-2 bg-muted/30 p-2"
                data-testid="unassigned-staff"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const employeeId = event.dataTransfer.getData("text/crew-employee") || (dragRef.current?.kind === "person" ? dragRef.current.id : "");
                  dragRef.current = null;
                  if (employeeId) onMovePerson(employeeId, null, null);
                }}
              >
                <div className="w-[152px] shrink-0 pt-1 text-xs font-semibold">Unassigned staff</div>
                <div className="flex flex-wrap gap-1">
                  {unassigned.map((id) => (
                    <PersonChip
                      key={id}
                      id={id}
                      label={nameOf(id)}
                      hint=""
                      color="#6b7686"
                      onDragStart={() => { dragRef.current = { kind: "person", id, hours: 0 }; }}
                      onOpen={() => setPanel({ kind: "move", employeeId: id })}
                    />
                  ))}
                  {unassigned.length === 0 && <span className="pt-1 text-xs text-muted-foreground">Everyone is on a crew</span>}
                </div>
              </div>
              {stray.length > 0 && (
                <div className="border-t px-3 py-2 text-xs text-muted-foreground">
                  Not on a crew: {stray.map((job) => job.title).join(", ")}. Drag one onto a crew.
                </div>
              )}
            </div>
          </div>
        </div>
        {showJobRail && (
          <aside className="flex w-[300px] shrink-0 flex-col gap-2 overflow-auto py-0 pr-3" data-testid="crew-job-rail">
            <div className="text-sm font-semibold">Unscheduled <span className="ml-1 rounded-full bg-brand-lime px-1.5 text-xs">{loose.length}</span></div>
            {loose.map((job) => (
              <JobCard key={job.id} job={job} onDragStart={() => { dragRef.current = { kind: "job", id: job.id, hours: job.estimatedHours }; }} />
            ))}
            {loose.length === 0 && <div className="text-sm text-muted-foreground">Nothing waiting.</div>}
          </aside>
        )}
      </div>

      <div className={layout === "timeline" ? "min-h-0 flex-1 overflow-y-auto px-3 pb-28 lg:hidden" : "hidden"} data-testid="crew-mobile">
        {state.crews.map((crew) => {
          const people = groupPeople(crew.id, state.members);
          const crewJobs = scheduled.filter((job) => displayCrewId(asAlloc(job), state) === crew.id);
          const outgoing = state.merges.find((merge) => merge.fromCrewDayId === crew.id);
          const booked = bookedHoursForCrew(crew.id, allocJobs, state);
          return (
            <section key={crew.id} className="mb-3 overflow-hidden rounded-2xl border bg-card" data-testid={`mobile-crew-${crew.id}`}>
              <div className="flex items-center gap-2 border-b px-3 py-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: crew.color }} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{crew.name}</div>
                  <div className="text-[11px] text-muted-foreground">{booked} / {CREW_DAY_CAPACITY_HOURS} h</div>
                </div>
              </div>
              <div className="flex gap-2 overflow-x-auto px-3 py-2">
                {people.map((person) => (
                  <button
                    key={person.employeeId}
                    type="button"
                    className="flex shrink-0 items-center gap-1.5"
                    onClick={() => setPanel({ kind: "move", employeeId: person.employeeId })}
                    data-testid={`mobile-person-${person.employeeId}`}
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ backgroundColor: crew.color }}>
                      {initial(nameOf(person.employeeId))}
                    </span>
                    <span className="text-sm">
                      {nameOf(person.employeeId)}
                      {hintFor(person.segments) ? <span className="block text-[11px] text-muted-foreground">{hintFor(person.segments)}</span> : null}
                    </span>
                  </button>
                ))}
              </div>
              {outgoing && (
                <div className="mx-3 mb-2 rounded-xl border border-dashed px-2 py-1.5 text-xs font-semibold">
                  Joins {state.crews.find((item) => item.id === outgoing.intoCrewDayId)?.name} from {formatClockLabel(outgoing.fromTime)}
                  <Button type="button" variant="ghost" size="sm" className="ml-1 h-6" onClick={() => onRemoveMerge(outgoing.id)}>Undo</Button>
                </div>
              )}
              <ul>
                {crewJobs.map((job) => (
                  <li key={job.id} className="border-t px-3 py-2">
                    <div className="text-sm font-semibold">{job.title}</div>
                    <div className="text-xs text-muted-foreground">{formatClockLabel(job.startTime || "07:30")} · {job.address} · {job.estimatedHours} h</div>
                    <div className="mt-1 flex">
                      {job.assignedEmployeeIds.map((id) => (
                        <span key={id} className="-ml-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white text-[10px] font-semibold text-white first:ml-0" style={{ backgroundColor: crew.color }}>
                          {initial(nameOf(id))}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        <div className="mb-3 rounded-2xl border bg-card p-3">
          <div className="mb-2 text-sm font-semibold">Unassigned staff</div>
          <div className="flex flex-wrap gap-2">
            {unassigned.map((id) => (
              <button key={id} type="button" className="flex items-center gap-1.5" onClick={() => setPanel({ kind: "move", employeeId: id })}>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#6b7686] text-xs font-semibold text-white">{initial(nameOf(id))}</span>
                <span className="text-sm">{nameOf(id)}</span>
              </button>
            ))}
            {unassigned.length === 0 && <span className="text-xs text-muted-foreground">Everyone is on a crew</span>}
          </div>
        </div>
        <div className="mb-2 text-sm font-semibold">Unscheduled</div>
        {loose.map((job) => (
          <div key={job.id} className="mb-2 flex items-center gap-2 rounded-2xl border bg-card px-3 py-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{job.title}</div>
              <div className="truncate text-xs text-muted-foreground">{job.address} · {job.estimatedHours} h</div>
            </div>
            <Button type="button" size="sm" className="border border-brand-lime-border bg-brand-lime text-brand-lime-foreground" onClick={() => setPanel({ kind: "assign", jobId: job.id })} data-testid={`button-assign-${job.id}`}>
              Assign
            </Button>
          </div>
        ))}
      </div>

      {panel && !desktop && (
        <div className="fixed inset-0 z-[70]">
          <button type="button" className="absolute inset-0 bg-black/45" aria-label="Close" onClick={() => setPanel(null)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[86vh] overflow-y-auto rounded-t-[28px] bg-card px-4 pb-8 pt-3 shadow-2xl">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-border" />
            {form}
          </div>
        </div>
      )}
      {panel && desktop && (
        <Dialog open onOpenChange={(open) => { if (!open) setPanel(null); }}>
          <DialogContent data-testid={panel.kind === "join" ? "join-dialog" : "crew-dialog"}>
            <DialogHeader>
              <DialogTitle>
                {panel.kind === "join" ? "Join crews" : panel.kind === "assign" ? "Assign job" : `Move ${panelPerson}`}
              </DialogTitle>
            </DialogHeader>
            {form}
            <DialogFooter />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function parseMinutes(clock: string): number {
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
}

function groupPeople(crewId: string, members: CrewMemberSegment[]): { employeeId: string; segments: CrewMemberSegment[] }[] {
  const order: string[] = [];
  const grouped = new Map<string, CrewMemberSegment[]>();
  for (const segment of members) {
    if (segment.crewDayId !== crewId) continue;
    const list = grouped.get(segment.employeeId);
    if (list) list.push(segment);
    else {
      grouped.set(segment.employeeId, [segment]);
      order.push(segment.employeeId);
    }
  }
  return order.map((employeeId) => ({ employeeId, segments: grouped.get(employeeId) ?? [] }));
}

function PersonChip({
  id,
  label,
  hint,
  color,
  onDragStart,
  onOpen,
}: {
  id: string;
  label: string;
  hint: string;
  color: string;
  onDragStart: () => void;
  onOpen: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border bg-card py-0.5 pl-0.5 pr-2 text-xs">
      <button
        type="button"
        className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold text-white"
        style={{ backgroundColor: color }}
        onClick={onOpen}
        aria-label={`Move ${label}`}
        data-testid={`person-move-${id}`}
      >
        {initial(label)}
      </button>
      <span
        draggable
        className="cursor-grab font-medium"
        data-testid={`person-${id}`}
        onDragStart={(event) => {
          event.dataTransfer.setData("text/crew-employee", id);
          event.dataTransfer.effectAllowed = "move";
          onDragStart();
        }}
      >
        {label}
        {hint ? <span className="ml-1 font-normal text-muted-foreground">{hint}</span> : null}
      </span>
    </span>
  );
}

function JobCard({ job, onDragStart }: { job: CrewBoardJob; onDragStart: () => void }) {
  return (
    <div
      draggable
      data-testid={`job-rail-${job.id}`}
      onDragStart={(event) => {
        event.dataTransfer.setData("jobId", job.id);
        event.dataTransfer.setData("text/crew-job", job.id);
        event.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      className="cursor-grab rounded-2xl border bg-card px-3 py-2"
    >
      <div className="text-sm font-semibold">{job.title}</div>
      <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
        <MapPin className="h-3 w-3" />
        <span className="truncate">{job.address}</span>
      </div>
      <div className="mt-1 text-xs font-medium">{job.estimatedHours} h</div>
    </div>
  );
}
