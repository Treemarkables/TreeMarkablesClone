/**
 * Facebook Page Messenger ↔ Inflow unified inbox.
 *
 * Inbound Meta webhooks land in `conversations` + `conversation_messages`
 * with platform `facebook_messenger`. Staff replies go out through the
 * Graph Send API. Missing env vars never throw at import/startup.
 */
import { createHmac, timingSafeEqual } from "crypto";
import {
  facebookGraphUrl,
  readFacebookPageAccessToken,
  redactFacebookSecrets,
} from "../config/facebookGraph";
import { APP_URL } from "../config/appUrl";
import { runWithBusiness } from "../tenancy/tenantStore";

export const FACEBOOK_MESSENGER_PLATFORM = "facebook_messenger";
export const FACEBOOK_MESSENGER_SOURCE = "facebook_messenger";
export const TREEMARKABLES_FACEBOOK_PAGE_ID = "106756807493773";
export const FACEBOOK_MESSENGER_WEBHOOK_PATH = "/api/webhooks/facebook-messenger";

export const MESSENGER_WEBHOOK_PATHS = [
  FACEBOOK_MESSENGER_WEBHOOK_PATH,
  "/api/webhooks/facebook/messenger",
  "/api/webhooks/messenger",
] as const;

export interface MessengerConfig {
  pageId: string;
  pageAccessToken: string;
  appSecret: string;
  verifyToken: string;
}

export interface MessengerConversation {
  id: string;
  title: string | null;
  source: string | null;
  unreadCount: number | null;
  customerId?: string | null;
}

export interface MessengerStoredMessage {
  id: string;
  conversationId: string;
  externalId: string | null;
  direction: string;
  platform: string | null;
}

export interface MessengerStore {
  findMessageByExternalId(externalId: string): Promise<MessengerStoredMessage | null>;
  findOpenConversationByPsid(psid: string): Promise<MessengerConversation | null>;
  createConversation(input: {
    title: string;
    source: string;
    lastMessageBy: string;
    businessId?: string;
  }): Promise<MessengerConversation>;
  updateConversation(id: string, updates: { title?: string }): Promise<void>;
  createMessage(input: {
    conversationId: string;
    content: string;
    direction: "inbound" | "outbound";
    fromName?: string | null;
    fromContact?: string | null;
    toName?: string | null;
    toContact?: string | null;
    platform: string;
    externalId?: string | null;
    attachments?: string[];
    metadata?: Record<string, unknown>;
    deliveryStatus?: string | null;
    staffId?: string | null;
    businessId?: string;
  }): Promise<MessengerStoredMessage>;
  notifyNewConversation(conversation: MessengerConversation): Promise<void>;
  notifyConversationReply(conversation: MessengerConversation, preview: string, messageId?: string): Promise<void>;
}

export interface MessengerGraph {
  fetchProfileName(psid: string, pageAccessToken: string): Promise<string | null>;
  sendText(input: {
    pageId: string;
    pageAccessToken: string;
    recipientPsid: string;
    text: string;
  }): Promise<{ ok: boolean; messageId?: string; error?: string }>;
}

export interface ProcessMessengerResult {
  processed: number;
  duplicates: number;
  echoesStored: number;
  echoesSkipped: number;
  skipped: number;
}

function trimEnv(value: string | undefined): string {
  return (value ?? "").trim();
}

export function readMessengerConfig(env: NodeJS.ProcessEnv = process.env): MessengerConfig {
  const pageId =
    trimEnv(env.META_PAGE_ID) ||
    trimEnv(env.FACEBOOK_PAGE_ID) ||
    TREEMARKABLES_FACEBOOK_PAGE_ID;
  const pageAccessToken = readFacebookPageAccessToken(env).token;
  const appSecret = trimEnv(env.META_APP_SECRET) || trimEnv(env.FACEBOOK_APP_SECRET);
  const verifyToken =
    trimEnv(env.META_WEBHOOK_VERIFY_TOKEN) ||
    trimEnv(env.FACEBOOK_WEBHOOK_VERIFY_TOKEN) ||
    trimEnv(env.FACEBOOK_VERIFY_TOKEN);
  return { pageId, pageAccessToken, appSecret, verifyToken };
}

