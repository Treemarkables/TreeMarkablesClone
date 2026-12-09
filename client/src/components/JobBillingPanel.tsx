/**
 * Mobile Billing panel — Phase F.
 *
 * Line items are now inline-editable. Each row: description, qty,
 * unit price, computed line total, trash to remove. + Add appends a
 * new empty row. Auto-saves on blur via PUT /api/jobs/:id with the
 * full lineItems array (jsonb column).
 *
 * Invoice opens the shared invoice builder (Create and View). Payment
 * recording still lives on the invoice.
 */
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, AlertCircle, CheckCircle2, CreditCard, Printer, Trash2 } from "lucide-react";
import { usePrintInvoice } from "@/hooks/usePrintInvoice";
import { apiRequest } from "@/lib/queryClient";
import { openExternalUrl } from "@/lib/openExternalUrl";
import { useToast } from "@/hooks/use-toast";
import { SupplierInvoiceManager } from "@/components/SupplierInvoiceManager";
import { jobShowsPaidBadge } from "@shared/jobPaymentDisplay";
import { PaidStatusBadge } from "@/components/PaidStatusBadge";

interface JobBillingPanelProps {
  jobId: string;
  /** Opens the invoice builder. Create and View both land there; an existing invoice is edited, not duplicated. */
  onOpenInvoice?: () => void;
}

interface LineItem {
  id?: string;
  description?: string;
  quantity?: number;
  unitPrice?: number;
  total?: number;
  itemCode?: string;
  priceIncludesTax?: boolean;
  taxRate?: number;
  // Optional fields we leave alone — schema also tracks unitCost / markup /
  // totalCost / costExGst / priceExGst / totalExGst for profitability.
  unitCost?: number;
  totalCost?: number;
}

interface JobShape {
  id?: string;
  lineItems?: LineItem[];
  totalAmount?: string | number | null;
  totalIncludingGst?: string | number | null;
  paidAmount?: string | number | null;
  xeroStatus?: string | null;
  invoiceEligible?: boolean | null;
}

interface InvoiceShape {
  id: string;
  invoiceNumber?: string | null;
  status?: string | null;
  amount?: string | number | null;
  totalAmount?: string | number | null;
}

interface PaymentShape {
  id: string;
  amount?: string | number | null;
  kind?: string | null;
  provider?: string | null;
  status?: string | null;
  paidAt?: string | null;
}

const GST_RATE = 0.15;

