/**
 * Run: node --experimental-strip-types --test client/src/lib/completeAndInvoiceFlow.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  confirmButtonLabel,
  flowResultCopy,
  planXeroSend,
  runCompleteAndInvoice,
  xeroFailureMessage,
  xeroPlanReviewLine,
  type JsonResponse,
} from "./completeAndInvoiceFlow.ts";

type Call = { method: string; url: string; body?: unknown };

function jsonResponse(payload: unknown): JsonResponse {
  return { json: async () => payload };
}

function recorder(handler: (call: Call) => JsonResponse | Promise<JsonResponse>) {
  const calls: Call[] = [];
  const request = async (method: string, url: string, body?: unknown) => {
    const call = { method, url, body };
    calls.push(call);
    return handler(call);
  };
  return { calls, request };
}

const createBody = {
  invoiceType: "full" as const,
  customData: { address: "12 Stanley Road" },
};

describe("planXeroSend", () => {
  it("sends when the plan allows it, Xero is connected, and the job is not already there", () => {
    assert.deepEqual(
      planXeroSend({ canSendToXero: true, connected: true, xeroStatus: null, xeroInvoiceId: null }),
      { attempt: true },
    );
  });

  it("tries the send when the connection check didn't come back", () => {
    assert.deepEqual(
      planXeroSend({ canSendToXero: true, connected: undefined, xeroStatus: "pending" }),
      { attempt: true },
    );
  });

  it("does not call Xero when it isn't connected", () => {
    assert.deepEqual(
      planXeroSend({ canSendToXero: true, connected: false, xeroStatus: null }),
      { attempt: false, reason: "not_connected" },
    );
  });

  it("does not call Xero when the invoice is already there", () => {
    assert.deepEqual(
      planXeroSend({ canSendToXero: true, connected: true, xeroStatus: "sent" }),
      { attempt: false, reason: "already_sent" },
    );
    assert.deepEqual(
      planXeroSend({ canSendToXero: true, connected: true, xeroStatus: "paid", xeroInvoiceId: "inv-1" }),
      { attempt: false, reason: "already_sent" },
    );
  });

  it("does not call Xero without the plan gate used by the 2-step ask", () => {
    assert.deepEqual(
      planXeroSend({ canSendToXero: false, connected: true, xeroStatus: null }),
      { attempt: false, reason: "no_access" },
    );
  });
});

describe("confirm button label", () => {
  it("keeps the 2-step labels", () => {
    assert.equal(
      confirmButtonLabel({
        working: false,
        progress: "",
        alsoSendToXero: false,
        alreadyIssued: false,
        jobStatus: "scheduled",
        willSendToXero: true,
      }),
      "Send invoice",
    );
    assert.equal(
      confirmButtonLabel({
        working: false,
        progress: "",
        alsoSendToXero: false,
        alreadyIssued: true,
        jobStatus: "completed",
        willSendToXero: false,
      }),
      "Continue",
    );
    assert.equal(
      confirmButtonLabel({
        working: false,
        progress: "",
        alsoSendToXero: false,
        alreadyIssued: true,
        jobStatus: "scheduled",
        willSendToXero: false,
      }),
      "Mark complete",
    );
  });

  it("names the Xero send on the 3-step button", () => {
    assert.equal(
      confirmButtonLabel({
        working: false,
        progress: "",
        alsoSendToXero: true,
        alreadyIssued: false,
        jobStatus: "scheduled",
        willSendToXero: true,
      }),
      "Send invoice & Xero",
    );
  });

  it("shows progress while the run is in flight", () => {
    assert.equal(
      confirmButtonLabel({
        working: true,
        progress: "Sending to Xero...",
        alsoSendToXero: true,
        alreadyIssued: false,
        willSendToXero: true,
      }),
      "Sending to Xero...",
    );
  });
});

describe("runCompleteAndInvoice", () => {
  it("completes, creates, and emails without calling Xero for the 2-step flow", async () => {
    const xeroCalls: number[] = [];
    const { calls, request } = recorder((call) => {
      if (call.url.endsWith("/convert-to-invoice")) {
        return jsonResponse({ success: true, data: { id: "inv-1", invoiceNumber: "4100" } });
      }
      return jsonResponse({ success: true });
    });

    const result = await runCompleteAndInvoice({
      jobId: "job-1",
      markComplete: true,
      createInvoice: createBody,
      email: { existingInvoice: null, to: "a@b.co.nz", businessName: "Treemarkables" },
      xero: { action: "omit" },
      request,
      onProgress: () => {},
    });

    assert.deepEqual(
      calls.map((call) => [call.method, call.url]),
      [
        ["PUT", "/api/jobs/job-1"],
        ["POST", "/api/jobs/job-1/convert-to-invoice"],
        ["POST", "/api/invoices/inv-1/send-email"],
      ],
    );
    assert.equal((calls[2].body as { subject: string }).subject, "Invoice 4100 from Treemarkables");
    assert.equal(result.emailedTo, "a@b.co.nz");
    assert.equal(result.xero, null);
    assert.equal(xeroCalls.length, 0);
  });

  it("sends to Xero after the invoice email and reports success", async () => {
    const order: string[] = [];
    const { request } = recorder((call) => {
      order.push(call.url);
      if (call.url.endsWith("/convert-to-invoice")) {
        return jsonResponse({ success: true, data: { id: "inv-1", invoiceNumber: "4100" } });
      }
      return jsonResponse({ success: true });
    });

    const result = await runCompleteAndInvoice({
      jobId: "job-1",
      markComplete: true,
      createInvoice: createBody,
      email: { existingInvoice: null, to: "a@b.co.nz", cc: "accounts@b.co.nz", businessName: "" },
      xero: {
        action: "send",
        send: async () => {
          order.push("xero");
        },
      },
      request,
    });

    assert.deepEqual(order, [
      "/api/jobs/job-1",
      "/api/jobs/job-1/convert-to-invoice",
      "/api/invoices/inv-1/send-email",
      "xero",
    ]);
    assert.equal(result.xero?.status, "sent");
  });

  it("keeps the completed job and emailed invoice when Xero fails", async () => {
    const { calls, request } = recorder((call) => {
      if (call.url.endsWith("/convert-to-invoice")) {
        return jsonResponse({ success: true, data: { id: "inv-9", invoiceNumber: "4102" } });
      }
      return jsonResponse({ success: true });
    });

    const result = await runCompleteAndInvoice({
      jobId: "job-9",
      markComplete: true,
      createInvoice: createBody,
      email: { existingInvoice: null, to: "a@b.co.nz", businessName: "Inflow" },
      xero: {
        action: "send",
        send: async () => {
          throw {
            message: "Not connected to Xero. Please connect first.",
            body: { message: "Not connected to Xero. Please connect first." },
          };
        },
      },
      request,
    });

    assert.deepEqual(
      calls.map((call) => call.method + " " + call.url),
      [
        "PUT /api/jobs/job-9",
        "POST /api/jobs/job-9/convert-to-invoice",
        "POST /api/invoices/inv-9/send-email",
      ],
    );
    assert.equal(result.emailedTo, "a@b.co.nz");
    assert.equal(result.xero?.status, "failed");
    assert.match(result.xero?.message ?? "", /Not connected to Xero/);
    const copy = flowResultCopy({
      emailedTo: result.emailedTo,
      invoiceNumber: "4102",
      xero: result.xero,
    });
    assert.equal(copy.title, "Invoice sent, Xero didn't");
    assert.match(copy.lines.join(" "), /emailed to a@b.co.nz/);
    assert.match(copy.lines.join(" "), /marked complete/);
    assert.match(copy.lines.join(" "), /left as they are/);
  });

  it("does not call Xero when the plan says it isn't connected", async () => {
    let xeroCalled = false;
    const { request } = recorder(() => jsonResponse({ success: true }));
    const result = await runCompleteAndInvoice({
      jobId: "job-1",
      markComplete: false,
      createInvoice: null,
      email: {
        existingInvoice: { id: "inv-1", invoiceNumber: "4100" },
        to: "a@b.co.nz",
        businessName: "",
      },
      xero: { action: "skip", reason: "not_connected" },
      request,
    });
    assert.equal(xeroCalled, false);
    assert.equal(result.xero?.status, "skipped");
    assert.match(result.xero?.message ?? "", /isn't connected/);
    assert.match(xeroPlanReviewLine({ attempt: false, reason: "not_connected" }), /Nothing will be sent to Xero/);
  });

  it("does not email again when the invoice was already sent, then still syncs Xero", async () => {
    const { calls, request } = recorder(() => jsonResponse({ success: true }));
    const result = await runCompleteAndInvoice({
      jobId: "job-1",
      markComplete: true,
      createInvoice: null,
      email: null,
      xero: { action: "send", send: async () => {} },
      request,
    });
    assert.deepEqual(
      calls.map((call) => call.url),
      ["/api/jobs/job-1"],
    );
    assert.equal(result.emailedTo, null);
    assert.equal(result.xero?.status, "sent");
  });

  it("stops before email and Xero when the invoice cannot be created", async () => {
    let xeroCalled = false;
    const { calls, request } = recorder((call) => {
      if (call.url.endsWith("/convert-to-invoice")) {
        return jsonResponse({ success: false, message: "No line items" });
      }
      return jsonResponse({ success: true });
    });

    await assert.rejects(
      () =>
        runCompleteAndInvoice({
          jobId: "job-1",
          markComplete: true,
          createInvoice: createBody,
          email: { existingInvoice: null, to: "a@b.co.nz", businessName: "" },
          xero: {
            action: "send",
            send: async () => {
              xeroCalled = true;
            },
          },
          request,
        }),
      /No line items/,
    );
    assert.equal(xeroCalled, false);
    assert.equal(calls.some((call) => call.url.includes("send-email")), false);
  });

  it("reuses an existing draft instead of creating another invoice", async () => {
    const { calls, request } = recorder(() => jsonResponse({ success: true }));
    await runCompleteAndInvoice({
      jobId: "job-1",
      markComplete: false,
      createInvoice: null,
      email: {
        existingInvoice: { id: "draft-1", invoiceNumber: "4100" },
        to: "a@b.co.nz",
        businessName: "Inflow",
      },
      xero: { action: "omit" },
      request,
    });
    assert.deepEqual(
      calls.map((call) => call.url),
      ["/api/invoices/draft-1/send-email"],
    );
  });
});

describe("xeroFailureMessage", () => {
  it("prefers the duplicate-number suggestion and the already-sent copy", () => {
    assert.match(
      xeroFailureMessage({
        body: {
          errorCode: "DUPLICATE_INVOICE_NUMBER",
          message: "Xero rejected the invoice",
          details: { suggestion: "Renumber it in Xero, then send again." },
        },
      }),
      /Renumber it in Xero/,
    );
    assert.match(
      xeroFailureMessage({
        body: { errorCode: "ALREADY_SENT", message: "Already in Xero." },
      }),
      /Already in Xero/,
    );
    assert.match(
      xeroFailureMessage({ body: { missingField: "address", message: "Needs an address." } }),
      /Needs an address/,
    );
  });
});

describe("flowResultCopy", () => {
  it("says the invoice was already with the customer when nothing new was emailed", () => {
    const copy = flowResultCopy({
      emailedTo: null,
      invoiceNumber: "4100",
      xero: { status: "skipped", message: "This invoice is already in Xero, so it was not sent again." },
    });
    assert.match(copy.lines.join(" "), /already been sent to the customer/);
    assert.match(copy.lines.join(" "), /already in Xero/);
  });
});
