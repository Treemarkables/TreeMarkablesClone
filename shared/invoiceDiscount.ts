/**
 * Invoice discounts, all ex GST.
 *
 * A line may carry discountPercent. Its rate stays the original unit price
 * and its amount is the line total after that percent.
 *
 * A whole-invoice discount is three columns: discount_amount (dollars taken
 * off the ex-GST subtotal), discount_type ('fixed' | 'percentage'), and
 * discount_value (what was typed, so a percent reopens as a percent).
 *
 * Subtotal is the lines after per-line discounts and before the invoice
 * discount. GST is 15% of the after-discount amount. invoices.amount is that
 * after-discount ex-GST figure.
 *
 * Older invoices have no columns. A proposal discount was copied on as a
 * negative line named "Discount". Those lines stay in the item list and are
 * not given a second discount.
 */

export const NZ_GST_RATE = 0.15;

export type InvoiceDiscountType = "fixed" | "percentage";

export interface InvoiceDiscountColumns {
  discountAmount: string | null;
  discountType: InvoiceDiscountType | null;
  discountValue: string | null;
  /** Dollars taken off the ex-GST subtotal. */
  dollars: number;
}

export interface InvoiceMoneyTotals {
  /** Lines after per-line discounts, before the invoice discount. Ex GST. */
  subtotalExGst: number;
  discountDollars: number;
  /** "Discount" or "Discount (10%)". */
  discountLabel: string;
  /** subtotalExGst minus the invoice discount. This is invoices.amount. */
  afterDiscountExGst: number;
  gst: number;
  totalIncGst: number;
}

export interface StoredEnteredLine {
  quantity: number;
  /** Original unit price, ex GST. */
  rate: number;
  /** Line total after the per-line percent, ex GST. */
  amount: number;
  discountPercent?: number;
}

export interface XeroPushLine {
  description: string;
  quantity: number;
  unitAmount: number;
  discountRate?: number;
  accountCode: string;
  taxType: string;
}

export interface InvoiceLineLike {
  description?: unknown;
  quantity?: unknown;
  rate?: unknown;
  unitPrice?: unknown;
  amount?: unknown;
  total?: unknown;
  discountPercent?: unknown;
  discount_percent?: unknown;
}