function money(n: number): string {
  return "$" + n.toLocaleString("en-NZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function toNum(v: string | number | null | undefined): number {
  if (v == null) return 0;
  const n = typeof v === "string" ? parseFloat(v) : v;
  return Number.isFinite(n) ? n : 0;
}

const stub = (which: string) => () => {
  // eslint-disable-next-line no-console
  console.warn(`[JobBillingPanel] ${which} — coming soon`);
};

function makeEmptyItem(): LineItem {
  return {
    id: crypto.randomUUID(),
    description: "",
    quantity: 1,
    unitPrice: 0,
    total: 0,
    unitCost: 0,
    totalCost: 0,
    taxRate: 15,
    priceIncludesTax: false,
  };
}

export function JobBillingPanel({ jobId, onOpenInvoice }: JobBillingPanelProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { printInvoiceById, printingId } = usePrintInvoice();

  const { data: jobResp } = useQuery<{ success?: boolean; data?: JobShape }>({
    queryKey: ["/api/jobs", jobId],
    enabled: !!jobId,
    staleTime: 30_000,
  });
  const job = jobResp?.data;

  // Local edit state — kept in sync with server data, so external updates
  // (e.g. someone edits the job on desktop) reflect here on next refetch.
  const [items, setItems] = useState<LineItem[]>([]);
  useEffect(() => {
    setItems(job?.lineItems ?? []);
  }, [job?.lineItems]);

  const saveItems = useMutation({
    mutationFn: async (nextItems: LineItem[]) => {
      const res = await apiRequest("PUT", `/api/jobs/${jobId}`, { lineItems: nextItems });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/jobs", jobId] });
    },
    onError: (err: Error) => {
      toast({ title: "Couldn't save line items", description: err.message, variant: "destructive" });
    },
  });

  // Same query the job-card header uses (`/api/invoices?jobId=`). The
  // default query function would request `/api/jobs/:id/invoices`, which
  // is not a route, so the invoice row never saw a paid status.
  const { data: invResp } = useQuery<{ success?: boolean; data?: InvoiceShape[] }>({
    queryKey: ["/api/invoices", jobId],
    queryFn: async () => {
      const response = await fetch(`/api/invoices?jobId=${jobId}`);
      if (!response.ok) throw new Error("Failed to fetch invoices");
      return response.json();
    },
    enabled: !!jobId,
    staleTime: 30_000,
  });
  const invoice = invResp?.data?.[0];

  // Payment ledger — surfaces deposit-paid state without conflating it
  // with the legacy "partial payment" branch.
  const { data: payResp } = useQuery<{ success?: boolean; data?: PaymentShape[] }>({
    queryKey: ["/api/jobs", jobId, "payments"],
    enabled: !!jobId,
    staleTime: 60_000,
  });
  const payments = payResp?.data ?? [];
  const depositPayments = payments.filter((p) => p.kind === "deposit" && p.status === "succeeded");
  const depositPaidAmount = depositPayments.reduce((s, p) => s + toNum(p.amount), 0);

  const { data: paymentConfig } = useQuery<{
    success?: boolean;
    data?: { stripeConfigured?: boolean };
  }>({
    queryKey: ["/api/payments/config"],
  });
  const stripeConfigured = paymentConfig?.data?.stripeConfigured === true;

  // "Take payment" — opens Stripe Checkout for the job's outstanding balance in
  // a new tab so the customer can pay on the device (card entry or camera scan)
  // while the job card stays put. The webhook records the payment + updates the
  // job; the panel refetches on focus when staff returns.
  const takePayment = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/jobs/${jobId}/payment-checkout`, {});
      return res.json();
    },
    onSuccess: (data: any) => {
      const url = data?.data?.url;
      if (url) {
        openExternalUrl(url);
        return;
      }
      toast({
        variant: "destructive",
        title: "Payment unavailable",
        description: data?.message || "Could not start the payment. Please try again.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "Payment unavailable",
        description: err?.message || "Could not start the payment. Please try again.",
      });
    },
  });

  // ── Editing helpers ──────────────────────────────────────────────────────
  const updateField = (idx: number, patch: Partial<LineItem>) => {
    setItems((prev) => {
      const next = prev.map((it, i) => {
        if (i !== idx) return it;
        const merged: LineItem = { ...it, ...patch };
        // Recompute total whenever qty or unit price changes.
        if ("quantity" in patch || "unitPrice" in patch) {
          merged.total = toNum(merged.quantity) * toNum(merged.unitPrice);
        }
        return merged;
      });
      return next;
    });
  };

  // Compare a candidate array against what's currently on the server and
  // save only when there's a real difference. Avoids spurious round-trips
  // on every blur.
  const commitIfChanged = (next: LineItem[]) => {
    const serverItems = job?.lineItems ?? [];
    if (JSON.stringify(serverItems) !== JSON.stringify(next)) {
      saveItems.mutate(next);
    }
  };

  const addItem = () => {
    const next = [...items, makeEmptyItem()];
    setItems(next);
    saveItems.mutate(next);
  };

  const removeItem = (idx: number) => {
    const next = items.filter((_, i) => i !== idx);
    setItems(next);
    saveItems.mutate(next);
  };

  // ── Totals ───────────────────────────────────────────────────────────────
  const lineItemsSubtotal = items.reduce(
    (sum, li) => sum + toNum(li.total ?? toNum(li.unitPrice) * toNum(li.quantity)),
    0,
  );
  const subtotal = lineItemsSubtotal > 0
    ? lineItemsSubtotal
    : toNum(job?.totalAmount) / (1 + GST_RATE);
  const gst = subtotal * GST_RATE;
  const total = subtotal + gst;

  const paidAmount = toNum(job?.paidAmount);
  const isPaid = jobShowsPaidBadge({
    invoiceStatuses: invoice ? [invoice.status] : [],
    xeroStatus: job?.xeroStatus,
    paidAmount,
    totalIncludingGst: total,
  });
  const outstanding = Math.max(0, Math.round((total - paidAmount) * 100) / 100);

  return (
    <div className="p-4 space-y-3.5">
      {/* ── Line items card ── */}
      <div className="bg-white border border-border rounded-2xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="flex items-center gap-2 text-[17px] font-extrabold tracking-tight text-foreground"><span className="w-1 h-4 rounded-full bg-brand-lime" aria-hidden="true" />Line items</h3>
          <button
            type="button"
            onClick={addItem}
            className="flex items-center gap-1 text-[14px] font-semibold text-foreground"
            data-testid="add-line-item"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>

        {items.length === 0 ? (
          <div className="text-[14px] text-muted-foreground py-2">
            No line items yet — tap <strong>+ Add</strong> to create one.
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {items.map((li, idx) => (
              <LineItemRow
                key={li.id ?? idx}
                item={li}
                onChange={(patch) => updateField(idx, patch)}
                onBlur={() => commitIfChanged(items)}
                onRemove={() => {
                  if (window.confirm("Remove this line item?")) removeItem(idx);
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Totals card ── */}
      <div className="bg-white border border-border rounded-2xl p-4">
        <div className="flex justify-between py-1.5 text-[14px] text-muted-foreground">
          <span>Subtotal (excl GST)</span>
          <span>{money(subtotal)}</span>
        </div>
        <div className="flex justify-between py-1.5 text-[14px] text-muted-foreground">
          <span>GST (15%)</span>
          <span>{money(gst)}</span>
        </div>
        <div className="border-t-2 border-primary mt-1 pt-2.5 flex justify-between text-[17px] font-extrabold text-foreground">
          <span>Total</span>
          <span>{money(total)}</span>
        </div>
      </div>

      {/* ── Invoice card ── */}
      <div className="bg-white border border-border rounded-2xl p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="flex items-center gap-2 text-[17px] font-extrabold tracking-tight text-foreground"><span className="w-1 h-4 rounded-full bg-brand-lime" aria-hidden="true" />Invoice</h3>
          <InvoiceStatusBadge invoice={invoice} />
        </div>
        {invoice ? (
          <>
            <div className="text-[13.5px] text-muted-foreground leading-relaxed">
              Invoice <span className="font-bold text-foreground">{invoice.invoiceNumber ?? "(no #)"}</span>
              {(invoice.status ?? "").toLowerCase() === "paid" ? (
                <> · <span className="font-bold text-emerald-700">Paid</span></>
              ) : invoice.status ? (
                <> · status: {invoice.status}</>
              ) : null}
              {(invoice.totalAmount || invoice.amount) && (
                <> · {money(toNum(invoice.totalAmount ?? invoice.amount))}</>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenInvoice ?? stub("View invoice")}
              className="w-full mt-3 bg-primary text-primary-foreground py-3 rounded-xl font-bold text-[15px]"
              data-testid="view-invoice"
            >
              View invoice
            </button>
            <button
              type="button"
              onClick={() => {
                if (!invoice?.id) return;
                void printInvoiceById(invoice.id, invoice.invoiceNumber);
              }}
              disabled={printingId === invoice.id}
              className="w-full mt-2 border border-border bg-background text-foreground py-3 rounded-xl font-bold text-[15px] flex items-center justify-center gap-1.5 disabled:opacity-60"
              data-testid="button-print-invoice"
            >
              <Printer className="w-4 h-4" />
              {printingId === invoice.id ? "Preparing…" : "Print invoice"}
            </button>
          </>
        ) : (
          <>
            <div className="text-[13.5px] text-muted-foreground leading-relaxed">
              When the job's complete, generate an invoice — Treemarkables banking details are included automatically.
            </div>
            <button
              type="button"
              onClick={onOpenInvoice ?? stub("Create invoice")}
              className="w-full mt-3 bg-primary text-primary-foreground py-3 rounded-xl font-bold text-[15px] flex items-center justify-center gap-1.5"
              data-testid="create-invoice"
            >
              <Plus className="w-4 h-4" />
              Create invoice
            </button>
          </>
        )}
      </div>

      {/* ── Payment card ── */}
      <div className="bg-white border border-border rounded-2xl p-4">
        <h3 className="flex items-center gap-2 text-[17px] font-extrabold tracking-tight text-foreground mb-2"><span className="w-1 h-4 rounded-full bg-brand-lime" aria-hidden="true" />Payment</h3>
        <div className="flex items-center gap-2 text-[14px]">
          {isPaid ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span className="text-foreground font-semibold">Paid in full</span>
              {paidAmount > 0 && (
                <span className="text-muted-foreground ml-1">· {money(paidAmount)}</span>
              )}
            </>
          ) : depositPaidAmount > 0 && paidAmount > 0 && paidAmount <= depositPaidAmount + 0.01 ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span className="text-foreground font-semibold">Deposit received</span>
              <span className="text-muted-foreground ml-1">· {money(depositPaidAmount)} of {money(total)}</span>
            </>
          ) : paidAmount > 0 ? (
            <>
              <AlertCircle className="w-4 h-4 text-amber-500 flex-shrink-0" />
              <span className="text-foreground font-semibold">Partial payment</span>
              <span className="text-muted-foreground ml-1">· {money(paidAmount)} of {money(total)}</span>
            </>
          ) : (
            <>
              <AlertCircle className="w-4 h-4 text-amber-500 flex-shrink-0" />
              <span className="text-foreground">No payments recorded</span>
            </>
          )}
        </div>
        {depositPayments.length > 0 && (
          <div className="mt-3 pt-3 border-t border-border/60 space-y-1.5">
            {depositPayments.map((p) => (
              <div key={p.id} className="flex items-center justify-between text-[12.5px]">
                <span className="text-muted-foreground">
                  Deposit
                  {p.provider === "stripe" && <span className="text-muted-foreground/70"> · Stripe</span>}
                  {p.paidAt && <span className="text-muted-foreground/70"> · {new Date(p.paidAt).toLocaleDateString("en-NZ")}</span>}
                </span>
                <span className="font-semibold text-foreground">{money(toNum(p.amount))}</span>
              </div>
            ))}
          </div>
        )}
        {stripeConfigured && !isPaid && outstanding > 0.01 && (
          <button
            type="button"
            onClick={() => takePayment.mutate()}
            disabled={takePayment.isPending}
            className="w-full mt-3 bg-primary text-primary-foreground py-3 rounded-xl font-bold text-[15px] flex items-center justify-center gap-1.5 disabled:opacity-60"
            data-testid="take-payment"
          >
            <CreditCard className="w-4 h-4" />
            {takePayment.isPending ? "Starting…" : `Take payment · ${money(outstanding)}`}
          </button>
        )}
        <div className="text-[12.5px] text-muted-foreground mt-2 leading-relaxed">
          {stripeConfigured
            ? "Take payment opens a secure Stripe page on this device — the customer can enter or camera-scan their card. Bank-transfer details stay on the invoice."
            : "Payment recording lives on the invoice itself — once an invoice is generated above, payments will surface here automatically."}
        </div>
      </div>

      {/* ── Supplier invoices card ── */}
      <div className="bg-white border border-border rounded-2xl p-4">
        <SupplierInvoiceManager jobId={jobId} />
      </div>
    </div>
  );
}

// ─── Editable row ──────────────────────────────────────────────────────────

function LineItemRow({
  item,
  onChange,
  onBlur,
  onRemove,
}: {
  item: LineItem;
  onChange: (patch: Partial<LineItem>) => void;
  onBlur: () => void;
  onRemove: () => void;
}) {
  const qty = toNum(item.quantity);
  const unitPrice = toNum(item.unitPrice);
  const lineTotal = toNum(item.total ?? unitPrice * qty);

  return (
    <div className="py-3 first:pt-1">
      <div className="flex items-start gap-2">
        <input
          type="text"
          value={item.description ?? ""}
          onChange={(e) => onChange({ description: e.target.value })}
          onBlur={onBlur}
          placeholder="Description"
          className="flex-1 bg-muted rounded-xl px-3 py-2.5 text-[15px] font-medium text-foreground placeholder:text-muted-foreground/70 outline-none focus:bg-card focus:ring-2 focus:ring-ring"
        />
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove line item"
          className="w-9 h-9 rounded-lg text-muted-foreground/70 hover:bg-red-50 hover:text-red-600 grid place-items-center flex-shrink-0"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 mt-2">
        <NumberCell
          label="qty"
          value={qty}
          onChange={(v) => onChange({ quantity: v })}
          onBlur={onBlur}
          min={0}
          step={1}
        />
        <NumberCell
          label="unit $"
          value={unitPrice}
          onChange={(v) => onChange({ unitPrice: v })}
          onBlur={onBlur}
          min={0}
          step={0.01}
        />
        <div className="text-right pr-1">
          <div className="text-[10px] font-bold text-muted-foreground/70 uppercase tracking-wider">total</div>
          <div className="text-[15px] font-bold text-foreground">{money(lineTotal)}</div>
        </div>
      </div>
    </div>
  );
}

function NumberCell({
  label,
  value,
  onChange,
  onBlur,
  min,
  step,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  onBlur: () => void;
  min?: number;
  step?: number;
}) {
  return (
    <label className="flex flex-col">
      <span className="text-[10px] font-bold text-muted-foreground/70 uppercase tracking-wider mb-0.5 pl-2">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        value={value}
        min={min}
        step={step}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        onBlur={onBlur}
        className="w-full bg-muted rounded-lg px-2 py-2 text-[14px] font-semibold text-foreground outline-none focus:bg-card focus:ring-2 focus:ring-ring"
      />
    </label>
  );
}

function InvoiceStatusBadge({ invoice }: { invoice: InvoiceShape | undefined }) {
  if (!invoice) {
    return (
      <span className="flex items-center gap-1.5 text-[13px] font-semibold text-muted-foreground">
        <span className="w-2 h-2 rounded-full bg-amber-500" />
        Not yet invoiced
      </span>
    );
  }
  const status = (invoice.status ?? "draft").toLowerCase();
  if (status === "paid") {
    return <PaidStatusBadge label="Paid" testId="badge-billing-invoice-paid" />;
  }
  const colour = status === "sent" || status === "viewed" ? "bg-blue-500"
    : status === "overdue" ? "bg-red-500"
    : "bg-muted-foreground/60";
  const label = status.charAt(0).toUpperCase() + status.slice(1);
  return (
    <span className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
      <span className={`w-2 h-2 rounded-full ${colour}`} />
      {label}
    </span>
  );
}
