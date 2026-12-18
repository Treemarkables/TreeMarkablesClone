/**
 * Invoice discount totals, the 100% fallback, and the Xero lines.
 *
 * Run: node --experimental-strip-types --test shared/invoiceDiscount.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  countedInvoiceExGst,
  editorInvoiceTotals,
  invoiceMoneyTotals,
  invoiceSubtotalExGst,
  isIntentionalZeroInvoice,
  normalizedInvoiceWrite,
  repairedInvoicePersistence,
  resolveInvoiceLine,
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

describe("priced line saved with quantity 0", () => {
  const corrupt = {
    description: "Tree",
    rate: 2500,
    quantity: "0",
    amount: 0,
  };

  it("shows qty 1.00 and $2500 with a matching ex-GST subtotal, GST, and total", () => {
    const resolved = resolveInvoiceLine(corrupt);
    assert.equal(resolved.quantity, 1);
    assert.equal(resolved.rate, 2500);
    assert.equal(resolved.amount, 2500);

    const view = editorInvoiceTotals([corrupt], { discountType: "fixed", discountValue: 0 }, false);
    assert.equal(view.lines[0].quantityLabel, "1.00");
    assert.equal(view.lines[0].lineAmount, 2500);
    assert.equal(view.lines[0].stored.quantity, 1);
    assert.equal(view.lines[0].stored.amount, 2500);
    assert.equal(view.totals.subtotalExGst, 2500);
    assert.equal(view.totals.gst, 375);
    assert.equal(view.totals.totalIncGst, 2875);
    assert.equal(view.lines[0].lineAmount, view.totals.subtotalExGst);
  });

  it("keeps a string quantity and recomputes a zero amount from quantity × rate", () => {
    const resolved = resolveInvoiceLine({
      description: "Chip",
      quantity: "2",
      rate: "100",
      amount: "0",
    });
    assert.equal(resolved.quantity, 2);
    assert.equal(resolved.amount, 200);
    const totals = invoiceMoneyTotals({
      items: [{ quantity: "2", rate: "100", amount: "0" }],
    });
    assert.equal(totals.subtotalExGst, 200);
    assert.equal(totals.gst, 30);
    assert.equal(totals.totalIncGst, 230);
  });

  it("parses a numeric-string quantity instead of treating it as zero", () => {
    const stored = storedLineFromEntered(
      { quantity: "1.00" as unknown as number, unitPrice: 2500 },
      false,
    );
    assert.equal(stored.quantity, 1);
    assert.equal(stored.amount, 2500);
  });

  it("applies a fixed invoice discount and GST on the repaired ex-GST subtotal", () => {
    const view = editorInvoiceTotals(
      [corrupt],
      { discountType: "fixed", discountValue: 100 },
      false,
    );
    assert.equal(view.lines[0].lineAmount, 2500);
    assert.equal(view.totals.subtotalExGst, 2500);
    assert.equal(view.totals.discountDollars, 100);
    assert.equal(view.totals.afterDiscountExGst, 2400);
    assert.equal(view.totals.gst, 360);
    assert.equal(view.totals.totalIncGst, 2760);
  });

  it("applies a percent invoice discount on the repaired ex-GST subtotal", () => {
    const view = editorInvoiceTotals(
      [corrupt],
      { discountType: "percentage", discountValue: 10 },
      false,
    );
    assert.equal(view.totals.subtotalExGst, 2500);
    assert.equal(view.totals.discountDollars, 250);
    assert.equal(view.totals.afterDiscountExGst, 2250);
    assert.equal(view.totals.gst, 337.5);
    assert.equal(view.totals.totalIncGst, 2587.5);
  });

  it("strips GST from an inclusive price and still repairs quantity 0", () => {
    const view = editorInvoiceTotals(
      [{ description: "Tree", quantity: "0", unitPrice: 2875, amount: 0 }],
      { discountType: null, discountValue: 0 },
      true,
    );
    assert.equal(view.lines[0].quantityLabel, "1.00");
    assert.equal(view.lines[0].lineAmount, 2875);
    assert.equal(view.lines[0].stored.rate, 2500);
    assert.equal(view.lines[0].stored.amount, 2500);
    assert.equal(view.totals.subtotalExGst, 2500);
    assert.equal(view.totals.gst, 375);
    assert.equal(view.totals.totalIncGst, 2875);
    assert.equal(view.totals.totalIncGst, view.lines[0].lineAmount);
  });

  it("applies a per-line percent before GST in both tax modes", () => {
    const exclusive = editorInvoiceTotals(
      [{ description: "Tree", quantity: 1, unitPrice: 2500, discountPercent: 10 }],
      {},
      false,
    );
    assert.equal(exclusive.lines[0].lineAmount, 2250);
    assert.equal(exclusive.totals.subtotalExGst, 2250);
    assert.equal(exclusive.totals.gst, 337.5);
    assert.equal(exclusive.totals.totalIncGst, 2587.5);

    const inclusive = editorInvoiceTotals(
      [{ description: "Tree", quantity: "0", unitPrice: 2875, discountPercent: 10 }],
      {},
      true,
    );
    assert.equal(inclusive.lines[0].quantity, 1);
    assert.equal(inclusive.lines[0].lineAmount, 2587.5);
    assert.equal(inclusive.lines[0].stored.amount, 2250);
    assert.equal(inclusive.totals.subtotalExGst, 2250);
    assert.equal(inclusive.totals.gst, 337.5);
    assert.equal(inclusive.totals.totalIncGst, 2587.5);
  });

  it("leaves a 100% line discount at zero and an unpriced placeholder unchanged", () => {
    const free = resolveInvoiceLine({
      description: "Tree",
      quantity: 1,
      rate: 2500,
      amount: 0,
      discountPercent: 100,
    });
    assert.equal(free.amount, 0);
    assert.equal(free.discountPercent, 100);
    const invoice = {
      items: [{ description: "Tree", quantity: 1, rate: 2500, amount: 0, discountPercent: 100 }],
      amount: "2500.00",
    };
    assert.equal(isIntentionalZeroInvoice(invoice), true);
    assert.equal(invoiceSubtotalExGst(invoice), 0);

    const placeholder = resolveInvoiceLine({
      description: "Tree care",
      quantity: 1,
      rate: 0,
      amount: 0,
    });
    assert.equal(placeholder.quantity, 1);
    assert.equal(placeholder.amount, 0);
  });

  it("persists quantity, rate, amount, and the ex-GST invoice amount together", () => {
    const invoice = {
      invoiceNumber: "4394",
      amount: "0.00",
      items: [corrupt],
      discountType: "fixed",
      discountValue: "0",
    };
    const repair = repairedInvoicePersistence(invoice);
    assert.ok(repair);
    assert.equal(repair.amount, "2500.00");
    assert.equal(repair.items[0].quantity, 1);
    assert.equal(repair.items[0].rate, 2500);
    assert.equal(repair.items[0].amount, 2500);
    assert.equal(repair.totals.gst, 375);
    assert.equal(repair.totals.totalIncGst, 2875);
    assert.equal(repair.items[0].description, "Tree");

    const again = repairedInvoicePersistence({
      amount: repair.amount,
      items: repair.items,
    });
    assert.equal(again, null);

    const emailed = invoiceSubtotalExGst({
      items: repair.items,
      amount: repair.amount,
    });
    assert.equal(emailed, 2500);
    assert.equal(countedInvoiceExGst({ items: [corrupt], amount: "0.00" }), 2500);
  });

  it("persists a discounted repaired invoice and does not wipe an unpriced amount", () => {
    const discounted = normalizedInvoiceWrite({
      items: [corrupt],
      discountType: "percentage",
      discountValue: 10,
    });
    assert.equal(discounted.amount, "2250.00");
    assert.equal(discounted.items[0].quantity, 1);
    assert.equal(discounted.items[0].amount, 2500);
    assert.equal(discounted.discountAmount, "250.00");
    assert.equal(discounted.totals.totalIncGst, 2587.5);

    const inclusive = normalizedInvoiceWrite({
      items: [{ description: "Tree", quantity: 1, rate: 2500, amount: 2500 }],
      discountType: "fixed",
      discountValue: 0,
      amount: "2500.00",
    });
    assert.equal(inclusive.linesArePriced, true);
    assert.equal(repairedInvoicePersistence({
      items: inclusive.items,
      amount: inclusive.amount,
    }), null);

    const placeholder = repairedInvoicePersistence({
      items: [{ description: "Tree care", quantity: 1, rate: 0, amount: 0 }],
      amount: "250.00",
    });
    assert.equal(placeholder, null);
    const kept = normalizedInvoiceWrite({
      items: [{ description: "Tree care", quantity: "0", rate: 0, amount: 0 }],
      amount: "250.00",
    });
    assert.equal(kept.linesArePriced, false);
    assert.equal(kept.amount, "250.00");
  });

  it("sends the repaired quantity and rate when the invoice is pushed", () => {
    const lines = xeroLinesForInvoice({ items: [corrupt], amount: "0.00" }, "200", "OUTPUT2");
    assert.equal(lines.length, 1);
    assert.equal(lines[0].quantity, 1);
    assert.equal(lines[0].unitAmount, 2500);
    assert.equal(lines[0].description, "Tree");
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
