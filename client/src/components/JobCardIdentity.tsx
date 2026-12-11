// Shared identity block for the job card opened from dispatch.
// Customer name is the headline. Job number, title, and address sit under it.
// Price, status, and PAID are one bold row. Save / close stay in `actions`.
import type { ReactNode } from "react";
import { PaidStatusBadge } from "@/components/PaidStatusBadge";
import { getDispatchStatusPaint } from "@/lib/jobStatusColors";

export function JobCardIdentity({
  customerName,
  jobNumber,
  jobTitle,
  address,
  status,
  priceLabel,
  showPaid,
  priceTestId,
  actions,
}: {
  customerName?: string | null;
  jobNumber?: string | number | null;
  jobTitle?: string | null;
  address?: string | null;
  status: string;
  priceLabel: string;
  showPaid: boolean;
  priceTestId: string;
  actions?: ReactNode;
}) {
  const paint = getDispatchStatusPaint(status);
  const customer = (customerName ?? "").trim();
  const title = (jobTitle ?? "").trim();
  const hero =
    customer ||
    (title && title.toLowerCase() !== customer.toLowerCase() ? title : "") ||
    (jobNumber != null && jobNumber !== "" ? `Job ${jobNumber}` : "Job");
  const place = (address ?? "").trim();
  const showPlace = place.length > 0 && place.toLowerCase() !== "address not specified";
  const showTitle =
    title.length > 0 &&
    title.toLowerCase() !== customer.toLowerCase() &&
    title !== hero;
  const meta = [
    jobNumber != null && jobNumber !== "" && hero !== `Job ${jobNumber}` ? `Job ${jobNumber}` : null,
    showTitle ? title : null,
    showPlace ? place : null,
  ].filter(Boolean);

  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[26px] sm:text-[32px] font-extrabold tracking-tight leading-none text-foreground truncate min-w-0">
          {hero}
        </h2>
        {actions ? <div className="flex items-center gap-2 shrink-0">{actions}</div> : null}
      </div>
      {meta.length > 0 && (
        <p className="mt-2 text-sm sm:text-base font-medium text-muted-foreground truncate">{meta.join(" · ")}</p>
      )}
      <div className="mt-3 flex items-center gap-2 flex-wrap">
        <span
          className="text-xl sm:text-2xl font-extrabold tabular-nums text-foreground leading-none"
          data-testid={priceTestId}
        >
          {priceLabel}
        </span>
        <span
          className="inline-flex items-center rounded-full px-3 py-1 text-[12px] font-extrabold uppercase tracking-wide text-white leading-none"
          style={{ backgroundColor: paint.bar }}
        >
          {paint.label}
        </span>
        {showPaid && (
          <PaidStatusBadge className="text-xs px-3 py-1 tracking-wide" />
        )}
      </div>
    </div>
  );
}

export function JobCardStatusBand({
  status,
  bleedTop = false,
}: {
  status: string;
  /** Paint the iOS status-bar inset the same colour as the band. */
  bleedTop?: boolean;
}) {
  const paint = getDispatchStatusPaint(status);
  return (
    <div
      className="flex-shrink-0"
      style={{
        backgroundColor: paint.bar,
        paddingTop: bleedTop ? "env(safe-area-inset-top)" : undefined,
      }}
      aria-hidden="true"
    >
      <div className="h-2.5" />
    </div>
  );
}