export function messengerWebhookCallbackUrl(appUrl: string = APP_URL): string {
  return `${appUrl.replace(/\/$/, "")}${FACEBOOK_MESSENGER_WEBHOOK_PATH}`;
}

export function messengerSetupStatus(env: NodeJS.ProcessEnv = process.env, appUrl: string = APP_URL) {
  const config = readMessengerConfig(env);
  return {
    pageId: config.pageId,
    pageIdConfigured: Boolean(trimEnv(env.META_PAGE_ID) || trimEnv(env.FACEBOOK_PAGE_ID) || config.pageId),
    pageAccessTokenConfigured: Boolean(config.pageAccessToken),
    appSecretConfigured: Boolean(config.appSecret),
    verifyTokenConfigured: Boolean(config.verifyToken),
    webhookCallbackUrl: messengerWebhookCallbackUrl(appUrl),
    webhookPath: FACEBOOK_MESSENGER_WEBHOOK_PATH,
    envVars: [
      "META_PAGE_ID",
      "META_PAGE_ACCESS_TOKEN",
      "META_APP_SECRET",
      "META_WEBHOOK_VERIFY_TOKEN",
    ],
    ready:
      Boolean(config.pageAccessToken) &&
      Boolean(config.appSecret) &&
      Boolean(config.verifyToken),
  };
}

export function verifyMessengerWebhookChallenge(
  query: Record<string, unknown>,
  verifyToken: string,
): { ok: true; challenge: string } | { ok: false } {
  const mode = query["hub.mode"];
  const token = query["hub.verify_token"];
  const challenge = query["hub.challenge"];
  if (
    mode === "subscribe" &&
    typeof token === "string" &&
    verifyToken &&
    token === verifyToken &&
    (typeof challenge === "string" || typeof challenge === "number")
  ) {
    return { ok: true, challenge: String(challenge) };
  }
  return { ok: false };
}

export function verifyMessengerSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined,
  appSecret: string,
): { ok: true } | { ok: false; reason: "not_configured" | "invalid" } {
  if (!appSecret) return { ok: false, reason: "not_configured" };
  if (!rawBody || !signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return { ok: false, reason: "invalid" };
  }
  const expected = "sha256=" + createHmac("sha256", appSecret).update(rawBody).digest("hex");
  try {
    const a = Buffer.from(signatureHeader);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { ok: false, reason: "invalid" };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "invalid" };
  }
}

export function signMessengerBody(rawBody: Buffer | string, appSecret: string): string {
  const buf = typeof rawBody === "string" ? Buffer.from(rawBody) : rawBody;
  return "sha256=" + createHmac("sha256", appSecret).update(buf).digest("hex");
}

interface MessengerAttachment {
  type?: string;
  payload?: { url?: string; title?: string };
}

interface MessengerEventMessage {
  mid?: string;
  text?: string;
  is_echo?: boolean;
  attachments?: MessengerAttachment[];
}

interface MessengerMessagingEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: MessengerEventMessage;
}

export function describeMessengerContent(message: MessengerEventMessage): {
  content: string;
  attachments: string[];
} {
  const attachments = (message.attachments ?? [])
    .map((item) => item.payload?.url)
    .filter((url): url is string => Boolean(url));
  const text = (message.text ?? "").trim();
  if (text) return { content: text, attachments };
  if (!message.attachments?.length) return { content: "", attachments };
  const labels = message.attachments.map((item) => {
    const type = (item.type || "attachment").toLowerCase();
    if (type === "image") return "[Image]";
    if (type === "video") return "[Video]";
    if (type === "audio") return "[Audio]";
    if (type === "file") return item.payload?.title ? `[File: ${item.payload.title}]` : "[File]";
    if (type === "location") return "[Location]";
    return "[Attachment]";
  });
  return { content: labels.join(" "), attachments };
}

