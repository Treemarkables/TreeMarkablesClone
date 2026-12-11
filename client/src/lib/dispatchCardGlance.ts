// What a dispatcher sees on a board card before they open it.
// Pure formatting — no fetching, no status rules.

import { jobShowsPaidBadge } from "../../../shared/jobPaymentDisplay.ts";
import { formatTime12Hour, utcToNZTime } from "../../../shared/dateUtils.ts";

const NZ_TZ = "Pacific/Auckland";

export function dispatchGlanceTitle(
  customerName?: string | null,
  title?: string | null,
): string {
  const customer = (customerName ?? "").trim();
  const jobTitle = (title ?? "").trim();
  if (customer && customer.toLowerCase() !== "unknown customer") return customer;
  if (jobTitle) return jobTitle;
  return customer || "Unknown customer";
}

/** Second line when the job title is a real name and not a repeat of the customer. */
export function dispatchGlanceJobTitle(
  customerName?: string | null,
  title?: string | null,
): string | null {
  const customer = (customerName ?? "").trim();
  const jobTitle = (title ?? "").trim();
  if (!jobTitle) return null;
  if (customer && jobTitle.toLowerCase() === customer.toLowerCase()) return null;
  if (dispatchGlanceTitle(customerName, title) === jobTitle && !customer) return null;
  return jobTitle;
}

/** Street plus suburb/city. Drops extra trailing parts (region, country). */
export function dispatchGlancePlace(address?: string | null): string {
  const raw = (address ?? "").trim();
  if (!raw || raw.toLowerCase() === "address not specified") return "No address";
  const parts = raw.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length <= 2) return parts.join(", ");
  return `${parts[0]}, ${parts[1]}`;
}

/**
 * Scheduled date and time, in Pacific/Auckland.
 * Unscheduled work (no date and no crew) returns null so a fallback
 * "now" timestamp never shows up as a booking.
 */
export function dispatchGlanceWhen(job: {
  scheduledDate?: string | null;
  scheduledEndDate?: string | null;
  startTime?: string | null;
  assignedTeam?: string[] | null;
}): string | null {
  const hasCrew = (job.assignedTeam?.length ?? 0) > 0;
  const anchor = job.scheduledDate || (hasCrew ? job.startTime : undefined);
  if (!anchor) return null;
  const start = new Date(anchor);
  if (Number.isNaN(start.getTime())) return null;

  const nz = utcToNZTime(start);
  const time = formatTime12Hour(nz.time);
  const dayLabel = (value: Date, withWeekday: boolean) =>
    new Intl.DateTimeFormat("en-NZ", {
      timeZone: NZ_TZ,
      weekday: withWeekday ? "short" : undefined,
      day: "numeric",
      month: "short",
    })
      .format(value)
      .replace(/,/g, "");
  const date = dayLabel(start, true);

  if (job.scheduledEndDate) {
    const end = new Date(job.scheduledEndDate);
    if (!Number.isNaN(end.getTime())) {
      const endDate = dayLabel(end, false);
      const startDay = dayLabel(start, false);
      if (endDate !== startDay) return `${startDay} – ${endDate}`;
    }
  }

  return time ? `${date} · ${time}` : date;
}

export function dispatchCardIsPaid(job: {
  xeroStatus?: string | null;
  paidAmount?: string | number | null;
  totalIncludingGst?: string | number | null;
  exGstValue?: string | number | null;
}): boolean {
  return jobShowsPaidBadge({
    xeroStatus: job.xeroStatus,
    paidAmount: job.paidAmount,
    totalIncludingGst: job.totalIncludingGst,
    exGstValue: job.exGstValue,
  });
}
