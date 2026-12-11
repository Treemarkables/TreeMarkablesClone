// Glance card on the dispatch board. Presentation only — drag and open
// stay on the handlers the board passes in.
import type { DragEvent, KeyboardEvent } from "react";
import { PaidStatusBadge } from "@/components/PaidStatusBadge";
import { getDispatchStatusPaint } from "@/lib/jobStatusColors";

export type DispatchCrewChip = {
  id: string;
  initials: string;
  color: string;
  name: string;
};

export function DispatchBoardJobCard({
  customerName,
  jobTitle,
  place,
  whenLabel,
  priceLabel,
  status,
  paid,
  crew,
  testId,
  customerTestId,
  draggable = false,
  onDragStart,
  onDragEnd,
  onOpen,
}: {
  customerName: string;
  jobTitle?: string | null;
  place: string;
  whenLabel?: string | null;
  priceLabel?: string | null;
  status: string;
  paid?: boolean;
  crew?: DispatchCrewChip[];
  testId: string;
  customerTestId?: string;
  draggable?: boolean;
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: (event: DragEvent<HTMLDivElement>) => void;
  onOpen: () => void;
}) {
  const paint = getDispatchStatusPaint(status);
  const people = (crew ?? []).slice(0, 5);

  const openFromKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen();
    }
  };

  return (
    <div
      className={`group relative overflow-hidden rounded-3xl bg-card text-card-foreground shadow-md ring-1 ring-border/70 cursor-pointer transition-shadow transition-transform hover:shadow-xl hover:-translate-y-0.5 active:translate-y-0 active:shadow-md [content-visibility:auto] [contain-intrinsic-size:auto_132px] ${
        draggable ? "cursor-grab active:cursor-grabbing" : ""
      }`}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={(event) => {
        if ((event.currentTarget as HTMLElement).dataset.dragging) return;
        onOpen();
      }}
      role="button"
      tabIndex={0}
      onKeyDown={openFromKey}
      data-testid={testId}
    >
      <div
        className="absolute inset-y-0 left-0 w-2"
        style={{ backgroundColor: paint.bar }}
        aria-hidden="true"
      />
      <div className="pl-6 pr-5 py-4 sm:py-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3
              className="text-xl sm:text-[22px] font-extrabold tracking-tight text-foreground leading-tight truncate"
              data-testid={customerTestId}
            >
              {customerName}
            </h3>
            {jobTitle ? (
              <p className="mt-0.5 text-base font-bold text-foreground/80 truncate">{jobTitle}</p>
            ) : null}
            <p className="mt-1 text-sm font-medium text-muted-foreground truncate">{place}</p>
          </div>
          <div className="flex flex-col items-end gap-1.5 shrink-0">
            {paid ? (
              <PaidStatusBadge className="text-xs px-3 py-1 tracking-wide" />
            ) : priceLabel ? (
              <span className="text-lg font-extrabold tabular-nums text-foreground leading-none">
                {priceLabel}
              </span>
            ) : null}
            <span
              className="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide leading-none"
              style={{ backgroundColor: paint.bar, color: paint.fg }}
            >
              {paint.label}
            </span>
          </div>
        </div>
        {(whenLabel || people.length > 0) && (
          <div className="mt-3 flex items-center justify-between gap-3 min-h-7">
            <p className="text-sm font-semibold text-foreground/80 truncate">
              {whenLabel ?? ""}
            </p>
            {people.length > 0 && (
              <div className="flex items-center -space-x-1.5 shrink-0">
                {people.map((person) => (
                  <div
                    key={person.id}
                    title={person.name}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[10px] font-extrabold ring-2 ring-card"
                    style={{ backgroundColor: person.color }}
                  >
                    {person.initials}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function DispatchColumnHeading({
  title,
  count,
}: {
  title: string;
  count: number;
}) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <h2 className="text-xl font-extrabold tracking-tight text-foreground truncate">{title}</h2>
      <span className="inline-flex items-center justify-center min-w-7 h-7 px-2 rounded-full bg-foreground text-background text-sm font-extrabold tabular-nums shrink-0">
        {count}
      </span>
    </div>
  );
}
