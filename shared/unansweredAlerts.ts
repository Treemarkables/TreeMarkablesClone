/**
 * Unanswered lead / inbox detection.
 *
 * Pure helpers so the SLA check, auto-ack ignore, noise filter, business-hours
 * clock, and alert dedupe can be unit-tested without a database. The background
 * worker and Check Now preview both call these functions.
 */

import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export const NZ_TIMEZONE = "Pacific/Auckland";

export const DEFAULT_SLA_MINUTES = 120;

export const RESOLVED_CONVERSATION_STATUSES = ["closed", "archived", "converted"] as const;

export const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

export type DayHours = { enabled: boolean; start: string; end: string };
export type BusinessHours = Record<WeekdayKey, DayHours>;

export const DEFAULT_BUSINESS_HOURS: BusinessHours = {
  sun: { enabled: false, start: "08:00", end: "18:00" },
  mon: { enabled: true, start: "08:00", end: "18:00" },
  tue: { enabled: true, start: "08:00", end: "18:00" },
  wed: { enabled: true, start: "08:00", end: "18:00" },
  thu: { enabled: true, start: "08:00", end: "18:00" },
  fri: { enabled: true, start: "08:00", end: "18:00" },
  sat: { enabled: false, start: "08:00", end: "18:00" },
};

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export type UnansweredMessage = {
  id: string;
  businessId?: string | null;
  conversationId?: string | null;
  type?: string | null;
  content?: string | null;
  direction?: string | null;
  fromName?: string | null;
  fromContact?: string | null;
  subject?: string | null;
  platform?: string | null;
  metadata?: unknown;
  createdAt?: Date | string | null;
};

export type UnansweredConversation = {
  id: string;
  businessId?: string | null;
  title?: string | null;
  status?: string | null;
  source?: string | null;
  leadId?: string | null;
  customerId?: string | null;
  lastMessageAt?: Date | string | null;
  isActive?: boolean | null;
  customerName?: string | null;
};

export type UnansweredLead = {
  id: string;
  businessId?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  status?: string | null;
  source?: string | null;
  createdAt?: Date | string | null;
};

export type UnansweredItem = {
  kind: "conversation" | "lead";
  id: string;
  businessId: string;
  title: string;
  source: string;
  waitingSince: string;
  waitingMinutes: number;
  preview: string;
  conversationId: string | null;
  leadId: string | null;
  inboundMessageId: string | null;
  href: string;
};

export type AlertLogRow = {
  businessId: string;
  conversationId: string | null;
  leadId: string | null;
  inboundMessageId: string | null;
};

const ACK_PHRASES = [
  "we've received your inquiry",
  "we have received your inquiry",
  "we've received your enquiry",
  "we have received your enquiry",
  "thanks for getting in touch",
  "thank you for your inquiry",
  "thank you for your enquiry",
  "auto-reply email sent",
  "auto-reply sms sent",
];

const NOISE_FROM = /(?:^|[<\s])(?:no-?reply|noreply|mailer-daemon|newsletter|notifications?|bounce|donotreply)@/i;

function asDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function metadataRecord(metadata: unknown): Record<string, unknown> | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  return metadata as Record<string, unknown>;
}

function textBlob(message: UnansweredMessage): string {
  return `${message.subject || ""}\n${message.content || ""}`.toLowerCase();
}

export function parseBusinessHours(raw: unknown): BusinessHours {
  const source = raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
  const parsed = { ...DEFAULT_BUSINESS_HOURS };
  for (const key of WEEKDAY_KEYS) {
    const day = source[key];
    if (!day || typeof day !== "object" || Array.isArray(day)) continue;
    const row = day as Record<string, unknown>;
    const start = typeof row.start === "string" && HHMM.test(row.start) ? row.start : parsed[key].start;
    const end = typeof row.end === "string" && HHMM.test(row.end) ? row.end : parsed[key].end;
    parsed[key] = {
      enabled: typeof row.enabled === "boolean" ? row.enabled : parsed[key].enabled,
      start,
      end,
    };
  }
  return parsed;
}

export function clampSlaMinutes(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_SLA_MINUTES;
  return Math.min(7 * 24 * 60, Math.max(15, Math.round(n)));
}

function weekdayKey(date: Date, timeZone: string): WeekdayKey {
  const short = formatInTimeZone(date, timeZone, "EEE").toLowerCase();
  if (short.startsWith("sun")) return "sun";
  if (short.startsWith("mon")) return "mon";
  if (short.startsWith("tue")) return "tue";
  if (short.startsWith("wed")) return "wed";
  if (short.startsWith("thu")) return "thu";
  if (short.startsWith("fri")) return "fri";
  return "sat";
}

function nzDateString(date: Date, timeZone: string): string {
  return formatInTimeZone(date, timeZone, "yyyy-MM-dd");
}

