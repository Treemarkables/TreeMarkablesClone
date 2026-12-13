/**
 * Job diary presentation: what kind each row is, the plain-English title,
 * which low-importance system rows collapse, and the "where this job is at"
 * stepper. Pure functions so the card can restyle without re-fetching.
 *
 * Invoice rows were stored as entryType "email" so an old renderer could
 * hang an invoice icon on them. That path painted them as a purple
 * "Email received". Kind is decided here, from the title and metadata,
 * before any email bubble runs.
 */
import { formatInTimeZone } from "date-fns-tz";
import type { DiaryEntry } from "@/components/diaryTimeline";

export const DIARY_TZ = "Pacific/Auckland";

export type DiaryKind = "money" | "photo" | "note" | "message" | "system";

export type DiaryFilter = "all" | "notes" | "messages" | "money" | "photos" | "system";

export type DiaryIcon =
  | "receipt"
  | "camera"
  | "note"
  | "mail"
  | "message"
  | "phone"
  | "check"
  | "cog";

export interface DiaryPresentation {
  kind: DiaryKind;
  /** Compact system chatter — a one-line row, not a card. */
  compact: boolean;
  /** Quote accepted, invoice sent, payment received. */
  highlight: boolean;
  title: string;
  preview: string;
  icon: DiaryIcon;
  /** Left-edge colour. */
  accent: string;
  timeLabel: string;
  author: string;
  initials: string;
  /** "Needs reply" or "Replied 12:20". */
  tag: string | null;
}

export interface DiaryPhotoThumb {
  url: string;
  entryId: string;
}

export interface DiaryFeedItem {
  type: "single" | "system_roll" | "photo_roll";
  id: string;
  entries: DiaryEntry[];
  timestamp: string;
  author: string;
  summary?: string;
  thumbs?: DiaryPhotoThumb[];
}

export type ProgressStepState = "done" | "current" | "future" | "skipped";

export interface ProgressStep {
  id: "quoted" | "accepted" | "scheduled" | "done" | "invoiced" | "paid";
  label: string;
  state: ProgressStepState;
  dateLabel: string | null;
  detail: string | null;
}

export type NextActionKind = "invoice" | "quote" | "schedule" | "note" | "none";

export interface JobNextAction {
  text: string;
  button: string;
  action: NextActionKind;
  invoiceNumber?: string;
  quoteNumber?: string;
}

export interface JobWhereAt {
  summary: string;
  steps: ProgressStep[];
  next: JobNextAction;
}

const ACCENT: Record<DiaryKind, string> = {
  money: "#16A34A",
  photo: "#0284C7",
  note: "#CA8A04",
  message: "#2563EB",
  system: "#A1A1AA",
};

const SYSTEM_WINDOW_MS = 15 * 60 * 1000;
const PHOTO_WINDOW_MS = 20 * 60 * 1000;

