import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The four surfaces of design B. Older deep-link ids map onto these. */
export type JobCardTab = "diary" | "details" | "money" | "photos";

export const JOB_CARD_TABS: { id: JobCardTab; label: string }[] = [
  { id: "diary", label: "Diary" },
  { id: "details", label: "Details" },
  { id: "money", label: "Money" },
  { id: "photos", label: "Photos" },
];

/**
 * Push notifications and the dispatch board still ask for the old tab ids
 * (billing, checklist, quoting, …). Fold those into the four tabs so a
 * deep link lands on the group that now holds that work.
 */
export function resolveJobCardTab(tab: string | null | undefined): JobCardTab {
  if (tab === "details" || tab === "checklist") return "details";
  if (
    tab === "money" ||
    tab === "billing" ||
    tab === "backcosting" ||
    tab === "quoting"
  ) {
    return "money";
  }
  if (tab === "photos") return "photos";
  return "diary";
}

/** First locality after the street, so "42 Peel Street, Te Hapara, Gisborne" shows Te Hapara. */
export function jobCardPlace(address?: string | null, city?: string | null): string {
  const parts = (address ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !/^(new zealand|nz)$/i.test(part));
  if (parts.length >= 2) {
    const place = parts[1].replace(/\s+\d{4}$/, "").trim();
    if (place) return place;
  }
  return (city ?? "").trim();
}

export function jobCardHeading(
  job: Record<string, unknown> | undefined,
  customer: Record<string, unknown> | undefined,
): { name: string; place: string; jobNumber: string } {
  const contact = [job?.jobContactFirstName, job?.jobContactLastName]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ");
  const customerName = typeof customer?.name === "string" ? customer.name.trim() : "";
  const address =
    (typeof job?.address === "string" && job.address) ||
    (typeof customer?.address === "string" && customer.address) ||
    "";
  const city = typeof customer?.city === "string" ? customer.city : "";
  const jobNumber = job?.jobNumber != null && job.jobNumber !== "" ? String(job.jobNumber) : "";
  return {
    name: customerName || contact || "Job",
    place: jobCardPlace(address, city),
    jobNumber,
  };
}

export function JobCardFrame({
  customerName,
  place,
  jobNumber,
  statusLabel,
  statusColor,
  priceLabel,
  paid,
  onClose,
  toolbar,
  activeTab,
  onTab,
  safeTop,
  testId,
  tabTestIdPrefix,
  priceTestId,
  children,
}: {
  customerName: string;
  place: string;
  jobNumber: string;
  statusLabel: string;
  statusColor: string;
  priceLabel: string;
  paid: boolean;
  onClose: () => void;
  toolbar?: ReactNode;
  activeTab: JobCardTab;
  onTab: (tab: JobCardTab) => void;
  safeTop?: boolean;
  testId: string;
  tabTestIdPrefix: string;
  priceTestId: string;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-background" data-testid={testId}>
      <header
        className="flex flex-shrink-0 bg-card"
        style={safeTop ? { paddingTop: "env(safe-area-inset-top)" } : undefined}
      >
        <div className="w-2 shrink-0 self-stretch" style={{ background: statusColor }} aria-hidden />
        <div className="flex min-w-0 flex-1 items-start gap-1 px-3 py-2.5 sm:items-center sm:gap-3 sm:px-5 sm:py-3">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="min-w-0 truncate text-[20px] font-extrabold leading-tight tracking-tight text-foreground sm:text-[22px]">
                {customerName}
              </h1>
              <span
                className="shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-bold text-white sm:hidden"
                style={{ background: statusColor }}
              >
                {statusLabel}
              </span>
            </div>
            <div className="mt-1 flex min-w-0 items-center gap-2">
              {(place || jobNumber) && (
                <span className="min-w-0 flex-1 truncate text-[14px] text-muted-foreground sm:flex-none sm:text-[15px]">
                  {place}
                  {jobNumber ? (
                    <span className="hidden sm:inline">{place ? " · " : ""}#{jobNumber}</span>
                  ) : null}
                </span>
              )}
              <span
                className="hidden shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-bold text-white sm:inline-flex"
                style={{ background: statusColor }}
              >
                {statusLabel}
              </span>
              <span
                className={`ml-auto shrink-0 text-[18px] font-extrabold tracking-tight sm:hidden ${
                  paid ? "text-emerald-700 dark:text-emerald-400" : "text-foreground"
                }`}
              >
                {paid ? "PAID" : priceLabel}
              </span>
            </div>
          </div>
          <div
            className={`hidden shrink-0 text-[20px] font-extrabold tracking-tight sm:block ${
              paid ? "text-emerald-700 dark:text-emerald-400" : "text-foreground"
            }`}
            data-testid={priceTestId}
          >
            {paid ? "PAID" : priceLabel}
          </div>
          {toolbar}
          <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </Button>
        </div>
      </header>

      <div className="flex-shrink-0 bg-card px-3 pb-3 sm:px-5">
        <div role="tablist" aria-label="Job" className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1">
          {JOB_CARD_TABS.map((tab) => {
            const on = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => onTab(tab.id)}
                className={`min-h-11 rounded-lg px-1 text-[15px] ${
                  on
                    ? "bg-background font-bold text-foreground shadow-sm"
                    : "font-semibold text-muted-foreground"
                }`}
                data-testid={`${tabTestIdPrefix}${tab.id}`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
