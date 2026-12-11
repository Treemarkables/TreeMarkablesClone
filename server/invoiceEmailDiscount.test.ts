/**
 * Discount rows and struck prices in the invoice email.
 *
 * Run: node --experimental-strip-types --test server/invoiceEmailDiscount.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderInvoiceEmail } from "./emailTemplates.ts";

describe("renderInvoiceEmail discount", () => {
  it("strikes the original line price and shows the invoice discount", () => {
    const html = renderInvoiceEmail({
      customerName: "Alex",
      invoiceLabel: "Invoice #4100",
      lineItems: [
        { description: "Fell gum", quantity: 1, price: 180, originalPrice: 200 },
        { description: "Chip", quantity: 1, price: 50 },
      ],
      subtotal: 207,
      gst: 31.05,
      total: 238.05,
      paidAmount: 0,
      balanceDue: 238.05,
      ctaUrl: "https://app.example/invoice/1/view",
      invoiceDiscount: {
        label: "Discount (10%)",
        amount: 23,
        originalSubtotal: 230,
      },
    });
    assert.match(html, /text-decoration:line-through/);
    assert.match(html, /\$200\.00/);
    assert.match(html, /\$180\.00/);
    assert.match(html, /Discount \(10%\)/);
    assert.match(html, /-\$23\.00/);
    assert.match(html, /Discounted subtotal/);
    assert.match(html, /\$207\.00/);
  });

  it("leaves an invoice with no discount on the single subtotal row", () => {
    const html = renderInvoiceEmail({
      customerName: "Alex",
      invoiceLabel: "Invoice #4101",
      lineItems: [{ description: "Fell gum", quantity: 1, price: 200 }],
      subtotal: 200,
      gst: 30,
      total: 230,
      paidAmount: 0,
      balanceDue: 230,
      ctaUrl: "https://app.example/invoice/2/view",
    });
    assert.equal(html.includes("text-decoration:line-through"), false);
    assert.equal(html.includes("Discounted subtotal"), false);
    assert.match(html, /Subtotal/);
  });
});