function meta(entry: DiaryEntry): Record<string, unknown> {
  const value = entry.metadata;
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function blob(entry: DiaryEntry): string {
  return `${entry.title}\n${entry.content}`.toLowerCase();
}

export function isInvoiceDocument(entry: DiaryEntry): boolean {
  const row = meta(entry);
  const action = textOf(row.action);
  if (action === "invoice_created" || action === "invoice_sent" || action === "invoice_paid") {
    return true;
  }
  if (textOf(row.documentType) === "invoice") return true;
  if (textOf(row.invoiceId) && entry.type !== "email" && entry.type !== "sms") return true;
  const title = entry.title.trim();
  if (/^invoice (created|sent|paid)\b/i.test(title)) return true;
  if (/^invoice sent to xero\b/i.test(title)) return true;
  // The convert-to-invoice handler stored these as emails. The title is
  // exactly "Invoice Created", not a customer reply that mentions one.
  if (/^invoice created$/i.test(title)) return true;
  return false;
}

function isQuoteDocument(entry: DiaryEntry): boolean {
  if (entry.type === "quote" || entry.type === "proposal") return true;
  const title = entry.title.trim();
  if (/^(quote|proposal) (created|sent|accepted)\b/i.test(title)) return true;
  if (/^quote accepted\b/i.test(title)) return true;
  const row = meta(entry);
  if (textOf(row.eventType) === "quote_accepted") return true;
  return false;
}

function isPaymentDocument(entry: DiaryEntry): boolean {
  const title = entry.title.trim();
  if (/payment problem/i.test(title)) return false;
  if (/^payment received\b/i.test(title)) return true;
  if (/^invoice paid\b/i.test(title)) return true;
  const action = textOf(meta(entry).action);
  return action === "payment_received" || action === "invoice_paid";
}

export function classifyDiaryEntry(entry: DiaryEntry): DiaryKind {
  if (isInvoiceDocument(entry) || isQuoteDocument(entry) || isPaymentDocument(entry)) {
    return "money";
  }
  if (entry.type === "photo" || /^photo added$/i.test(entry.title.trim()) || /^before \/ after$/i.test(entry.title.trim())) {
    return "photo";
  }
  if (isWorkRecord(entry)) return "system";
  if (entry.type === "sms" || entry.type === "email" || entry.type === "call") return "message";
  if (/^on my way\b/i.test(entry.title) || /^booking reminder sent\b/i.test(entry.title)) return "message";
  if (entry.type === "note" && !isSystemChatter(entry)) return "note";
  return "system";
}

function isWorkRecord(entry: DiaryEntry): boolean {
  const title = entry.title.toLowerCase();
  return (
    /timer stopped/.test(title) ||
    /staff time/.test(title) ||
    /work finished/.test(title)
  );
}

function isSystemChatter(entry: DiaryEntry): boolean {
  const text = blob(entry);
  return /timer started|status (changed|updated)|checked in|in progress|automation|xero (sync|send failed)|health check/.test(text);
}

export function isCompactSystem(entry: DiaryEntry): boolean {
  if (classifyDiaryEntry(entry) !== "system") return false;
  return !isSignificantSystem(entry);
}

function isSignificantSystem(entry: DiaryEntry): boolean {
  if (isWorkRecord(entry)) return true;
  const text = blob(entry);
  if (/failed|error/.test(text) && !/health check/.test(text)) return true;
  if (/scheduled|confirmed|booked|completed/.test(text) && !/timer started/.test(text)) return true;
  return false;
}

export function diaryFilterFor(kind: DiaryKind): Exclude<DiaryFilter, "all"> {
  if (kind === "note") return "notes";
  if (kind === "message") return "messages";
  if (kind === "money") return "money";
  if (kind === "photo") return "photos";
  return "system";
}

export function diaryFilterCounts(entries: DiaryEntry[]): Record<DiaryFilter, number> {
  const counts: Record<DiaryFilter, number> = {
    all: entries.length,
    notes: 0,
    messages: 0,
    money: 0,
    photos: 0,
    system: 0,
  };
  for (const entry of entries) {
    counts[diaryFilterFor(classifyDiaryEntry(entry))] += 1;
  }
  return counts;
}

function firstName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || /^system$/i.test(trimmed)) return "";
  if (trimmed.includes(",")) {
    const parts = trimmed.split(",").map((part) => part.trim()).filter(Boolean);
    if (parts.length === 2 && parts[1]) return parts[1].split(/\s+/)[0] || parts[1];
  }
  return trimmed.split(/\s+/)[0] || trimmed;
}

