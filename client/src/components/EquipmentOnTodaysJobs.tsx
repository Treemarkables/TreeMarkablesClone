/**
 * Register equipment already linked to jobs scheduled today, for the
 * pre-start check and the vehicle pre-start. Compliance and clash notes
 * are the same warnings as the job card.
 */
import { useQuery } from "@tanstack/react-query";
import { utcToNZTime } from "@shared/dateUtils";
import { Button } from "@/components/ui/button";

interface OnDateItem {
  label: string;
  equipmentId: string | null;
  compliance?: Array<{ message: string }>;
}

interface OnDateRow {
  jobId: string;
  jobLabel: string;
  items: OnDateItem[];
  messages: string[];
}

function useEquipmentOnDate() {
  const date = utcToNZTime(new Date()).date;
  return useQuery<{ success?: boolean; data?: { rows?: OnDateRow[] } }>({
    queryKey: [`/api/job-equipment/on-date?date=${date}`],
    retry: false,
  });
}

export function EquipmentOnTodaysJobs({ onUse }: { onUse?: (name: string) => void }) {
  const { data } = useEquipmentOnDate();
  const rows = data?.data?.rows ?? [];
  if (rows.length === 0) return null;
  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-3" data-testid="prestart-job-equipment">
      <p className="text-sm font-semibold">Equipment on today&apos;s jobs</p>
      {rows.map((row) => (
        <div key={row.jobId}>
          <p className="text-xs text-muted-foreground">{row.jobLabel}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {row.items.map((item) => (
              <Button
                key={`${row.jobId}-${item.equipmentId ?? item.label}`}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onUse?.(item.label)}
                data-testid={`prestart-use-${item.equipmentId ?? item.label}`}
              >
                {item.label}
              </Button>
            ))}
          </div>
          {row.messages.map((message) => (
            <p key={message} className="mt-1 text-xs text-amber-800 dark:text-amber-200">
              {message}
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}

export function VehicleJobEquipmentNote({ equipmentId }: { equipmentId?: string }) {
  const { data } = useEquipmentOnDate();
  if (!equipmentId) return null;
  const rows = data?.data?.rows ?? [];
  const hits = rows.filter((row) => row.items.some((item) => item.equipmentId === equipmentId));
  if (hits.length === 0) return null;
  return (
    <div className="mt-2 space-y-1 text-sm" data-testid="vehicle-prestart-job-equipment">
      {hits.map((row) => (
        <p key={row.jobId}>
          Booked on {row.jobLabel}
        </p>
      ))}
      {hits.flatMap((row) => row.messages).map((message) => (
        <p key={message} className="text-xs text-amber-800 dark:text-amber-200">
          {message}
        </p>
      ))}
    </div>
  );
}
