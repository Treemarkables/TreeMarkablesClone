/**
 * Sample job diary for layout previews.
 * A Gisborne tree job, in the order things happened.
 * Times are already in Pacific/Auckland. Nothing here is loaded from the database.
 */

export const DIARY_VARIANT_IDS = [1, 2, 3, 4, 5] as const;
export type DiaryVariantId = (typeof DIARY_VARIANT_IDS)[number];

export const DIARY_VARIANT_META: Record<
  DiaryVariantId,
  { name: string; sentence: string }
> = {
  1: {
    name: "Chat thread",
    sentence:
      "Customer messages sit on the left and messages you sent sit on the right, with notes, photos, and the invoice steps in between.",
  },
  2: {
    name: "Day lines",
    sentence:
      "One line per event, grouped by day, with a small icon so the job can be scanned from top to bottom.",
  },
  3: {
    name: "Inbox",
    sentence:
      "A list with in, out, and type labels; tap a row to read it, and each invoice row says created, sent to Xero, or paid.",
  },
  4: {
    name: "Job stacks",
    sentence:
      "Messages, money, and notes each have their own card, and the money card shows the invoice move from created to Xero to paid.",
  },
  5: {
    name: "Colour ledger",
    sentence:
      "A plain list with a colour bar for each type of event, and anything still waiting on a reply is highlighted.",
  },
};

export type DiaryKind =
  | "email"
  | "sms"
  | "note"
  | "quote"
  | "invoice"
  | "call"
  | "photo"
  | "status";

/** in = from the customer, out = sent by the business, job = something that happened on the job. */
export type DiaryDirection = "in" | "out" | "job";

export type InvoiceStage = "created" | "xero" | "paid";

export interface DiaryItem {
  id: string;
  kind: DiaryKind;
  direction: DiaryDirection;
  /** Short name of the event, e.g. "Q-4186" or "Lead → Scheduled". */
  title: string;
  detail: string;
  person: string;
  /** Clock time, e.g. "9:14 am". */
  time: string;
  /** Day heading, e.g. "Monday 8 Dec". */
  day: string;
  dayKey: string;
  /** Compact stamp for the ledger, e.g. "Mon 9:14 am". */
  stamp: string;
  amount?: string;
  invoiceStage?: InvoiceStage;
  needsReply?: boolean;
}

export const SAMPLE_JOB = {
  number: "4186",
  customer: "Maraea Thompson",
  address: "14 Waikanae Street, Gisborne",
  title: "Remove leaning pohutukawa",
};