function initialsOf(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[parts.length - 1][0] || ""}`.toUpperCase();
}

export function formatDiaryClock(timestamp: string, now = new Date()): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  const sameDay =
    formatInTimeZone(date, DIARY_TZ, "yyyy-MM-dd") === formatInTimeZone(now, DIARY_TZ, "yyyy-MM-dd");
  return formatInTimeZone(date, DIARY_TZ, sameDay ? "h:mm a" : "d MMM");
}

function formatHours(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return "";
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h && m) return `${h} h ${m} m`;
  if (h) return `${h} h`;
  return `${m} m`;
}

function moneyNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = parseFloat(value.replace(/[^0-9.-]/g, ""));
    if (Number.isFinite(n)) return n;
  }
  return null;
}

export function formatNzd(amount: number, withCents = false): string {
  const whole = Math.abs(amount - Math.round(amount)) < 0.005;
  return new Intl.NumberFormat("en-NZ", {
    style: "currency",
    currency: "NZD",
    minimumFractionDigits: withCents || !whole ? 2 : 0,
    maximumFractionDigits: withCents || !whole ? 2 : 0,
  }).format(amount);
}

function invoiceNumberOf(entry: DiaryEntry): string {
  const row = meta(entry);
  const raw = textOf(row.invoiceNumber) || textOf(row.documentNumber);
  if (raw) return raw.replace(/^INV-/i, "");
  const match = `${entry.title} ${entry.content}`.match(/invoice\s+#?([A-Za-z0-9-]+)/i);
  return match?.[1] || "";
}

function quoteNumberOf(entry: DiaryEntry): string {
  const row = meta(entry);
  const raw = textOf(row.quoteNumber) || textOf(row.proposalNumber);
  if (raw) return raw;
  const match = entry.title.match(/(?:QTE|Q|PROP|DRAFT)-[A-Za-z0-9-]+/i);
  return match?.[0] || "";
}

function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function workFinishedTitle(entry: DiaryEntry): string {
  const lines = entry.content
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const people: Array<{ name: string; hours: number }> = [];
  for (const line of lines) {
    const match = line.match(/^(.+?):\s*([0-9]+(?:\.[0-9]+)?)\s*hours?/i);
    if (!match) continue;
    const hours = parseFloat(match[2]);
    if (!Number.isFinite(hours)) continue;
    people.push({ name: firstName(match[1]) || match[1].trim(), hours });
  }
  if (people.length === 0) {
    const single = entry.content.match(/([0-9]+(?:\.[0-9]+)?)\s*hours?/i);
    const who = firstName(entry.author) || firstName(entry.content.split(":")[0] || "");
    const hours = single ? formatHours(parseFloat(single[1])) : "";
    if (who && hours) return `Work finished · ${who}, ${hours}`;
    return "Work finished";
  }
  const hours = people.map((person) => person.hours);
  const same = hours.every((value) => Math.abs(value - hours[0]) < 0.02);
  const nameList =
    people.length <= 2
      ? people.map((person) => person.name).join(" and ")
      : `${people
          .slice(0, -1)
          .map((person) => person.name)
          .join(", ")} and ${people[people.length - 1].name}`;
  const duration = formatHours(people[0].hours);
  if (same && duration) {
    return people.length > 1
      ? `Work finished · ${nameList}, ${duration} each`
      : `Work finished · ${nameList}, ${duration}`;
  }
  const parts = people.map((person) => `${person.name} ${formatHours(person.hours)}`.trim());
  return `Work finished · ${parts.join(", ")}`;
}

function onTheWayTitle(entry: DiaryEntry): string {
  const etaMinutes = moneyNumber(meta(entry).etaMinutes);
  if (etaMinutes == null || etaMinutes <= 0) return "On-the-way text sent";
  const sent = new Date(entry.timestamp);
  if (Number.isNaN(sent.getTime())) return `On-the-way text sent · ETA ~${Math.round(etaMinutes)} min`;
  const arrive = new Date(sent.getTime() + etaMinutes * 60 * 1000);
  return `On-the-way text sent · ETA ${formatInTimeZone(arrive, DIARY_TZ, "h:mm a")}`;
}

function messageTitle(entry: DiaryEntry, customerName: string): string {
  if (/^on my way\b/i.test(entry.title)) return onTheWayTitle(entry);
  const customer = firstName(customerName);
  const author = firstName(entry.author);
  const who = author || customer || "Customer";
  const inbound = isInboundMessage(entry);
  if (entry.type === "call") {
    return inbound ? `${who} called` : `Call with ${who}`;
  }
  if (entry.type === "sms" || /sms/i.test(entry.title)) {
    if (/booking reminder/i.test(entry.title)) return "Booking reminder sent";
    return inbound ? `${who} texted` : `Text sent to ${customer || who}`;
  }
  const subject = textOf(meta(entry).subject) || subjectFromTitle(entry.title);
  if (inbound) {
    return subject ? `Email from ${who} · ${subject}` : `Email from ${who}`;
  }
  if (/booking reminder/i.test(entry.title)) return "Booking reminder sent";
  return subject ? `Email sent · ${subject}` : `Email sent to ${customer || who}`;
}

function subjectFromTitle(title: string): string {
  const reply = title.match(/^(?:email reply|customer email reply):\s*(.+)$/i);
  if (reply?.[1]) return reply[1].trim();
  const sent = title.match(/^email sent:\s*(.+)$/i);
  if (sent?.[1]) return sent[1].trim();
  return "";
}

export function isInboundMessage(entry: DiaryEntry): boolean {
  const title = entry.title.toLowerCase();
  const direction = textOf(meta(entry).direction).toLowerCase();
  if (direction === "incoming" || direction === "inbound") return true;
  if (direction === "outgoing" || direction === "outbound") return false;
  if (/sent|on my way|reminder sent/.test(title)) return false;
  if (/reply|from|received/.test(title)) return true;
  return false;
}

function laterOutbound(entry: DiaryEntry, entries: DiaryEntry[]): DiaryEntry | null {
  const at = new Date(entry.timestamp).getTime();
  if (!Number.isFinite(at)) return null;
  const address = counterparty(entry);
  let found: DiaryEntry | null = null;
  for (const other of entries) {
    if (other.id === entry.id) continue;
    if (other.type !== entry.type && !(entry.type === "sms" && other.type === "sms")) continue;
    if (classifyDiaryEntry(other) !== "message") continue;
    if (isInboundMessage(other)) continue;
    const when = new Date(other.timestamp).getTime();
    if (!Number.isFinite(when) || when < at) continue;
    if (address) {
      const otherAddress = counterparty(other);
      if (otherAddress && otherAddress !== address) continue;
    }
    if (!found || when < new Date(found.timestamp).getTime()) found = other;
  }
  return found;
}

function counterparty(entry: DiaryEntry): string {
  const row = meta(entry);
  const raw = textOf(row.emailAddress) || textOf(row.fromEmail) || textOf(row.phoneNumber) || textOf(row.recipient);
  return raw.replace(/[^0-9a-z@.+]/gi, "").toLowerCase();
}

function replyTag(entry: DiaryEntry, entries: DiaryEntry[]): string | null {
  if (classifyDiaryEntry(entry) !== "message") return null;
  if (!isInboundMessage(entry)) return null;
  if (entry.type !== "email" && entry.type !== "sms") return null;
  const reply = laterOutbound(entry, entries);
  if (!reply) return "Needs reply";
  const when = formatInTimeZone(new Date(reply.timestamp), DIARY_TZ, "h:mm a");
  return `Replied ${when}`;
}

function previewOf(entry: DiaryEntry): string {
  const cleaned = oneLine(entry.content.replace(/<[^>]+>/g, " "));
  if (!cleaned) return "";
  return cleaned.length > 180 ? `${cleaned.slice(0, 179)}…` : cleaned;
}

function moneyTitle(entry: DiaryEntry, customerName: string): string {
  const who = firstName(entry.author) || firstName(customerName);
  if (isPaymentDocument(entry)) {
    const amount = moneyNumber(meta(entry).amount) ?? moneyNumber(meta(entry).totalAmount);
    return amount != null ? `Payment received · ${formatNzd(amount)}` : "Payment received";
  }
  if (isQuoteDocument(entry) && /accepted/i.test(entry.title)) {
    const number = quoteNumberOf(entry);
    const amount = moneyNumber(meta(entry).totalAmount) ?? moneyNumber(meta(entry).amount);
    const by = who ? ` by ${who}` : "";
    const price = amount != null ? ` · ${formatNzd(amount)} + GST` : "";
    return `Quote ${number || ""}`.trim() + ` accepted${by}${price}`.replace(/\s+/g, " ");
  }
  if (isInvoiceDocument(entry)) {
    const number = invoiceNumberOf(entry);
    const label = number ? `#${number}` : "";
    const sent = /sent/i.test(entry.title) || textOf(meta(entry).action) === "invoice_sent";
    const draft =
      !sent &&
      (textOf(meta(entry).action) === "invoice_created" ||
        /not been sent|draft/i.test(entry.content) ||
        /^invoice created$/i.test(entry.title.trim()));
    if (draft) return `Draft invoice ${label} created`.replace(/\s+/g, " ").trim();
    if (sent && /xero/i.test(entry.title)) return `Invoice ${label} sent to Xero`.replace(/\s+/g, " ").trim();
    if (sent) return `Invoice ${label} sent${who ? ` to ${who}` : ""}`.replace(/\s+/g, " ").trim();
    return `Invoice ${label} created`.replace(/\s+/g, " ").trim();
  }
  if (entry.type === "quote" || /^quote /i.test(entry.title)) {
    const number = quoteNumberOf(entry);
    const status = textOf(meta(entry).status);
    if (status && status !== "draft") return `Quote ${number} ${status}`.replace(/\s+/g, " ").trim();
    return number ? `Quote ${number}` : "Quote";
  }
  if (entry.type === "proposal" || /^proposal /i.test(entry.title)) {
    const number = quoteNumberOf(entry);
    return number ? `Proposal ${number}` : "Proposal";
  }
  return oneLine(entry.title) || "Money";
}

