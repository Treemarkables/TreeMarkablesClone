/**
 * Calm single-column chrome for the job card (desktop modal and phone sheet).
 *
 * Header, a short action row, a diary pane that owns most of the viewport,
 * then accordion rows for everything else. No data fetching — callers pass
 * the diary, the section bodies, and the action handlers they already own.
 */
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { PaidStatusBadge } from "@/components/PaidStatusBadge";

export type JobCardCalmAction = {
  label: string;
  icon: LucideIcon;
  onClick?: () => void;
  disabled?: boolean;
  testId: string;
};

export type JobCardCalmSection = {
  id: string;
  label: string;
  testId: string;
  content: ReactNode;
};

export function JobCardCalmLayout({
  testId,
  bodyTestId,
  presentation,
  customerName,
  subtitle,
  statusLabel,
  statusColor,
  priceLabel,
  priceTestId,
  showPaid,
  meta,
  onClose,
  onBackdropClose,
  onSave,
  isSaving,
  primaryActions,
  more,
  diary,
  sections,
  openSection,
  onOpenSection,
}: {
  testId: string;
  bodyTestId: string;
  presentation: "modal" | "fullscreen";
  customerName: string;
  subtitle: string;
  statusLabel: string;
  statusColor: string;
  priceLabel: string;
  priceTestId: string;
  showPaid: boolean;
  meta?: ReactNode;
  onClose: () => void;
  onBackdropClose?: () => void;
  onSave?: () => void;
  isSaving?: boolean;
  primaryActions: JobCardCalmAction[];
  more?: ReactNode;
  diary: ReactNode;
  sections: JobCardCalmSection[];
  openSection?: string;
  onOpenSection: (id: string | undefined) => void;
}) {
  const shell = (
    <div className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <header
        className="shrink-0 px-5 pb-1"
        style={{ paddingTop: "max(16px, env(safe-area-inset-top))" }}
      >
        <div className="flex items-start justify-between gap-3">
          <h1 className="min-w-0 flex-1 truncate text-[26px] font-bold leading-tight tracking-tight text-foreground sm:text-[28px]">
            {customerName}
          </h1>
          <div className="flex shrink-0 items-center gap-1">
            {onSave ? (
              <Button
                size="sm"
                onClick={onSave}
                disabled={isSaving}
                className="rounded-full bg-primary px-4 font-bold text-brand-lime"
                data-testid="btn-save-job"
              >
                {isSaving ? "Saving..." : "Save"}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="mt-1 flex items-center justify-between gap-3">
          <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
            {subtitle || "\u00a0"}
          </p>
          <div className="flex shrink-0 items-center gap-2.5">
            <span
              className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white"
              style={{ background: statusColor }}
            >
              {statusLabel}
            </span>
            <div data-testid={priceTestId} className="text-right">
              {showPaid ? (
                <PaidStatusBadge />
              ) : (
                <span className="text-lg font-semibold tabular-nums text-foreground">
                  {priceLabel}
                </span>
              )}
            </div>
          </div>
        </div>
        {meta}
      </header>

      <div
        className="flex-1 min-h-0 overflow-y-auto bg-background"
        data-testid={bodyTestId}
      >
        <div className="flex flex-nowrap items-center justify-center gap-0 px-2 py-1">
          {primaryActions.map((action) => {
            const Icon = action.icon;
            return (
              <Button
                key={action.testId}
                type="button"
                variant="ghost"
                onClick={action.onClick}
                disabled={action.disabled}
                className="h-11 gap-1.5 px-2.5 text-[14px] font-medium text-foreground sm:gap-2 sm:px-4 sm:text-[15px]"
                data-testid={action.testId}
              >
                <Icon className="h-4 w-4" />
                {action.label}
              </Button>
            );
          })}
          {more}
        </div>

        {/* Diary owns most of the viewport and scrolls inside itself.
            68vh keeps the feed in the 60–70% range on phone and desktop. */}
        <div
          className="flex h-[68vh] min-h-[68vh] shrink-0 flex-col"
          data-testid="job-card-diary-pane"
        >
          <div className="flex min-h-0 flex-1 flex-col">{diary}</div>
        </div>

        <Accordion
          type="single"
          collapsible
          value={openSection ?? ""}
          onValueChange={(value) => onOpenSection(value || undefined)}
          className="pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
          {sections.map((section) => (
            <AccordionItem
              key={section.id}
              value={section.id}
              className="border-b border-border/60 px-1"
              data-calm-section={section.id}
            >
              <AccordionTrigger
                className="px-4 py-5 text-[15px] font-medium text-foreground hover:no-underline"
                data-testid={section.testId}
              >
                {section.label}
              </AccordionTrigger>
              <AccordionContent className="px-1 pb-2">{section.content}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </div>
  );

  if (presentation === "fullscreen") {
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-background" data-testid={testId}>
        {shell}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 sm:p-6"
      data-testid={testId}
      onClick={(event) => {
        if (event.target === event.currentTarget) onBackdropClose?.();
      }}
    >
      <div className="h-[92vh] w-full max-w-4xl overflow-hidden rounded-2xl bg-background shadow-xl">
        {shell}
      </div>
    </div>
  );
}
