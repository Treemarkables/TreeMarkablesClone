/**
 * Run: npx tsx --test server/facebookMessenger.test.ts
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import express, { type Express } from "express";
import type { Server } from "node:http";
import {
  FACEBOOK_MESSENGER_PLATFORM,
  createDefaultMessengerGraph,
  processMessengerWebhookBody,
  readMessengerConfig,
  sendFacebookMessengerText,
  signMessengerBody,
  verifyMessengerSignature,
  verifyMessengerWebhookChallenge,
  type MessengerConversation,
  type MessengerGraph,
  type MessengerStore,
  type MessengerStoredMessage,
} from "./services/facebookMessenger.ts";
import { registerFacebookMessengerRoutes } from "./facebookMessengerRoutes.ts";
import { readFacebookPageAccessToken } from "./config/facebookGraph.ts";

const PAGE_ID = "106756807493773";
const APP_SECRET = "test-meta-app-secret";
const VERIFY_TOKEN = "test-verify-token";
const PAGE_TOKEN = "EAAtest-page-token";
const PSID = "psid-aroha-1";

function env(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    META_PAGE_ID: PAGE_ID,
    META_PAGE_ACCESS_TOKEN: PAGE_TOKEN,
    META_APP_SECRET: APP_SECRET,
    META_WEBHOOK_VERIFY_TOKEN: VERIFY_TOKEN,
    ...extra,
  };
}

function listen(app: Express): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server: Server = app.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("no port");
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () =>
          new Promise((res, rej) => {
            server.close((err) => (err ? rej(err) : res()));
          }),
      });
    });
  });
}

function createMemoryStore() {
  const conversations: MessengerConversation[] = [];
  const messages: Array<MessengerStoredMessage & { content: string; fromContact?: string | null; toContact?: string | null }> = [];
  let convSeq = 0;
  let msgSeq = 0;

  const store: MessengerStore = {
    async findMessageByExternalId(externalId) {
      return messages.find((message) => message.externalId === externalId) ?? null;
    },
    async findOpenConversationByPsid(psid) {
      const match = messages.find(
        (message) => message.fromContact === psid || message.toContact === psid,
      );
      if (!match) return null;
      return conversations.find((conversation) => conversation.id === match.conversationId) ?? null;
    },
    async createConversation(input) {
      const conversation: MessengerConversation = {
        id: `conv-${++convSeq}`,
        title: input.title,
        source: input.source,
        unreadCount: 0,
      };
      conversations.push(conversation);
      return conversation;
    },
    async updateConversation(id, updates) {
      const conversation = conversations.find((item) => item.id === id);
      if (conversation && updates.title) conversation.title = updates.title;
    },
    async createMessage(input) {
      const stored = {
        id: `msg-${++msgSeq}`,
        conversationId: input.conversationId,
        externalId: input.externalId ?? null,
        direction: input.direction,
        platform: input.platform,
        content: input.content,
        fromContact: input.fromContact ?? null,
        toContact: input.toContact ?? null,
      };
      messages.push(stored);
      return stored;
    },
    async notifyNewConversation() {},
    async notifyConversationReply() {},
  };

  return { store, conversations, messages };
}

function inboundPayload(overrides: Record<string, unknown> = {}) {
  return {
    object: "page",
    entry: [
      {
        id: PAGE_ID,
        messaging: [
          {
            sender: { id: PSID },
            recipient: { id: PAGE_ID },
            timestamp: Date.now(),
            message: {
              mid: "mid.inbound.1",
              text: "Kia ora, can you quote a gum tree removal?",
              ...overrides,
            },
          },
        ],
      },
    ],
  };
}

describe("Facebook Messenger config and verification", () => {
  it("reads META_* env vars and falls back to the Treemarkables Page ID", () => {
    const config = readMessengerConfig(env());
    assert.equal(config.pageId, PAGE_ID);
    assert.equal(config.pageAccessToken, PAGE_TOKEN);
    assert.equal(config.appSecret, APP_SECRET);
    assert.equal(config.verifyToken, VERIFY_TOKEN);

    const fallback = readMessengerConfig({});
    assert.equal(fallback.pageId, PAGE_ID);
    assert.equal(fallback.appSecret, "");
    assert.equal(fallback.verifyToken, "");
  });

  it("accepts META_PAGE_ACCESS_TOKEN when the Facebook page token is unset", () => {
    const token = readFacebookPageAccessToken({ META_PAGE_ACCESS_TOKEN: "  'EAAmeta' " });
    assert.equal(token.token, "EAAmeta");
  });

  it("verifies hub.challenge only when the token matches", () => {
    const ok = verifyMessengerWebhookChallenge(
      { "hub.mode": "subscribe", "hub.verify_token": VERIFY_TOKEN, "hub.challenge": "12345" },
      VERIFY_TOKEN,
    );
    assert.deepEqual(ok, { ok: true, challenge: "12345" });
    const bad = verifyMessengerWebhookChallenge(
      { "hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "12345" },
      VERIFY_TOKEN,
    );
    assert.equal(bad.ok, false);
  });

  it("fails signature checks cleanly when the app secret is missing or the HMAC is wrong", () => {
    const raw = Buffer.from('{"object":"page"}');
    assert.deepEqual(verifyMessengerSignature(raw, signMessengerBody(raw, APP_SECRET), ""), {
      ok: false,
      reason: "not_configured",
    });
    assert.deepEqual(verifyMessengerSignature(raw, "sha256=deadbeef", APP_SECRET), {
      ok: false,
      reason: "invalid",
    });
    assert.deepEqual(
      verifyMessengerSignature(raw, signMessengerBody(raw, APP_SECRET), APP_SECRET),
      { ok: true },
    );
  });
});

describe("Facebook Messenger webhook HTTP", { concurrency: false }, () => {
  let url = "";
  let close: () => Promise<void> = async () => {};
  const memory = createMemoryStore();
  const graph: MessengerGraph = {
    async fetchProfileName() {
      return "Aroha Ngata";
    },
    async sendText() {
      return { ok: true, messageId: "mid.outbound.1" };
    },
  };

  before(async () => {
    const app = express();
    app.use(express.json({
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }));
    registerFacebookMessengerRoutes(app, {
      store: memory.store,
      graph,
      env: env(),
      processInline: true,
    });
    const listening = await listen(app);
    url = listening.url;
    close = listening.close;
  });

  after(async () => {
    await close();
  });

  it("returns the challenge for a valid GET verify", async () => {
    const response = await fetch(
      `${url}/api/webhooks/facebook-messenger?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=challenge-ok`,
    );
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "challenge-ok");
  });

  it("rejects GET verify when the token does not match", async () => {
    const response = await fetch(
      `${url}/api/webhooks/facebook-messenger?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=challenge-ok`,
    );
    assert.equal(response.status, 403);
  });

  it("rejects POST when the signature is missing or invalid", async () => {
    const body = JSON.stringify(inboundPayload());
    const missing = await fetch(`${url}/api/webhooks/facebook-messenger`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    assert.equal(missing.status, 403);

    const invalid = await fetch(`${url}/api/webhooks/facebook-messenger`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Hub-Signature-256": "sha256=00",
      },
      body,
    });
    assert.equal(invalid.status, 403);
  });

  it("ingests a signed inbound text message into a Messenger conversation", async () => {
    const body = JSON.stringify(inboundPayload());
    const response = await fetch(`${url}/api/webhooks/facebook-messenger`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Hub-Signature-256": signMessengerBody(body, APP_SECRET),
      },
      body,
    });
    assert.equal(response.status, 200);
    assert.equal(memory.conversations.length, 1);
    assert.equal(memory.conversations[0].title, "Aroha Ngata");
    assert.equal(memory.conversations[0].source, "facebook_messenger");
    assert.equal(memory.messages.length, 1);
    assert.equal(memory.messages[0].direction, "inbound");
    assert.equal(memory.messages[0].platform, FACEBOOK_MESSENGER_PLATFORM);
    assert.equal(memory.messages[0].externalId, "mid.inbound.1");
    assert.equal(memory.messages[0].fromContact, PSID);
  });

  it("deduplicates a retried inbound message by external ID", async () => {
    const body = JSON.stringify(inboundPayload());
    const response = await fetch(`${url}/api/webhooks/facebook-messenger`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Hub-Signature-256": signMessengerBody(body, APP_SECRET),
      },
      body,
    });
    assert.equal(response.status, 200);
    assert.equal(memory.messages.length, 1);
  });
});

describe("Facebook Messenger webhook not configured", () => {
  it("returns 503 on POST when META_APP_SECRET is absent", async () => {
    const app = express();
    app.use(express.json({
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    }));
    registerFacebookMessengerRoutes(app, { env: {}, processInline: true });
    const listening = await listen(app);
    try {
      const body = JSON.stringify(inboundPayload());
      const response = await fetch(`${listening.url}/api/webhooks/facebook-messenger`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });
      assert.equal(response.status, 503);
    } finally {
      await listening.close();
    }
  });
});

describe("Facebook Messenger ingestion, attachments, and echoes", () => {
  it("stores attachment-only messages and falls back to PSID when profile lookup is unavailable", async () => {
    const memory = createMemoryStore();
    const result = await processMessengerWebhookBody(
      {
        object: "page",
        entry: [
          {
            id: PAGE_ID,
            messaging: [
              {
                sender: { id: PSID },
                recipient: { id: PAGE_ID },
                message: {
                  mid: "mid.image.1",
                  attachments: [{ type: "image", payload: { url: "https://example.test/tree.jpg" } }],
                },
              },
            ],
          },
        ],
      },
      {
        store: memory.store,
        graph: {
          async fetchProfileName() {
            return null;
          },
          async sendText() {
            return { ok: true };
          },
        },
        env: env({ META_PAGE_ACCESS_TOKEN: "" }),
      },
    );
    assert.equal(result.processed, 1);
    assert.equal(memory.conversations[0].title, PSID);
    assert.equal(memory.messages[0].content, "[Image]");
  });

  it("stores a Business Suite echo as outbound and skips an echo already sent from Inflow", async () => {
    const memory = createMemoryStore();
    await processMessengerWebhookBody(inboundPayload(), {
      store: memory.store,
      graph: {
        async fetchProfileName() {
          return "Aroha Ngata";
        },
        async sendText() {
          return { ok: true };
        },
      },
      env: env(),
    });

    await memory.store.createMessage({
      conversationId: memory.conversations[0].id,
      content: "We can come Thursday.",
      direction: "outbound",
      platform: FACEBOOK_MESSENGER_PLATFORM,
      externalId: "mid.echo.inflow",
      toContact: PSID,
    });

    const skip = await processMessengerWebhookBody(
      {
        object: "page",
        entry: [
          {
            id: PAGE_ID,
            messaging: [
              {
                sender: { id: PAGE_ID },
                recipient: { id: PSID },
                message: { mid: "mid.echo.inflow", text: "We can come Thursday.", is_echo: true },
              },
            ],
          },
        ],
      },
      { store: memory.store, env: env() },
    );
    assert.equal(skip.duplicates, 1);
    assert.equal(skip.echoesSkipped, 1);

    const stored = await processMessengerWebhookBody(
      {
        object: "page",
        entry: [
          {
            id: PAGE_ID,
            messaging: [
              {
                sender: { id: PAGE_ID },
                recipient: { id: PSID },
                message: { mid: "mid.echo.suite", text: "Thanks, we will confirm shortly.", is_echo: true },
              },
            ],
          },
        ],
      },
      { store: memory.store, env: env() },
    );
    assert.equal(stored.echoesStored, 1);
    const echo = memory.messages.find((message) => message.externalId === "mid.echo.suite");
    assert.equal(echo?.direction, "outbound");
    assert.equal(echo?.platform, FACEBOOK_MESSENGER_PLATFORM);
  });
});

describe("Facebook Messenger outbound Graph send", () => {
  it("posts RESPONSE messages to /{page-id}/messages and returns the Graph message id", async () => {
    const calls: Array<{ url: string; body: unknown; auth: string | null }> = [];
    const graph = createDefaultMessengerGraph(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      calls.push({
        url,
        body: init?.body ? JSON.parse(String(init.body)) : null,
        auth: headers.get("Authorization"),
      });
      return new Response(JSON.stringify({ message_id: "mid.graph.99" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }, env());

    const result = await sendFacebookMessengerText(
      { recipientPsid: PSID, text: "We can quote that this week." },
      { graph, env: env() },
    );
    assert.equal(result.ok, true);
    assert.equal(result.messageId, "mid.graph.99");
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, new RegExp(`/${PAGE_ID}/messages$`));
    assert.equal(calls[0].auth, `Bearer ${PAGE_TOKEN}`);
    assert.deepEqual(calls[0].body, {
      messaging_type: "RESPONSE",
      recipient: { id: PSID },
      message: { text: "We can quote that this week." },
    });
  });

  it("fails outbound send cleanly when the page token is missing", async () => {
    const result = await sendFacebookMessengerText(
      { recipientPsid: PSID, text: "Hello" },
      { env: { META_PAGE_ID: PAGE_ID } },
    );
    assert.equal(result.ok, false);
    assert.match(result.error || "", /META_PAGE_ACCESS_TOKEN/);
  });
});
