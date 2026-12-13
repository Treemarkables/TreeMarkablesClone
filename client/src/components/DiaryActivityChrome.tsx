import type { ReactNode } from "react";
import {
  Camera,
  Check,
  Cog,
  Flag,
  Mail,
  MessageSquare,
  Mic,
  Phone,
  Receipt,
  StickyNote,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  nextDiaryFilter,
  type DiaryFilter,
  type DiaryIcon,
  type DiaryPresentation,
  type JobNextAction,
  type JobWhereAt,
  type ProgressStep,
} from "@/components/diaryActivity";

const FILTERS: Array<{ id: DiaryFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "notes", label: "Notes" },
  { id: "messages", label: "Messages" },
  { id: "money", label: "Money" },
  { id: "photos", label: "Photos" },
  { id: "system", label: "System" },
];

function KindIcon({ icon }: { icon: DiaryIcon }) {
  const className = "h-3.5 w-3.5 shrink-0 text-[#09090B]";
  if (icon === "receipt") return <Receipt className={className} />;
  if (icon === "camera") return <Camera className={className} />;
  if (icon === "note") return <StickyNote className={className} />;
  if (icon === "mail") return <Mail className={className} />;
  if (icon === "message") return <MessageSquare className={className} />;
  if (icon === "phone") return <Phone className={className} />;
  if (icon === "check") return <Check className={className} />;
  return <Cog className={className} />;
}

export function activityCardStyle(activity: Pick<DiaryPresentation, "accent" | "highlight">): React.CSSProperties {
  return {
    borderRadius: "4px 11px 11px 4px",
    border: "1px solid #E7E5E4",
    borderLeft: `4px solid ${activity.accent}`,
    background: activity.highlight
      ? "linear-gradient(100deg, #F3FDE4 0%, #FFFFFF 64%)"
      : "#FFFFFF",
  };
}

