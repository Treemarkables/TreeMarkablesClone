import { and, eq, inArray, or } from "drizzle-orm";
import { conversationMessages, conversations } from "@shared/schema";
import { TREEMARKABLES_BUSINESS_IDS } from "../../shared/roleChecklistAccess";
import { db } from "../db";
import { storage } from "../storage";
import { resolveBusinessIdByChannel } from "../tenancy/channelMap";
import { desc } from "drizzle-orm";
import * as notificationHelper from "./notificationHelper";
import {
  FACEBOOK_MESSENGER_SOURCE,
  isTreemarkablesPageId,
  readMessengerConfig,
  type MessengerStore,
} from "./facebookMessenger";
import { currentBusinessId } from "../tenancy/tenantStore";

export async function resolveMessengerBusinessId(
  pageId: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | undefined> {
  const id = (pageId || readMessengerConfig(env).pageId).trim();
  if (!id) return undefined;
  const mapped = await resolveBusinessIdByChannel("fb_page", id);
  if (mapped) return mapped;
  if (isTreemarkablesPageId(id, env)) {
    return TREEMARKABLES_BUSINESS_IDS[0];
  }
  return undefined;
}

export function createDefaultMessengerStore(): MessengerStore {
  return {
    async findMessageByExternalId(externalId) {
      if (!externalId) return null;
      const [row] = await db
        .select({
          id: conversationMessages.id,
          conversationId: conversationMessages.conversationId,
          externalId: conversationMessages.externalId,
          direction: conversationMessages.direction,
          platform: conversationMessages.platform,
        })
        .from(conversationMessages)
        .where(eq(conversationMessages.externalId, externalId))
        .limit(1);
      return row ?? null;
    },
    async findOpenConversationByPsid(psid) {
      const businessId = currentBusinessId();
      const conditions = [
        eq(conversations.status, "open"),
        or(
          eq(conversationMessages.fromContact, psid),
          eq(conversationMessages.toContact, psid),
        ),
        inArray(conversations.source, [FACEBOOK_MESSENGER_SOURCE, "social"]),
      ];
      if (businessId) conditions.push(eq(conversations.businessId, businessId));
      const [row] = await db
        .select({
          id: conversations.id,
          title: conversations.title,
          source: conversations.source,
          unreadCount: conversations.unreadCount,
          customerId: conversations.customerId,
        })
        .from(conversations)
        .innerJoin(conversationMessages, eq(conversationMessages.conversationId, conversations.id))
        .where(and(...conditions))
        .orderBy(desc(conversations.lastMessageAt))
        .limit(1);
      return row ?? null;
    },
    async createConversation(input) {
      const conversation = await storage.createConversation({
        title: input.title,
        status: "open",
        source: input.source,
        priority: "medium",
        lastMessageBy: input.lastMessageBy,
        ...(input.businessId ? { businessId: input.businessId } : {}),
      });
      return {
        id: conversation.id,
        title: conversation.title ?? null,
        source: conversation.source ?? null,
        unreadCount: conversation.unreadCount ?? 0,
        customerId: conversation.customerId ?? null,
      };
    },
    async updateConversation(id, updates) {
      await storage.updateConversation(id, updates);
    },
    async createMessage(input) {
      const message = await storage.createConversationMessage({
        conversationId: input.conversationId,
        type: "message",
        content: input.content,
        direction: input.direction,
        fromName: input.fromName ?? undefined,
        fromContact: input.fromContact ?? undefined,
        toName: input.toName ?? undefined,
        toContact: input.toContact ?? undefined,
        platform: input.platform,
        externalId: input.externalId ?? undefined,
        attachments: input.attachments ?? [],
        metadata: input.metadata,
        deliveryStatus: input.deliveryStatus ?? undefined,
        staffId: input.staffId ?? undefined,
        ...(input.businessId ? { businessId: input.businessId } : {}),
      });
      return {
        id: message.id,
        conversationId: message.conversationId,
        externalId: message.externalId ?? null,
        direction: message.direction,
        platform: message.platform ?? null,
      };
    },
    async notifyNewConversation(conversation) {
      await notificationHelper.createConversationNotification({
        id: conversation.id,
        title: conversation.title,
        source: conversation.source,
      });
    },
    async notifyConversationReply(conversation, preview, messageId) {
      await notificationHelper.notifyConversationReply(
        {
          id: conversation.id,
          title: conversation.title,
          source: conversation.source,
          customerName: conversation.title,
        },
        preview,
        messageId,
      );
    },
  };
}