export function presentDiaryEntry(
  entry: DiaryEntry,
  entries: DiaryEntry[] = [],
  customerName = "",
  now = new Date(),
): DiaryPresentation {
  const kind = classifyDiaryEntry(entry);
  const author = entry.author?.trim() || "System";
  let title = oneLine(entry.title) || "Diary entry";
  let icon: DiaryIcon = "cog";
  if (kind === "money") {
    title = moneyTitle(entry, customerName);
    icon = "receipt";
  } else if (kind === "photo") {
    const count = photoUrls(entry).length;
    title = /^before \/ after$/i.test(entry.title)
      ? "Before / after"
      : count > 1
        ? `${count} photos`
        : "Photo";
    icon = "camera";
  } else if (kind === "note") {
    title = "Note";
    icon = "note";
  } else if (kind === "message") {
    title = messageTitle(entry, customerName);
    icon = entry.type === "call" ? "phone" : entry.type === "sms" ? "message" : "mail";
  } else if (isWorkRecord(entry)) {
    title = workFinishedTitle(entry);
    icon = "check";
  } else if (/staff scheduled/i.test(entry.title)) {
    title = staffScheduledTitle(entry);
    icon = "check";
  } else {
    icon = "cog";
  }
  const highlight =
    kind === "money" &&
    (/accepted/i.test(entry.title) ||
      /invoice sent|payment received|invoice paid/i.test(entry.title) ||
      textOf(meta(entry).action) === "invoice_sent" ||
      textOf(meta(entry).action) === "payment_received" ||
      textOf(meta(entry).eventType) === "quote_accepted");
  return {
    kind,
    compact: isCompactSystem(entry),
    highlight,
    title,
    preview: previewOf(entry),
    icon,
    accent: ACCENT[kind],
    timeLabel: formatDiaryClock(entry.timestamp, now),
    author,
    initials: initialsOf(author),
    tag: replyTag(entry, entries),
  };
}

