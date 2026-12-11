// Single source of truth for job-status colours. The dispatch board, the
// day-calendar blocks, and the job card (header pill + details chip) all read
// this palette so a Work Order is the same blue everywhere.
//
// Two visual treatments of the same palette:
//   solid / bar — saturated fill, white text (pills, left bars)
//   soft / tint  — pale fill, dark text (calendar blocks, details chips)

export type JobStatusVisual = {
  label: string;
  /** Filled badge background — pair with white text. */
  solid: string;
  /** Tinted chip background — pair with softFg text. */
  soft: string;
  /** Text colour on the soft chip. */
  softFg: string;
};

export type DispatchStatusPaint = {
  label: string;
  /** Saturated bar / pill fill. */
  bar: string;
  /** Text on the saturated fill. */
  fg: string;
  /** Pale block fill (calendar). */
  tint: string;
  /** Text on the pale fill. */
  tintFg: string;
};

const JOB_STATUS: Record<string, JobStatusVisual> = {
  // Amber-700 / orange-700 so white text stays readable. Lead and quote are
  // different colours on purpose — they used to share one amber.
  lead: { label: "Lead", solid: "#b45309", soft: "#fef3c7", softFg: "#78350f" },
  quote: { label: "Quote", solid: "#c2410c", soft: "#ffedd5", softFg: "#7c2d12" },
  mulch: { label: "Mulch", solid: "#4d7c0f", soft: "#ecfccb", softFg: "#365314" },
  work_order: { label: "Work Order", solid: "#1d4ed8", soft: "#dbeafe", softFg: "#1e3a8a" },
  scheduled: { label: "Scheduled", solid: "#6d28d9", soft: "#ede9fe", softFg: "#4c1d95" },
  in_progress: { label: "In progress", solid: "#0369a1", soft: "#e0f2fe", softFg: "#0c4a6e" },
  completed: { label: "Completed", solid: "#15803d", soft: "#dcfce7", softFg: "#14532d" },
  invoiced: { label: "Invoiced", solid: "#6d28d9", soft: "#ede9fe", softFg: "#4c1d95" },
  unsuccessful: { label: "Unsuccessful", solid: "#b91c1c", soft: "#fee2e2", softFg: "#7f1d1d" },
  cancelled: { label: "Cancelled", solid: "#b91c1c", soft: "#fee2e2", softFg: "#7f1d1d" },
  archived: { label: "Archived", solid: "#334155", soft: "#f1f5f9", softFg: "#1e293b" },
};

export function normalizeJobStatus(status: string | null | undefined): string {
  return (status ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}

/** Saturated bar + pale tint for one status. Unknown statuses fall back to slate. */
export function getDispatchStatusPaint(status: string | null | undefined): DispatchStatusPaint {
  const key = normalizeJobStatus(status);
  const meta = JOB_STATUS[key];
  if (!meta) {
    const label = (status ?? "").trim() || "Job";
    return { label, bar: "#475569", fg: "#ffffff", tint: "#f1f5f9", tintFg: "#334155" };
  }
  return { label: meta.label, bar: meta.solid, fg: "#ffffff", tint: meta.soft, tintFg: meta.softFg };
}

/** Solid badge (job-card header). Unknown statuses fall back to slate. */
export function getJobStatusBadge(status: string): { label: string; bg: string } {
  const paint = getDispatchStatusPaint(status);
  return { label: paint.label, bg: paint.bar };
}

/** Soft chip (details panel). Unknown statuses fall back to a slate tint. */
export function getJobStatusChip(status: string): { label: string; bg: string; fg: string } {
  const paint = getDispatchStatusPaint(status);
  return { label: paint.label, bg: paint.tint, fg: paint.tintFg };
}
