/**
 * Importing a discounted proposal onto an invoice.
 *
 * Run: node --experimental-strip-types --test client/src/lib/invoiceLineItemSources.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { extractInvoiceSource } from "./invoiceLineItemSources.ts";

describe("invoice import from a quote or proposal", () => {
  it("fills the invoice discount from a percent proposal and does not add a negative line", () => {
    const source = extractInvoiceSource({
      proposals: [
        {
          status: "accepted",
          subtotal: "1000.00",
          discountAmount: "100.00",
          discountType: "percentage",
          lineItems: [
            { description: "Fell gum", quantity: 1, unitPrice: 800, total: 800 },
            { description: "Chip brush", quantity: 1, unitPrice: 200, total: 200 },
          ],
        },
      ],
    });
    assert.deepEqual(
      source.items.map((item) => item.description),
      ["Fell gum", "Chip brush"],
    );
    assert.equal(source.items.some((item) => item.total < 0), false);
    assert.deepEqual(source.discount, {
      discountType: "percentage",
      discountValue: 10,
      discountAmount: 100,
    });
  });

  it("fills a fixed proposal discount as dollars", () => {
    const source = extractInvoiceSource({
      proposals: [
        {
          status: "sent",
          subtotal: "500.00",
          discountAmount: "40.00",
          discountType: "fixed",
          sections: [
            { lineItems: [{ description: "Prune", quantity: 1, unitPrice: 500, totalPrice: 500 }] },
          ],
        },
      ],
    });
    assert.equal(source.items.length, 1);
    assert.deepEqual(source.discount, {
      discountType: "fixed",
      discountValue: 40,
      discountAmount: 40,
    });
  });

  it("leaves a proposal with no discount, and a quote fallback, without a discount", () => {
    const plain = extractInvoiceSource({
      proposals: [
        {
          status: "accepted",
          discountAmount: "0.00",
          discountType: "fixed",
          lineItems: [{ description: "Fell gum", quantity: 1, unitPrice: 300, total: 300 }],
        },
      ],
    });
    assert.equal(plain.discount, null);
    assert.equal(plain.items.length, 1);

    const fromQuote = extractInvoiceSource({
      proposals: [{ status: "draft", discountAmount: "50", discountType: "fixed", lineItems: [] }],
      quotes: [
        {
          status: "sent",
          lineItems: [{ description: "Quote line", quantity: 1, unitPrice: 120, total: 120 }],
        },
      ],
    });
    assert.equal(fromQuote.discount, null);
    assert.equal(fromQuote.items[0]?.description, "Quote line");
  });

  it("repairs a quote or job line saved as quantity 0 with a rate and a zero amount", () => {
    const fromQuote = extractInvoiceSource({
      quotes: [
        {
          status: "accepted",
          lineItems: [{ description: "Tree", quantity: "0", rate: 2500, amount: 0 }],
        },
      ],
    });
    assert.equal(fromQuote.items.length, 1);
    assert.equal(fromQuote.items[0].quantity, 1);
    assert.equal(fromQuote.items[0].unitPrice, 2500);
    assert.equal(fromQuote.items[0].total, 2500);

    const fromJob = extractInvoiceSource({
      jobLineItems: [{ id: "job-line", description: "Tree", quantity: "0", unitPrice: 2500, total: 0 }],
    });
    assert.equal(fromJob.items[0].id, "job-line");
    assert.equal(fromJob.items[0].quantity, 1);
    assert.equal(fromJob.items[0].unitPrice, 2500);
    assert.equal(fromJob.items[0].total, 2500);
  });
});