function staffScheduledTitle(entry: DiaryEntry): string {
  const names = meta(entry).staffNames;
  if (Array.isArray(names)) {
    const people = names.map((name) => firstName(textOf(name)) || textOf(name)).filter(Boolean);
    if (people.length === 1) return `Crew booked · ${people[0]}`;
    if (people.length > 1) {
      const list =
        people.length === 2
          ? `${people[0]} and ${people[1]}`
          : `${people.slice(0, -1).join(", ")} and ${people[people.length - 1]}`;
      return `Crew booked · ${list}`;
    }
  }
  return "Crew booked";
}

function photoUrls(entry: DiaryEntry): string[] {
  if (entry.photos && entry.photos.length > 0) return entry.photos.filter(Boolean);
  if (entry.photoUrl) return [entry.photoUrl];
  return [];
}

export function photoStageFor(
  url: string,
  entry: DiaryEntry,
  job?: { beforePhotos?: string[] | null; afterPhotos?: string[] | null },
): "before" | "after" | null {
  const before = job?.beforePhotos ?? [];
  const after = job?.afterPhotos ?? [];
  if (before.includes(url)) return "before";
  if (after.includes(url)) return "after";
  const phase = textOf(meta(entry).phase || meta(entry).photoPhase).toLowerCase();
  if (phase === "before" || phase === "after") return phase;
  const path = url.toLowerCase();
  const beforeish = /(?:^|[/_-])before(?:[._-]|$)/.test(path);
  const afterish = /(?:^|[/_-])after(?:[._-]|$)/.test(path);
  if (beforeish && !afterish) return "before";
  if (afterish && !beforeish) return "after";
  return null;
}

function entryTime(entry: DiaryEntry): number {
  const time = new Date(entry.timestamp).getTime();
  return Number.isFinite(time) ? time : 0;
}

function systemPhrase(entry: DiaryEntry): string {
  const text = blob(entry);
  if (text.includes("timer started")) return "timer started";
  if (text.includes("in progress")) return "In Progress";
  if (text.includes("checked in")) return "crew checked in";
  const title = oneLine(entry.title);
  return title || "update";
}

/**
 * Newest first. Adjacent low-importance system rows inside 15 minutes
 * become one roll. Adjacent photo uploads inside 20 minutes become one grid.
 */
