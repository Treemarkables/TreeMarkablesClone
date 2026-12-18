import { resolveInvoiceLine } from "../../../shared/invoiceDiscount.ts";

// Derives an invoice's line items from the best available source for a job, in
// priority order: accepted/sent proposal → quote → the job's own line items.
//
// Single source of truth shared by the InvoiceBuilder (auto-init + the manual
// "Import" button) and the one-button Complete & Invoice flow, so a one-click
// invoice is exactly what the builder would have pre-filled. All prices here
// are ex-GST (proposal/quote prices are ex-GST; invoices are stored ex-GST).

export interface InvoiceSourceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  category?: string;
  materialId?: string;
  serviceId?: string;
  unitCost?: number;
}

export interface ImportedInvoiceDiscount {
  discountType: "fixed" | "percentage";
  /** What was typed: a percent, or fixed dollars ex GST. */
  discountValue: number;
  /** Dollars ex GST taken off the proposal subtotal. */
  discountAmount: number;
}

export interface InvoiceLineSource {
  items: InvoiceSourceLineItem[];
  /** Set only when the lines came from a discounted proposal. */
  discount: ImportedInvoiceDiscount | null;
}

function sourceLineFromRaw(
  item: any,
  extra?: Partial<InvoiceSourceLineItem>,
): InvoiceSourceLineItem {
  const resolved = resolveInvoiceLine({
    description: item?.description,
    quantity: item?.quantity,
    rate: item?.rate ?? item?.unitPrice,
    unitPrice: item?.unitPrice ?? item?.rate,
    amount: item?.amount ?? item?.total ?? item?.totalPrice,
    discountPercent: item?.discountPercent ?? item?.discount_percent,
  });
  return {
    id: extra?.id || Math.random().toString(),
    description: item?.description || "",
    quantity: resolved.quantity,
    unitPrice: resolved.rate,
    total: resolved.amount,
    category: extra?.category,
    serviceId: extra?.serviceId,
    materialId: extra?.materialId,
    unitCost: extra?.unitCost,
  };
}

function sourceNumber(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string" && value.trim()) {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

/**
 * Proposal discount for the invoice columns. Proposals store the dollar
 * amount; a percentage is rebuilt from that amount and the pre-discount
 * subtotal so the invoice reopens showing the percent.
 */
export function proposalDiscountForInvoice(proposal: {
  discountAmount?: unknown;
  discountType?: unknown;
  subtotal?: unknown;
} | null | undefined): ImportedInvoiceDiscount | null {
  if (!proposal) return null;
  const dollars = sourceNumber(proposal.discountAmount);
  if (dollars <= 0) return null;
  const rounded = Math.round(dollars * 100) / 100;
  const subtotal = sourceNumber(proposal.subtotal);
  if (proposal.discountType === "percentage" && subtotal > 0) {
    return {
      discountType: "percentage",
      discountValue: Math.round((dollars / subtotal) * 10000) / 100,
      discountAmount: rounded,
    };
  }
  return { discountType: "fixed", discountValue: rounded, discountAmount: rounded };
}

// Proposals/quotes: accepted wins, then sent, then the most recent.
export function pickInvoiceSourceDocument(docs: any[] | null | undefined): any {
  const list = Array.isArray(docs) ? docs : [];
  return (
    list.find((d: any) => d.status === "accepted") ||
    list.find((d: any) => d.status === "sent") ||
    list[0]
  );
}

export function extractInvoiceSource({
  proposals,
  quotes,
  jobLineItems,
}: {
  proposals?: any[] | null;
  quotes?: any[] | null;
  jobLineItems?: any[] | null;
}): InvoiceLineSource {
  const proposal = pickInvoiceSourceDocument(proposals);
  const quote = pickInvoiceSourceDocument(quotes);

  const items: InvoiceSourceLineItem[] = [];

  // Proposal items may live at the top level OR nested inside sections.
  const proposalItemArrays: any[][] = [];
  if (Array.isArray(proposal?.lineItems)) {
    proposalItemArrays.push(proposal.lineItems);
  } else if (Array.isArray(proposal?.sections)) {
    proposal.sections.forEach((section: any) => {
      if (Array.isArray(section.lineItems)) {
        proposalItemArrays.push(section.lineItems);
      }
    });
  }
  proposalItemArrays.forEach((arr) => {
    arr.forEach((item: any) => {
      items.push(sourceLineFromRaw(item));
    });
  });

  // A proposal discount fills the invoice columns. It is not a negative line.
  const discount = items.length > 0 ? proposalDiscountForInvoice(proposal) : null;

  // Fall back to the quote's line items. Quote lines do not carry the proposal discount.
  if (items.length === 0 && Array.isArray(quote?.lineItems)) {
    quote.lineItems.forEach((item: any) => {
      items.push(sourceLineFromRaw(item));
    });
  }

  // Last resort: the job's own line items (set via the Quote tab). These can
  // be unpriced placeholders (e.g. a "Tree care" category row at $0.00).
  if (items.length === 0 && Array.isArray(jobLineItems) && jobLineItems.length > 0) {
    jobLineItems.forEach((item: any) => {
      items.push(
        sourceLineFromRaw(item, {
          id: item.id || Math.random().toString(),
          category: item.category,
          serviceId: item.serviceId,
          materialId: item.materialId,
          unitCost: item.unitCost,
        }),
      );
    });
  }

  return { items, discount: items.length > 0 && discount ? discount : null };
}

export function extractInvoiceLineItems(input: {
  proposals?: any[] | null;
  quotes?: any[] | null;
  jobLineItems?: any[] | null;
}): InvoiceSourceLineItem[] {
  return extractInvoiceSource(input).items;
}
