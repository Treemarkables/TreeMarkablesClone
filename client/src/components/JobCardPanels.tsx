import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { JobDetailsPanel } from "@/components/JobDetailsPanel";
import { JobDiarySection } from "@/components/JobDiarySection";
import { JobBillingPanel } from "@/components/JobBillingPanel";
import { JobChecklistPanel } from "@/components/JobChecklistPanel";
import { JobQuotingPanel } from "@/components/JobQuotingPanel";
import { BackCostingPanel } from "@/components/BackCostingPanel";
import { JobVideos } from "@/components/JobVideos";
import { EmailJobReceivedLine, emailJobClockFromRecord } from "@/components/EmailJobReceivedLine";
import { JobRiskAssessmentBar, riskStatusFromUnknown } from "@/components/JobRiskStatusChip";
import { openPhotoReport } from "@/lib/openPhotoReport";
import type { JobCardTab } from "@/components/JobCardFrame";

export function JobCardPanels({
  tab,
  jobId,
  job,
  customer,
  roleChecklistEnabled,
  onOpenInvoice,
  onQuote,
  onInvoice,
  onProposal,
  onQuoteClick,
  onInvoiceClick,
  onProposalClick,
  onCall,
  onSchedule,
  completeAndInvoice,
  sendToXero,
  sendToXeroPending,
  xeroAlreadySent,
  resetXeroSync,
  resetXeroSyncPending,
  profitTracker,
  printableInvoice,
  onPrintInvoice,
  printing,
  riskTestId,
}: {
  tab: JobCardTab;
  jobId: string;
  job: Record<string, unknown> | undefined;
  customer: Record<string, unknown> | undefined;
  roleChecklistEnabled: boolean;
  onOpenInvoice?: () => void;
  onQuote: () => void;
  onInvoice: () => void;
  onProposal: () => void;
  onQuoteClick?: (quoteNumber: string) => void;
  onInvoiceClick?: (invoiceNumber: string) => void;
  onProposalClick?: (proposalNumber: string) => void;
  onCall?: () => void;
  onSchedule?: () => void;
  completeAndInvoice?: () => void;
  sendToXero?: () => void;
  sendToXeroPending?: boolean;
  xeroAlreadySent?: boolean;
  resetXeroSync?: () => void;
  resetXeroSyncPending?: boolean;
  profitTracker?: () => void;
  printableInvoice?: { id: string; invoiceNumber?: string | null } | null;
  onPrintInvoice?: () => void;
  printing?: boolean;
  riskTestId?: string;
}) {
  const checklistRef = useRef<HTMLDivElement>(null);
  const status = (job?.status as string | undefined) ?? "lead";
  const showCosts = status !== "lead" && status !== "quote";
  const customerId = typeof job?.customerId === "string" ? job.customerId : undefined;

  if (tab === "diary") {
    return (
      <div className="flex min-h-0 flex-1 flex-col" data-testid="job-card-diary-pane">
        <JobDiarySection
          jobId={jobId}
          customerId={customerId}
          customerEmail={typeof customer?.email === "string" ? customer.email : undefined}
          customerPhone={typeof customer?.phone === "string" ? customer.phone : undefined}
          className="min-h-0 flex-1"
          pinComposer
          onCall={onCall}
          onQuoteClick={onQuoteClick}
          onInvoiceClick={onInvoiceClick}
          onProposalClick={onProposalClick}
          onSchedule={onSchedule}
          onCreateQuote={onQuote}
          onCreateInvoice={onInvoice}
        />
      </div>
    );
  }

  if (tab === "photos") {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-shrink-0 flex-col gap-4 px-4 pb-2 pt-4">
          <JobVideos jobId={jobId} />
          <Button
            type="button"
            variant="secondary"
            className="min-h-12 w-full text-base font-semibold"
            onClick={() => openPhotoReport(jobId)}
          >
            Photo report
          </Button>
        </div>
        <JobDiarySection
          jobId={jobId}
          customerId={customerId}
          view="photos"
          className="min-h-0 flex-1"
          onQuoteClick={onQuoteClick}
          onInvoiceClick={onInvoiceClick}
          onProposalClick={onProposalClick}
        />
      </div>
    );
  }

  if (tab === "money") {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 py-4">
          <div className="grid grid-cols-1 gap-3 px-4 sm:grid-cols-3">
            <Button type="button" className="min-h-14 text-base font-bold" onClick={onQuote}>
              Quote
            </Button>
            <Button type="button" className="min-h-14 text-base font-bold" onClick={onInvoice}>
              Invoice
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-14 text-base font-bold"
              onClick={onProposal}
            >
              Proposal
            </Button>
          </div>

          <JobBillingPanel jobId={jobId} onOpenInvoice={onOpenInvoice} />

          <JobQuotingPanel jobId={jobId} />

          {showCosts && <BackCostingPanel jobId={jobId} />}

          <div className="flex flex-col gap-3 px-4 pb-8">
            {completeAndInvoice && (
              <Button
                type="button"
                variant="secondary"
                className="min-h-12 w-full justify-start text-base font-semibold"
                onClick={completeAndInvoice}
              >
                Complete and invoice
              </Button>
            )}
            {sendToXero && (
              <Button
                type="button"
                variant="secondary"
                className="min-h-12 w-full justify-start text-base font-semibold"
                disabled={sendToXeroPending}
                onClick={sendToXero}
              >
                {sendToXeroPending ? "Sending to Xero..." : xeroAlreadySent ? "Sent to Xero" : "Send to Xero"}
              </Button>
            )}
            {resetXeroSync && xeroAlreadySent && (
              <Button
                type="button"
                variant="secondary"
                className="min-h-12 w-full justify-start text-base font-semibold"
                disabled={resetXeroSyncPending}
                onClick={resetXeroSync}
              >
                Reset Xero sync
              </Button>
            )}
            {printableInvoice && onPrintInvoice && (
              <Button
                type="button"
                variant="secondary"
                className="min-h-12 w-full justify-start text-base font-semibold"
                disabled={printing}
                onClick={onPrintInvoice}
              >
                {printing ? "Preparing invoice..." : "Print invoice"}
              </Button>
            )}
            {profitTracker && (
              <Button
                type="button"
                variant="secondary"
                className="min-h-12 w-full justify-start text-base font-semibold"
                onClick={profitTracker}
              >
                Profit tracker
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-5">
        <EmailJobReceivedLine
          job={emailJobClockFromRecord(job)}
          className="text-[15px] text-muted-foreground"
        />
        {job && (
          <div data-testid={riskTestId}>
            <JobRiskAssessmentBar
              jobId={jobId}
              status={riskStatusFromUnknown(job.riskAssessmentStatus)}
              assessmentId={typeof job.riskAssessmentId === "string" ? job.riskAssessmentId : null}
              onOpenChecklist={
                roleChecklistEnabled
                  ? () => checklistRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
                  : undefined
              }
            />
          </div>
        )}
        <JobDetailsPanel jobId={jobId} />
        {roleChecklistEnabled && (
          <div ref={checklistRef} className="pb-8">
            <h2 className="mb-3 text-xl font-extrabold tracking-tight text-foreground">Checklist</h2>
            <JobChecklistPanel jobId={jobId} />
          </div>
        )}
      </div>
    </div>
  );
}
