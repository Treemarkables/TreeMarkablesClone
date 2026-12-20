# Inflow Bot API

JSON API so Grok Bot can read and update Inflow for one business from a voice chat. Deep links open the existing app screens. There are no delete endpoints.

Quotes created here are job cards with `status: "quote"`. They are not work orders. Job-card and enquiry creates default to `status: "lead"`. Both creates go through the same `POST /api/jobs` handler the Inflow UI uses (`createJobFromBody`).

## DigitalOcean environment

Set these on the `plankton-app` app. Do not commit the values.

| Variable | Required | Meaning |
| --- | --- | --- |
| `INFLOW_BOT_API_KEY` | yes | Bearer secret. If it is unset or blank, every `/api/bot` call returns 503 and nothing is read or written. |
| `INFLOW_BOT_BUSINESS_ID` | no | Business the key may act on. Unset means Treemarkables (`a985f349-b6aa-4ef9-a6f9-70aa00e1dcb2`). Another Inflow tenant sets this to its own business id. |
| `APP_URL` | no | Base URL used in returned links. Falls back to `https://app.treemarkables.co.nz`. |

The compare is constant-time (`crypto.timingSafeEqual` over SHA-256 digests). A missing or wrong token returns 401.

## Authentication

```
Authorization: Bearer <INFLOW_BOT_API_KEY>
Content-Type: application/json
```

The caller cannot choose a tenant. A `businessId` query, body field, or `X-Inflow-Business-Id` header is accepted only when it matches the scoped business. Any other value returns 403.

Every lookup is filtered by that business id. A record from another tenant is treated as not found.

Amounts are NZD excluding GST unless a field is named `totalIncludingGst` or `totalAmount`. Dates in filters are Pacific/Auckland calendar days (`YYYY-MM-DD`). `today` and `tomorrow` are accepted on `GET /api/bot/schedule?date=`.

Write responses include `source: "grok-voice"`. Customers are stored with `customers.source = grok-voice`. Jobs and quotes are stored with `jobs.import_source = grok-voice`. Diary notes use author `Grok Bot` and `metadata.source = grok-voice`.

## Safety guardrails

### Idempotency-Key

Optional on every write:

- `POST /api/bot/customers`
- `POST /api/bot/quotes`
- `PATCH /api/bot/quotes/:id`
- `POST /api/bot/jobs`
- `PATCH /api/bot/jobs/:id`
- `POST /api/bot/jobs/:id/notes`
- `POST /api/bot/jobs/:id/sms`
- `POST /api/bot/jobs/:id/email`

```
Idempotency-Key: voice-quote-2026-12-19-jane-pine
```

If the same key is sent again for the same business, route, and payload within 24 hours, the API returns the original status and JSON with `idempotentReplay: true` and does not write again. If the same key is reused with a different route or payload, the API returns 409.

The cache is in memory on one server process, capped at 500 keys. DigitalOcean runs two instances, so a retry that lands on the other instance can still write twice. This can later move to the database. It needs no schema change today.

### expectedStatus and expectedUpdatedAt

Optional on `PATCH /api/bot/quotes/:id` and `PATCH /api/bot/jobs/:id`. If either value does not match the current record, the API returns 409 and does not save. The body includes `currentStatus`, `currentUpdatedAt`, `status`, and `updatedAt` so the caller can re-read before trying again.

### Duplicate window and allowDuplicate

`POST /api/bot/quotes` and `POST /api/bot/jobs` look for a non-unsuccessful quote or job for the same customer at the same normalised address created in the last 72 hours. If one exists and `allowDuplicate` is not the boolean `true`, the API returns 409 with `existingId`, `existingJobNumber`, `existingStatus`, and `link`. Pass `"allowDuplicate": true` only when a second record is intended.

This check sits on top of the existing job-card duplicate check inside `POST /api/jobs`.

### High quote amounts

On `POST /api/bot/quotes` and `PATCH /api/bot/quotes/:id`, if the calculated exc-GST total is greater than NZ$10,000 and `confirmHighAmount` is not the boolean `true`, the API returns 409:

```json
{
  "success": false,
  "code": "HIGH_AMOUNT_CONFIRMATION_REQUIRED",
  "totalExGst": "10000.01",
  "currency": "NZD",
  "gstLabel": "exc. GST",
  "message": "Quote total exceeds NZ$10,000 exc. GST. Send confirmHighAmount: true to save it."
}
```

Use this so a misheard voice amount is read back before it is saved.

