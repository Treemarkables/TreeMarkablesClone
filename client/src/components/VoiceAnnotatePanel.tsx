import { Loader2, Mic, Square, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { VoiceCaptureStatus } from "@/hooks/useVoiceAnnotateCapture";

export type VoiceAnnotatePhase = VoiceCaptureStatus | "analyzing";

interface VoiceAnnotatePanelProps {
  open: boolean;
  instruction: string;
  phase: VoiceAnnotatePhase;
  error: string | null;
  canUndoAi: boolean;
  onInstructionChange: (value: string) => void;
  onToggleRecord: () => void;
  onSubmit: () => void;
  onUndoAi: () => void;
  onClose: () => void;
}

function statusLabel(phase: VoiceAnnotatePhase): string | null {
  if (phase === "recording") return "Listening — tap Stop when you finish describing the work.";
  if (phase === "transcribing") return "Transcribing your recording…";
  if (phase === "analyzing") return "Marking the photo from your instruction…";
  return null;
}

export function VoiceAnnotatePanel({
  open,
  instruction,
  phase,
  error,
  canUndoAi,
  onInstructionChange,
  onToggleRecord,
  onSubmit,
  onUndoAi,
  onClose,
}: VoiceAnnotatePanelProps) {
  if (!open) return null;
  const busy = phase === "transcribing" || phase === "analyzing";
  const recording = phase === "recording";
  const status = statusLabel(phase);

  return (
    <div
      className="bg-neutral-900 border-t border-neutral-800 px-3 pt-2 pb-2 flex-shrink-0"
      data-testid="panel-voice-annotate"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="text-white text-sm font-medium">Voice Annotate</div>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-neutral-300 px-2 py-1"
          data-testid="button-voice-annotate-close"
        >
          Hide
        </button>
      </div>
      <Textarea
        value={instruction}
        onChange={(event) => onInstructionChange(event.target.value)}
        placeholder='e.g. "Remove the dead limb on the left, crown lift the oak over the driveway by 2 metres, keep clear of the fence"'
        className="min-h-[72px] bg-neutral-800 border-neutral-700 text-white placeholder:text-neutral-400"
        disabled={busy}
        data-testid="textarea-voice-annotate"
      />
      {status && (
        <div className="mt-2 text-xs text-amber-200 flex items-center gap-2" data-testid="status-voice-annotate">
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {status}
        </div>
      )}
      {error && (
        <div className="mt-2 text-xs text-white bg-red-600/90 px-3 py-2 rounded" data-testid="error-voice-annotate">
          {error}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant={recording ? "destructive" : "secondary"}
          onClick={onToggleRecord}
          disabled={busy}
          className={cn(recording && "animate-pulse")}
          data-testid="button-voice-annotate-record"
        >
          {recording ? <Square className="w-4 h-4 mr-1" /> : <Mic className="w-4 h-4 mr-1" />}
          {recording ? "Stop" : "Speak"}
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={onSubmit}
          disabled={busy || recording || !instruction.trim()}
          data-testid="button-voice-annotate-apply"
        >
          {phase === "analyzing" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
          Mark photo
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onUndoAi}
          disabled={!canUndoAi || busy}
          className="text-white"
          data-testid="button-voice-annotate-undo"
        >
          <Undo2 className="w-4 h-4 mr-1" />
          Undo AI
        </Button>
      </div>
    </div>
  );
}
