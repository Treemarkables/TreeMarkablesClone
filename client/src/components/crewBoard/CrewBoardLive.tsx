import { useState } from "react";
import { addDays, startOfDay, subDays } from "date-fns";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type AllocationState } from "@shared/crewAllocation";
import { sanitizeJobEquipment } from "@shared/jobEquipmentCatalogue";
import { useToast } from "@/hooks/use-toast";
import { patchDispatchJobInCache } from "@/lib/dispatchJobsCache";
import { CrewBoardView, type CrewBoardJob, type CrewStaff } from "./CrewBoardView";

interface SourceEmployee {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  isActive?: boolean;
  status?: string | null;
}

interface ServerJob {
  id: string;
  jobNumber?: string | null;
  title?: string | null;
  summary?: string | null;
  customerName?: string | null;
  address?: string | null;
  equipment?: string[] | null;
  startTime?: string | null;
  estimatedHours?: number | null;
  assignedEmployeeIds?: string[] | null;
}

interface BoardData extends AllocationState {
  hasDefault: boolean;
  jobs?: ServerJob[];
}

interface JobPatch {
  id: string;
  patch: Record<string, unknown>;
}

function nzDateOf(date: Date): string {
  return date.toLocaleDateString("en-CA", { timeZone: "Pacific/Auckland" });
}

function dayLabel(date: Date): string {
  return date.toLocaleDateString("en-NZ", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Pacific/Auckland",
  });
}

function hoursOf(value: number | string | null | undefined): number {
  const hours = Number(value);
  return hours > 0 ? hours : 2;
}

function readServerJobs(jobs: ServerJob[] | undefined): CrewBoardJob[] {
  if (!Array.isArray(jobs)) return [];
  return jobs
    .filter((row) => !!row && typeof row.id === "string")
    .map((job) => ({
      id: job.id,
      jobNumber: job.jobNumber?.trim() || null,
      title: job.title?.trim() || "Job",
      summary: job.summary?.trim() || null,
      customerName: job.customerName?.trim() || null,
      address: job.address?.trim() || "No address",
      equipment: sanitizeJobEquipment(job.equipment ?? []),
      startTime: job.startTime || "07:30",
      estimatedHours: hoursOf(job.estimatedHours),
      assignedEmployeeIds: Array.isArray(job.assignedEmployeeIds)
        ? job.assignedEmployeeIds.filter((id): id is string => typeof id === "string" && id.length > 0)
        : [],
      unscheduled: false,
    }));
}

export function CrewBoardLive({
  selectedDate,
  onDateChange,
  employees,
  showJobRail,
}: {
  selectedDate: Date;
  onDateChange: (date: Date) => void;
  employees: SourceEmployee[];
  showJobRail: boolean;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const nzDate = nzDateOf(selectedDate);

  const board = useQuery({
    queryKey: ["/api/crew-board", nzDate],
    queryFn: async (): Promise<BoardData> => {
      const response = await fetch(`/api/crew-board?date=${nzDate}`, { credentials: "include" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof body.message === "string" ? body.message : "Could not load crews");
      return body.data as BoardData;
    },
  });

  const boardJobs = readServerJobs(board.data?.jobs);
  const needed = new Set<string>();
  for (const member of board.data?.members ?? []) needed.add(member.employeeId);
  for (const job of boardJobs) {
    for (const id of job.assignedEmployeeIds) needed.add(id);
  }
  const active = employees.filter((person) => person.isActive === true);
  const pool = active.length > 0 ? active : employees.filter((person) => person.status !== "inactive");
  const extras = employees.filter((person) => needed.has(person.id) && !pool.some((item) => item.id === person.id));
  const staff: CrewStaff[] = [...pool, ...extras].map((person) => ({
    id: person.id,
    firstName: person.firstName?.trim() || "Staff",
    lastName: person.lastName?.trim() || "",
  }));

  async function send(path: string, init: RequestInit): Promise<void> {
    setPending(true);
    try {
      const response = await fetch(path, {
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        ...init,
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof body.message === "string" ? body.message : "Could not update crews");
      }
      if (body.data) {
        queryClient.setQueryData(["/api/crew-board", nzDate], body.data);
      }
      const patches: JobPatch[] = Array.isArray(body.jobPatches) ? body.jobPatches : [];
      for (const item of patches) {
        await patchDispatchJobInCache(item.id, item.patch);
      }
      await queryClient.invalidateQueries({ queryKey: ["/api/staff-assignments"] });
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : "Could not update crews",
        variant: "destructive",
      });
    } finally {
      setPending(false);
    }
  }

  const state: AllocationState = board.data
    ? { crews: board.data.crews, members: board.data.members, merges: board.data.merges }
    : { crews: [], members: [], merges: [] };
  const post = (path: string, body: unknown) => send(path, { method: "POST", body: JSON.stringify(body) });

  if (board.isLoading && !board.data) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground" data-testid="crew-board-loading">
        Loading crews...
      </div>
    );
  }

  if (board.isError) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground" data-testid="crew-board-error">
        {board.error instanceof Error ? board.error.message : "Could not load crews"}
      </div>
    );
  }

  return (
    <CrewBoardView
      dateLabel={dayLabel(selectedDate)}
      staff={staff}
      jobs={boardJobs}
      state={state}
      hasDefault={board.data?.hasDefault ?? false}
      pending={pending || board.isLoading}
      showJobRail={showJobRail}
      onPreviousDay={() => onDateChange(subDays(selectedDate, 1))}
      onNextDay={() => onDateChange(addDays(selectedDate, 1))}
      onToday={() => onDateChange(startOfDay(new Date()))}
      onCreateCrew={() => post("/api/crew-board/crews", { date: nzDate })}
      onRenameCrew={(crewId, name) => send(`/api/crew-board/crews/${encodeURIComponent(crewId)}`, { method: "PUT", body: JSON.stringify({ name, date: nzDate }) })}
      onDeleteCrew={(crewId) => send(`/api/crew-board/crews/${encodeURIComponent(crewId)}?date=${encodeURIComponent(nzDate)}`, { method: "DELETE" })}
      onMovePerson={(employeeId, toCrewDayId, fromTime) => post("/api/crew-board/move-person", { date: nzDate, employeeId, toCrewDayId, fromTime })}
      onAssignJob={(jobId, crewDayId, startTime) => {
        const job = boardJobs.find((item) => item.id === jobId);
        post("/api/crew-board/assign-job", {
          date: nzDate,
          jobId,
          crewDayId,
          startTime,
          durationHours: hoursOf(job?.estimatedHours),
        });
      }}
      onJoin={(fromCrewDayId, intoCrewDayId, fromTime) => post("/api/crew-board/join", { date: nzDate, fromCrewDayId, intoCrewDayId, fromTime })}
      onRemoveMerge={(mergeId) => send(`/api/crew-board/merges/${mergeId}`, { method: "DELETE" })}
      onCopyYesterday={() => post("/api/crew-board/copy-yesterday", { date: nzDate })}
      onSaveDefault={() => post("/api/crew-board/save-default", { date: nzDate })}
      onApplyDefault={() => post("/api/crew-board/apply-default", { date: nzDate })}
    />
  );
}
