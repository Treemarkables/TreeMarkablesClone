import { useEffect, useMemo, useState } from "react";
import { resolveBillingName } from "@shared/orgOnlyBilling";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { apiRequest } from "@/lib/queryClient";
import { requestAfterPhotoReminder } from "@/lib/jobPhotoReminderBus";
import {
  extractInvoiceSource,
  pickInvoiceSourceDocument,
} from "@/lib/invoiceLineItemSources";
import { invoiceDescriptionFromSources, invoiceJobDescriptionFromDraft } from "@/lib/invoiceJobDescription";
import { invoiceMoneyTotals } from "@shared/invoiceDiscount";
import { readJobDescriptionDraft } from "@/lib/jobDescriptionDraft";
import {
  confirmButtonLabel,
  flowResultCopy,
  planXeroSend,
  runCompleteAndInvoice,
  xeroFailureMessage,
  xeroPlanReviewLine,
  type XeroOutcome,
} from "@/lib/completeAndInvoiceFlow";

// One-button "job's done" flow: mark the job complete, generate the invoice
// (same line items the InvoiceBuilder would pre-fill), email it to the
// customer, then ASK whether to push it to Xero as well. Chains the existing
// endpoints — it adds no invoice logic of its own, so an invoice made here is
// indistinguishable from one made in the builder.

interface CompleteAndInvoiceDialogProps {
  jobId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Escape hatch when the job can't be invoiced blind (no price, no email…). */
  onOpenInvoiceBuilder: () => void;
  /** The job card's existing Send-to-Xero mutation (owns its own error toast). */
  sendToXero: () => Promise<unknown>;
  /**
   * The 3-step button. Same complete + email sequence, then send to Xero
   * without a second confirm. The 2-step button leaves this unset.
   */
  alsoSendToXero?: boolean;
}

type Step = "review" | "working" | "xero" | "done" | "result";

const formatNzd = (n: number) =>
  n.toLocaleString("en-NZ", { style: "currency", currency: "NZD" });

const isInvoiceIssued = (invoice: any) =>
  !!invoice?.sentDate || ["sent", "paid", "overdue"].includes(invoice?.status);

