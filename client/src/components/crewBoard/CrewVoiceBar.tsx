import { useState } from "react";
import { Mic } from "lucide-react";
import { formatClockLabel, suggestStart, CREW_DAY_START_MINUTES, membersOnCrewAt } from "@shared/crewAllocation";
import { interpretCrewCommand, type VoiceAction, type VoiceContext } from "@shared/crewVoice";
import { useSpeechToText } from "@/hooks/useSpeechToText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CrewBoardJob, CrewStaff } from "./CrewBoardView";
import type { AllocationState } from "@shared/crewAllocation";

export function CrewVoiceBar({
  staff,
  jobs,
  state,
  pending,
  onMovePerson,
  onAssignJob,
  onJoin,
}: {
  staff: CrewStaff[];
  jobs: CrewBoardJob[];
  state: AllocationState;
  pending: boolean;
  onMovePerson: (employeeId: string, toCrewDayId: string | null, fromTime: string | null) => void;
  onAssignJob: (jobId: string, crewDayId: string, startTime: string) => void;
  onJoin: (fromCrewDayId: string, intoCrewDayId: string, fromTime: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [proposal, setProposal] = useState<{ action: VoiceAction; line: string } | null>(null);

  const speech = useSpeechToText({
    onResult: (transcript) => {
      setDraft(transcript);
      consider(transcript);
    },
  });

  function context(): VoiceContext {
    return {
      staff: staff.map((person) => ({ id: person.id, firstName: person.firstName, lastName: person.lastName })),
      crews: state.crews.map((crew) => ({ id: crew.id, name: crew.name })),
      jobs: jobs.map((job) => ({
        id: job.id,
        jobNumber: job.jobNumber,
        title: job.title,
        address: job.address,
      })),
      morningMembers: state.crews.flatMap((crew) =>
        membersOnCrewAt(crew.id, CREW_DAY_START_MINUTES, state.members).map((employeeId) => ({
          employeeId,
          crewDayId: crew.id,
        })),
      ),
    };
  }

  function consider(text: string) {
    const outcome = interpretCrewCommand(text, context());
    if (!outcome.ok) {
      setProposal(null);
      setNotice(outcome.message);
      return;
    }
    let action = outcome.action;
    let line = outcome.line;
    if (action.kind === "assign" && !action.startTime) {
      const startTime = suggestStart(
        action.crewDayId,
        jobs.filter((job) => !job.unscheduled).map((job) => ({
          id: job.id,
          startTime: job.startTime,
          estimatedHours: job.estimatedHours,
          assignedEmployeeIds: job.assignedEmployeeIds,
        })),
        state,
      );
      action = { ...action, startTime };
      line = line.replace("the next free time", formatClockLabel(startTime));
    }
    setNotice(null);
    setProposal({ action, line });
  }

  function confirm() {
    if (!proposal) return;
    const action = proposal.action;
    setProposal(null);
    setDraft("");
    if (action.kind === "move") onMovePerson(action.employeeId, action.toCrewDayId, action.fromTime);
    else if (action.kind === "join") onJoin(action.fromCrewDayId, action.intoCrewDayId, action.fromTime);
    else if (action.startTime) onAssignJob(action.jobId, action.crewDayId, action.startTime);
  }

  return (
    <div className="border-b bg-card px-3 py-2 sm:px-5 lg:px-6" data-testid="crew-voice-bar">
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          consider(draft);
        }}
      >
        <Button
          type="button"
          variant={speech.isListening ? "default" : "outline"}
          size="icon"
          aria-label={speech.isListening ? "Stop listening" : "Speak a command"}
          data-testid="voice-mic"
          disabled={!speech.isSupported || pending}
          onClick={() => speech.toggleListening()}
        >
          <Mic className="h-4 w-4" />
        </Button>
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={speech.isListening ? "Listening…" : "Move Eli to Crew A, or assign job 4436"}
          data-testid="voice-input"
          disabled={pending}
        />
        <Button type="submit" variant="outline" size="sm" disabled={pending || !draft.trim()} data-testid="voice-check">
          Check
        </Button>
      </form>
      {!speech.isSupported && (
        <p className="mt-1 text-[11px] text-muted-foreground">Voice isn’t available in this browser. Type the command instead.</p>
      )}
      {notice && (
        <p className="mt-2 text-sm font-medium text-destructive" data-testid="voice-message">{notice}</p>
      )}
      {proposal && (
        <div className="mt-2 flex flex-col gap-2 rounded-xl border border-brand-lime-border bg-[#FBFFEA] px-3 py-2 sm:flex-row sm:items-center" data-testid="voice-confirm-bar">
          <p className="min-w-0 text-sm font-semibold sm:flex-1" data-testid="voice-confirm-line">{proposal.line}</p>
          <div className="flex shrink-0 gap-2">
            <Button type="button" size="sm" className="border border-brand-lime-border bg-brand-lime text-brand-lime-foreground" onClick={confirm} disabled={pending} data-testid="voice-confirm">
              Confirm
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setProposal(null)} data-testid="voice-cancel">
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