export function collapseDiaryActivity(entries: DiaryEntry[]): DiaryFeedItem[] {
  const items: DiaryFeedItem[] = [];
  let index = 0;
  while (index < entries.length) {
    const entry = entries[index];
    if (classifyDiaryEntry(entry) === "photo") {
      const group = [entry];
      let next = index + 1;
      while (
        next < entries.length &&
        classifyDiaryEntry(entries[next]) === "photo" &&
        entryTime(group[group.length - 1]) - entryTime(entries[next]) <= PHOTO_WINDOW_MS
      ) {
        group.push(entries[next]);
        next += 1;
      }
      const thumbs = group.flatMap((row) => photoUrls(row).map((url) => ({ url, entryId: row.id })));
      const multi = group.length > 1 || thumbs.length > 1;
      if (multi) {
        items.push({
          type: "photo_roll",
          id: `photos-${group.map((row) => row.id).join("-")}`,
          entries: group,
          timestamp: group[0].timestamp,
          author: group[0].author,
          summary: `${thumbs.length} photo${thumbs.length === 1 ? "" : "s"}`,
          thumbs,
        });
      } else {
        items.push({
          type: "single",
          id: entry.id,
          entries: [entry],
          timestamp: entry.timestamp,
          author: entry.author,
        });
      }
      index = next;
      continue;
    }
    if (isCompactSystem(entry)) {
      const group = [entry];
      let next = index + 1;
      while (
        next < entries.length &&
        isCompactSystem(entries[next]) &&
        entryTime(group[group.length - 1]) - entryTime(entries[next]) <= SYSTEM_WINDOW_MS
      ) {
        group.push(entries[next]);
        next += 1;
      }
      if (group.length >= 2) {
        const phrases: string[] = [];
        for (const row of group) {
          const phrase = systemPhrase(row);
          if (!phrases.includes(phrase)) phrases.push(phrase);
        }
        items.push({
          type: "system_roll",
          id: `system-${group.map((row) => row.id).join("-")}`,
          entries: group,
          timestamp: group[0].timestamp,
          author: group[0].author,
          summary: `${group.length} system updates · ${phrases.join(", ")}`,
        });
      } else {
        items.push({
          type: "single",
          id: entry.id,
          entries: [entry],
          timestamp: entry.timestamp,
          author: entry.author,
        });
      }
      index = next;
      continue;
    }
    items.push({
      type: "single",
      id: entry.id,
      entries: [entry],
      timestamp: entry.timestamp,
      author: entry.author,
    });
    index += 1;
  }
  return items;
}

export function filterDiaryFeed(items: DiaryFeedItem[], filter: DiaryFilter): DiaryFeedItem[] {
  if (filter === "all") return items;
  return items.filter((item) => {
    const kind = classifyDiaryEntry(item.entries[0]);
    return diaryFilterFor(kind) === filter;
  });
}

/**
 * One diary filter at a time. All shows every row and is the default.
 * Clicking the active category again returns to All.
 */
export function nextDiaryFilter(current: DiaryFilter, clicked: DiaryFilter): DiaryFilter {
  if (clicked === "all" || clicked === current) return "all";
  return clicked;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordList(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter(isRecord);
  if (isRecord(value) && Array.isArray(value.data)) return value.data.filter(isRecord);
  return [];
}

function asDate(value: unknown): Date | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return null;
}

function calendarDay(date: Date): string {
  return formatInTimeZone(date, DIARY_TZ, "yyyy-MM-dd");
}

