import { useRef, useState } from "react";
import {
  assigneesAt,
  morningTemplate,
  movePerson,
  nextCrewColor,
  nextCrewName,
  parseClock,
  planJobReassignments,
  removeMerge,
  stateFromTemplate,
  joinCrews,
  type AllocationState,
} from "@shared/crewAllocation";
import { useToast } from "@/hooks/use-toast";
import { CrewBoardView, type CrewBoardJob } from "@/components/crewBoard/CrewBoardView";
import type { SnapshotLook } from "@/components/crewBoard/CrewSnapshot";
import {
  DEMO_DATE,
  DEMO_TEMPLATE,
  DEMO_STAFF,
  demoBoard,
  demoJobs,
  type DemoJob,
} from "@/components/crewBoard/crewBoardDemo";

function shiftDate(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dayLabel(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-NZ", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Pacific/Auckland",
  });
}

const empty = (date: string): AllocationState => ({ crews: [], members: [], merges: [] });

/**
 * Dev-only page. The same crew board as Dispatch, filled with a fictional
 * Gisborne day so it can be looked at without a database.
 */
export default function CrewBoardDemo() {
  const { toast } = useToast();
  const ids = useRef(0);
  const nextId = () => {
    ids.current += 1;
    return `local-${ids.current}`;
  };
  const [date, setDate] = useState(DEMO_DATE);
  const [days, setDays] = useState<Record<string, AllocationState>>(() => ({
    [DEMO_DATE]: demoBoard(DEMO_DATE),
    [shiftDate(DEMO_DATE, -1)]: demoBoard(shiftDate(DEMO_DATE, -1)),
  }));
  const [jobs, setJobs] = useState<DemoJob[]>(() => demoJobs());
  const [usual, setUsual] = useState(DEMO_TEMPLATE);
  const [hasDefault, setHasDefault] = useState(true);
  const state = days[date] ?? empty(date);

  function put(next: AllocationState) {
    setDays((prev) => ({ ...prev, [date]: next }));
  }

  function withReassignment(next: AllocationState) {
    const updates = planJobReassignments(
      state,
      next,
      jobs
        .filter((job) => job.nzDate === date && job.startTime)
        .map((job) => ({
          id: job.id,
          startTime: job.startTime,
          estimatedHours: job.estimatedHours,
          assignedEmployeeIds: job.assignedEmployeeIds,
        })),
    );
    put(next);
    if (updates.length === 0) return;
    setJobs((prev) =>
      prev.map((job) => {
        const update = updates.find((item) => item.jobId === job.id);
        return update ? { ...job, assignedEmployeeIds: update.employeeIds } : job;
      }),
    );
  }

  function complain(message: string) {
    toast({ title: message, variant: "destructive" });
  }

  const boardJobs: CrewBoardJob[] = jobs.map((job) => ({
    id: job.id,
    jobNumber: job.jobNumber,
    title: job.title,
    summary: job.summary,
    customerName: job.customerName,
    address: job.address,
    equipment: job.equipment,
    startTime: job.nzDate === date ? job.startTime : null,
    estimatedHours: job.estimatedHours,
    assignedEmployeeIds: job.assignedEmployeeIds,
    unscheduled: job.nzDate !== date,
  }));

  const lookParam = new URLSearchParams(window.location.search).get("look");
  const initialLook: SnapshotLook =
    lookParam === "dispatch" || lookParam === "brief" || lookParam === "whiteboard" ? lookParam : "whiteboard";

  return (
    <div className="h-[100dvh] bg-background">
      <CrewBoardView
        initialLook={initialLook}
        dateLabel={dayLabel(date)}
        staff={DEMO_STAFF}
        jobs={boardJobs}
        state={state}
        hasDefault={hasDefault}
        pending={false}
        showJobRail
        onPreviousDay={() => setDate((current) => shiftDate(current, -1))}
        onNextDay={() => setDate((current) => shiftDate(current, 1))}
        onToday={() => setDate(DEMO_DATE)}
        onCreateCrew={() => {
          if (state.crews.length >= 12) {
            complain("Twelve crews is the limit for one day.");
            return;
          }
          put({
            ...state,
            crews: [
              ...state.crews,
              {
                id: nextId(),
                nzDate: date,
                name: nextCrewName(state.crews),
                color: nextCrewColor(state.crews),
                sortOrder: state.crews.length,
              },
            ],
          });
        }}
        onRenameCrew={(crewId, name) => {
          put({
            ...state,
            crews: state.crews.map((crew) => (crew.id === crewId ? { ...crew, name } : crew)),
          });
        }}
        onDeleteCrew={(crewId) => {
          put({
            crews: state.crews.filter((crew) => crew.id !== crewId),
            members: state.members.filter((member) => member.crewDayId !== crewId),
            merges: state.merges.filter((merge) => merge.fromCrewDayId !== crewId && merge.intoCrewDayId !== crewId),
          });
        }}
        onMovePerson={(employeeId, toCrewDayId, fromTime) => {
          const moved = movePerson(state, { employeeId, toCrewDayId, fromTime, idFactory: nextId });
          if (!moved.ok) {
            complain(moved.message);
            return;
          }
          withReassignment(moved.state);
        }}
        onAssignJob={(jobId, crewDayId, startTime) => {
          const people = assigneesAt(crewDayId, parseClock(startTime), state).employeeIds;
          if (people.length === 0) {
            complain("Add someone to this crew before assigning a job.");
            return;
          }
          setJobs((prev) =>
            prev.map((job) =>
              job.id === jobId
                ? { ...job, nzDate: date, startTime, assignedEmployeeIds: people }
                : job,
            ),
          );
        }}
        onJoin={(fromCrewDayId, intoCrewDayId, fromTime) => {
          const joined = joinCrews(state, { fromCrewDayId, intoCrewDayId, fromTime, idFactory: nextId });
          if (!joined.ok) {
            complain(joined.message);
            return;
          }
          withReassignment(joined.state);
        }}
        onRemoveMerge={(mergeId) => withReassignment(removeMerge(state, mergeId))}
        onCopyYesterday={() => {
          const template = morningTemplate(days[shiftDate(date, -1)] ?? empty(date));
          if (template.length === 0) {
            complain("Yesterday has no crews to copy.");
            return;
          }
          put(stateFromTemplate(date, template, nextId));
        }}
        onSaveDefault={() => {
          if (state.crews.length === 0) {
            complain("Add a crew before saving a usual setup.");
            return;
          }
          setUsual(morningTemplate(state));
          setHasDefault(true);
        }}
        onApplyDefault={() => {
          if (!hasDefault || usual.length === 0) {
            complain("Save a usual crew setup first.");
            return;
          }
          put(stateFromTemplate(date, usual, nextId));
        }}
      />
    </div>
  );
}