export const SAMPLE_DIARY: DiaryItem[] = [
  {
    id: "email-in-1",
    kind: "email",
    direction: "in",
    title: "Email from Maraea",
    detail:
      "The pohutukawa is leaning over the shed after Saturday's wind. Can you come and have a look?",
    person: "Maraea",
    time: "9:14 am",
    day: "Monday 8 Dec",
    dayKey: "2026-12-08",
    stamp: "Mon 9:14 am",
  },
  {
    id: "email-out-1",
    kind: "email",
    direction: "out",
    title: "Email to Maraea",
    detail: "Thanks Maraea. I'll measure it this morning and send a price.",
    person: "Jullian",
    time: "9:40 am",
    day: "Monday 8 Dec",
    dayKey: "2026-12-08",
    stamp: "Mon 9:40 am",
  },
  {
    id: "quote-1",
    kind: "quote",
    direction: "out",
    title: "Q-4186",
    detail: "Remove and chip the pohutukawa.",
    person: "Jullian",
    time: "11:02 am",
    day: "Monday 8 Dec",
    dayKey: "2026-12-08",
    stamp: "Mon 11:02 am",
    amount: "$1,840",
  },
  {
    id: "sms-in-1",
    kind: "sms",
    direction: "in",
    title: "SMS from Maraea",
    detail: "Yes please. Thursday morning works.",
    person: "Maraea",
    time: "2:41 pm",
    day: "Monday 8 Dec",
    dayKey: "2026-12-08",
    stamp: "Mon 2:41 pm",
  },
  {
    id: "note-1",
    kind: "note",
    direction: "job",
    title: "Site note",
    detail: "Access is along the side path. Power line on the north side. Stay clear of it.",
    person: "Jullian",
    time: "3:05 pm",
    day: "Monday 8 Dec",
    dayKey: "2026-12-08",
    stamp: "Mon 3:05 pm",
  },
  {
    id: "status-1",
    kind: "status",
    direction: "job",
    title: "Lead → Scheduled",
    detail: "Thursday 11 Dec, from 8:00 am.",
    person: "Jullian",
    time: "8:20 am",
    day: "Tuesday 9 Dec",
    dayKey: "2026-12-09",
    stamp: "Tue 8:20 am",
  },
  {
    id: "sms-out-1",
    kind: "sms",
    direction: "out",
    title: "SMS to Maraea",
    detail: "Booked for Thursday from 8. We'll text when we're leaving.",
    person: "Jullian",
    time: "8:22 am",
    day: "Tuesday 9 Dec",
    dayKey: "2026-12-09",
    stamp: "Tue 8:22 am",
  },
  {
    id: "call-1",
    kind: "call",
    direction: "in",
    title: "Call from Maraea",
    detail: "Checking you're still coming this morning. 2 min.",
    person: "Maraea",
    time: "7:48 am",
    day: "Thursday 11 Dec",
    dayKey: "2026-12-11",
    stamp: "Thu 7:48 am",
  },
  {
    id: "photo-1",
    kind: "photo",
    direction: "job",
    title: "Stump and chip pile",
    detail: "North side, after the cut.",
    person: "Jullian",
    time: "9:16 am",
    day: "Thursday 11 Dec",
    dayKey: "2026-12-11",
    stamp: "Thu 9:16 am",
  },
  {
    id: "inv-created",
    kind: "invoice",
    direction: "job",
    title: "INV-2091",
    detail: "Written up in Inflow. Not sent to Xero yet.",
    person: "Jullian",
    time: "4:30 pm",
    day: "Thursday 11 Dec",
    dayKey: "2026-12-11",
    stamp: "Thu 4:30 pm",
    amount: "$1,840",
    invoiceStage: "created",
  },
  {
    id: "inv-xero",
    kind: "invoice",
    direction: "out",
    title: "INV-2091",
    detail: "Pushed to Xero.",
    person: "Jullian",
    time: "4:32 pm",
    day: "Thursday 11 Dec",
    dayKey: "2026-12-11",
    stamp: "Thu 4:32 pm",
    amount: "$1,840",
    invoiceStage: "xero",
  },
  {
    id: "inv-paid",
    kind: "invoice",
    direction: "in",
    title: "INV-2091",
    detail: "Payment received.",
    person: "Maraea",
    time: "10:05 am",
    day: "Friday 12 Dec",
    dayKey: "2026-12-12",
    stamp: "Fri 10:05 am",
    amount: "$1,840",
    invoiceStage: "paid",
  },
  {
    id: "email-in-2",
    kind: "email",
    direction: "in",
    title: "Email from Maraea",
    detail: "Thanks. Can you grind the stump next week as well?",
    person: "Maraea",
    time: "4:18 pm",
    day: "Friday 12 Dec",
    dayKey: "2026-12-12",
    stamp: "Fri 4:18 pm",
    needsReply: true,
  },
];

export function parseDiaryVariant(value: string | null): DiaryVariantId | null {
  const n = Number(value);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n;
  return null;
}

export function kindLabel(item: DiaryItem): string {
  switch (item.kind) {
    case "email":
      return item.direction === "in" ? "Email received" : "Email sent";
    case "sms":
      return item.direction === "in" ? "SMS received" : "SMS sent";
    case "quote":
      return "Quote sent";
    case "invoice":
      if (item.invoiceStage === "xero") return "Sent to Xero";
      if (item.invoiceStage === "paid") return "Paid";
      return "Invoice created";
    case "note":
      return "Note";
    case "call":
      return item.direction === "in" ? "Call received" : "Call made";
    case "photo":
      return "Photo";
    case "status":
      return "Status";
    default: {
      const _never: never = item.kind;
      return _never;
    }
  }
}

/** Narrow label for the single-line timeline. */
export function kindShort(item: DiaryItem): string {
  switch (item.kind) {
    case "email":
      return item.direction === "in" ? "Email in" : "Email out";
    case "sms":
      return item.direction === "in" ? "SMS in" : "SMS out";
    case "quote":
      return "Quote";
    case "invoice":
      if (item.invoiceStage === "xero") return "To Xero";
      if (item.invoiceStage === "paid") return "Paid";
      return "Created";
    case "note":
      return "Note";
    case "call":
      return "Call";
    case "photo":
      return "Photo";
    case "status":
      return "Status";
    default: {
      const _never: never = item.kind;
      return _never;
    }
  }
}

export function directionWord(item: DiaryItem): "In" | "Out" | "Job" {
  if (item.direction === "in") return "In";
  if (item.direction === "out") return "Out";
  return "Job";
}

export function lineText(item: DiaryItem): string {
  if (item.kind === "quote" || item.kind === "invoice") {
    return [item.title, item.amount].filter(Boolean).join(" · ");
  }
  if (item.kind === "status" || item.kind === "photo") return item.title;
  return item.detail;
}

export interface DiaryDayGroup {
  dayKey: string;
  day: string;
  items: DiaryItem[];
}

export function groupByDay(items: DiaryItem[]): DiaryDayGroup[] {
  const groups: DiaryDayGroup[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (!last || last.dayKey !== item.dayKey) {
      groups.push({ dayKey: item.dayKey, day: item.day, items: [item] });
    } else {
      last.items.push(item);
    }
  }
  return groups;
}
