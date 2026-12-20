/**
 * Native unanswered-lead / inbox alerts.
 *
 * A RUN_CRONS worker scans each opted-in business, finds inbox threads and new
 * leads whose latest customer message has had no staff reply past the SLA, and
 * emails or texts the owner. Check Now uses the same scan with dryRun so nothing
 * is sent. Customers are never messaged from this path.
 *
 * Reads and writes go through the owner connection filtered by business id.
 * Cron callers wrap storage helpers in runWithBusiness.
 */
import { and, eq, inArray } from "drizzle-orm";
import { ownerDb, pool } from "./db";
import { storage } from "./storage";
import { runWithBusiness } from "./tenancy/tenantStore";
import { smsService } from "./services/smsService";
import { emailService } from "./services/emailService";
import { APP_URL } from "./config/appUrl";
import * as schema from "@shared/schema";
import {
  buildAlertDigest,
  isWithinBusinessHours,
  planUnansweredScan,
  settingsFromAlertRow,
  type AlertLogRow,
  type UnansweredAlertSettingsView,
  type UnansweredConversation,
  type UnansweredItem,
  type UnansweredLead,
  type UnansweredMessage,
} from "@shared/unansweredAlerts";

export const UNANSWERED_ALERT_JOB = "unansweredLeadInboxAlerts";
const SCAN_INTERVAL_MS = 15 * 60 * 1000;

export type UnansweredAlertSettings = UnansweredAlertSettingsView;

export type UnansweredScanResult = {
  unanswered: UnansweredItem[];
  toAlert: UnansweredItem[];
  dryRun: boolean;
  skippedReason: string | null;
  slaMinutes: number;
  alertsEnabled: boolean;
  withinSendWindow: boolean;
};

export function settingsFromRow(row: schema.BusinessSettings | undefined): UnansweredAlertSettings {
  return settingsFromAlertRow(row);
}

async function loadTenantSnapshot(businessId: string): Promise<{
  conversations: UnansweredConversation[];
  messagesByConversation: Record<string, UnansweredMessage[]>;
  leads: UnansweredLead[];
  alertLog: AlertLogRow[];
}> {
  const conversationRows = await ownerDb
    .select()
    .from(schema.conversations)
    .where(eq(schema.conversations.businessId, businessId));

  const conversationIds = conversationRows.map((row) => row.id);
  const messageRows = conversationIds.length === 0
    ? []
    : await ownerDb
      .select()
      .from(schema.conversationMessages)
      .where(inArray(schema.conversationMessages.conversationId, conversationIds));

  const messagesByConversation: Record<string, UnansweredMessage[]> = {};
  for (const message of messageRows) {
    if (message.businessId && message.businessId !== businessId) continue;
    const list = messagesByConversation[message.conversationId] || [];
    list.push(message);
    messagesByConversation[message.conversationId] = list;
  }

  const leadRows = await ownerDb
    .select()
    .from(schema.leads)
    .where(and(eq(schema.leads.businessId, businessId), eq(schema.leads.status, "new")));

  let alertLog: AlertLogRow[] = [];
  try {
    const logRows = await ownerDb
      .select()
      .from(schema.unansweredAlertLog)
      .where(eq(schema.unansweredAlertLog.businessId, businessId));
    alertLog = logRows.map((row) => ({
      businessId: row.businessId,
      conversationId: row.conversationId,
      leadId: row.leadId,
      inboundMessageId: row.inboundMessageId,
    }));
  } catch (error) {
    console.warn("[unansweredAlerts] alert log unavailable:", error instanceof Error ? error.message : error);
  }

  return {
    conversations: conversationRows,
    messagesByConversation,
    leads: leadRows,
    alertLog,
  };
}

export async function scanBusinessUnanswered(
  businessId: string,
  options: { dryRun?: boolean; now?: Date } = {},
): Promise<UnansweredScanResult> {
  const now = options.now ?? new Date();
  const settingsRow = await storage.getBusinessSettingsForBusiness(businessId);
  const settings = settingsFromRow(settingsRow);
  const snapshot = await loadTenantSnapshot(businessId);
  const withinSendWindow = isWithinBusinessHours(now, settings.hours);
  const plan = planUnansweredScan({
    businessId,
    conversations: snapshot.conversations,
    messagesByConversation: snapshot.messagesByConversation,
    leads: snapshot.leads,
    now,
    slaMinutes: settings.slaMinutes,
    hours: settings.hours,
    alertLog: snapshot.alertLog,
    dryRun: options.dryRun === true,
    alertsEnabled: settings.enabled,
    withinSendWindow,
  });
  return {
    ...plan,
    slaMinutes: settings.slaMinutes,
    alertsEnabled: settings.enabled,
    withinSendWindow,
  };
}