interface DiscountCarrier {
  items?: unknown;
  lineItems?: unknown;
  amount?: unknown;
  discountAmount?: unknown;
  discount_amount?: unknown;
  discountType?: unknown;
  discount_type?: unknown;
  discountValue?: unknown;
  discount_value?: unknown;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function moneyNumber(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string" && value.trim()) {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

export function parseDiscountType(value: unknown): InvoiceDiscountType | null {
  if (value === "fixed" || value === "percentage") return value;
  return null;
}

export function clampDiscountPercent(value: unknown): number {
  const n = moneyNumber(value);
  if (n <= 0) return 0;
  if (n > 100) return 100;
  return n;
}

export function invoiceItems(invoice: DiscountCarrier | null | undefined): InvoiceLineLike[] {
  const raw = invoice?.items ?? invoice?.lineItems;
  if (!Array.isArray(raw)) return [];
  const items: InvoiceLineLike[] = [];
  for (const item of raw) {
    if (item && typeof item === "object") items.push(item);
  }
  return items;
}

export function lineDiscountPercent(item: InvoiceLineLike | null | undefined): number {
  if (!item) return 0;
  return clampDiscountPercent(item.discountPercent ?? item.discount_percent);
}

/** A negative line produced by the old proposal import. Description starts with "Discount". */
export function isLegacyDiscountLine(item: InvoiceLineLike | null | undefined): boolean {
  if (!item) return false;
  const description = String(item.description ?? "").trim().toLowerCase();
  if (!description.startsWith("discount")) return false;
  const amount = moneyNumber(item.amount ?? item.total ?? item.rate ?? item.unitPrice);
  return amount < 0;
}

export function lineExGst(item: InvoiceLineLike): {
  original: number;
  discounted: number;
  percent: number;
} {
  const percent = lineDiscountPercent(item);
  const quantity = moneyNumber(item.quantity);
  const rate = moneyNumber(item.rate ?? item.unitPrice);
  const hasStored = item.amount != null || item.total != null;
  const stored = moneyNumber(item.amount ?? item.total);
  if (percent > 0 && (rate !== 0 || quantity !== 0)) {
    const original = roundMoney(quantity * rate);
    return {
      original,
      discounted: roundMoney(original * (1 - percent / 100)),
      percent,
    };
  }
  const discounted = hasStored ? roundMoney(stored) : roundMoney(quantity * rate);
  const original = rate !== 0 ? roundMoney(quantity * rate) : discounted;
  return { original, discounted, percent: 0 };
}

/**
 * Entered builder prices may include GST. Strip that first, then apply the
 * line percent. The fixed/percent invoice discount is applied later, on the
 * ex-GST subtotal — a percent is not divided by 1.15 again.
 */
export function storedLineFromEntered(
  item: { quantity: number; unitPrice: number; discountPercent?: number | null },
  gstInclusive: boolean,
): StoredEnteredLine {
  const percent = clampDiscountPercent(item.discountPercent);
  const quantity = Number.isFinite(item.quantity) ? item.quantity : 0;
  const entered = Number.isFinite(item.unitPrice) ? item.unitPrice : 0;
  const unitEx = gstInclusive ? entered / (1 + NZ_GST_RATE) : entered;
  const rate = roundMoney(unitEx);
  const original = roundMoney(quantity * rate);
  const amount = roundMoney(original * (1 - percent / 100));
  return {
    quantity,
    rate,
    amount,
    ...(percent > 0 ? { discountPercent: percent } : {}),
  };
}

export function formatDiscountPercent(value: number): string {
  const rounded = roundMoney(value);
  if (Number.isInteger(rounded)) return String(rounded);
  return String(rounded);
}

export function invoiceDiscountLabel(type: unknown, value: unknown): string {
  if (parseDiscountType(type) === "percentage" && moneyNumber(value) > 0) {
    return `Discount (${formatDiscountPercent(moneyNumber(value))}%)`;
  }
  return "Discount";
}

export function hasColumnDiscount(invoice: DiscountCarrier | null | undefined): boolean {
  const type = parseDiscountType(invoice?.discountType ?? invoice?.discount_type);
  const value = moneyNumber(invoice?.discountValue ?? invoice?.discount_value);
  const amount = moneyNumber(invoice?.discountAmount ?? invoice?.discount_amount);
  return amount > 0 || (type != null && value > 0);
}

/**
 * Dollars off the ex-GST subtotal. A percent uses discount_value. A fixed
 * amount uses discount_value when it was typed, otherwise the stored
 * discount_amount. Never more than the subtotal, so 100% lands on zero
 * rather than a negative invoice.
 */
export function invoiceDiscountDollarsExGst(input: {
  subtotalExGst: number;
  discountType?: unknown;
  discountValue?: unknown;
  discountAmount?: unknown;
}): number {
  const subtotal = Math.max(0, input.subtotalExGst);
  const type = parseDiscountType(input.discountType);
  const typed = moneyNumber(input.discountValue);
  if (type === "percentage" && typed > 0) {
    return roundMoney(subtotal * (Math.min(100, typed) / 100));
  }
  if (type === "fixed" && typed > 0) {
    return roundMoney(Math.min(subtotal, typed));
  }
  const stored = moneyNumber(input.discountAmount);
  if (stored > 0) return roundMoney(Math.min(subtotal, stored));
  return 0;
}

export function invoiceMoneyTotals(input: DiscountCarrier | null | undefined): InvoiceMoneyTotals {
  const items = invoiceItems(input);
  const column = hasColumnDiscount(input);
  // A saved column discount replaces a leftover negative Discount line.
  // Without a column, that line is the discount and stays inside the subtotal.
  const counted = column ? items.filter((item) => !isLegacyDiscountLine(item)) : items;
  const subtotalExGst = roundMoney(
    counted.reduce((sum, item) => sum + lineExGst(item).discounted, 0),
  );
  const discountDollars = column
    ? invoiceDiscountDollarsExGst({
        subtotalExGst,
        discountType: input?.discountType ?? input?.discount_type,
        discountValue: input?.discountValue ?? input?.discount_value,
        discountAmount: input?.discountAmount ?? input?.discount_amount,
      })
    : 0;
  const afterDiscountExGst = roundMoney(Math.max(0, subtotalExGst - discountDollars));
  const gst = roundMoney(afterDiscountExGst * NZ_GST_RATE);
  return {
    subtotalExGst,
    discountDollars,
    discountLabel: invoiceDiscountLabel(
      input?.discountType ?? input?.discount_type,
      input?.discountValue ?? input?.discount_value,
    ),
    afterDiscountExGst,
    gst,
    totalIncGst: roundMoney(afterDiscountExGst + gst),
  };
}

export function discountColumnsFromInput(input: {
  subtotalExGst: number;
  discountType?: unknown;
  discountValue?: unknown;
  discountAmount?: unknown;
}): InvoiceDiscountColumns {
  const type = parseDiscountType(input.discountType);
  const typed = moneyNumber(input.discountValue);
  const dollars = invoiceDiscountDollarsExGst({
    subtotalExGst: input.subtotalExGst,
    discountType: type,
    discountValue: typed > 0 ? typed : undefined,
    discountAmount: typed > 0 ? undefined : input.discountAmount,
  });
  if (dollars <= 0 && typed <= 0) {
    return { discountAmount: null, discountType: null, discountValue: null, dollars: 0 };
  }
  const storedType: InvoiceDiscountType = type ?? "fixed";
  const storedValue = typed > 0 ? typed : dollars;
  return {
    discountAmount: dollars.toFixed(2),
    discountType: storedType,
    discountValue: roundMoney(storedValue).toFixed(2),
    dollars,
  };
}

/** Positives cancelled by a negative "Discount" line — a 100% import from before the columns existed. */
export function legacyDiscountNetsToZero(items: InvoiceLineLike[]): boolean {
  if (items.length === 0) return false;
  let positive = 0;
  let negativeDiscount = 0;
  let sawDiscount = false;
  for (const item of items) {
    const amount = lineExGst(item).discounted;
    if (isLegacyDiscountLine(item)) {
      sawDiscount = true;
      negativeDiscount += amount;
    } else if (amount > 0) {
      positive += amount;
    } else {
      negativeDiscount += amount;
    }
  }
  if (!sawDiscount || positive <= 0) return false;
  return roundMoney(positive + negativeDiscount) === 0;
}

/**
 * A zero total the customer was actually given, not an unpriced placeholder.
 * Includes a 100% invoice discount, a 100% line discount, and a legacy
 * negative Discount line that cancels the other lines.
 */
export function isIntentionalZeroInvoice(invoice: DiscountCarrier | null | undefined): boolean {
  const items = invoiceItems(invoice);
  if (legacyDiscountNetsToZero(items)) return true;
  const totals = invoiceMoneyTotals(invoice);
  if (totals.discountDollars > 0 && totals.afterDiscountExGst === 0) return true;
  if (
    items.some((item) => lineDiscountPercent(item) > 0) &&
    totals.subtotalExGst === 0 &&
    totals.afterDiscountExGst === 0
  ) {
    return true;
  }
  return false;
}

/**
 * Ex-GST amount charged and shown. Same basis as invoices.amount.
 *
 * When the lines sum to zero the old code substituted invoice.amount. That
 * is right for an unpriced placeholder whose real total lives on amount, and
 * wrong for a 100% discount: the lines (or the discount) legitimately come
 * to $0, and amount may still hold the pre-discount figure. A 100% discount
 * stays $0.
 */
export function invoiceSubtotalExGst(invoice: DiscountCarrier | null | undefined): number {
  const totals = invoiceMoneyTotals(invoice);
  if (hasColumnDiscount(invoice) || isIntentionalZeroInvoice(invoice)) {
    return totals.afterDiscountExGst;
  }
  if (totals.subtotalExGst === 0) {
    return moneyNumber(invoice?.amount);
  }
  return totals.subtotalExGst;
}

/**
 * Job-card ex-GST value of one invoice.
 * Null means an unpriced placeholder — the caller keeps the quoted price.
 * Zero means a real 100% discount and must count, so the quote price does
 * not come back.
 */
export function countedInvoiceExGst(invoice: DiscountCarrier | null | undefined): number | null {
  if (isIntentionalZeroInvoice(invoice)) return 0;
  if (hasColumnDiscount(invoice)) {
    return invoiceSubtotalExGst(invoice);
  }
  let amount = moneyNumber(invoice?.amount);
  if (amount <= 0) {
    amount = invoiceItems(invoice).reduce(
      (sum, item) => sum + moneyNumber(item.amount ?? item.total),
      0,
    );
  }
  if (amount <= 0) return null;
  return roundMoney(amount);
}

export function readStoredDiscount(invoice: DiscountCarrier | null | undefined): {
  type: InvoiceDiscountType;
  value: number;
} {
  const type = parseDiscountType(invoice?.discountType ?? invoice?.discount_type) ?? "fixed";
  const value = moneyNumber(invoice?.discountValue ?? invoice?.discount_value);
  if (value > 0 && (type === "percentage" || type === "fixed")) {
    return { type, value };
  }
  const dollars = moneyNumber(invoice?.discountAmount ?? invoice?.discount_amount);
  if (dollars > 0) return { type: "fixed", value: dollars };
  return { type: "fixed", value: 0 };
}

/**
 * Xero has no invoice-level discount field. The whole-invoice discount is one
 * negative Discount line. A negative Discount line already on the invoice is
 * not sent twice. A per-line percent goes as DiscountRate on the original
 * unit price.
 */
export function xeroLinesForInvoice(
  invoice: DiscountCarrier | null | undefined,
  accountCode: string,
  taxType: string,
): XeroPushLine[] {
  const items = invoiceItems(invoice);
  const column = hasColumnDiscount(invoice);
  const totals = invoiceMoneyTotals(invoice);
  const lines: XeroPushLine[] = [];
  for (const item of items) {
    if (column && isLegacyDiscountLine(item)) continue;
    const quantity = moneyNumber(item.quantity) || 1;
    const percent = lineDiscountPercent(item);
    const rate = moneyNumber(item.rate ?? item.unitPrice);
    const pair = lineExGst(item);
    const description = String(item.description || "Tree Service");
    if (percent > 0 && rate > 0) {
      lines.push({
        description,
        quantity,
        unitAmount: roundMoney(rate),
        discountRate: percent,
        accountCode,
        taxType,
      });
      continue;
    }
    const unitAmount = rate !== 0 ? rate : pair.discounted / quantity;
    lines.push({
      description,
      quantity,
      unitAmount: roundMoney(unitAmount),
      accountCode,
      taxType,
    });
  }
  if (column && totals.discountDollars > 0) {
    lines.push({
      description: totals.discountLabel,
      quantity: 1,
      unitAmount: roundMoney(-totals.discountDollars),
      accountCode,
      taxType,
    });
  }
  return lines;
}