## Smoke test

```bash
export APP_URL="https://app.treemarkables.co.nz"
export INFLOW_BOT_API_KEY="replace-with-the-server-secret"

curl -sS "$APP_URL/api/bot/status" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY"

curl -sS "$APP_URL/api/bot/customers?q=Jane" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY"

curl -sS "$APP_URL/api/bot/schedule?date=tomorrow" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY"
```

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/bot/status` | Auth + connectivity check, with the capability list |
| GET | `/api/bot/capabilities` | Same payload as `/status` |
| GET | `/api/bot/customers?q=&limit=` | Search or list customers by name, email, phone, or address |
| GET | `/api/bot/customers/:id` | Customer details and recent jobs |
| POST | `/api/bot/customers` | Create a customer, or reuse an exact name match |
| GET | `/api/bot/quotes?q=&customerId=&status=&limit=` | List or search quotes (`quote` and `lead` jobs) |
| GET | `/api/bot/quotes/:id` | Quote details by job id or job number |
| POST | `/api/bot/quotes` | Create a quote (`status: quote`) |
| PATCH | `/api/bot/quotes/:id` | Update a quote draft |
| GET | `/api/bot/jobs?q=&status=&customerId=&from=&to=&crew=&limit=` | List or search jobs |
| GET | `/api/bot/jobs/:id` | Job details by id or job number |
| POST | `/api/bot/jobs` | Create a job card or enquiry (default `lead`) |
| PATCH | `/api/bot/jobs/:id` | Update notes, status, or schedule |
| POST | `/api/bot/jobs/:id/notes` | Add a diary note |
| POST | `/api/bot/jobs/:id/sms` | Send a job-card SMS and log it on the diary |
| POST | `/api/bot/jobs/:id/email` | Send a job-card email and log it on the diary |
| GET | `/api/bot/schedule?date=` | Jobs booked on one NZ day, with crew |
| GET | `/api/bot/schedule/week?week=` | Monday–Sunday week |
| GET | `/api/bot/overview` | Today's schedule, open quotes, overdue invoices |

`:id` on quotes and jobs accepts the UUID or the job number (`4301`).

List `limit` defaults to 25 and caps at 100.

### Status

```bash
curl -sS "$APP_URL/api/bot/status" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY"
```

```json
{
  "success": true,
  "ok": true,
  "service": "inflow-bot-api",
  "businessId": "a985f349-b6aa-4ef9-a6f9-70aa00e1dcb2",
  "timezone": "Pacific/Auckland",
  "currency": "NZD",
  "gstLabel": "exc. GST",
  "todayNz": "2026-12-19",
  "capabilities": ["GET /api/bot/status", "POST /api/bot/quotes"]
}
```

### Customers

Search:

```bash
curl -sS "$APP_URL/api/bot/customers?q=0271112222" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY"
```

Create:

```bash
curl -sS -X POST "$APP_URL/api/bot/customers" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name":"Jane Smith","phone":"0271112222","email":"jane@example.nz","address":"12 Example Street, Gisborne"}'
```

A successful create returns `201` with `customer.id` and `customer.link` (`/clients?customer=`). If that exact name is already in the business, the call returns `200`, `reused: true`, and the existing customer.

### Create a quote

```bash
curl -sS -X POST "$APP_URL/api/bot/quotes" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY" \
  -H "Idempotency-Key: voice-quote-jane-pine" \
  -H "Content-Type: application/json" \
  -d '{
    "customerName": "Jane Smith",
    "customerPhone": "0271112222",
    "address": "12 Example Street, Gisborne",
    "title": "Pine removal",
    "description": "Remove the leaning pine by the fence",
    "price": "450.00",
    "notes": "Access from the driveway"
  }'
