/**
 * Run: npx tsx --test shared/unansweredAlerts.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fromZonedTime } from "date-fns-tz";
import {
  DEFAULT_BUSINESS_HOURS,
  alreadyAlerted,
  businessMinutesBetween,
  detectUnansweredConversation,
  detectUnansweredLead,
  isAutomatedAcknowledgement,
  isWithinBusinessHours,
  itemsNeedingAlert,
  planUnansweredScan,
  type UnansweredConversation,
  type UnansweredLead,
  type UnansweredMessage,
} from "./unansweredAlerts.ts";

const BIZ = "biz-a";
const OTHER = "biz-b";

function nz(date: string, time: string): Date {
  return fromZonedTime(`${date}T${time}:00`, "Pacific/Auckland");
}

function conv(overrides: Partial<UnansweredConversation> = {}): UnansweredConversation {
  return {
    id: "conv-1",
    businessId: BIZ,
    title: "Hedge trim quote",
    status: "open",
    source: "web_form",
    isActive: true,
    customerName: "Alex Customer",
    ...overrides,
  };
}

function msg(overrides: Partial<UnansweredMessage> = {}): UnansweredMessage {
  return {
    id: "msg-1",
    businessId: BIZ,
    conversationId: "conv-1",
    type: "message",
    content: "Can you quote a hedge trim?",
    direction: "inbound",
    fromName: "Alex Customer",
    fromContact: "alex@example.com",
    platform: "web_form",
    createdAt: nz("2026-12-18", "09:00"),
    ...overrides,
  };
}

describe("auto-acknowledgement detection", () => {
  it("treats inquiry auto-reply metadata as an acknowledgement, not a staff reply", () => {
    assert.equal(
      isAutomatedAcknowledgement(
        msg({
          direction: "outbound",
          fromName: "System",
          content: "Auto-reply email sent to alex@example.com\n\nWe've received your inquiry",
          metadata: { autoReply: true },
        }),
      ),
      true,
    );
  });

  it("treats the default confirmation copy as an acknowledgement even without metadata", () => {
    assert.equal(
      isAutomatedAcknowledgement(
        msg({
          direction: "outbound",
          fromName: "Treemarkables",
          subject: "We've received your inquiry — Treemarkables",
          content: "Hi Alex, thanks for getting in touch.",
        }),
      ),
      true,
    );
  });
});

describe("unanswered conversation detection", () => {
  const now = nz("2026-12-18", "12:00");

  it("flags an inbound customer message with no staff reply after the SLA", () => {
    const item = detectUnansweredConversation({
      conversation: conv(),
      messages: [msg()],
      now,
      slaMinutes: 120,
      businessId: BIZ,
    });
    assert.ok(item);
    assert.equal(item?.conversationId, "conv-1");
    assert.equal(item?.waitingMinutes, 180);
  });

  it("still flags the thread when the only outbound is the inquiry auto-reply", () => {
    const item = detectUnansweredConversation({
      conversation: conv(),
      messages: [
        msg(),
        msg({
          id: "msg-ack",
          direction: "outbound",
          fromName: "System",
          content: "Auto-reply email sent to alex@example.com\n\nWe've received your inquiry — Treemarkables",
          metadata: { autoReply: true },
          createdAt: nz("2026-12-18", "09:01"),
        }),
      ],
      now,
      slaMinutes: 120,
      businessId: BIZ,
    });
    assert.ok(item);
    assert.equal(item?.inboundMessageId, "msg-1");
  });

  it("does not flag a thread after a real staff reply", () => {
    const item = detectUnansweredConversation({
      conversation: conv(),
      messages: [
        msg(),
        msg({
          id: "msg-reply",
          direction: "outbound",
          fromName: "Jules",
          content: "Thanks Alex, I can come Thursday.",
          createdAt: nz("2026-12-18", "10:00"),
        }),
      ],
      now,
      slaMinutes: 120,
      businessId: BIZ,
    });
    assert.equal(item, null);
  });

  it("ignores closed, archived, converted, and inactive threads", () => {
    for (const status of ["closed", "archived", "converted"]) {
      const item = detectUnansweredConversation({
        conversation: conv({ status }),
        messages: [msg()],
        now,
        slaMinutes: 120,
        businessId: BIZ,
      });
      assert.equal(item, null, status);
    }
    assert.equal(
      detectUnansweredConversation({
        conversation: conv({ isActive: false }),
        messages: [msg()],
        now,
        slaMinutes: 120,
        businessId: BIZ,
      }),
      null,
    );
  });

  it("ignores newsletter and vendor noise", () => {
    const item = detectUnansweredConversation({
      conversation: conv({ source: "email", title: "Weekly digest" }),
      messages: [
        msg({
          fromContact: "noreply@news.example.com",
          subject: "This week in hedges",
          content: "View in browser. Unsubscribe from this newsletter.",
          platform: "email",
        }),
      ],
      now,
      slaMinutes: 120,
      businessId: BIZ,
    });
    assert.equal(item, null);
  });

  it("does not count another tenant's conversation", () => {
    const item = detectUnansweredConversation({
      conversation: conv({ businessId: OTHER }),
      messages: [msg({ businessId: OTHER })],
      now,
      slaMinutes: 120,
      businessId: BIZ,
    });
    assert.equal(item, null);
  });
});

describe("business hours SLA", () => {
  it("counts only weekday hours toward the SLA", () => {
    // Friday 17:00 → Monday 09:00 NZ is 1h Friday + 1h Monday = 120 business minutes.
    const from = nz("2026-12-18", "17:00");
    const mondayMorning = nz("2026-12-21", "09:00");
    assert.equal(businessMinutesBetween(from, mondayMorning, DEFAULT_BUSINESS_HOURS), 120);
  });

  it("does not treat Saturday as inside default business hours", () => {
    assert.equal(isWithinBusinessHours(nz("2026-12-19", "10:00"), DEFAULT_BUSINESS_HOURS), false);
    assert.equal(isWithinBusinessHours(nz("2026-12-18", "10:00"), DEFAULT_BUSINESS_HOURS), true);
    assert.equal(isWithinBusinessHours(nz("2026-12-18", "18:00"), DEFAULT_BUSINESS_HOURS), false);
  });

  it("does not flag a Friday 17:00 enquiry at Saturday noon", () => {
    const item = detectUnansweredConversation({
      conversation: conv(),
      messages: [msg({ createdAt: nz("2026-12-18", "17:00") })],
      now: nz("2026-12-19", "12:00"),
      slaMinutes: 120,
      businessId: BIZ,
    });
    assert.equal(item, null);
  });
});

describe("new leads without a conversation", () => {
  const lead: UnansweredLead = {
    id: "lead-1",
    businessId: BIZ,
    name: "Sam Lead",
    email: "sam@example.com",
    status: "new",
    source: "website",
    createdAt: nz("2026-12-18", "09:00"),
  };

  it("flags a new lead that never got a conversation or contact", () => {
    const item = detectUnansweredLead({
      lead,
      conversations: [],
      now: nz("2026-12-18", "12:00"),
      slaMinutes: 120,
      businessId: BIZ,
    });
    assert.ok(item);
    assert.equal(item?.kind, "lead");
  });

  it("skips a lead that already has an inbox conversation", () => {
    const item = detectUnansweredLead({
      lead,
      conversations: [conv({ leadId: "lead-1" })],
      now: nz("2026-12-18", "12:00"),
      slaMinutes: 120,
      businessId: BIZ,
    });
    assert.equal(item, null);
  });
});

describe("preview, quiet hours, and dedupe", () => {
  const now = nz("2026-12-18", "12:00");
  const conversations = [conv()];
  const messagesByConversation = { "conv-1": [msg()] };

  it("Check Now lists unanswered items and sends nothing", () => {
    const plan = planUnansweredScan({
      businessId: BIZ,
      conversations,
      messagesByConversation,
      leads: [],
      now,
      slaMinutes: 120,
      dryRun: true,
      alertsEnabled: true,
      withinSendWindow: true,
    });
    assert.equal(plan.dryRun, true);
    assert.equal(plan.unanswered.length, 1);
    assert.equal(plan.toAlert.length, 0);
    assert.equal(plan.skippedReason, "preview");
  });

  it("does not send when alerts are disabled", () => {
    const plan = planUnansweredScan({
      businessId: BIZ,
      conversations,
      messagesByConversation,
      leads: [],
      now,
      slaMinutes: 120,
      alertsEnabled: false,
      withinSendWindow: true,
    });
    assert.equal(plan.toAlert.length, 0);
    assert.equal(plan.skippedReason, "disabled");
    assert.equal(plan.unanswered.length, 1);
  });

  it("does not send outside business hours", () => {
    const plan = planUnansweredScan({
      businessId: BIZ,
      conversations,
      messagesByConversation,
      leads: [],
      now: nz("2026-12-18", "19:00"),
      slaMinutes: 120,
      alertsEnabled: true,
      withinSendWindow: false,
    });
    assert.equal(plan.toAlert.length, 0);
    assert.equal(plan.skippedReason, "quiet_hours");
  });

  it("does not re-alert the same inbound message", () => {
    const first = planUnansweredScan({
      businessId: BIZ,
      conversations,
      messagesByConversation,
      leads: [],
      now,
      slaMinutes: 120,
      alertsEnabled: true,
      withinSendWindow: true,
    });
    assert.equal(first.toAlert.length, 1);
    const log = [{
      businessId: BIZ,
      conversationId: "conv-1",
      leadId: null,
      inboundMessageId: "msg-1",
    }];
    assert.equal(alreadyAlerted(first.toAlert[0], log, BIZ), true);
    const second = planUnansweredScan({
      businessId: BIZ,
      conversations,
      messagesByConversation,
      leads: [],
      now,
      slaMinutes: 120,
      alertsEnabled: true,
      withinSendWindow: true,
      alertLog: log,
    });
    assert.equal(second.unanswered.length, 1);
    assert.equal(second.toAlert.length, 0);
    assert.equal(itemsNeedingAlert(second.unanswered, log, OTHER).length, 0);
  });

  it("keeps scan results inside the requested tenant", () => {
    const plan = planUnansweredScan({
      businessId: BIZ,
      conversations: [conv(), conv({ id: "conv-other", businessId: OTHER, title: "Other tenant" })],
      messagesByConversation: {
        "conv-1": [msg()],
        "conv-other": [msg({ id: "msg-other", businessId: OTHER, conversationId: "conv-other" })],
      },
      leads: [
        {
          id: "lead-other",
          businessId: OTHER,
          name: "Other",
          status: "new",
          createdAt: nz("2026-12-18", "09:00"),
        },
      ],
      now,
      slaMinutes: 120,
      dryRun: true,
    });
    assert.deepEqual(plan.unanswered.map((item) => item.id), ["conv-1"]);
  });
});
