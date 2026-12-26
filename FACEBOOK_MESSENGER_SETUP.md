# Facebook Page Messenger → Inflow Inbox

Treemarkables Page messages land in the unified Inbox (`conversations` + `conversation_messages`) with `platform = facebook_messenger`. Staff reply from the conversation thread.

## DigitalOcean env vars

Set these on the App Platform web service (never commit the values):

| Env var | Purpose |
|---|---|
| `META_PAGE_ID` | Facebook Page ID. Treemarkables default is `106756807493773` if unset. |
| `META_PAGE_ACCESS_TOKEN` | Page access token with `pages_messaging`. |
| `META_APP_SECRET` | Meta app secret. Used to verify `X-Hub-Signature-256`. |
| `META_WEBHOOK_VERIFY_TOKEN` | Shared secret you also paste into the Meta webhook Verify Token field. |

Existing `FACEBOOK_PAGE_ID`, `FACEBOOK_PAGE_ACCESS_TOKEN`, `FACEBOOK_APP_SECRET`, and `FACEBOOK_WEBHOOK_VERIFY_TOKEN` still work as fallbacks.

The server starts cleanly when these are absent. The webhook then refuses unsigned traffic instead of crashing.

## Meta Developer Portal (about 2 minutes)

1. Open the Meta app → **Messenger** → **Settings**.
2. Callback URL:

   `https://app.treemarkables.co.nz/api/webhooks/facebook-messenger`

   If `APP_URL` is set, use `{APP_URL}/api/webhooks/facebook-messenger`. Legacy aliases `/api/webhooks/messenger` and `/api/webhooks/facebook/messenger` still verify and ingest.
3. Verify Token: the same value as `META_WEBHOOK_VERIFY_TOKEN`.
4. Subscribe the Treemarkables Page to `messages` and `message_echoes`.
5. Confirm the Page token can send Messenger replies (`pages_messaging`).

## What Inflow does

- `GET` verification returns `hub.challenge` when the verify token matches.
- `POST` checks HMAC-SHA256 `X-Hub-Signature-256` with `META_APP_SECRET`.
- Text and attachment messages are stored as inbound inbox threads, matched by sender PSID.
- Duplicate Meta deliveries are ignored by `message.mid`.
- Echoes of messages sent from Inflow are ignored. Echoes sent from Meta Business Suite are stored as outbound so unanswered tracking stays accurate.
- Staff replies call `POST /{page-id}/messages` with `messaging_type: RESPONSE`.

Status for the signed-in business is on **Settings → Inbound Channels**.