function addNzDays(dateStr: string, days: number): string {
  const utc = fromZonedTime(`${dateStr}T12:00:00`, NZ_TIMEZONE);
  utc.setUTCDate(utc.getUTCDate() + days);
  return formatInTimeZone(utc, NZ_TIMEZONE, "yyyy-MM-dd");
}

function windowBounds(dateStr: string, day: DayHours, timeZone: string): { start: Date; end: Date } | null {
  if (!day.enabled) return null;
  const start = fromZonedTime(`${dateStr}T${day.start}:00`, timeZone);
  const end = fromZonedTime(`${dateStr}T${day.end}:00`, timeZone);
  if (!(end.getTime() > start.getTime())) return null;
  return { start, end };
}

export function isWithinBusinessHours(
  now: Date,
  hours: BusinessHours = DEFAULT_BUSINESS_HOURS,
  timeZone: string = NZ_TIMEZONE,
): boolean {
  const key = weekdayKey(now, timeZone);
  const bounds = windowBounds(nzDateString(now, timeZone), hours[key], timeZone);
  if (!bounds) return false;
  const t = now.getTime();
  return t >= bounds.start.getTime() && t < bounds.end.getTime();
}

/**
 * Minutes of overlap between [from, to] and the configured business-hours
 * windows. Overnight and weekend gaps do not count toward the SLA.
 */
export function businessMinutesBetween(
  from: Date,
  to: Date,
  hours: BusinessHours = DEFAULT_BUSINESS_HOURS,
  timeZone: string = NZ_TIMEZONE,
): number {
  if (!(to.getTime() > from.getTime())) return 0;
  let totalMs = 0;
  let cursor = nzDateString(from, timeZone);
  const last = nzDateString(to, timeZone);
  for (let i = 0; i < 400; i++) {
    const key = weekdayKey(fromZonedTime(`${cursor}T12:00:00`, timeZone), timeZone);
    const bounds = windowBounds(cursor, hours[key], timeZone);
    if (bounds) {
      const start = Math.max(bounds.start.getTime(), from.getTime());
      const end = Math.min(bounds.end.getTime(), to.getTime());
      if (end > start) totalMs += end - start;
    }
    if (cursor === last) break;
    cursor = addNzDays(cursor, 1);
  }
  return Math.floor(totalMs / 60000);
}

export function isResolvedConversation(conversation: UnansweredConversation): boolean {
  if (conversation.isActive === false) return true;
  const status = (conversation.status || "").toLowerCase();
  return (RESOLVED_CONVERSATION_STATUSES as readonly string[]).includes(status);
}

export function isAutomatedAcknowledgement(message: UnansweredMessage): boolean {
  const meta = metadataRecord(message.metadata);
  if (meta?.autoReply === true || meta?.auto_reply === true) return true;
  const fromName = (message.fromName || "").trim().toLowerCase();
  if (message.direction === "outbound" && (fromName === "system" || fromName === "auto-reply")) {
    return true;
  }
  const blob = textBlob(message);
  return ACK_PHRASES.some((phrase) => blob.includes(phrase));
}

export function isNoiseMessage(message: UnansweredMessage): boolean {
  const type = (message.type || "").toLowerCase();
  if (type === "note" || type === "system") return true;
  const meta = metadataRecord(message.metadata);
  if (meta?.isBulkMail === true || meta?.bulkMail === true || meta?.newsletter === true) return true;
  const from = `${message.fromName || ""} ${message.fromContact || ""}`;
  if (NOISE_FROM.test(from) || /no-?reply|mailer-daemon/i.test(message.fromContact || "")) return true;
  const blob = textBlob(message);
  if (blob.includes("list-unsubscribe") || /\bunsubscribe\b/.test(blob) && /\b(newsletter|mailing list|view in browser)\b/.test(blob)) {
    return true;
  }
  return false;
}

export function isStaffReply(message: UnansweredMessage): boolean {
  if ((message.direction || "").toLowerCase() !== "outbound") return false;
  if (isAutomatedAcknowledgement(message)) return false;
  const type = (message.type || "").toLowerCase();
  if (type === "note" || type === "system") return false;
  return true;
}

export function isCustomerInbound(message: UnansweredMessage): boolean {
  if ((message.direction || "").toLowerCase() !== "inbound") return false;
  if (isNoiseMessage(message)) return false;
  if (isAutomatedAcknowledgement(message)) return false;
  return true;
}

function sortMessages(messages: UnansweredMessage[]): UnansweredMessage[] {
  return [...messages].sort((a, b) => {
    const at = asDate(a.createdAt)?.getTime() ?? 0;
    const bt = asDate(b.createdAt)?.getTime() ?? 0;
    return at - bt;
  });
}