export function ActivityTitleRow({
  activity,
  onToggle,
  menu,
}: {
  activity: DiaryPresentation;
  onToggle?: () => void;
  menu?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-2 px-3 pt-2">
      <button type="button" onClick={onToggle} className="flex min-w-0 items-center gap-1.5 text-left">
        <KindIcon icon={activity.icon} />
        <span className="truncate text-[13px] font-semibold text-[#09090B]" data-testid="diary-entry-title">
          {activity.title}
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-1.5 text-[11px] text-[#71717A]">
        <span className="whitespace-nowrap">{activity.timeLabel}</span>
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="grid h-5 w-5 place-items-center rounded-full bg-[#F4F4F5] text-[9px] font-bold text-[#09090B]">
            {activity.initials}
          </span>
          <span className="max-w-[7rem] truncate">{activity.author}</span>
        </span>
        {menu}
      </div>
    </div>
  );
}

export function ActivityPreview({
  activity,
  onToggle,
}: {
  activity: DiaryPresentation;
  onToggle?: () => void;
}) {
  if (!activity.preview && !activity.tag) return null;
  return (
    <button type="button" onClick={onToggle} className="flex w-full items-center gap-2 px-3 pb-2 pt-0.5 text-left">
      {activity.preview ? (
        <span className="min-w-0 flex-1 truncate text-[12px] text-[#3F3F46]">{activity.preview}</span>
      ) : (
        <span className="flex-1" />
      )}
      {activity.tag ? (
        <span
          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
            activity.tag === "Needs reply"
              ? "bg-[#FEF3C7] text-[#92400E]"
              : "bg-[#F4F4F5] text-[#3F3F46]"
          }`}
          data-testid="diary-reply-tag"
        >
          {activity.tag}
        </span>
      ) : null}
    </button>
  );
}

function StepDot({ state }: { state: ProgressStep["state"] }) {
  if (state === "done") {
    return (
      <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[#09090B]">
        <Check className="h-2.5 w-2.5 text-[#C8FF3D]" strokeWidth={3} />
      </span>
    );
  }
  if (state === "current") {
    return (
      <span
        className="h-4 w-4 shrink-0 rounded-full border-2 border-[#09090B] bg-[#C8FF3D]"
        style={{ boxShadow: "0 0 0 4px rgba(200, 255, 61, 0.45)" }}
      />
    );
  }
  return <span className="h-4 w-4 shrink-0 rounded-full border-2 border-[#D4D4D8] bg-white" />;
}

export function WhereAtStrip({
  where,
  onNext,
}: {
  where: JobWhereAt;
  onNext: (next: JobNextAction) => void;
}) {
  return (
    <section
      className="mx-2 mt-2 bg-white px-3 py-3 shadow-sm"
      style={{ borderRadius: 16, border: "1px solid #E7E5E4" }}
      data-testid="diary-where-at"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#71717A]">
          <Flag className="h-3 w-3" />
          Where this job is at
        </div>
        {where.summary ? (
          <p className="text-right text-[12px] text-[#52525B]" data-testid="diary-where-summary">
            {where.summary}
          </p>
        ) : null}
      </div>
      <ol className="mt-3 flex gap-0">
        {where.steps.map((step, index) => {
          const next = where.steps[index + 1];
          const lineInk =
            step.state === "done" && next && (next.state === "done" || next.state === "current");
          return (
            <li key={step.id} className="min-w-0 flex-1" data-testid={`diary-step-${step.id}`}>
              <div className="flex items-center">
                <StepDot state={step.state} />
                {next ? (
                  <span
                    className="mx-1 h-[2px] flex-1 rounded-full"
                    style={{ background: lineInk ? "#09090B" : "#E4E4E7" }}
                  />
                ) : null}
              </div>
              <div
                className={`mt-1.5 text-[11px] font-semibold ${
                  step.state === "skipped" || step.state === "future" ? "text-[#A1A1AA]" : "text-[#09090B]"
                }`}
              >
                {step.label}
              </div>
              {step.dateLabel ? (
                <div className="text-[10px] leading-tight text-[#52525B]">{step.dateLabel}</div>
              ) : null}
              {step.detail ? (
                <div className="text-[10px] leading-tight font-medium text-[#3F3F46]">{step.detail}</div>
              ) : null}
            </li>
          );
        })}
      </ol>
      <div
        className="mt-3 flex items-center gap-2 rounded-xl px-2 py-2"
        style={{ background: "#F6FFD8", border: "1px solid #D7F27E" }}
        data-testid="diary-next-action"
      >
        <span className="shrink-0 rounded-full bg-[#09090B] px-2 py-0.5 text-[10px] font-bold tracking-wide text-[#C8FF3D]">
          NEXT
        </span>
        <p className="min-w-0 flex-1 text-[13px] font-semibold leading-snug text-[#09090B]">{where.next.text}</p>
        {where.next.action !== "none" ? (
          <Button
            type="button"
            size="sm"
            className="h-8 shrink-0 rounded-full border border-brand-lime-border bg-brand-lime px-3 font-bold text-brand-lime-foreground"
            onClick={() => onNext(where.next)}
            data-testid="diary-next-button"
          >
            {where.next.button}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

export function DiaryFilterBar({
  filter,
  counts,
  onFilter,
  onNote,
  onCamera,
  onMic,
}: {
  filter: DiaryFilter;
  counts: Record<DiaryFilter, number>;
  onFilter: (filter: DiaryFilter) => void;
  onNote: () => void;
  onCamera: () => void;
  onMic: () => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap items-end gap-1 px-1">
      <div
        className="order-1 flex w-full min-w-0 items-end gap-0.5 overflow-x-auto md:order-none md:w-auto md:flex-1"
        role="tablist"
        aria-label="Diary filters"
        data-testid="diary-filters"
      >
        {FILTERS.map((tab) => {
          const on = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onFilter(nextDiaryFilter(filter, tab.id))}
              className={`shrink-0 border-b-2 px-1 py-1.5 text-[13px] md:px-2 ${
                on ? "border-[#09090B] font-semibold text-[#09090B]" : "border-transparent font-medium text-[#71717A]"
              }`}
              data-testid={`diary-filter-${tab.id}`}
              data-active={on ? "true" : "false"}
            >
              {tab.label}
              <span className="ml-1 text-[11px] font-medium text-[#A1A1AA]">{counts[tab.id]}</span>
            </button>
          );
        })}
      </div>
      <div className="order-2 flex shrink-0 items-center gap-1 pb-1 md:order-none">
        <Button
          type="button"
          size="sm"
          className="h-8 rounded-full border border-brand-lime-border bg-brand-lime px-2.5 font-bold text-brand-lime-foreground"
          onClick={onNote}
          data-testid="button-add-note"
        >
          + Note
        </Button>
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="h-8 w-8 rounded-full"
          onClick={onCamera}
          aria-label="Add photos"
          data-testid="button-diary-camera"
        >
          <Camera className="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="h-8 w-8 rounded-full"
          onClick={onMic}
          aria-label="Voice note"
          data-testid="button-diary-mic"
        >
          <Mic className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

export function SystemRoll({
  summary,
  open,
  onToggle,
  children,
}: {
  summary: string;
  open: boolean;
  onToggle: () => void;
  children?: ReactNode;
}) {
  return (
    <div data-testid="diary-system-roll">
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-2 py-1 text-left text-[12px] text-[#71717A]"
      >
        {summary}
      </button>
      {open ? <div className="space-y-1 pl-3">{children}</div> : null}
    </div>
  );
}

export function PhotoRoll({
  title,
  timeLabel,
  author,
  initials,
  thumbs,
  onOpen,
}: {
  title: string;
  timeLabel: string;
  author: string;
  initials: string;
  thumbs: Array<{ url: string; src?: string; stage: "before" | "after" | null }>;
  onOpen: (url: string) => void;
}) {
  return (
    <div
      className="overflow-hidden bg-white"
      style={{ borderRadius: "4px 11px 11px 4px", border: "1px solid #E7E5E4", borderLeft: "4px solid #0284C7" }}
      data-testid="diary-photo-roll"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#09090B]">
          <Camera className="h-3.5 w-3.5" />
          {title}
        </span>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-[#71717A]">
          <span>{timeLabel}</span>
          <span className="grid h-5 w-5 place-items-center rounded-full bg-[#F4F4F5] text-[9px] font-bold text-[#09090B]">
            {initials}
          </span>
          <span className="max-w-[7rem] truncate">{author}</span>
        </span>
      </div>
      <div className="grid grid-cols-6 gap-1 px-3 pb-3">
        {thumbs.map((thumb, index) => (
          <button
            key={`${thumb.url}-${index}`}
            type="button"
            className="relative aspect-square overflow-hidden rounded-md bg-[#F4F4F5]"
            onClick={() => onOpen(thumb.url)}
          >
            <img
              src={thumb.src || thumb.url}
              alt=""
              loading="lazy"
              className="absolute inset-0 w-full h-full object-cover"
            />
            {thumb.stage === "before" ? (
              <span className="absolute left-0.5 top-0.5 rounded bg-[#09090B] px-1 text-[8px] font-bold tracking-wide text-white">
                BEFORE
              </span>
            ) : null}
            {thumb.stage === "after" ? (
              <span className="absolute left-0.5 top-0.5 rounded bg-[#C8FF3D] px-1 text-[8px] font-bold tracking-wide text-[#09090B]">
                AFTER
              </span>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}

