/**
 * Non-blocking equipment clash / compliance warning for dispatch and calendar.
 * One shared request feeds every job block on the page.
 */
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";

interface WarningResponse {
  success?: boolean;
  data?: { jobs?: Array<{ jobId: string; messages: string[] }> };
}

export function useJobEquipmentWarning(jobId: string | undefined): string[] {
  const { data } = useQuery<WarningResponse>({
    queryKey: ["/api/job-equipment/warnings"],
    enabled: !!jobId,
    retry: false,
  });
  return data?.data?.jobs?.find((job) => job.jobId === jobId)?.messages ?? [];
}

export function JobEquipmentWarningMark({
  jobId,
  variant = "icon",
}: {
  jobId: string;
  variant?: "icon" | "line";
}) {
  const messages = useJobEquipmentWarning(jobId);
  if (messages.length === 0) return null;
  const clash = messages.find((message) => message.includes("also booked"));
  const shown = clash && !messages.slice(0, 2).includes(clash)
    ? [...messages.slice(0, 2), clash]
    : messages.slice(0, 3);
  if (variant === "line") {
    return (
      <div className="mt-1 space-y-0.5" data-testid={`equipment-warning-${jobId}`}>
        {shown.map((message) => (
          <p key={message} className="text-xs text-amber-800 dark:text-amber-200">
            {message}
          </p>
        ))}
      </div>
    );
  }
  return (
    <span
      title={messages.join("\n")}
      aria-label={messages[0]}
      data-testid={`equipment-warning-${jobId}`}
      className="inline-flex shrink-0"
    >
      <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
    </span>
  );
}
