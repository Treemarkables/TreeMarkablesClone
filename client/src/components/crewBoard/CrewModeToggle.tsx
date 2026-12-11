import { Button } from "@/components/ui/button";

export function CrewModeToggle({
  mode,
  onChange,
}: {
  mode: "calendar" | "crews";
  onChange: (mode: "calendar" | "crews") => void;
}) {
  return (
    <div className="inline-flex items-center rounded-full bg-muted p-1" data-testid="crew-mode-toggle">
      <Button
        type="button"
        size="sm"
        variant={mode === "calendar" ? "default" : "ghost"}
        className="rounded-full"
        onClick={() => onChange("calendar")}
        data-testid="button-mode-calendar"
      >
        Calendar
      </Button>
      <Button
        type="button"
        size="sm"
        variant={mode === "crews" ? "default" : "ghost"}
        className="rounded-full"
        onClick={() => onChange("crews")}
        data-testid="button-mode-crews"
      >
        Crews
      </Button>
    </div>
  );
}