function previewText(message: UnansweredMessage | null, fallback: string): string {
  const raw = (message?.content || fallback || "").replace(/\s+/g, " ").trim();
  if (raw.length <= 140) return raw;
  return `${raw.slice(0, 137)}...`;
}

export function detectUnansweredConversation(input: {
  conversation: UnansweredConversation;
  messages: UnansweredMessage[];
  now: Date;
  slaMinutes: number;
  hours?: BusinessHours;
  timeZone?: string;
  businessId: string;
}): UnansweredItem | null {
  const { conversation, now, businessId } = input;
  if (conversation.businessId && conversation.businessId !== businessId) return null;
  if (isResolvedConversation(conversation)) return null;

  const hours = input.hours ?? DEFAULT_BUSINESS_HOURS;
  const timeZone = input.timeZone ?? NZ_TIMEZONE;
  const slaMinutes = clampSlaMinutes(input.slaMinutes);
  const messages = sortMessages(input.messages.filter((m) => !m.businessId || m.businessId === businessId));

  let lastInbound: UnansweredMessage | null = null;
  for (const message of messages) {
    if (isCustomerInbound(message)) lastInbound = message;
  }
  if (!lastInbound) return null;

  const inboundAt = asDate(lastInbound.createdAt);
  if (!inboundAt) return null;

  const replied = messages.some((message) => {
    if (!isStaffReply(message)) return false;
    const at = asDate(message.createdAt);
    return !!at && at.getTime() > inboundAt.getTime();
  });
  if (replied) return null;

  const waitingMinutes = businessMinutesBetween(inboundAt, now, hours, timeZone);
  if (waitingMinutes < slaMinutes) return null;

  return {
    kind: "conversation",
    id: conversation.id,
    businessId,
    title: conversation.customerName || conversation.title || "Inbox conversation",
    source: conversation.source || lastInbound.platform || "inbox",
    waitingSince: inboundAt.toISOString(),
    waitingMinutes,
    preview: previewText(lastInbound, conversation.title || ""),
    conversationId: conversation.id,
    leadId: conversation.leadId || null,
    inboundMessageId: lastInbound.id,
    href: `/conversation/${conversation.id}`,
  };
}

export function detectUnansweredLead(input: {
  lead: UnansweredLead;
  conversations: UnansweredConversation[];
  now: Date;
  slaMinutes: number;
  hours?: BusinessHours;
  timeZone?: string;
  businessId: string;
}): UnansweredItem | null {
  const { lead, now, businessId } = input;
  if (lead.businessId && lead.businessId !== businessId) return null;
  const status = (lead.status || "").toLowerCase();
  if (status !== "new") return null;

  const linked = input.conversations.some(
    (conversation) =>
      conversation.leadId === lead.id &&
      (!conversation.businessId || conversation.businessId === businessId),
  );
  if (linked) return null;

  const createdAt = asDate(lead.createdAt);
  if (!createdAt) return null;
  const hours = input.hours ?? DEFAULT_BUSINESS_HOURS;
  const timeZone = input.timeZone ?? NZ_TIMEZONE;
  const waitingMinutes = businessMinutesBetween(createdAt, now, hours, timeZone);
  if (waitingMinutes < clampSlaMinutes(input.slaMinutes)) return null;

  const contact = lead.email || lead.phone || "";
  return {
    kind: "lead",
    id: lead.id,
    businessId,
    title: lead.name || "New lead",
    source: lead.source || "lead",
    waitingSince: createdAt.toISOString(),
    waitingMinutes,
    preview: contact ? `New lead ${contact}` : "New lead waiting for a first reply",
    conversationId: null,
    leadId: lead.id,
    inboundMessageId: null,
    href: "/inbox",
  };
}

export function alertDedupeKey(item: Pick<UnansweredItem, "kind" | "id" | "inboundMessageId">): string {
  if (item.kind === "conversation") {
    return `conversation:${item.id}:${item.inboundMessageId || "none"}`;
  }
  return `lead:${item.id}`;
}

export function alreadyAlerted(item: UnansweredItem, log: AlertLogRow[], businessId: string): boolean {
  return log.some((row) => {
    if (row.businessId !== businessId) return false;
    if (item.kind === "conversation") {
      return row.conversationId === item.conversationId && row.inboundMessageId === item.inboundMessageId;
    }
    return row.leadId === item.leadId && !row.conversationId;
  });
}

export function itemsNeedingAlert(
  items: UnansweredItem[],
  log: AlertLogRow[],
  businessId: string,
): UnansweredItem[] {
  return items.filter((item) => item.businessId === businessId && !alreadyAlerted(item, log, businessId));
}

