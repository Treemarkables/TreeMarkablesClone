import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { STANDARD_LEAD_SOURCE_OPTIONS, type StandardLeadSource } from "@shared/leadSource";

interface LeadSourcePromptProps {
  open: boolean;
  onPick: (value: StandardLeadSource) => void;
  onSkip?: () => void;
  required?: boolean;
}

export function LeadSourcePrompt({ open, onPick, onSkip, required = false }: LeadSourcePromptProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onSkip?.(); }}>
      <DialogContent className="sm:max-w-[440px]" data-testid="dialog-lead-source-prompt">
        <DialogHeader>
          <DialogTitle>
            {required ? "Select a Lead Source" : "Where did this customer find us?"}
          </DialogTitle>
          <DialogDescription>
            {required
              ? "Lead Source is required before sending a quote. Pick one of the options below and the send will continue."
              : "Pick a lead source so this job is counted in the right place. You can change it later on the job card."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 py-2">
          {STANDARD_LEAD_SOURCE_OPTIONS.map((option) => (
            <Button
              key={option.value}
              type="button"
              variant="outline"
              className="h-auto min-h-11 justify-start whitespace-normal text-left py-2"
              onClick={() => onPick(option.value)}
              data-testid={`button-lead-source-${option.value}`}
            >
              {option.label}
            </Button>
          ))}
        </div>
        {onSkip && !required && (
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={onSkip}
              data-testid="button-lead-source-skip"
            >
              Save without a source
            </Button>
          </DialogFooter>
        )}
        {required && onSkip && (
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={onSkip}
              data-testid="button-lead-source-cancel-send"
            >
              Cancel
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function LeadSourceSelect({
  id,
  value,
  onChange,
  options,
  allowEmpty = true,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  allowEmpty?: boolean;
}) {
  return (
    <select
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full appearance-none bg-card border border-border rounded-lg pl-3 pr-8 py-2.5 text-[14px] font-semibold text-foreground outline-none focus:ring-2 focus:ring-ring"
      data-testid="select-lead-source"
    >
      {allowEmpty && !value ? <option value="">Select source</option> : null}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