export function CompleteAndInvoiceDialog({
  jobId,
  open,
  onOpenChange,
  onOpenInvoiceBuilder,
  sendToXero,
  alsoSendToXero = false,
}: CompleteAndInvoiceDialogProps) {
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const [step, setStep] = useState<Step>("review");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [xeroSending, setXeroSending] = useState(false);
  const [xeroOutcome, setXeroOutcome] = useState<XeroOutcome | null>(null);

  useEffect(() => {
    if (open) {
      setStep("review");
      setProgress("");
      setError(null);
      setSentTo(null);
      setXeroSending(false);
      setXeroOutcome(null);
    }
  }, [open, alsoSendToXero]);

  // Same query keys the job card + InvoiceBuilder use, so these are normally
  // cache hits. The job itself is always refetched on open — the button acts on
  // billing fields, and a stale email/address would send to the wrong place.
  const { data: jobResp, isLoading: loadingJob } = useQuery<{ data?: any }>({
    queryKey: ["/api/jobs", jobId],
    enabled: open && !!jobId,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const job = jobResp?.data;

  const { data: customer, isLoading: loadingCustomer } = useQuery({
    queryKey: ["/api/customers", job?.customerId],
    enabled: open && !!job?.customerId,
    select: (response: any) => response?.data || response,
  });

  const { data: proposalsResponse, isLoading: loadingProposals } = useQuery({
    queryKey: ["/api/proposals", jobId],
    queryFn: async () => {
      const response = await fetch(
        `/api/proposals?jobId=${jobId}&includeSections=true`,
      );
      if (!response.ok) throw new Error("Failed to fetch proposals");
      return response.json();
    },
    enabled: open && !!jobId,
  });

  const { data: quotesResponse, isLoading: loadingQuotes } = useQuery({
    queryKey: ["/api/quotes", jobId],
    queryFn: async () => {
      const response = await fetch(`/api/quotes?jobId=${jobId}`);
      if (!response.ok) throw new Error("Failed to fetch quotes");
      return response.json();
    },
    enabled: open && !!jobId,
  });

  const { data: invoicesResponse, isLoading: loadingInvoices } = useQuery({
    queryKey: ["/api/invoices", jobId],
    queryFn: async () => {
      const response = await fetch(`/api/invoices?jobId=${jobId}`);
      if (!response.ok) throw new Error("Failed to fetch invoices");
      return response.json();
    },
    enabled: open && !!jobId,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const { data: businessSettings } = useQuery({
    queryKey: ["/api/business-settings"],
    enabled: open,
  });

  const {
    data: xeroStatus,
    isError: xeroStatusError,
    isFetched: xeroStatusFetched,
  } = useQuery<{ connected?: boolean }>({
    queryKey: ["/api/xero/status"],
    enabled: open && can("plan:crew"),
  });

  // The 3-step confirm must not run before we know whether Xero is connected,
  // or a slow status check would skip a send that should have happened.
  const waitingForXero =
    alsoSendToXero && can("plan:crew") && !xeroStatusFetched && !xeroStatusError;

  const loading =
    loadingJob ||
    loadingCustomer ||
    loadingProposals ||
    loadingQuotes ||
    loadingInvoices ||
    waitingForXero;

  // Coerce: these shared keys have been cached with inconsistent shapes.
  const proposals: any[] = useMemo(
    () => (Array.isArray(proposalsResponse?.data) ? proposalsResponse.data : []),
    [proposalsResponse],
  );
  const quotes: any[] = useMemo(
    () => (Array.isArray(quotesResponse?.data) ? quotesResponse.data : []),
    [quotesResponse],
  );
  const existingInvoice = Array.isArray(invoicesResponse?.data)
    ? invoicesResponse.data[0]
    : undefined;
  const alreadyIssued = isInvoiceIssued(existingInvoice);

  const source = useMemo(
    () =>
      extractInvoiceSource({
        proposals,
        quotes,
        jobLineItems: job?.lineItems,
      }),
    [proposals, quotes, job?.lineItems],
  );
  const lineItems = useMemo(
    () => source.items.filter((item) => item.description.trim()),
    [source],
  );
  const importedDiscount = source.discount;

  // Ex-GST after the invoice discount. An existing draft wins over a re-derive:
  // it may carry edits made in the builder. amount is that after-discount figure.
  const freshTotals = invoiceMoneyTotals({
    items: lineItems.map((item) => ({
      quantity: item.quantity,
      rate: item.unitPrice,
      amount: item.total,
    })),
    discountType: importedDiscount?.discountType,
    discountValue: importedDiscount?.discountValue,
  });
  const subtotal = existingInvoice
    ? parseFloat(existingInvoice.amount ?? "0") || 0
    : freshTotals.afterDiscountExGst;
  const total = subtotal * 1.15;

  // Recipient/address/contact resolve in the same order as the InvoiceBuilder:
  // Billing-tab overrides, then the job's current contact, then the customer.
  const recipient: string =
    job?.billingContactEmail ||
    job?.jobContactEmail ||
    existingInvoice?.email ||
    customer?.email ||
    "";
  const cc: string | undefined = customer?.invoiceCcEmail || undefined;
  const address: string =
    job?.billingAddress || job?.address || customer?.address || "";
  const jobContactName =
    job?.jobContactFirstName && job?.jobContactLastName
      ? `${job.jobContactFirstName} ${job.jobContactLastName}`
      : job?.jobContactFirstName || job?.jobContactLastName || "";
  const contactName: string =
    resolveBillingName(job?.billingNameOverride || jobContactName || customer?.name || "", customer, job);

  const invoiceNumber: string =
    existingInvoice?.invoiceNumber || (job?.jobNumber ? String(job.jobNumber) : "");

  const blocker: string | null = (() => {
    if (loading || !job) return null;
    if (job.status === "cancelled") return "This job is cancelled, so it can't be invoiced.";
    if (!job.customerId) return "This job has no customer assigned.";
    if (alreadyIssued) return null;
    if (!recipient.trim()) return "There's no email address for this customer or job contact.";
    if (!address.trim()) return "This job has no address for the invoice.";
    if (!existingInvoice && lineItems.length === 0)
      return "There are no line items on the proposal, quote or job to invoice.";
    if (subtotal <= 0) return "The line items add up to $0.00, so there's nothing to invoice yet.";
    return null;
  })();

  const xeroEligible =
    can("plan:crew") && !!xeroStatus?.connected && job?.xeroStatus !== "sent";

  const xeroPlan = planXeroSend({
    canSendToXero: can("plan:crew"),
    connected: xeroStatusError
      ? undefined
      : xeroStatusFetched
        ? !!xeroStatus?.connected
        : undefined,
    xeroStatus: job?.xeroStatus,
    xeroInvoiceId: job?.xeroInvoiceId,
  });

  const invalidate = () => {
    // ["/api/jobs"] and ["/api/invoices"] prefix-match the per-job keys.
    queryClient.invalidateQueries({ queryKey: ["/api/jobs"] });
    queryClient.invalidateQueries({ queryKey: ["/api/invoices"] });
    queryClient.invalidateQueries({
      queryKey: ["/api/jobs", jobId, "diary-timeline"],
    });
  };

  const run = async () => {
    if (!job || blocker) return;
    setError(null);
    setStep("working");
    try {
      const proposal = pickInvoiceSourceDocument(proposals);
      const quote = pickInvoiceSourceDocument(quotes);
      const paymentDays: number =
        (businessSettings as { data?: { invoicePaymentDays?: number; businessName?: string } })?.data
          ?.invoicePaymentDays ?? 7;
      const businessName =
        (businessSettings as { data?: { businessName?: string } })?.data?.businessName || "";
      const outcome = await runCompleteAndInvoice({
        jobId,
        markComplete: job.status !== "completed",
        createInvoice:
          !alreadyIssued && !existingInvoice
            ? {
                invoiceType: "full",
                customData: {
                  address,
                  contactName: contactName || undefined,
                  dueDate: new Date(Date.now() + paymentDays * 24 * 60 * 60 * 1000)
                    .toISOString()
                    .split("T")[0],
                  notes: job.notes || "",
                  description: invoiceDescriptionFromSources({
                    hasProposal: !!proposal,
                    proposalIntroduction: proposal?.introduction,
                    hasQuote: !!quote,
                    quoteDescription: quote?.description,
                    jobDescription: invoiceJobDescriptionFromDraft(
                      readJobDescriptionDraft(jobId),
                      null,
                      job.description,
                    ),
                  }),
                  lineItems: lineItems.map((item) => ({
                    description: item.description,
                    quantity: item.quantity,
                    rate: item.unitPrice,
                    amount: item.total,
                    category: item.category || "other",
                    materialId: item.materialId,
                    serviceId: item.serviceId,
                    unitCost: item.unitCost,
                  })),
                  discountType: importedDiscount?.discountType ?? null,
                  discountValue: importedDiscount?.discountValue ?? null,
                  discountAmount: importedDiscount?.discountAmount ?? null,
                },
              }
            : null,
        email: !alreadyIssued
          ? {
              existingInvoice: existingInvoice
                ? { id: existingInvoice.id, invoiceNumber: existingInvoice.invoiceNumber }
                : null,
              to: recipient.trim(),
              cc,
              businessName,
            }
          : null,
        // The 2-step button still stops here and asks. The 3-step button
        // sends now. A skip (not connected, already sent, no plan) does not
        // call Xero. A failed send does not undo the job or the email.
        xero: !alsoSendToXero
          ? { action: "omit" }
          : xeroPlan.attempt
            ? { action: "send", send: sendToXero }
            : { action: "skip", reason: xeroPlan.reason },
        request: (method, url, body) => apiRequest(method, url, body),
        onProgress: setProgress,
      });

      invalidate();
      requestAfterPhotoReminder(jobId);
      setSentTo(outcome.emailedTo);
      if (alsoSendToXero) {
        setXeroOutcome(outcome.xero);
        setStep("result");
      } else {
        setStep(xeroEligible ? "xero" : "done");
      }
    } catch (err: unknown) {
      // A half-finished run is safe to retry: the next pass finds the draft
      // invoice (or the completed status) and carries on from there.
      invalidate();
      const record =
        err && typeof err === "object"
          ? (err as { message?: string; body?: { message?: string } })
          : null;
      setError(
        record?.body?.message || record?.message || "Something went wrong. Please try again.",
      );
      setStep("review");
    }
  };

  const retryXero = async () => {
    setXeroSending(true);
    try {
      await sendToXero();
      setXeroOutcome({ status: "sent", message: "The invoice was sent to Xero." });
    } catch (err: unknown) {
      setXeroOutcome({ status: "failed", message: xeroFailureMessage(err) });
    } finally {
      setXeroSending(false);
    }
  };

  const handleSendToXero = async () => {
    setXeroSending(true);
    try {
      await sendToXero();
      onOpenChange(false);
    } catch {
      // The mutation's own onError toast explains the Xero failure; the job
      // card's Send to Xero control stays available for a retry.
      onOpenChange(false);
    } finally {
      setXeroSending(false);
    }
  };

  const busy = step === "working" || xeroSending;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Don't let an outside click abandon a run mid-flight.
        if (!next && busy) return;
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="sm:max-w-md"
        data-testid={alsoSendToXero ? "dialog-complete-invoice-and-xero" : "dialog-complete-and-invoice"}
      >
        {step === "result" && xeroOutcome ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                {xeroOutcome.status === "failed" ||
                (xeroOutcome.status === "skipped" && xeroOutcome.reason !== "already_sent") ? (
                  <AlertCircle className="h-5 w-5 text-destructive" />
                ) : (
                  <CheckCircle className="h-5 w-5 text-emerald-600" />
                )}
                {flowResultCopy({ emailedTo: sentTo, invoiceNumber, xero: xeroOutcome }).title}
              </DialogTitle>
              <DialogDescription className="sr-only">
                {flowResultCopy({ emailedTo: sentTo, invoiceNumber, xero: xeroOutcome }).lines.join(" ")}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 text-sm" data-testid="text-complete-invoice-xero-result">
              {flowResultCopy({ emailedTo: sentTo, invoiceNumber, xero: xeroOutcome }).lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
            <DialogFooter>
              {xeroOutcome.status === "failed" ? (
                <Button
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={xeroSending}
                  data-testid="button-done"
                >
                  Done
                </Button>
              ) : null}
              {xeroOutcome.status === "failed" ? (
                <Button
                  onClick={retryXero}
                  disabled={xeroSending}
                  data-testid="button-retry-xero"
                >
                  {xeroSending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  {xeroSending ? "Sending to Xero..." : "Try Xero again"}
                </Button>
              ) : (
                <Button onClick={() => onOpenChange(false)} data-testid="button-done">
                  Done
                </Button>
              )}
            </DialogFooter>
          </>
        ) : step === "xero" || step === "done" ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-emerald-600" />
                {sentTo ? "Invoice sent" : "Job complete"}
              </DialogTitle>
              <DialogDescription>
                {sentTo
                  ? `Invoice ${invoiceNumber} was emailed to ${sentTo}.`
                  : `Invoice ${invoiceNumber} had already been sent to the customer.`}
                {step === "xero" && " Do you want to send it to Xero as well?"}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              {step === "xero" ? (
                <>
                  <Button
                    variant="outline"
                    onClick={() => onOpenChange(false)}
                    disabled={xeroSending}
                    data-testid="button-skip-xero"
                  >
                    Not now
                  </Button>
                  <Button
                    onClick={handleSendToXero}
                    disabled={xeroSending}
                    data-testid="button-confirm-send-to-xero"
                  >
                    {xeroSending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    {xeroSending ? "Sending to Xero..." : "Send to Xero"}
                  </Button>
                </>
              ) : (
                <Button onClick={() => onOpenChange(false)} data-testid="button-done">
                  Done
                </Button>
              )}
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>
                {alsoSendToXero ? "Complete, invoice & Xero" : "Complete & invoice"}
              </DialogTitle>
              <DialogDescription>
                {alsoSendToXero
                  ? xeroPlan.attempt
                    ? "Marks the job complete, emails the invoice to the customer, and sends it to Xero."
                    : "Marks the job complete and emails the invoice to the customer."
                  : "Marks the job complete, creates the invoice and emails it to the customer."}
              </DialogDescription>
            </DialogHeader>

            {loading || !job ? (
              <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading job...
              </div>
            ) : blocker ? (
              <div className="flex gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm">
                <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0 text-destructive" />
                <span>{blocker} Open the invoice builder to fix it.</span>
              </div>
            ) : (
              <div className="rounded-lg border border-border bg-card p-3 text-sm space-y-2">
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Invoice</span>
                  <span className="font-medium">
                    {invoiceNumber}
                    {existingInvoice && !alreadyIssued ? " (existing draft)" : ""}
                  </span>
                </div>
                {alreadyIssued ? (
                  <p className="text-muted-foreground">
                    This invoice has already been sent, so it won't be emailed
                    again.
                  </p>
                ) : (
                  <>
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">To</span>
                      <span className="font-medium text-right break-all">
                        {recipient}
                        {cc ? (
                          <span className="block text-xs font-normal text-muted-foreground">
                            CC {cc}
                          </span>
                        ) : null}
                      </span>
                    </div>
                    {!existingInvoice && (
                      <ul className="border-t border-border pt-2 space-y-1">
                        {lineItems.map((item) => (
                          <li key={item.id} className="flex justify-between gap-4">
                            <span className="truncate">{item.description}</span>
                            <span className="tabular-nums">{formatNzd(item.total || 0)}</span>
                          </li>
                        ))}
                        {importedDiscount && freshTotals.discountDollars > 0 && (
                          <li className="flex justify-between gap-4 text-muted-foreground">
                            <span>{freshTotals.discountLabel}</span>
                            <span className="tabular-nums">-{formatNzd(freshTotals.discountDollars)}</span>
                          </li>
                        )}
                      </ul>
                    )}
                  </>
                )}
                <div className="flex justify-between gap-4 border-t border-border pt-2">
                  <span className="text-muted-foreground">Total incl. GST</span>
                  <span className="font-semibold tabular-nums">{formatNzd(total)}</span>
                </div>
                {alsoSendToXero && (
                  <p className="border-t border-border pt-2 text-muted-foreground" data-testid="text-xero-plan">
                    {xeroPlanReviewLine(xeroPlan)}
                  </p>
                )}
              </div>
            )}

            {error && (
              <p className="text-sm text-destructive" data-testid="text-complete-invoice-error">
                {error}
              </p>
            )}

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                  onOpenInvoiceBuilder();
                }}
                disabled={busy}
                data-testid="button-open-invoice-builder"
              >
                Open invoice builder
              </Button>
              <Button
                onClick={run}
                disabled={busy || loading || !job || !!blocker}
                data-testid={
                  alsoSendToXero
                    ? "button-run-complete-invoice-and-xero"
                    : "button-run-complete-and-invoice"
                }
              >
                {step === "working" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {confirmButtonLabel({
                  working: step === "working",
                  progress,
                  alsoSendToXero,
                  alreadyIssued,
                  jobStatus: job?.status,
                  willSendToXero: xeroPlan.attempt,
                })}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