```

`customerId` can replace `customerName`. If several customers match, the call returns 409 and `matches`. Pass `customerId` to pick one. `newCustomer: true` refuses the write when anyone already matches.

`price` is NZD exc. GST and becomes one line item. `lineItems` can be sent instead:

```json
{
  "lineItems": [
    { "description": "Remove pine", "quantity": 1, "unitPrice": 450 },
    { "description": "Stump grind", "quantity": 1, "unitPrice": "180.00" }
  ]
}
```

Success (`201`):

```json
{
  "success": true,
  "created": true,
  "customerCreated": false,
  "source": "grok-voice",
  "quote": {
    "id": "…",
    "jobNumber": "4301",
    "quoteNumber": "4301",
    "status": "quote",
    "customerId": "…",
    "link": "https://app.treemarkables.co.nz/dispatch?job=…",
    "path": "/dispatch?job=…"
  }
}
```

Sending `"status": "work_order"` on quote create returns 400. Nothing is saved.

### Update a quote draft

```bash
curl -sS -X PATCH "$APP_URL/api/bot/quotes/4301" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"description":"Remove the leaning pine and grind the stump","price":"630.00","expectedStatus":"quote","expectedUpdatedAt":"2026-12-19T00:00:00.000Z"}'
```

Only jobs still in `quote` or `lead` can be updated here. A booked work order returns 404 on the quote routes; use `/api/bot/jobs/:id`.

### Job cards

Create an enquiry (default status `lead`):

```bash
curl -sS -X POST "$APP_URL/api/bot/jobs" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "customerId": "…",
    "description": "Inspect the oak over the garage",
    "address": "12 Example Street, Gisborne"
  }'
```

Add a note:

```bash
curl -sS -X POST "$APP_URL/api/bot/jobs/4301/notes" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"note":"Customer asked for a Friday start"}'
```

Schedule or change status:

```bash
curl -sS -X PATCH "$APP_URL/api/bot/jobs/4301" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"scheduledDate":"2026-12-21","scheduledStartTime":"08:00","assignedTo":["employee-id"]}'
```

If a quote is given its first `scheduledDate` and the body does not send `status`, the job becomes a `work_order`, matching the job-card PATCH handler.

### Job-card SMS and email

These call the same send and diary writes as the job card (`POST /api/communications/sms` and `POST /api/communications/email`). The diary entry uses the same title, author `System`, and metadata as a staff send. The job-card diary does not write `conversation_messages` for these sends; inbound replies still land there through the existing inbound handlers.

`:id` is the job id or job number. `message` is required. Email also requires `subject`.

If `to` is omitted, SMS uses the job contact mobile, then job contact phone, then the customer's mobile, then the customer's phone. Email uses the job contact email, then the customer's email. If `to` is sent, it must match one of those numbers or addresses. When the job and customer have none on file, an explicit `to` is accepted and the existing diary send saves it onto the job contact.

```bash
curl -sS -X POST "$APP_URL/api/bot/jobs/4301/sms" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: voice-sms-4301-monday" \
  -d '{"message":"Crew is booked for Monday morning."}'

curl -sS -X POST "$APP_URL/api/bot/jobs/4301/email" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: voice-email-4301-quote" \
  -d '{"subject":"Your quote","message":"Please see the attached quote details."}'
```

A successful send returns `deliveryStatus: "sent"`, the recipient, and the diary entry the job card would show.

Safe status values: `lead`, `quote`, `mulch`, `work_order`, `completed`, `unsuccessful`.

### Schedule and overview

```bash
curl -sS "$APP_URL/api/bot/schedule?date=tomorrow" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY"

curl -sS "$APP_URL/api/bot/schedule/week" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY"

curl -sS "$APP_URL/api/bot/overview" \
  -H "Authorization: Bearer $INFLOW_BOT_API_KEY"
```

`overview` returns today's booked jobs, open quotes, and overdue invoices for a spoken briefing.

## Errors

| Status | When |
| --- | --- |
| 400 | Validation failed. `message` names the field. |
| 401 | Missing or wrong Bearer token. |
| 403 | `businessId` does not match the key's tenant. |
| 404 | No matching customer, quote, or job in this business. |
| 409 | Several customers match, a duplicate job was detected, `newCustomer` collided, an `Idempotency-Key` was reused with a different payload, `expectedStatus` / `expectedUpdatedAt` did not match, a 72-hour same-address duplicate was found without `allowDuplicate: true`, or a quote over NZ$10,000 exc. GST was sent without `confirmHighAmount: true`. |
| 503 | `INFLOW_BOT_API_KEY` is not set. |

Validation errors look like:

```json
{ "success": false, "message": "address is required" }
```

## Links

- Job or quote: `{APP_URL}/dispatch?job={id}`
- Customer: `{APP_URL}/clients?customer={id}`
- Schedule: `{APP_URL}/staff-schedule?date={YYYY-MM-DD}`
- Invoices: `{APP_URL}/invoices`

## Not in this API

Delete, archive, invoice send, proposal send, and Xero sync. Those stay on the signed-in Inflow screens. Job-card SMS and email are available at `/api/bot/jobs/:id/sms` and `/api/bot/jobs/:id/email`.
