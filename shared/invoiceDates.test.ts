/**
 * Invoice dates must follow the Pacific/Auckland calendar day.
 * 5:39am NZDT on 8 Dec 2026 is 2026-12-07T16:39:00.000Z — UTC formatting
 * prints 7 Dec.
 *
 * Run: node --experimental-strip-types --test shared/invoiceDates.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  businessTimeZone,
  formatCalendarDateInTimeZone,
  formatIsoCalendarDateInTimeZone,
  invoicePreviewDates,
  nzInvoiceCalendarDates,
  resolveInvoiceTemplateDates,
} from "./dateUtils.ts";

const issuedEarlyNz = "2026-12-07T16:39:00.000Z";

describe("invoice calendar dates", () => {
  it("prints an early-morning NZ issue instant as 8 Dec, not the UTC day", () => {
    assert.equal(
      formatCalendarDateInTimeZone(issuedEarlyNz, "Pacific/Auckland"),
      "08/12/2026",
    );
    assert.equal(
      formatCalendarDateInTimeZone(issuedEarlyNz, "UTC"),
      "07/12/2026",
    );
    assert.equal(
      formatIsoCalendarDateInTimeZone(issuedEarlyNz, "Pacific/Auckland"),
      "2026-12-08",
    );
    assert.equal(
      formatCalendarDateInTimeZone(issuedEarlyNz, "Pacific/Auckland", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      "08 Dec 2026",
    );
  });

  it("keeps a date-only UTC midnight on the same Auckland calendar day", () => {
    assert.equal(
      formatIsoCalendarDateInTimeZone("2026-12-08", "Pacific/Auckland"),
      "2026-12-08",
    );
    assert.equal(
      formatCalendarDateInTimeZone("2026-12-08T00:00:00.000Z", "Pacific/Auckland"),
      "08/12/2026",
    );
  });

  it("uses Pacific/Auckland when the business has no timezone", () => {
    assert.equal(businessTimeZone(null), "Pacific/Auckland");
    assert.equal(businessTimeZone({}), "Pacific/Auckland");
    assert.equal(businessTimeZone({ timezone: "  " }), "Pacific/Auckland");
    assert.equal(businessTimeZone({ timezone: "not-a-zone" }), "Pacific/Auckland");
    assert.equal(businessTimeZone({ timezone: "Pacific/Chatham" }), "Pacific/Chatham");
  });

  it("sends stored Xero dates as Auckland calendar days and falls back to now / now+7", () => {
    const now = new Date(issuedEarlyNz);
    assert.deepEqual(
      nzInvoiceCalendarDates(
        {
          issueDate: issuedEarlyNz,
          dueDate: "2026-12-14T16:39:00.000Z",
        },
        now,
      ),
      { date: "2026-12-08", dueDate: "2026-12-15" },
    );
    assert.deepEqual(nzInvoiceCalendarDates(null, now), {
      date: "2026-12-08",
      dueDate: "2026-12-15",
    });
  });

  it("previews the stored issue date, then the Due date field, then the stored due date", () => {
    const now = new Date("2026-12-08T01:00:00.000Z");
    const withField = invoicePreviewDates({
      storedIssueDate: issuedEarlyNz,
      storedDueDate: "2026-12-20T00:00:00.000Z",
      customDueDate: "2026-12-22",
      paymentDays: 7,
      now,
    });
    assert.equal(withField.issueDate, issuedEarlyNz);
    assert.equal(withField.dueDate, "2026-12-22");

    const stored = invoicePreviewDates({
      storedIssueDate: issuedEarlyNz,
      storedDueDate: "2026-12-20T00:00:00.000Z",
      customDueDate: "",
      paymentDays: 7,
      now,
    });
    assert.equal(stored.dueDate, "2026-12-20T00:00:00.000Z");

    const computed = invoicePreviewDates({
      storedIssueDate: issuedEarlyNz,
      storedDueDate: null,
      customDueDate: "",
      paymentDays: 14,
      now,
    });
    assert.equal(
      computed.dueDate,
      new Date(new Date(issuedEarlyNz).getTime() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    );

    const fresh = invoicePreviewDates({
      storedIssueDate: null,
      storedDueDate: null,
      customDueDate: "",
      paymentDays: 7,
      now,
    });
    assert.equal(fresh.issueDate, now.toISOString());
  });

  it("keeps InvoiceTemplate fallbacks: missing issue is now, missing due is seven local days later", () => {
    const now = new Date(issuedEarlyNz);
    const missing = resolveInvoiceTemplateDates({}, now);
    assert.equal(missing.issueDate.getTime(), now.getTime());
    const expectedDue = new Date(now.getTime());
    expectedDue.setDate(expectedDue.getDate() + 7);
    assert.equal(missing.dueDate.getTime(), expectedDue.getTime());

    const present = resolveInvoiceTemplateDates(
      { issueDate: issuedEarlyNz, dueDate: "2026-12-20" },
      now,
    );
    assert.equal(present.issueDate.toISOString(), issuedEarlyNz);
    assert.equal(present.dueDate.toISOString(), "2026-12-20T00:00:00.000Z");
  });
});
