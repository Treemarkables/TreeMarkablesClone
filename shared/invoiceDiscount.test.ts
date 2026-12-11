/**
 * Invoice discount totals, the 100% fallback, and the Xero lines.
 *
 * Run: node --experimental-strip-types --test shared/invoiceDiscount.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  countedInvoiceExGst,
  invoiceMoneyTotals,
  invoiceSubtotalExGst,
  isIntentionalZeroInvoice,
  storedLineFromEntered,
  xeroLinesForInvoice,
} from "./invoiceDiscount.ts";

describe("invoice totals, ex GST", () => {
  it("takes a fixed discount off the subtotal, then adds 15% GST", () => {
    const totals = invoiceMoneyTotals({
      items: [
        { description: "Fell gum", quantity: 1, rate: 400, amount: 400 },
        { description: "Chip brush", quantity: 2, rate: 50, amount: 100 },
      ],
      discountType: "fixed",
      discountValue: 50,
    });
    assert.equal(totals.subtotalExGst, 500);
    assert.equal(totals.discountDollars, 50);
    assert.equal(totals.discountLabel, "Discount");
    assert.equal(totals.afterDiscountExGst, 450);
    assert.equal(totals.gst, 67.5);
    assert.equal(totals.totalIncGst, 517.5);
  });

  it("applies a percent to the ex-GST subtotal and labels it", () => {
    const totals = invoiceMoneyTotals({
      items: [{ description: "Fell gum", quantity: 1, rate: 1000, amount: 1000 }],
      discountType: "percentage",
      discountValue: 10,
    });
    assert.equal(totals.subtotalExGst, 1000);
    assert.equal(totals.discountDollars, 100);
    assert.equal(totals.discountLabel, "Discount (10%)");
    assert.equal(totals.afterDiscountExGst, 900);
    assert.equal(totals.gst, 135);
    assert.equal(totals.totalIncGst, 1035);
  });

  it("applies a per-line percent before the invoice discount, keeping the original rate", () => {
    const stored = storedLineFromEntered(
      { quantity: 2, unitPrice: 100, discountPercent: 10 },
      false,
    );
    assert.equal(stored.rate, 100);
    assert.equal(stored.amount, 180);
    assert.equal(stored.discountPercent, 10);
    const totals = invoiceMoneyTotals({
      items: [{ description: "Labour", quantity: stored.quantity, rate: stored.rate, amount: stored.amount, discountPercent: stored.discountPercent }],
      discountType: "fixed",
      discountValue: 30,
    });
    assert.equal(totals.subtotalExGst, 180);
    assert.equal(totals.afterDiscountExGst, 150);
    assert.equal(totals.gst, 22.5);
    assert.equal(totals.totalIncGst, 172.5);
  });

  it("strips GST from inclusive prices before either discount", () => {
    const stored = storedLineFromEntered(
      { quantity: 1, unitPrice: 115, discountPercent: 10 },
      true,
    );
    assert.equal(stored.rate, 100);
    assert.equal(stored.amount, 90);
    const totals = invoiceMoneyTotals({
      items: [{ quantity: 1, rate: stored.rate, amount: stored.amount, discountPercent: 10 }],
      discountType: "percentage",
      discountValue: 10,
    });
    assert.equal(totals.subtotalExGst, 90);
    assert.equal(totals.discountDollars, 9);
    assert.equal(totals.afterDiscountExGst, 81);
    assert.equal(totals.gst, 12.15);
    assert.equal(totals.totalIncGst, 93.15);
  });

  it("caps a discount at the subtotal", () => {
    const totals = invoiceMoneyTotals({
      items: [{ quantity: 1, rate: 80, amount: 80 }],
      discountType: "fixed",
      discountValue: 200,
    });
    assert.equal(totals.afterDiscountExGst, 0);
    assert.equal(totals.gst, 0);
    assert.equal(totals.totalIncGst, 0);
  });
});

describe("100% discount fallback", () => {
  it("does not replace a 100% discount with a stale pre-discount amount", () => {
    const invoice = {
      items: [{ description: "Fell gum", quantity: 1, rate: 1000, amount: 1000 }],
      discountType: "percentage",
      discountValue: 100,
      discountAmount: "1000.00",
      amount: "1000.00",
    };
    assert.equal(isIntentionalZeroInvoice(invoice), true);
    assert.equal(invoiceSubtotalExGst(invoice), 0);
    assert.equal(countedInvoiceExGst(invoice), 0);
  });

  it("does not restore amount when a legacy negative Discount line already nets to zero", () => {
    const invoice = {
      items: [
        { description: "Fell gum", quantity: 1, rate: 400, amount: 400 },
        { description: "Discount (10%)", quantity: 1, rate: -400, amount: -400 },
      ],
      amount: "400.00",
    };
    assert.equal(invoiceSubtotalExGst(invoice), 0);
    assert.equal(countedInvoiceExGst(invoice), 0);
  });

  it("still falls back to amount when the lines are unpriced placeholders", () => {
    const invoice = {
      items: [{ description: "Tree care", quantity: 1, rate: 0, amount: 0 }],
      amount: "250.00",
    };
    assert.equal(isIntentionalZeroInvoice(invoice), false);
    assert.equal(invoiceSubtotalExGst(invoice), 250);
    assert.equal(countedInvoiceExGst(invoice), 250);
  });

  it("leaves a partial legacy Discount line inside the line sum and does not add another discount", () => {
    const invoice = {
      items: [
        { description: "Fell gum", quantity: 1, rate: 1000, amount: 1000 },
        { description: "Discount (10%)", quantity: 1, rate: -100, amount: -100 },
      ],
      amount: "900.00",
    };
    const totals = invoiceMoneyTotals(invoice);
    assert.equal(totals.discountDollars, 0);
    assert.equal(totals.subtotalExGst, 900);
    assert.equal(invoiceSubtotalExGst(invoice), 900);
    assert.equal(countedInvoiceExGst(invoice), 900);
  });
});

describe("Xero lines", () => {
  it("sends the invoice discount as one negative line and a per-line percent as DiscountRate", () => {
    const lines = xeroLinesForInvoice(
      {
        items: [
          { description: "Fell gum", quantity: 2, rate: 100, amount: 180, discountPercent: 10 },
          { description: "Chip", quantity: 1, rate: 50, amount: 50 },
        ],
        discountType: "percentage",
        discountValue: 10,
        discountAmount: "23.00",
      },
      "200",
      "OUTPUT2",
    );
    assert.deepEqual(lines[0], {
      description: "Fell gum",
      quantity: 2,
      unitAmount: 100,
      discountRate: 10,
      accountCode: "200",
      taxType: "OUTPUT2",
    });
    assert.equal(lines[1].discountRate, undefined);
    assert.equal(lines[1].unitAmount, 50);
    assert.equal(lines[2].description, "Discount (10%)");
    assert.equal(lines[2].unitAmount, -23);
    assert.equal(lines.filter((line) => line.unitAmount < 0).length, 1);
  });

  it("does not add a second negative line when a Discount line is already on the invoice", () => {
    const lines = xeroLinesForInvoice(
      {
        items: [
          { description: "Fell gum", quantity: 1, rate: 200, amount: 200 },
          { description: "Discount", quantity: 1, rate: -20, amount: -20 },
        ],
      },
      "200",
      "OUTPUT2",
    );
    assert.equal(lines.length, 2);
    assert.equal(lines[1].description, "Discount");
    assert.equal(lines[1].unitAmount, -20);
  });
});