export function isTreemarkablesPageId(pageId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const configured = trimEnv(env.META_PAGE_ID) || trimEnv(env.FACEBOOK_PAGE_ID);
  return pageId === TREEMARKABLES_FACEBOOK_PAGE_ID || (Boolean(configured) && pageId === configured);
}

export function createDefaultMessengerGraph(
  fetchImpl: typeof fetch = fetch,
  env: NodeJS.ProcessEnv = process.env,
): MessengerGraph {
  return {
    async fetchProfileName(psid, pageAccessToken) {
      if (!psid || !pageAccessToken) return null;
      try {
        const url = facebookGraphUrl(
          `${encodeURIComponent(psid)}?fields=name&access_token=${encodeURIComponent(pageAccessToken)}`,
          env,
        );
        const response = await fetchImpl(url, { signal: AbortSignal.timeout(8000) });
        if (!response.ok) return null;
        const profile = (await response.json()) as { name?: string };
        const name = profile.name?.trim();
        return name || null;
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        console.warn("Could not fetch Facebook sender profile:", redactFacebookSecrets(detail, pageAccessToken));
        return null;
      }
    },
    async sendText({ pageId, pageAccessToken, recipientPsid, text }) {
      if (!pageAccessToken) {
        return { ok: false, error: "META_PAGE_ACCESS_TOKEN is not configured" };
      }
      try {
        const url = facebookGraphUrl(`${encodeURIComponent(pageId)}/messages`, env);
        const response = await fetchImpl(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${pageAccessToken}`,
          },
          body: JSON.stringify({
            messaging_type: "RESPONSE",
            recipient: { id: recipientPsid },
            message: { text },
          }),
          signal: AbortSignal.timeout(10000),
        });
        const body = (await response.json().catch(() => ({}))) as {
          message_id?: string;
          error?: { message?: string };
        };
        if (!response.ok) {
          return {
            ok: false,
            error: redactFacebookSecrets(body.error?.message || `Graph API HTTP ${response.status}`, pageAccessToken),
          };
        }
        return { ok: true, messageId: body.message_id };
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        return { ok: false, error: redactFacebookSecrets(detail, pageAccessToken) };
      }
    },
  };
}

async function withResolvedBusiness<T>(businessId: string | undefined, fn: () => Promise<T>): Promise<T> {
  if (!businessId) return fn();
  return runWithBusiness(businessId, fn);
}

export async function processMessengerWebhookBody(
  body: unknown,
  options: {
    store: MessengerStore;
    graph?: MessengerGraph;
    env?: NodeJS.ProcessEnv;
    resolveBusinessId?: (pageId: string) => Promise<string | undefined>;
  },
): Promise<ProcessMessengerResult> {
  const result: ProcessMessengerResult = {
    processed: 0,
    duplicates: 0,
    echoesStored: 0,
    echoesSkipped: 0,
    skipped: 0,
  };
  const env = options.env ?? process.env;
  const config = readMessengerConfig(env);
  const store = options.store;
  const graph = options.graph ?? createDefaultMessengerGraph(fetch, env);

  if (!body || typeof body !== "object") return result;
  const payload = body as { object?: string; entry?: Array<{ id?: string; messaging?: MessengerMessagingEvent[] }> };
  if (payload.object !== "page" || !Array.isArray(payload.entry)) return result;

  for (const entry of payload.entry) {
    const pageId = (entry.id || config.pageId).trim();
    const businessId = options.resolveBusinessId
      ? await options.resolveBusinessId(pageId)
      : undefined;

    for (const event of entry.messaging ?? []) {
      const message = event.message;
      if (!message) {
        result.skipped += 1;
        continue;
      }

      const mid = message.mid?.trim() || "";
      const { content, attachments } = describeMessengerContent(message);
      if (!content && attachments.length === 0) {
        result.skipped += 1;
        continue;
      }

      if (mid) {
        const existing = await store.findMessageByExternalId(mid);
        if (existing) {
          result.duplicates += 1;
          if (message.is_echo) result.echoesSkipped += 1;
          continue;
        }
      }

      if (message.is_echo) {
        const customerPsid = event.recipient?.id?.trim();
        if (!customerPsid) {
          result.skipped += 1;
          continue;
        }
        await withResolvedBusiness(businessId, async () => {
          let conversation = await store.findOpenConversationByPsid(customerPsid);
          if (!conversation) {
            conversation = await store.createConversation({
              title: `Messenger ${customerPsid}`,
              source: FACEBOOK_MESSENGER_SOURCE,
              lastMessageBy: "staff",
              businessId,
            });
          }
          await store.createMessage({
            conversationId: conversation.id,
            content: content || "[Attachment]",
            direction: "outbound",
            fromName: "Facebook Page",
            fromContact: pageId,
            toContact: customerPsid,
            platform: FACEBOOK_MESSENGER_PLATFORM,
            externalId: mid || null,
            attachments,
            metadata: { psid: customerPsid, pageId, echo: true },
            deliveryStatus: "delivered",
            businessId,
          });
        });
        result.echoesStored += 1;
        result.processed += 1;
        continue;
      }

      const senderPsid = event.sender?.id?.trim();
      if (!senderPsid) {
        result.skipped += 1;
        continue;
      }

      let senderName = senderPsid;
      if (config.pageAccessToken) {
        const profileName = await graph.fetchProfileName(senderPsid, config.pageAccessToken);
        if (profileName) senderName = profileName;
      }

      await withResolvedBusiness(businessId, async () => {
        let conversation = await store.findOpenConversationByPsid(senderPsid);
        const isNew = !conversation;
        if (!conversation) {
          conversation = await store.createConversation({
            title: senderName,
            source: FACEBOOK_MESSENGER_SOURCE,
            lastMessageBy: "customer",
            businessId,
          });
          await store.notifyNewConversation(conversation);
        } else if (
          conversation.title &&
          (conversation.title === senderPsid || conversation.title.startsWith("Messenger ")) &&
          senderName !== senderPsid
        ) {
          await store.updateConversation(conversation.id, { title: senderName });
          conversation = { ...conversation, title: senderName };
        }

        const stored = await store.createMessage({
          conversationId: conversation.id,
          content: content || "[Attachment]",
          direction: "inbound",
          fromName: senderName,
          fromContact: senderPsid,
          toContact: pageId,
          platform: FACEBOOK_MESSENGER_PLATFORM,
          externalId: mid || null,
          attachments,
          metadata: { psid: senderPsid, pageId },
          businessId,
        });

        if (!isNew) {
          await store.notifyConversationReply(conversation, content || "[Attachment]", mid || stored.id);
        }
      });
      result.processed += 1;
    }
  }

  return result;
}

export async function sendFacebookMessengerText(
  input: {
    recipientPsid: string;
    text: string;
    pageId?: string;
  },
  options: {
    graph?: MessengerGraph;
    env?: NodeJS.ProcessEnv;
  } = {},
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const env = options.env ?? process.env;
  const config = readMessengerConfig(env);
  const graph = options.graph ?? createDefaultMessengerGraph(fetch, env);
  const pageId = (input.pageId || config.pageId).trim();
  if (!input.recipientPsid.trim() || !input.text.trim()) {
    return { ok: false, error: "Recipient and message text are required" };
  }
  if (!config.pageAccessToken) {
    return { ok: false, error: "META_PAGE_ACCESS_TOKEN is not configured" };
  }
  return graph.sendText({
    pageId,
    pageAccessToken: config.pageAccessToken,
    recipientPsid: input.recipientPsid.trim(),
    text: input.text,
  });
}