async function claimAlert(businessId: string, item: UnansweredItem): Promise<boolean> {
  try {
    if (item.kind === "conversation") {
      const result = await pool.query(
        `INSERT INTO unanswered_alert_log (business_id, conversation_id, lead_id, inbound_message_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [businessId, item.conversationId, item.leadId, item.inboundMessageId],
      );
      return (result.rowCount ?? 0) > 0;
    }
    const result = await pool.query(
      `INSERT INTO unanswered_alert_log (business_id, conversation_id, lead_id, inbound_message_id)
       VALUES ($1, NULL, $2, NULL)
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [businessId, item.leadId],
    );
    return (result.rowCount ?? 0) > 0;
  } catch (error) {
    console.error("[unansweredAlerts] claim failed:", error);
    return false;
  }
}

async function deliverDigest(
  businessId: string,
  settings: UnansweredAlertSettings,
  items: UnansweredItem[],
): Promise<void> {
  const digest = buildAlertDigest(items, settings.businessName);
  const inboxUrl = `${APP_URL}/inbox`;
  const text = `${digest.text}\n\n${inboxUrl}`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#222;">
    <p>${digest.text.replace(/\n/g, "<br>")}</p>
    <p><a href="${inboxUrl}">Open Inbox</a></p>
  </div>`;

  if ((settings.channel === "email" || settings.channel === "both") && settings.email) {
    await emailService.sendEmail({
      to: settings.email,
      fromName: settings.businessName,
      subject: digest.subject,
      text,
      html,
    });
  }
  if ((settings.channel === "sms" || settings.channel === "both") && settings.phone) {
    await smsService.sendSMS({
      to: settings.phone,
      message: digest.sms,
      businessId,
      feature: "unanswered_alert",
    });
  }

  await storage.createNotification({
    title: digest.subject,
    message: `${items.length} unanswered ${items.length === 1 ? "enquiry needs" : "enquiries need"} a reply.`,
    type: "unanswered_inbox",
    priority: "high",
    isRead: false,
    actionUrl: items.length === 1 ? items[0].href : "/inbox",
    metadata: {
      conversationId: items.length === 1 ? items[0].conversationId : undefined,
      count: items.length,
    },
  });
}

export async function runUnansweredAlertsForBusiness(
  businessId: string,
  options: { dryRun?: boolean; now?: Date } = {},
): Promise<UnansweredScanResult> {
  return runWithBusiness(businessId, async () => {
    const scan = await scanBusinessUnanswered(businessId, options);
    if (options.dryRun || scan.toAlert.length === 0) return scan;

    const claimed: UnansweredItem[] = [];
    for (const item of scan.toAlert) {
      if (await claimAlert(businessId, item)) claimed.push(item);
    }
    if (claimed.length === 0) {
      return { ...scan, toAlert: [], skippedReason: "nothing_new" };
    }

    const settingsRow = await storage.getBusinessSettingsForBusiness(businessId);
    await deliverDigest(businessId, settingsFromRow(settingsRow), claimed);
    return { ...scan, toAlert: claimed };
  });
}

export async function runUnansweredLeadInboxAlerts(now = new Date()): Promise<void> {
  const businesses = await storage.listBusinesses();
  for (const business of businesses) {
    try {
      const settings = settingsFromRow(await storage.getBusinessSettingsForBusiness(business.id));
      if (!settings.enabled) continue;
      await runUnansweredAlertsForBusiness(business.id, { now });
    } catch (error) {
      console.error(`[unansweredAlerts] ${business.id} failed:`, error);
    }
  }
}

let timer: ReturnType<typeof setInterval> | null = null;

export function startUnansweredAlertWorker(): void {
  if (timer) return;
  const tick = () => {
    runUnansweredLeadInboxAlerts().catch((err) =>
      console.error("[unansweredAlerts] scan error:", err),
    );
  };
  timer = setInterval(tick, SCAN_INTERVAL_MS);
  setTimeout(tick, 90 * 1000);
  console.log("[unansweredAlerts] worker started (every 15 minutes, opted-in businesses only)");
}

export async function listInboxUnanswered(businessId: string, now = new Date()): Promise<UnansweredItem[]> {
  const scan = await scanBusinessUnanswered(businessId, { dryRun: true, now });
  return scan.unanswered;
}
