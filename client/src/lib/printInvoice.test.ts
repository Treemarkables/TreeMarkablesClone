/**
 * Run: node --experimental-strip-types --test client/src/lib/printInvoice.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  choosePrintInvoiceStrategy,
  invoicePdfFilename,
  invoicePdfPath,
  invoicePrintTarget,
  printFallbackWhenShareBlocked,
  type PrintInvoicePlatform,
} from "./printInvoice.ts";

const desktop: PrintInvoicePlatform = {
  nativePlatform: null,
  isIOS: false,
  isAndroidBrowser: false,
  isDesktopSafari: false,
  canShareFiles: true,
};

describe("choosePrintInvoiceStrategy", () => {
  it("prints the PDF in a frame on desktop, including when the browser can share", () => {
    assert.equal(choosePrintInvoiceStrategy(desktop), "iframe-print");
  });

  it("opens the PDF and prints that window on desktop Safari", () => {
    assert.equal(
      choosePrintInvoiceStrategy({ ...desktop, isDesktopSafari: true }),
      "window-print",
    );
  });

  it("shares the PDF on iPhone and iPad, and opens it when share is missing", () => {
    assert.equal(choosePrintInvoiceStrategy({ ...desktop, isIOS: true }), "share-file");
    assert.equal(
      choosePrintInvoiceStrategy({ ...desktop, isIOS: true, canShareFiles: false }),
      "open-pdf",
    );
    assert.equal(
      choosePrintInvoiceStrategy({ ...desktop, nativePlatform: "ios", isIOS: true }),
      "share-file",
    );
    assert.equal(
      choosePrintInvoiceStrategy({
        ...desktop,
        nativePlatform: "ios",
        isIOS: true,
        canShareFiles: false,
      }),
      "open-pdf",
    );
  });

  it("uses the Android shell download when the WebView cannot share a file", () => {
    assert.equal(
      choosePrintInvoiceStrategy({ ...desktop, nativePlatform: "android", canShareFiles: false }),
      "android-attachment",
    );
    assert.equal(
      choosePrintInvoiceStrategy({ ...desktop, nativePlatform: "android", canShareFiles: true }),
      "share-file",
    );
  });

  it("opens the PDF in Android Chrome instead of the shell download", () => {
    assert.equal(
      choosePrintInvoiceStrategy({ ...desktop, isAndroidBrowser: true, canShareFiles: false }),
      "open-pdf",
    );
    assert.equal(
      choosePrintInvoiceStrategy({ ...desktop, isAndroidBrowser: true }),
      "share-file",
    );
  });
});

describe("invoice pdf helpers", () => {
  it("builds the existing PDF url and the Android attachment url", () => {
    assert.equal(invoicePdfPath("inv 1", false), "/api/invoices/inv%201/pdf");
    assert.equal(invoicePdfPath("inv-1", true), "/api/invoices/inv-1/pdf?download=1");
  });

  it("names the shared file after the invoice number", () => {
    assert.equal(invoicePdfFilename("3016"), "Invoice-3016.pdf");
    assert.equal(invoicePdfFilename("a/b:c"), "Invoice-a-b-c.pdf");
    assert.equal(invoicePdfFilename(null), "Invoice-invoice.pdf");
    assert.equal(invoicePdfFilename("   "), "Invoice-invoice.pdf");
  });

  it("reads an invoice id off a job invoice row", () => {
    assert.equal(invoicePrintTarget(null), null);
    assert.equal(invoicePrintTarget({}), null);
    assert.deepEqual(invoicePrintTarget({ id: "abc", invoiceNumber: "3016" }), {
      id: "abc",
      invoiceNumber: "3016",
    });
    assert.deepEqual(invoicePrintTarget({ id: "abc", invoiceNumber: 12 }), {
      id: "abc",
      invoiceNumber: null,
    });
  });

  it("falls back to the Android download only inside the Android shell", () => {
    assert.equal(
      printFallbackWhenShareBlocked({ ...desktop, nativePlatform: "android" }),
      "android-attachment",
    );
    assert.equal(printFallbackWhenShareBlocked({ ...desktop, isIOS: true }), "open-pdf");
  });
});
