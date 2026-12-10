# Email job create

A trusted automation can turn a Gisborne District Council work-request email into one Treemarkables job card. Photos from that email are stored with the same photo service the job card uses and attached as one diary entry.

The action is locked to Treemarkables (`a985f349-b6aa-4ef9-a6f9-70aa00e1dcb2`) and to the Gisborne District Council customer (`3688046e-c407-4485-b38b-9af6a649e9a1`). The customer is loaded by that id. A customer with the same name in another business is never used. The caller cannot choose a different business or customer.

The job follows the existing council card: address is the address on that customer (the PO Box), title is empty, description is the location line, a blank line, then the work, status is `work_order`, and there is no schedule. No price is required. A new job is refused when that customer has no address. A later message on a thread that is already filed still appends, because it does not change the job address.

## Auth

`Authorization: Bearer <secret>`

The secret is the server environment variable `INFLOW_EMAIL_JOBS_SECRET`. Set it on DigitalOcean for the `plankton-app` app. Do not commit the value. If the variable is unset or blank, every call returns 503 and nothing is written.

The compare is constant-time. A missing or wrong token returns 401.

## Request

`POST /api/integrations/email-jobs`

```json
{
  "gmailThreadId": "18f3a2b4c5d6e7f8",
  "gmailMessageId": "18f3a2b4c5d6e7f9",
  "locationLine": "Gladstone Road outside 12",
  "description": "Remove the hanging limb over the footpath",
  "priority": "urgent",
  "notes": "School gate",
  "receivedAt": "2026-12-10T09:15:00+13:00",
  "dryRun": false,
  "photos": [
    { "filename": "limb.jpg", "mimeType": "image/jpeg", "base64": "<base64>" }
  ]
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `gmailThreadId` | yes | Gmail API thread id. The job is stored with `external_id` `gmail:<threadId>`. |
| `gmailMessageId` | yes | Gmail API message id. A later call with the same id on that thread does not add another diary note. |
| `locationLine` | yes | First line of the job description. The site, not the PO Box. |
| `description` | yes | The work. Stored after a blank line. |
| `priority` | no | `low`, `medium`, `high`, or `urgent`. Set on the job when the thread is first filed. A later message does not change it. |
| `notes` | no | Stored on the job when the thread is first filed. A later message puts its notes on the diary entry only. |
| `receivedAt` | no | ISO timestamp from the email Date header (`2026-12-10T09:15:00+13:00` or `...Z`). Stored on `jobs.received_at` when the thread is first filed. Omitted, `null`, or `""` stores the job-card create time instead. A later message on the same thread does not change it. |
| `dryRun` | no | JSON boolean `true` returns the read-back and writes nothing. The string `"true"` is rejected. |
| `photos` | no | Up to 15 images. jpeg, png, gif, webp, heic, or heif. 10MB each, 32MB combined, so the body stays under the app's 50MB JSON limit. The file bytes must match the type. |

`businessId` is ignored when it is the Treemarkables id. Any other value is refused. `customerId` is ignored when it is the council id above. Any other value is refused.

Ids are the Gmail API ids (letters, numbers, and `. _ @ + -`). Do not send a raw RFC `Message-ID` with angle brackets.

## What gets written

A new thread creates one job:

- `customerId` the council id above
- `title` empty
- `description` `<locationLine>\n\n<description>`
- `address` the customer's address, unchanged
- `status` `work_order`, no `scheduledDate`
- `external_id` `gmail:<gmailThreadId>`
- `import_source` `email`
- `received_at` the `receivedAt` instant, or the create time when `receivedAt` was omitted
- `leadSource` `repeat`
- no price and no line items

One diary entry records the Gmail message id. When the email has photos, that entry is the diary-photos shape: one card, every photo URL on it, served from `/objects/photos/<file>`. A message with no photos is a note titled `Email work request`.

This path does not go through `POST /api/jobs`. It does not email the customer, does not fire the new-job workflow, and does not copy the job address back onto the customer. Job contact name fields are left blank.

## Same thread again

If a job with that `external_id` already exists in Treemarkables, the call does not create another job. It adds one diary note (and any photos) for this message. It does not change `received_at`. If this `gmailMessageId` is already on that job, the call writes nothing and returns the existing job with `created: false`.

If more than one job already has that `external_id`, the call returns 409 and writes nothing.

There is no unique index on `external_id` (no schema change). Two calls for a brand-new thread that overlap can both insert. A later call then returns 409 until a person removes the extra card.

## Dry run

`"dryRun": true` still reads the customer and any existing job, and it checks the photos, but it does not upload or insert.

```json
{
  "success": true,
  "jobId": null,
  "jobNumber": null,
  "created": false,
  "wrote": false,
  "dryRun": true,
  "externalId": "gmail:18f3a2b4c5d6e7f8",
  "readback": {
    "action": "create",
    "address": "<address on the council customer>",
    "title": "",
    "description": "Gladstone Road outside 12\n\nRemove the hanging limb over the footpath",
    "status": "work_order",
    "unscheduled": true,
    "photoCount": 1
  }
}
```

The address in the read-back is whatever is stored on the council customer at that moment.

## Result

A successful call always includes `jobId`, `jobNumber`, and `created`.

```json
{
  "success": true,
  "jobId": "…",
  "jobNumber": "4301",
  "created": true,
  "wrote": true,
  "externalId": "gmail:18f3a2b4c5d6e7f8",
  "diaryEntryId": "…",
  "photoCount": 1
}
```

`created` is `true` only when this call inserted the job. A diary note on an existing job returns `created: false`.

If the job row is inserted and the photo or diary save then fails, the response is 500 with that `jobId`, `created: true`, and `diarySaved: false`. Send the same `gmailMessageId` again. The retry attaches the diary note and does not create a second job.
