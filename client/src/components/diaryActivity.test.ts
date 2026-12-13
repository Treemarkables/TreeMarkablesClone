/**
 * Diary entry kinds, plain-English titles, and system-row collapsing.
 *
 * Run: node --experimental-strip-types --test client/src/components/diaryActivity.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { DiaryEntry } from "./diaryTimeline.ts";
import {
  classifyDiaryEntry,
  collapseDiaryActivity,
  deriveJobWhereAt,
  diaryFilterCounts,
  filterDiaryFeed,
  isInvoiceDocument,
  nextDiaryFilter,
  photoStageFor,
  presentDiaryEntry,
  type DiaryFilter,
} from "./diaryActivity.ts";

const NOW = new Date("2026-12-11T03:40:00.000Z"); // Fri 11 Dec 2026, 4:40 PM Auckland

function entry(partial: Partial<DiaryEntry> & Pick<DiaryEntry, "id" | "title">): DiaryEntry {
  return {
    type: "note",
    content: "",
    author: "System",
    timestamp: "2026-12-11T03:00:00.000Z",
    ...partial,
  };
}

describe("invoice rows are money, not inbound email", () => {
  const created = entry({
    id: "inv-1",
    type: "email",
    title: "Invoice Created",
    content: "Invoice 4394 created for $2500.00 + GST — $2875.00 total",
    author: "Jules Hal",
    metadata: {
      invoiceId: "inv-id",
      invoiceNumber: "4394",
      action: "invoice_created",
      documentType: "invoice",
      documentNumber: "4394",
    },
  });

  it("classifies the stored email type as money", () => {
    assert.equal(isInvoiceDocument(created), true);
    assert.equal(classifyDiaryEntry(created), "money");
    const view = presentDiaryEntry(created, [], "Helen", NOW);
    assert.equal(view.kind, "money");
    assert.equal(view.title, "Draft invoice #4394 created");
    assert.equal(view.icon, "receipt");
    assert.equal(view.highlight, false);
    assert.equal(view.tag, null);
  });

  it("keeps a customer reply that mentions an invoice as a message", () => {
    const reply = entry({
      id: "mail-1",
      type: "email",
      title: "Email reply: Re: Invoice created yesterday",
      content: "Thanks, I saw the invoice created note.",
      author: "Helen",
      metadata: { direction: "incoming", subject: "Re: Invoice created yesterday", emailAddress: "helen@example.com" },
    });
    assert.equal(classifyDiaryEntry(reply), "message");
    const view = presentDiaryEntry(reply, [], "Helen", NOW);
    assert.equal(view.title, "Email from Helen · Re: Invoice created yesterday");
    assert.equal(view.tag, "Needs reply");
  });
});

describe("plain-English titles", () => {
  it("names a note, a text, an email, a quote, finished work, and an on-the-way text", () => {
    const note = presentDiaryEntry(
      entry({ id: "n", type: "note", title: "Job Note", content: "Gate code is 1234", author: "Jules Hal" }),
      [],
      "Helen",
      NOW,
    );
    assert.equal(note.title, "Note");
    assert.equal(note.kind, "note");
    assert.equal(note.preview, "Gate code is 1234");

    const text = presentDiaryEntry(
      entry({
        id: "s",
        type: "sms",
        title: "📱 Customer SMS Reply",
        content: "Can you come Friday?",
        author: "Helen",
        metadata: { direction: "incoming", phoneNumber: "+6421000000" },
      }),
      [],
      "Helen",
      NOW,
    );
    assert.equal(text.title, "Helen texted");
    assert.equal(text.tag, "Needs reply");

    const answered = presentDiaryEntry(
      entry({
        id: "s",
        type: "sms",
        title: "📱 Customer SMS Reply",
        content: "Can you come Friday?",
        author: "Helen",
        timestamp: "2026-12-11T00:00:00.000Z",
        metadata: { direction: "incoming", phoneNumber: "+6421000000" },
      }),
      [
        entry({
          id: "s2",
          type: "sms",
          title: "📱 SMS Sent",
          content: "Yes, Friday works.",
          author: "Jules Hal",
          timestamp: "2026-12-10T23:20:00.000Z",
          metadata: { phoneNumber: "+6421000000" },
        }),
      ],
      "Helen",
      NOW,
    );
    // The outbound row is earlier, so the inbound still needs a reply.
    assert.equal(answered.tag, "Needs reply");

    const replied = presentDiaryEntry(
      entry({
        id: "s",
        type: "sms",
        title: "📱 Customer SMS Reply",
        content: "Can you come Friday?",
        author: "Helen",
        timestamp: "2026-12-10T23:00:00.000Z",
        metadata: { direction: "incoming", phoneNumber: "+6421000000" },
      }),
      [
        entry({
          id: "s2",
          type: "sms",
          title: "📱 SMS Sent",
          content: "Yes, Friday works.",
          author: "Jules Hal",
          timestamp: "2026-12-10T23:20:00.000Z",
          metadata: { phoneNumber: "+6421000000" },
        }),
      ],
      "Helen",
      NOW,
    );
    assert.equal(replied.tag, "Replied 12:20 PM");

    const mail = presentDiaryEntry(
      entry({
        id: "e",
        type: "email",
        title: "Email reply: Re: Booking confirmation",
        content: "Friday is fine.",
        author: "Helen",
        metadata: { direction: "incoming", subject: "Re: Booking confirmation" },
      }),
      [],
      "Helen",
      NOW,
    );
    assert.equal(mail.title, "Email from Helen · Re: Booking confirmation");
    assert.equal(mail.kind, "message");

    const quote = presentDiaryEntry(
      entry({
        id: "q",
        type: "job_event",
        title: "Quote Accepted: Q-1182",
        content: "Helen accepted quote Q-1182.",
        author: "Helen",
        metadata: { quoteNumber: "Q-1182", totalAmount: "2500", eventType: "quote_accepted" },
      }),
      [],
      "Helen",
      NOW,
    );
    assert.equal(quote.kind, "money");
    assert.equal(quote.highlight, true);
    assert.equal(quote.title, "Quote Q-1182 accepted by Helen · $2,500 + GST");

    const work = presentDiaryEntry(
      entry({
        id: "w",
        type: "note",
        title: "Staff Time Recorded",
        content: "Jake: 6.2 hours\nTom: 6.2 hours",
        author: "System",
      }),
      [],
      "Helen",
      NOW,
    );
    assert.equal(work.title, "Work finished · Jake and Tom, 6 h 12 m each");
    assert.equal(work.compact, false);

    const eta = presentDiaryEntry(
      entry({
        id: "o",
        type: "sms",
        title: "On my way text sent — ETA ~20 min",
        content: "On the way.",
        author: "Jake",
        timestamp: "2026-12-11T03:00:00.000Z",
        metadata: { etaMinutes: 40 },
      }),
      [],
      "Helen",
      NOW,
    );
    // 4:00 PM NZ + 40 min = 4:40 PM
    assert.equal(eta.title, "On-the-way text sent · ETA 4:40 PM");
    assert.equal(eta.kind, "message");
  });
});

describe("system updates collapse, photos group", () => {
  it("folds consecutive chatter inside 15 minutes into one line", () => {
    const rows = [
      entry({
        id: "c",
        type: "job_event",
        title: "Crew checked in",
        timestamp: "2026-12-11T03:30:00.000Z",
      }),
      entry({
        id: "b",
        type: "job_event",
        title: "Status updated",
        content: "In Progress",
        timestamp: "2026-12-11T03:24:00.000Z",
      }),
      entry({
        id: "a",
        type: "job_event",
        title: "Timer started",
        timestamp: "2026-12-11T03:20:00.000Z",
      }),
      entry({
        id: "old",
        type: "job_event",
        title: "Timer started",
        timestamp: "2026-12-11T01:00:00.000Z",
      }),
    ];
    const feed = collapseDiaryActivity(rows);
    assert.equal(feed.length, 2);
    assert.equal(feed[0].type, "system_roll");
    assert.equal(feed[0].summary, "3 system updates · crew checked in, In Progress, timer started");
    assert.equal(feed[1].type, "single");
    assert.equal(feed[1].id, "old");
  });

  it("does not fold a work-finished row into the chatter", () => {
    const rows = [
      entry({ id: "t", type: "job_event", title: "Timer started", timestamp: "2026-12-11T03:30:00.000Z" }),
      entry({
        id: "w",
        type: "note",
        title: "Timer stopped",
        content: "Jake: 2 hours",
        timestamp: "2026-12-11T03:25:00.000Z",
      }),
      entry({ id: "t2", type: "job_event", title: "Timer started", timestamp: "2026-12-11T03:20:00.000Z" }),
    ];
    const feed = collapseDiaryActivity(rows);
    assert.deepEqual(
      feed.map((item) => item.type),
      ["single", "single", "single"],
    );
    assert.equal(presentDiaryEntry(rows[1]).title, "Work finished · Jake, 2 h");
  });

  it("groups nearby photo uploads and labels before and after", () => {
    const rows = [
      entry({
        id: "p2",
        type: "photo",
        title: "Photo Added",
        timestamp: "2026-12-11T02:10:00.000Z",
        author: "Jake",
        photos: ["/objects/photos/after-1.jpg"],
        photoUrl: "/objects/photos/after-1.jpg",
      }),
      entry({
        id: "p1",
        type: "photo",
        title: "Photo Added",
        timestamp: "2026-12-11T02:05:00.000Z",
        author: "Jake",
        photos: ["/objects/photos/before-1.jpg", "/objects/photos/before-2.jpg"],
      }),
    ];
    const feed = collapseDiaryActivity(rows);
    assert.equal(feed.length, 1);
    assert.equal(feed[0].type, "photo_roll");
    assert.equal(feed[0].summary, "3 photos");
    assert.equal(feed[0].thumbs?.length, 3);
    assert.equal(
      photoStageFor("/objects/photos/before-1.jpg", rows[1], {
        beforePhotos: ["/objects/photos/before-1.jpg"],
        afterPhotos: ["/objects/photos/after-1.jpg"],
      }),
      "before",
    );
    assert.equal(
      photoStageFor("/objects/photos/after-1.jpg", rows[0], {
        beforePhotos: ["/objects/photos/before-1.jpg"],
        afterPhotos: ["/objects/photos/after-1.jpg"],
      }),
      "after",
    );
  });
});

describe("where this job is at", () => {
  it("shows a finished job whose invoice is still a draft", () => {
    const where = deriveJobWhereAt({
      now: NOW,
      customerName: "Helen Parker",
      job: {
        status: "completed",
        createdAt: "2026-11-30T01:00:00.000Z",
        receivedAt: "2026-11-30T01:00:00.000Z",
        quotePresentedDate: "2026-12-01T00:00:00.000Z",
        proposalSent: true,
        workOrderAt: "2026-12-05T01:00:00.000Z",
        scheduledDate: "2026-12-10T21:00:00.000Z",
        completedDate: "2026-12-10T02:00:00.000Z",
        paidAmount: "0",
        balanceDue: "2875",
        totalIncludingGst: "2875",
      },
      proposals: [
        {
          status: "accepted",
          proposalNumber: "Q-1182",
          sentDate: "2026-12-01T00:00:00.000Z",
          responseDate: "2026-12-05T01:00:00.000Z",
          totalAmount: "2500",
        },
      ],
      invoices: [
        {
          invoiceNumber: "4394",
          status: "draft",
          amount: "0",
          items: [],
          createdAt: "2026-12-11T03:40:00.000Z",
          sentDate: null,
        },
      ],
    });
    assert.equal(where.summary, "11 days from enquiry · finished yesterday");
    assert.deepEqual(
      where.steps.map((step) => step.state),
      ["done", "done", "done", "done", "current", "future"],
    );
    assert.equal(where.steps[4].detail, "Draft, not sent");
    assert.equal(where.steps[4].dateLabel, "11 Dec, 4:40 PM");
    assert.equal(where.steps[5].detail, "$2,875 due");
    assert.equal(where.next.text, "Add line items to invoice #4394 and send it to Helen");
    assert.equal(where.next.button, "Open invoice");
    assert.equal(where.next.action, "invoice");
  });

  it("asks to send a quote when nothing has been sent", () => {
    const where = deriveJobWhereAt({
      now: NOW,
      customerName: "Helen",
      job: { status: "lead", createdAt: "2026-12-11T01:00:00.000Z" },
      proposals: [],
      invoices: [],
    });
    assert.equal(where.steps[0].state, "current");
    assert.equal(where.steps[0].detail, null);
    assert.equal(where.next.text, "Send quote");
    assert.equal(where.next.button, "New quote");
  });

  it("greys quote steps that never applied", () => {
    const where = deriveJobWhereAt({
      now: NOW,
      customerName: "Helen",
      job: {
        status: "completed",
        createdAt: "2026-12-01T00:00:00.000Z",
        completedDate: "2026-12-09T00:00:00.000Z",
        paidAmount: "100",
        balanceDue: "0",
        totalIncludingGst: "100",
      },
      proposals: [],
      invoices: [{ invoiceNumber: "10", status: "paid", amount: "100", sentDate: "2026-12-09T00:00:00.000Z", paidAt: "2026-12-10T00:00:00.000Z", items: [{ description: "Work", amount: 100 }] }],
    });
    assert.equal(where.steps[0].state, "skipped");
    assert.equal(where.steps[1].state, "skipped");
    assert.equal(where.steps[5].state, "done");
    assert.equal(where.next.action, "note");
  });
});

describe("diary filters are single-select", () => {
  const rows = [
    entry({ id: "note", type: "note", title: "Job Note", content: "Gate code is 1234", author: "Jules Hal", timestamp: "2026-12-11T03:00:00.000Z" }),
    entry({ id: "sms", type: "sms", title: "SMS received", content: "On my way", author: "Helen", timestamp: "2026-12-11T02:40:00.000Z" }),
    entry({
      id: "inv",
      type: "email",
      title: "Invoice Created",
      content: "Invoice 4394 created",
      author: "Jules Hal",
      timestamp: "2026-12-11T02:20:00.000Z",
      metadata: { action: "invoice_created", invoiceNumber: "4394" },
    }),
    entry({ id: "sys-a", type: "job_event", title: "Timer started", timestamp: "2026-12-11T02:00:00.000Z" }),
    entry({ id: "sys-b", type: "job_event", title: "Status changed to In Progress", timestamp: "2026-12-11T01:55:00.000Z" }),
    entry({
      id: "photo-a",
      type: "photo",
      title: "Photo Added",
      timestamp: "2026-12-11T01:20:00.000Z",
      author: "Jake",
      photos: ["/objects/photos/before-1.jpg"],
      photoUrl: "/objects/photos/before-1.jpg",
    }),
    entry({
      id: "photo-b",
      type: "photo",
      title: "Photo Added",
      timestamp: "2026-12-11T01:10:00.000Z",
      author: "Jake",
      photos: ["/objects/photos/after-1.jpg"],
      photoUrl: "/objects/photos/after-1.jpg",
    }),
  ];

  it("keeps one filter, and a second tap on it returns to All", () => {
    let current: DiaryFilter = "all";
    const clicks: DiaryFilter[] = ["notes", "messages", "notes", "notes", "all", "photos", "photos", "system"];
    const seen = clicks.map((clicked) => {
      current = nextDiaryFilter(current, clicked);
      return current;
    });
    assert.deepEqual(seen, ["notes", "messages", "notes", "all", "all", "photos", "all", "system"]);
    for (const value of seen) {
      assert.equal(typeof value, "string");
      assert.equal(Array.isArray(value), false);
    }
  });

  it("shows one kind at a time and still collapses system and photo rows", () => {
    const feed = collapseDiaryActivity(rows);
    const counts = diaryFilterCounts(rows);
    assert.equal(counts.all, rows.length);
    assert.ok(counts.notes >= 1);
    assert.ok(counts.messages >= 1);
    assert.ok(counts.money >= 1);
    assert.ok(counts.photos >= 1);
    assert.ok(counts.system >= 1);

    const notes = filterDiaryFeed(feed, "notes");
    const photos = filterDiaryFeed(feed, "photos");
    const system = filterDiaryFeed(feed, "system");
    const everything = filterDiaryFeed(feed, "all");

    assert.deepEqual(notes.map((item) => item.id), ["note"]);
    assert.equal(photos.length, 1);
    assert.equal(photos[0].type, "photo_roll");
    assert.equal(photos[0].thumbs?.length, 2);
    assert.equal(system.length, 1);
    assert.equal(system[0].type, "system_roll");
    assert.match(system[0].summary || "", /2 system updates/);
    assert.equal(everything.length, feed.length);
    // Switching filters replaces the previous set. It does not add to it.
    const noteIds = new Set(notes.flatMap((item) => item.entries.map((row) => row.id)));
    for (const item of photos) {
      for (const row of item.entries) assert.equal(noteIds.has(row.id), false);
    }
    assert.deepEqual(diaryFilterCounts(rows), counts);
  });
});
