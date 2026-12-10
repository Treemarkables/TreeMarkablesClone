/**
 * Run: npx tsx --test shared/councilTurnaround.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  average,
  buildCouncilTurnaround,
  councilTurnaroundCsv,
  invoiceTiming,
  isEmailFiledJob,
  jobReceivedAt,
  median,
  parseReportDate,
  type CouncilTurnaroundSourceJob,
} from "./councilTurnaround.ts";

const BUSINESS = "biz-jules";
const OTHER = "biz-other";
const HOUR = 60 * 60 * 1000;

function at(ms: number): string {
  return new Date(ms).toISOString();
}

const T0 = Date.parse("2026-11-01T20:00:00.000Z"); // 2 Nov 2026 09:00 NZDT

function job(overrides: Partial<CouncilTurnaroundSourceJob> & Pick<CouncilTurnaroundSourceJob, "id" | "jobNumber">): CouncilTurnaroundSourceJob {
  return {
    businessId: BUSINESS,
    status: "completed",
    customerName: "Gisborne District Council",
    address: "PO Box 1, Exampleville",
    importSource: "email",
    description: "Gladstone Road outside 12\n\nRemove the hanging limb",
    receivedAt: at(T0),
    createdAt: at(T0 + HOUR),
    completedDate: at(T0 + 48 * HOUR),
    invoices: [{
      status: "sent",
      createdAt: at(T0 + 10 * 24 * HOUR),
      sentDate: at(T0 + 96 * HOUR),
      paidAt: at(T0 + 120 * HOUR),
    }],
    ...overrides,
  };
}

describe("duration helpers", () => {
  it("averages and takes the median, including an even count", () => {
    assert.equal(average([]), null);
    assert.equal(median([]), null);
    assert.equal(average([12, 36]), 24);
    assert.equal(median([36, 12]), 24);
    assert.equal(median([10, 20, 40]), 20);
  });

  it("rejects a date that is not a real calendar day", () => {
    assert.equal(parseReportDate(undefined), null);
    assert.equal(parseReportDate(""), null);
    assert.equal(parseReportDate("2026-11-02"), "2026-11-02");
    assert.equal(parseReportDate("2026-02-31"), "invalid");
    assert.equal(parseReportDate("02-11-2026"), "invalid");
    assert.equal(parseReportDate(["2026-11-02"]), "invalid");
  });
});

describe("council turnaround", () => {
  it("uses sent time for invoiced, email site, and received over created", () => {
    const report = buildCouncilTurnaround({
      businessId: BUSINESS,
      from: null,
      to: null,
      jobs: [job({ id: "a", jobNumber: "9001" })],
    });
    assert.equal(report.count, 1);
    assert.equal(report.open, 0);
    assert.equal(report.jobs[0].site, "Gladstone Road outside 12");
    assert.equal(report.jobs[0].receivedAt, at(T0));
    assert.equal(report.jobs[0].invoicedAt, at(T0 + 96 * HOUR));
    assert.equal(report.jobs[0].paidAt, at(T0 + 120 * HOUR));
    assert.equal(report.jobs[0].receivedToCompletedDays, 2);
    assert.equal(report.jobs[0].receivedToCompletedHours, 48);
    assert.equal(report.jobs[0].completedToInvoicedDays, 2);
    assert.equal(report.jobs[0].receivedToInvoicedDays, 4);
    assert.equal(report.receivedToCompleted.averageDays, 2);
    assert.equal(report.receivedToCompleted.medianHours, 48);
    assert.equal(report.receivedToCompleted.count, 1);
  });

  it("falls back to created_at and to invoice created_at, and averages two jobs", () => {
    const report = buildCouncilTurnaround({
      businessId: BUSINESS,
      from: "2026-11-01",
      to: "2026-11-30",
      jobs: [
        job({
          id: "a",
          jobNumber: "9001",
          receivedAt: null,
          createdAt: at(T0),
          completedDate: at(T0 + 36 * HOUR),
          invoices: [{ status: "pending", createdAt: at(T0 + 72 * HOUR), sentDate: null, paidAt: null }],
        }),
        job({
          id: "b",
          jobNumber: "9002",
          description: null,
          importSource: "manual",
          address: "14 Example Lane",
          receivedAt: at(T0 + 24 * HOUR),
          completedDate: at(T0 + 36 * HOUR),
          invoices: [],
        }),
      ],
    });
    assert.equal(report.jobs.length, 2);
    assert.equal(report.jobs[0].jobNumber, "9002");
    assert.equal(report.jobs[0].site, "14 Example Lane");
    assert.equal(report.jobs[1].receivedAt, at(T0));
    assert.equal(report.jobs[1].invoicedAt, at(T0 + 72 * HOUR));
    assert.equal(report.jobs[1].paidAt, null);
    assert.equal(report.jobs[1].receivedToCompletedHours, 36);
    assert.equal(report.jobs[0].receivedToCompletedHours, 12);
    assert.equal(report.receivedToCompleted.count, 2);
    assert.equal(report.receivedToCompleted.averageHours, 24);
    assert.equal(report.receivedToCompleted.medianHours, 24);
    assert.equal(report.receivedToCompleted.averageDays, 1);
    assert.equal(report.completedToInvoiced.count, 1);
    assert.equal(report.completedToInvoiced.averageHours, 36);
    assert.equal(report.receivedToInvoiced.count, 1);
    assert.equal(report.receivedToInvoiced.averageDays, 3);
  });

  it("counts open work, skips cancelled invoices, other tenants, and other customers", () => {
    const report = buildCouncilTurnaround({
      businessId: BUSINESS,
      from: null,
      to: null,
      jobs: [
        job({
          id: "open",
          jobNumber: "9003",
          status: "work_order",
          completedDate: null,
          invoices: [{ status: "cancelled", createdAt: at(T0), sentDate: at(T0), paidAt: at(T0) }],
        }),
        job({ id: "other-biz", jobNumber: "1", businessId: OTHER }),
        job({
          id: "kiwa",
          jobNumber: "2",
          customerName: "Kiwa Pools",
          emails: ["pools@gdc.govt.nz"],
        }),
        job({ id: "jules", jobNumber: "3", customerName: "Jules Hal", emails: ["jules@example.test"] }),
        job({ id: "lost", jobNumber: "9004", status: "unsuccessful", completedDate: null, invoices: [] }),
      ],
    });
    assert.deepEqual(report.jobs.map((row) => row.jobNumber), ["9003", "9004"]);
    assert.equal(report.count, 2);
    assert.equal(report.open, 1);
    assert.equal(report.jobs.find((row) => row.jobNumber === "9003")?.invoicedAt, null);
    assert.equal(report.jobs.find((row) => row.jobNumber === "9003")?.paidAt, null);
    assert.equal(report.receivedToCompleted.count, 0);
    assert.equal(report.receivedToCompleted.averageDays, null);
    assert.equal(report.jobs.find((row) => row.jobNumber === "9004")?.open, false);
  });

  it("filters on the Pacific/Auckland received day, not the UTC day", () => {
    // 2026-01-31 11:30 UTC is 2026-02-01 00:30 in New Zealand (NZDT, UTC+13).
    const boundary = "2026-01-31T11:30:00.000Z";
    const source = job({
      id: "edge",
      jobNumber: "9010",
      receivedAt: boundary,
      createdAt: boundary,
      completedDate: null,
      invoices: [],
      status: "work_order",
    });
    const february = buildCouncilTurnaround({
      businessId: BUSINESS,
      from: "2026-02-01",
      to: "2026-02-01",
      jobs: [source],
    });
    const january = buildCouncilTurnaround({
      businessId: BUSINESS,
      from: "2026-01-01",
      to: "2026-01-31",
      jobs: [source],
    });
    assert.equal(february.count, 1);
    assert.equal(january.count, 0);
  });

  it("picks the earliest invoice and the earliest payment", () => {
    const timing = invoiceTiming([
      { status: "cancelled", createdAt: at(T0), sentDate: at(T0), paidAt: at(T0) },
      { status: "pending", createdAt: at(T0 + 10 * 24 * HOUR), sentDate: null, paidAt: null },
      { status: "paid", createdAt: at(T0 + 8 * 24 * HOUR), sentDate: at(T0 + 4 * 24 * HOUR), paidAt: at(T0 + 9 * 24 * HOUR) },
    ]);
    assert.equal(timing.invoicedAt, T0 + 4 * 24 * HOUR);
    assert.equal(timing.paidAt, T0 + 9 * 24 * HOUR);
  });

  it("quotes a site that contains a comma in the CSV", () => {
    const report = buildCouncilTurnaround({
      businessId: BUSINESS,
      from: null,
      to: null,
      jobs: [job({
        id: "csv",
        jobNumber: "9011",
        description: 'Gladstone Road, "outside" 12\n\nClear the limb',
      })],
    });
    const csv = councilTurnaroundCsv(report);
    assert.match(csv, /Job number,Site,/);
    assert.match(csv, /"Gladstone Road, ""outside"" 12"/);
    assert.match(csv, /Still open,0/);
    assert.match(csv, /Received to completed average,2\.0 days \(48\.0 hours\)/);
  });
});

describe("email received clock", () => {
  it("treats an email import or gmail external id as an email job", () => {
    assert.equal(isEmailFiledJob({ importSource: "email" }), true);
    assert.equal(isEmailFiledJob({ importSource: "manual", externalId: "gmail:abc" }), true);
    assert.equal(isEmailFiledJob({ importSource: "manual", externalId: "sm8-1" }), false);
    assert.equal(isEmailFiledJob(null), false);
  });

  it("uses received_at, then created_at", () => {
    assert.equal(jobReceivedAt({ receivedAt: at(T0), createdAt: at(T0 + HOUR) }), T0);
    assert.equal(jobReceivedAt({ receivedAt: null, createdAt: at(T0 + HOUR) }), T0 + HOUR);
    assert.equal(jobReceivedAt({ receivedAt: "nope", createdAt: null }), null);
  });
});
