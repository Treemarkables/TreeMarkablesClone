import type { Express, Request, Response } from "express";
import {
  MESSENGER_WEBHOOK_PATHS,
  messengerSetupStatus,
  processMessengerWebhookBody,
  readMessengerConfig,
  verifyMessengerSignature,
  verifyMessengerWebhookChallenge,
  type MessengerGraph,
  type MessengerStore,
} from "./services/facebookMessenger";

export interface FacebookMessengerRouteDeps {
  store?: MessengerStore;
  graph?: MessengerGraph;
  env?: NodeJS.ProcessEnv;
  processInline?: boolean;
}

function signatureHeader(req: Request): string | undefined {
  const header = req.headers["x-hub-signature-256"] || req.headers["x-hub-signature"];
  return typeof header === "string" ? header : undefined;
}

export function registerFacebookMessengerRoutes(
  app: Express,
  deps: FacebookMessengerRouteDeps = {},
): void {
  const handleVerify = (req: Request, res: Response) => {
    const env = deps.env ?? process.env;
    const { verifyToken } = readMessengerConfig(env);
    if (!verifyToken) {
      console.warn("Facebook Messenger webhook verify skipped — META_WEBHOOK_VERIFY_TOKEN is not set");
      return res.sendStatus(403);
    }
    const result = verifyMessengerWebhookChallenge(req.query as Record<string, unknown>, verifyToken);
    if (result.ok) {
      console.log("Facebook Messenger webhook verified");
      return res.status(200).send(result.challenge);
    }
    console.warn("Facebook Messenger webhook verification failed (token mismatch)");
    return res.sendStatus(403);
  };

  const handleEvent = async (req: Request, res: Response) => {
    const env = deps.env ?? process.env;
    const { appSecret } = readMessengerConfig(env);
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    const signature = verifyMessengerSignature(rawBody, signatureHeader(req), appSecret);

    if (!signature.ok) {
      if (signature.reason === "not_configured") {
        console.warn("Facebook Messenger webhook skipped — META_APP_SECRET is not set");
        return res.status(503).json({ error: "Messenger webhook is not configured" });
      }
      return res.status(403).json({ error: "Invalid webhook signature" });
    }

    const processNow = async () => {
      try {
        const store = deps.store ?? (await import("./services/facebookMessengerStore")).createDefaultMessengerStore();
        const resolveBusinessId = deps.store
          ? undefined
          : async (pageId: string) =>
              (await import("./services/facebookMessengerStore")).resolveMessengerBusinessId(pageId, env);
        await processMessengerWebhookBody(req.body, {
          store,
          graph: deps.graph,
          env,
          resolveBusinessId,
        });
      } catch (err) {
        console.error("Error processing Facebook Messenger webhook:", err);
      }
    };

    if (deps.processInline) {
      await processNow();
      return res.sendStatus(200);
    }

    res.sendStatus(200);
    void processNow();
  };

  for (const path of MESSENGER_WEBHOOK_PATHS) {
    app.get(path, handleVerify);
    app.post(path, handleEvent);
  }

  app.get("/api/facebook/messenger/status", (req: Request, res: Response) => {
    if (!req.session?.employeeId) {
      return res.status(401).json({ success: false, message: "Authentication required" });
    }
    const status = messengerSetupStatus(deps.env ?? process.env);
    res.json({ success: true, data: status });
  });
}
