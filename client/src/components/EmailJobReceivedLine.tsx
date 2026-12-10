import { formatNZTime } from "@shared/dateUtils";
import { isEmailFiledJob, jobReceivedAt } from "@shared/councilTurnaround";

export interface EmailFiledJobClock {
  importSource?: string | null;
  externalId?: string | null;
  receivedAt?: string | Date | null;
  createdAt?: string | Date | null;
}

export function emailJobClockFromRecord(
  job: Record<string, unknown> | null | undefined,
): EmailFiledJobClock | null {
  if (!job) return null;
  const instant = (value: unknown): string | Date | null => {
    if (value instanceof Date || typeof value === "string") return value;
    return null;
  };
  return {
    importSource: typeof job.importSource === "string" ? job.importSource : null,
    externalId: typeof job.externalId === "string" ? job.externalId : null,
    receivedAt: instant(job.receivedAt),
    createdAt: instant(job.createdAt),
  };
}

export function EmailJobReceivedLine({
  job,
  className,
}: {
  job: EmailFiledJobClock | null | undefined;
  className?: string;
}) {
  if (!isEmailFiledJob(job) || !job) return null;
  const ms = jobReceivedAt(job);
  if (ms == null) return null;
  return (
    <p className={className ?? "text-sm text-muted-foreground"} data-testid="job-received-at">
      Received {formatNZTime(new Date(ms), "datetime")}
    </p>
  );
}
