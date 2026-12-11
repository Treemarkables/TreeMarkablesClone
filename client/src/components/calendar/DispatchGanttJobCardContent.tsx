// Day-Gantt job block on the dispatch board.
// Hierarchy: customer / job name, then street and time, then price.
import type { ReactNode } from "react";
import { ganttStreetAddress, type JobIdentityColor } from "./calendarMath";

interface DispatchGanttJobCardContentProps {
  address?: string | null;
  timeLabel: string;
  jobName: string;
  priceLabel: string | null;
  color: JobIdentityColor;
  showDetails: boolean;
  footer?: ReactNode;
}

export function DispatchGanttJobCardContent({
  address,
  timeLabel,
  jobName,
  priceLabel,
  color,
  showDetails,
  footer,
}: DispatchGanttJobCardContentProps) {
  const street = ganttStreetAddress(address);
  const title = jobName.trim() || street || "Job";
  const showStreet = Boolean(street) && street !== title;

  return (
    <div
      className="px-2 py-1 h-full flex flex-col justify-center overflow-hidden gap-px"
      data-testid="dispatch-gantt-job-card"
    >
      <span
        className="text-[12px] font-extrabold leading-tight truncate"
        style={{ color: color.text }}
      >
        {title}
      </span>
      {showDetails && showStreet ? (
        <span
          className="text-[10px] font-semibold leading-tight truncate"
          style={{ color: color.text, opacity: 0.78 }}
        >
          {street}
        </span>
      ) : null}
      {showDetails && timeLabel ? (
        <span
          className="text-[10px] font-medium leading-tight truncate"
          style={{ color: color.text, opacity: 0.72 }}
        >
          {timeLabel}
        </span>
      ) : null}
      {priceLabel ? (
        <span
          className="text-[11px] font-extrabold leading-tight truncate"
          style={{ color: color.border }}
        >
          {priceLabel}
        </span>
      ) : null}
      {showDetails ? footer : null}
    </div>
  );
}