export function planUnansweredScan(input: {
  businessId: string;
  conversations: UnansweredConversation[];
  messagesByConversation: Record<string, UnansweredMessage[]>;
  leads: UnansweredLead[];
  now: Date;
  slaMinutes: number;
  hours?: BusinessHours;
  timeZone?: string;
  alertLog?: AlertLogRow[];
  dryRun?: boolean;
  alertsEnabled?: boolean;
  withinSendWindow?: boolean;
}): {
  unanswered: UnansweredItem[];
  toAlert: UnansweredItem[];
  dryRun: boolean;
  skippedReason: string | null;
} {
  const unanswered: UnansweredItem[] = [];
  for (const conversation of input.conversations) {
    const item = detectUnansweredConversation({
      conversation,
      messages: input.messagesByConversation[conversation.id] || [],
      now: input.now,
      slaMinutes: input.slaMinutes,
      hours: input.hours,
      timeZone: input.timeZone,
      businessId: input.businessId,
    });
    if (item) unanswered.push(item);
  }
  for (const lead of input.leads) {
    const item = detectUnansweredLead({
      lead,
      conversations: input.conversations,
      now: input.now,
      slaMinutes: input.slaMinutes,
      hours: input.hours,
      timeZone: input.timeZone,
      businessId: input.businessId,
    });
    if (item) unanswered.push(item);
  }
  unanswered.sort((a, b) => b.waitingMinutes - a.waitingMinutes);

  const dryRun = input.dryRun === true;
  if (dryRun) {
    return { unanswered, toAlert: [], dryRun: true, skippedReason: "preview" };
  }
  if (input.alertsEnabled === false) {
    return { unanswered, toAlert: [], dryRun: false, skippedReason: "disabled" };
  }
  if (input.withinSendWindow === false) {
    return { unanswered, toAlert: [], dryRun: false, skippedReason: "quiet_hours" };
  }
  const toAlert = itemsNeedingAlert(unanswered, input.alertLog || [], input.businessId);
  return {
    unanswered,
    toAlert,
    dryRun: false,
    skippedReason: toAlert.length === 0 ? "nothing_new" : null,
  };
}

export type UnansweredAlertSettingsView = {
  enabled: boolean;
  slaMinutes: number;
  channel: "email" | "sms" | "both";
  email: string;
  phone: string;
  hours: BusinessHours;
  businessName: string;
};

export function settingsFromAlertRow(row: {
  unansweredAlertsEnabled?: boolean | null;
  unansweredAlertSlaMinutes?: number | null;
  unansweredAlertChannel?: string | null;
  unansweredAlertEmail?: string | null;
  unansweredAlertPhone?: string | null;
  unansweredAlertHours?: unknown;
  businessEmail?: string | null;
  businessPhone?: string | null;
  businessName?: string | null;
} | undefined): UnansweredAlertSettingsView {
  const channel = row?.unansweredAlertChannel === "sms" || row?.unansweredAlertChannel === "both"
    ? row.unansweredAlertChannel
    : "email";
  return {
    enabled: row?.unansweredAlertsEnabled === true,
    slaMinutes: clampSlaMinutes(row?.unansweredAlertSlaMinutes ?? DEFAULT_SLA_MINUTES),
    channel,
    email: (row?.unansweredAlertEmail || row?.businessEmail || "").trim(),
    phone: (row?.unansweredAlertPhone || row?.businessPhone || "").trim(),
    hours: parseBusinessHours(row?.unansweredAlertHours),
    businessName: row?.businessName || "Your business",
  };
}

export function formatWaitingLabel(waitingMinutes: number): string {
  if (waitingMinutes < 60) return `${waitingMinutes} min`;
  const hours = Math.floor(waitingMinutes / 60);
  const minutes = waitingMinutes % 60;
  if (hours < 24) return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours ? `${days}d ${remHours}h` : `${days}d`;
}

export function buildAlertDigest(items: UnansweredItem[], businessName: string): { subject: string; text: string; sms: string } {
  const count = items.length;
  const subject = count === 1
    ? `Unanswered enquiry waiting — ${items[0].title}`
    : `${count} unanswered enquiries waiting`;
  const lines = items.slice(0, 12).map((item) => {
    return `- ${item.title} (${item.source}, waiting ${formatWaitingLabel(item.waitingMinutes)}): ${item.preview}`;
  });
  if (items.length > 12) lines.push(`- and ${items.length - 12} more`);
  const text = [
    `${businessName}: ${count} customer ${count === 1 ? "enquiry has" : "enquiries have"} sat unanswered past your reply SLA.`,
    "",
    ...lines,
    "",
    "Open Inbox in Inflow to reply. This alert never messages the customer.",
  ].join("\n");
  const sms = count === 1
    ? `${businessName}: unanswered enquiry from ${items[0].title}, waiting ${formatWaitingLabel(items[0].waitingMinutes)}. Open Inbox to reply.`
    : `${businessName}: ${count} unanswered enquiries waiting past your reply SLA. Open Inbox to reply.`;
  return { subject, text, sms };
}