function daysBetween(earlier: Date, later: Date): number {
  const [ay, am, ad] = calendarDay(earlier).split("-").map(Number);
  const [by, bm, bd] = calendarDay(later).split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

function shortDate(date: Date, withTime = false): string {
  if (withTime) {
    const clock = formatInTimeZone(date, DIARY_TZ, "h:mm a");
    const day = formatInTimeZone(date, DIARY_TZ, "d MMM");
    return `${day}, ${clock}`;
  }
  return formatInTimeZone(date, DIARY_TZ, "d MMM");
}

function weekdayDate(date: Date): string {
  return formatInTimeZone(date, DIARY_TZ, "EEE d MMM");
}

function invoiceItems(invoice: Record<string, unknown>): Array<Record<string, unknown>> {
  const items = invoice.items;
  if (!Array.isArray(items)) return [];
  return items.filter(isRecord);
}

function invoiceHasLines(invoice: Record<string, unknown>): boolean {
  const items = invoiceItems(invoice);
  if (items.length === 0) return false;
  return items.some((item) => {
    const description = textOf(item.description).trim();
    const amount = moneyNumber(item.amount ?? item.total ?? item.totalPrice ?? item.rate ?? item.unitPrice) ?? 0;
    return description.length > 0 || amount > 0;
  });
}

function activeInvoices(invoices: Record<string, unknown>[]): Record<string, unknown>[] {
  return invoices.filter((invoice) => textOf(invoice.status).toLowerCase() !== "cancelled");
}

export interface JobWhereAtInput {
  job?: unknown;
  customerName?: unknown;
  proposals?: unknown;
  invoices?: unknown;
  now?: Date;
}

export function deriveJobWhereAt(input: JobWhereAtInput): JobWhereAt {
  const now = input.now ?? new Date();
  const job = isRecord(input.job) ? input.job : {};
  const customer = firstName(textOf(input.customerName)) || "the customer";
  const proposals = recordList(input.proposals);
  const invoices = activeInvoices(recordList(input.invoices));
  const status = textOf(job.status).toLowerCase();

  const acceptedProposal = proposals.find((row) => textOf(row.status).toLowerCase() === "accepted");
  const sentProposal = proposals.find((row) => {
    const state = textOf(row.status).toLowerCase();
    return state === "sent" || state === "viewed" || row.sentDate != null;
  });
  const anyProposal = proposals[0];
  const quoteTouched =
    proposals.length > 0 ||
    job.quotePresentedDate != null ||
    job.proposalSent === true ||
    status === "lead" ||
    status === "quote";
  const quoteSent =
    job.quotePresentedDate != null ||
    job.proposalSent === true ||
    sentProposal != null ||
    acceptedProposal != null;

  const latestInvoice = invoices
    .slice()
    .sort((a, b) => (asDate(b.createdAt)?.getTime() ?? 0) - (asDate(a.createdAt)?.getTime() ?? 0))[0];
  const invoiceStatus = textOf(latestInvoice?.status).toLowerCase();
  const invoiceSent =
    latestInvoice != null &&
    (latestInvoice.sentDate != null || invoiceStatus === "sent" || invoiceStatus === "paid" || invoiceStatus === "overdue");
  const invoiceNumber = textOf(latestInvoice?.invoiceNumber).replace(/^INV-/i, "");
  const paidByStatus = invoiceStatus === "paid" || status === "paid";
  const paidAmount = moneyNumber(job.paidAmount) ?? 0;
  const balanceDue = moneyNumber(job.balanceDue);
  const invoiceAmount = moneyNumber(latestInvoice?.amount);
  const incGst =
    moneyNumber(job.totalIncludingGst) ??
    (invoiceAmount != null ? Math.round(invoiceAmount * 1.15 * 100) / 100 : null);
  const due =
    balanceDue != null && balanceDue > 0
      ? balanceDue
      : incGst != null && paidAmount > 0
        ? Math.max(0, Math.round((incGst - paidAmount) * 100) / 100)
        : incGst;
  const paid =
    paidByStatus ||
    (incGst != null && incGst > 0 && paidAmount + 0.009 >= incGst) ||
    (balanceDue != null && balanceDue <= 0 && paidAmount > 0 && latestInvoice != null);

  const scheduled = asDate(job.scheduledDate);
  const completed = asDate(job.completedDate);
  const done = completed != null || status === "completed" || status === "invoiced";
  const accepted =
    acceptedProposal != null ||
    job.workOrderAt != null ||
    status === "work_order" ||
    status === "completed" ||
    status === "invoiced" ||
    done;
  const quoted = quoteSent || status === "work_order" || status === "completed" || status === "invoiced";

  const skipQuote = !quoteTouched && status !== "lead" && status !== "quote";
  const skipAccepted = skipQuote && acceptedProposal == null && job.workOrderAt == null;

  const quotedDate =
    asDate(job.quotePresentedDate) ||
    asDate(sentProposal?.sentDate) ||
    asDate(anyProposal?.createdAt) ||
    asDate(job.proposalSentDate);
  const acceptedDate =
    asDate(acceptedProposal?.responseDate) ||
    asDate(acceptedProposal?.signedDate) ||
    asDate(job.workOrderAt);
  const invoicedDate = asDate(latestInvoice?.sentDate) || asDate(latestInvoice?.createdAt);
  const paidDate = asDate(latestInvoice?.paidAt) || (paid ? asDate(job.updatedAt) : null);

  const quoteDraft =
    anyProposal != null &&
    textOf(anyProposal.status).toLowerCase() === "draft" &&
    anyProposal.sentDate == null &&
    !accepted;
  const invoiceDraft = latestInvoice != null && !invoiceSent && !paid;

  function step(
    id: ProgressStep["id"],
    label: string,
    complete: boolean,
    skipped: boolean,
    date: Date | null,
    dateStyle: "day" | "weekday" | "stamp",
    detail: string | null,
  ): ProgressStep {
    let state: ProgressStepState = "future";
    if (skipped) state = "skipped";
    else if (complete) state = "done";
    return {
      id,
      label,
      state,
      dateLabel: !skipped && date ? (dateStyle === "weekday" ? weekdayDate(date) : dateStyle === "stamp" ? shortDate(date, true) : shortDate(date)) : null,
      detail: skipped ? null : detail,
    };
  }

  const steps: ProgressStep[] = [
    step("quoted", "Quoted", quoted || accepted, skipQuote, quotedDate, "day", quoteDraft ? "Draft, not sent" : null),
    step("accepted", "Accepted", accepted, skipAccepted, acceptedDate, "weekday", null),
    step("scheduled", "Scheduled", scheduled != null || done, false, scheduled, "weekday", null),
    step("done", "Done", done, false, completed, "day", null),
    step(
      "invoiced",
      "Invoiced",
      invoiceSent || paid,
      false,
      invoicedDate,
      "stamp",
      invoiceDraft ? "Draft, not sent" : null,
    ),
    step("paid", "Paid", paid, false, paidDate, "day", !paid && due != null && due > 0 && latestInvoice ? `${formatNzd(due)} due` : null),
  ];

  const currentIndex = steps.findIndex((item) => item.state !== "done" && item.state !== "skipped");
  if (currentIndex >= 0) steps[currentIndex].state = "current";

  const started = asDate(job.receivedAt) || asDate(job.createdAt);
  const summaryBits: string[] = [];
  if (started) {
    const days = daysBetween(started, now);
    if (days <= 0) summaryBits.push("enquiry today");
    else if (days === 1) summaryBits.push("1 day from enquiry");
    else summaryBits.push(`${days} days from enquiry`);
  }
  if (completed) {
    const ago = daysBetween(completed, now);
    if (ago === 0) summaryBits.push("finished today");
    else if (ago === 1) summaryBits.push("finished yesterday");
    else summaryBits.push(`finished ${shortDate(completed)}`);
  } else if (scheduled && daysBetween(now, scheduled) > 0) {
    summaryBits.push(`on site ${weekdayDate(scheduled)}`);
  } else if (status === "work_order") {
    summaryBits.push("in progress");
  }

  const next = nextAction({
    customer,
    quoteDraft,
    anyProposal,
    sentProposal,
    accepted,
    scheduled: scheduled != null,
    done,
    latestInvoice,
    invoiceDraft,
    invoiceSent,
    paid,
    invoiceNumber,
    hasLines: latestInvoice ? invoiceHasLines(latestInvoice) || (invoiceAmount != null && invoiceAmount > 0) : false,
  });

  return {
    summary: summaryBits.join(" · "),
    steps,
    next,
  };
}

function nextAction(input: {
  customer: string;
  quoteDraft: boolean;
  anyProposal: Record<string, unknown> | undefined;
  sentProposal: Record<string, unknown> | undefined;
  accepted: boolean;
  scheduled: boolean;
  done: boolean;
  latestInvoice: Record<string, unknown> | undefined;
  invoiceDraft: boolean;
  invoiceSent: boolean;
  paid: boolean;
  invoiceNumber: string;
  hasLines: boolean;
}): JobNextAction {
  const quoteNumber = textOf(input.anyProposal?.proposalNumber) || textOf(input.sentProposal?.proposalNumber);
  if (input.invoiceDraft && input.latestInvoice) {
    const number = input.invoiceNumber ? `#${input.invoiceNumber}` : "";
    if (!input.hasLines) {
      return {
        text: `Add line items to invoice ${number} and send it to ${input.customer}`.replace(/\s+/g, " ").trim(),
        button: "Open invoice",
        action: "invoice",
        invoiceNumber: input.invoiceNumber || undefined,
      };
    }
    return {
      text: `Send invoice ${number} to ${input.customer}`.replace(/\s+/g, " ").trim(),
      button: "Open invoice",
      action: "invoice",
      invoiceNumber: input.invoiceNumber || undefined,
    };
  }
  if (input.invoiceSent && !input.paid) {
    return {
      text: "Chase payment",
      button: "Open invoice",
      action: "invoice",
      invoiceNumber: input.invoiceNumber || undefined,
    };
  }
  if (input.done && !input.latestInvoice && !input.paid) {
    return { text: `Invoice the job for ${input.customer}`, button: "New invoice", action: "invoice" };
  }
  if (input.accepted && !input.scheduled && !input.done) {
    return { text: "Schedule the job", button: "Schedule", action: "schedule" };
  }
  if (input.quoteDraft) {
    return { text: "Send quote", button: "Open quote", action: "quote", quoteNumber: quoteNumber || undefined };
  }
  if (!input.accepted && (input.sentProposal || input.anyProposal) && !input.done) {
    return { text: "Follow up on the quote", button: "Open quote", action: "quote", quoteNumber: quoteNumber || undefined };
  }
  if (!input.anyProposal && !input.accepted && !input.done) {
    return { text: "Send quote", button: "New quote", action: "quote" };
  }
  if (input.paid) {
    return { text: "Nothing waiting on this job", button: "Add a note", action: "note" };
  }
  return { text: "Add a note about where this job is at", button: "Add a note", action: "note" };
}
