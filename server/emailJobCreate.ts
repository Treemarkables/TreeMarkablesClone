/**
 * Turn one Gisborne District Council work-request email into a Treemarkables
 * job card, or append a diary note when that Gmail thread is already filed.
 *
 * Auth secret: environment variable INFLOW_EMAIL_JOBS_SECRET.
 * The value is never stored in the repo. If the variable is unset, the
 * action refuses every request.
 *
 * The customer is fixed by id. Other businesses also have a customer named
 * "Gisborne District Council", so this module never looks a customer up by name.
 */
import { bearerToken } from "./opsAccess";
import {
  TREEMARKABLES_BUSINESS_ID,
  secretMatches,
} from "./assistantJobCreate";

export { TREEMARKABLES_BUSINESS_ID };

/** Treemarkables customer row for Gisborne District Council. */
export const GDC_CUSTOMER_ID = "3688046e-c407-4485-b38b-9af6a649e9a1";

/** Env var name only. Set the value on the server, not in the repo. */
export const EMAIL_JOBS_SECRET_ENV = "INFLOW_EMAIL_JOBS_SECRET";

export const EMAIL_JOB_IMPORT_SOURCE = "email";

export const EMAIL_JOB_LIMITS = {
  maxPhotos: 15,
  maxPhotoBytes: 10 * 1024 * 1024,
  /** Decoded total. Keeps the JSON body under the app's 50MB parser. */
  maxTotalPhotoBytes: 32 * 1024 * 1024,
  maxText: 4000,
  maxIdLength: 200,
} as const;

const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type EmailJobPriority = (typeof PRIORITIES)[number];

const IMAGE_MIME = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/heic",
  "image/heif",
] as const;
type ImageMime = (typeof IMAGE_MIME)[number];

const MIME_EXTENSION: Record<ImageMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

export interface IncomingEmailPhoto {
  filename: string;
  mimeType: string;
  base64: string;
}

export interface ParsedEmailJob {
  gmailThreadId: string;
  gmailMessageId: string;
  locationLine: string;
  description: string;
  priority?: EmailJobPriority;
  notes?: string;
  /** Email Date header, as an ISO instant. Absent when the caller omitted it. */
  receivedAt?: Date;
  dryRun: boolean;
  photos: IncomingEmailPhoto[];
}

export interface DecodedEmailPhoto {
  filename: string;
  mimeType: ImageMime;
  buffer: Buffer;
}

export interface EmailJobCustomer {
  id: string;
  name: string;
  address: string | null;
}

export interface EmailJobRef {
  id: string;
  jobNumber: string;
}

export interface EmailJobDiaryInput {
  jobId: string;
  entryType: "photo" | "note";
  title: string;
  description: string;
  authorName: "Email";
  authorRole: "system";
  isPrivate: false;
  tags: ["email"];
  photoUrl?: string;
  photos?: string[];
  metadata: {
    source: "email-jobs";
    gmailThreadId: string;
    gmailMessageId: string;
    locationLine: string;
    photoCount: number;
    priority: EmailJobPriority | null;
    notes: string | null;
  };
}

export function gmailExternalId(threadId: string): string {
  return `gmail:${threadId}`;
}

export function composeJobDescription(locationLine: string, description: string): string {
  return `${locationLine}\n\n${description}`;
}

export function composeDiaryDescription(
  locationLine: string,
  description: string,
  notes?: string,
): string {
  const work = composeJobDescription(locationLine, description);
  if (!notes) return work;
  return `${work}\n\nNotes: ${notes}`;
}

export function emailJobAuth(
  authorizationHeader: string | undefined,
  secret: string | undefined,
): { ok: true } | { ok: false; status: 401 | 503; message: string } {
  if (typeof secret !== "string" || secret.trim() === "") {
    return {
      ok: false,
      status: 503,
      message: `${EMAIL_JOBS_SECRET_ENV} is not set`,
    };
  }
  const token = bearerToken(authorizationHeader);
  if (!token || !secretMatches(token, secret)) {
    return { ok: false, status: 401, message: "Authentication required" };
  }
  return { ok: true };
}

function asText(
  value: unknown,
  field: string,
): { ok: true; value: string } | { ok: false; message: string } {
  if (typeof value !== "string") {
    return { ok: false, message: `${field} is required` };
  }
  const trimmed = value.trim();
  if (trimmed === "") {
    return { ok: false, message: `${field} is required` };
  }
  if (trimmed.length > EMAIL_JOB_LIMITS.maxText) {
    return { ok: false, message: `${field} is too long` };
  }
  return { ok: true, value: trimmed };
}

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;

/** Optional email Date header. Omitted, null, or "" means "use the job create time". */
export function parseReceivedAt(
  value: unknown,
): { ok: true; value?: Date } | { ok: false; message: string } {
  if (value == null || value === "") return { ok: true };
  if (typeof value !== "string" || !ISO_INSTANT.test(value.trim())) {
    return { ok: false, message: "receivedAt must be an ISO timestamp" };
  }
  const date = new Date(value.trim());
  if (Number.isNaN(date.getTime())) {
    return { ok: false, message: "receivedAt must be an ISO timestamp" };
  }
  return { ok: true, value: date };
}

function asGmailId(
  value: unknown,
  field: string,
): { ok: true; value: string } | { ok: false; message: string } {
  const text = asText(value, field);
  if (!text.ok) return text;
  if (text.value.length > EMAIL_JOB_LIMITS.maxIdLength || !/^[A-Za-z0-9._@+-]+$/.test(text.value)) {
    return {
      ok: false,
      message: `${field} must be a Gmail id (letters, numbers, and . _ @ + - only)`,
    };
  }
  return text;
}

function normalizeMime(value: string): ImageMime | undefined {
  const lower = value.trim().toLowerCase();
  const mime = lower === "image/jpg" ? "image/jpeg" : lower;
  return IMAGE_MIME.find((allowed) => allowed === mime);
}

export function safePhotoFilename(filename: string, mimeType: ImageMime): string | null {
  const base = filename.replace(/\\/g, "/").split("/").pop() ?? "";
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 120);
  if (!cleaned || cleaned === "." || cleaned === "..") return null;
  const extension = MIME_EXTENSION[mimeType];
  const dot = cleaned.lastIndexOf(".");
  const current = dot > 0 ? cleaned.slice(dot + 1).toLowerCase() : "";
  const allowed = new Set(Object.values(MIME_EXTENSION));
  if (allowed.has(current)) {
    if (current === extension || (extension === "jpg" && current === "jpeg")) return cleaned;
  }
  const stem = (dot > 0 ? cleaned.slice(0, dot) : cleaned).replace(/\.+$/, "") || "photo";
  return `${stem}.${extension}`;
}

function matchesMagic(mime: ImageMime, buf: Buffer): boolean {
  if (mime === "image/jpeg") {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/png") {
    return buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mime === "image/gif") {
    const head = buf.subarray(0, 6).toString("ascii");
    return head === "GIF87a" || head === "GIF89a";
  }
  if (mime === "image/webp") {
    return buf.length >= 12
      && buf.subarray(0, 4).toString("ascii") === "RIFF"
      && buf.subarray(8, 12).toString("ascii") === "WEBP";
  }
  if (buf.length < 12 || buf.subarray(4, 8).toString("ascii") !== "ftyp") return false;
  const brand = buf.subarray(8, 12).toString("ascii");
  return ["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1", "heif"].includes(brand);
}

function decodeBase64(raw: string): Buffer | null {
  const compact = raw.replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) return null;
  if (compact.includes("=") && !/^[A-Za-z0-9+/]+={1,2}$/.test(compact)) return null;
  const padLength = compact.length % 4 === 0 ? 0 : 4 - (compact.length % 4);
  if (padLength === 3) return null;
  const padded = compact + "=".repeat(padLength);
  const buf = Buffer.from(padded, "base64");
  if (buf.toString("base64").replace(/=+$/, "") !== compact.replace(/=+$/, "")) return null;
  return buf;
}

export function photoBudgetMessage(byteLengths: readonly number[]): string | null {
  if (byteLengths.length > EMAIL_JOB_LIMITS.maxPhotos) {
    return `At most ${EMAIL_JOB_LIMITS.maxPhotos} photos`;
  }
  const maxMb = EMAIL_JOB_LIMITS.maxPhotoBytes / (1024 * 1024);
  if (byteLengths.some((size) => size > EMAIL_JOB_LIMITS.maxPhotoBytes)) {
    return `Each photo must be ${maxMb}MB or smaller`;
  }
  const total = byteLengths.reduce((sum, size) => sum + size, 0);
  const totalMb = EMAIL_JOB_LIMITS.maxTotalPhotoBytes / (1024 * 1024);
  if (total > EMAIL_JOB_LIMITS.maxTotalPhotoBytes) {
    return `Photos must be ${totalMb}MB or smaller combined`;
  }
  return null;
}

export function parseEmailJobBody(
  body: unknown,
): { ok: true; value: ParsedEmailJob } | { ok: false; status: number; message: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, status: 400, message: "JSON object is required" };
  }
  const record = body as Record<string, unknown>;
  if ("businessId" in record && record.businessId != null && record.businessId !== TREEMARKABLES_BUSINESS_ID) {
    return { ok: false, status: 403, message: "This action only files Treemarkables jobs" };
  }
  if ("customerId" in record && record.customerId != null && record.customerId !== GDC_CUSTOMER_ID) {
    return { ok: false, status: 403, message: "This action only files Gisborne District Council jobs" };
  }
  if ("dryRun" in record && record.dryRun != null && typeof record.dryRun !== "boolean") {
    return { ok: false, status: 400, message: "dryRun must be a boolean" };
  }

  const gmailThreadId = asGmailId(record.gmailThreadId, "gmailThreadId");
  if (!gmailThreadId.ok) return { ok: false, status: 400, message: gmailThreadId.message };
  const gmailMessageId = asGmailId(record.gmailMessageId, "gmailMessageId");
  if (!gmailMessageId.ok) return { ok: false, status: 400, message: gmailMessageId.message };
  const locationLine = asText(record.locationLine, "locationLine");
  if (!locationLine.ok) return { ok: false, status: 400, message: locationLine.message };
  const description = asText(record.description, "description");
  if (!description.ok) return { ok: false, status: 400, message: description.message };

  let priority: EmailJobPriority | undefined;
  if (record.priority != null && record.priority !== "") {
    if (typeof record.priority !== "string" || !PRIORITIES.includes(record.priority as EmailJobPriority)) {
      return { ok: false, status: 400, message: "priority must be low, medium, high, or urgent" };
    }
    priority = record.priority as EmailJobPriority;
  }

  let notes: string | undefined;
  if (record.notes != null && record.notes !== "") {
    const parsedNotes = asText(record.notes, "notes");
    if (!parsedNotes.ok) return { ok: false, status: 400, message: parsedNotes.message };
    notes = parsedNotes.value;
  }

  const receivedAt = parseReceivedAt(record.receivedAt);
  if (!receivedAt.ok) return { ok: false, status: 400, message: receivedAt.message };

  let photos: IncomingEmailPhoto[] = [];
  if (record.photos != null) {
    if (!Array.isArray(record.photos)) {
      return { ok: false, status: 400, message: "photos must be an array" };
    }
    if (record.photos.length > EMAIL_JOB_LIMITS.maxPhotos) {
      return { ok: false, status: 400, message: `At most ${EMAIL_JOB_LIMITS.maxPhotos} photos` };
    }
    for (let index = 0; index < record.photos.length; index += 1) {
      const photo = record.photos[index];
      if (!photo || typeof photo !== "object" || Array.isArray(photo)) {
        return { ok: false, status: 400, message: `photos[${index}] must be an object` };
      }
      const item = photo as Record<string, unknown>;
      if (typeof item.filename !== "string" || item.filename.trim() === "") {
        return { ok: false, status: 400, message: `photos[${index}].filename is required` };
      }
      if (typeof item.mimeType !== "string" || item.mimeType.trim() === "") {
        return { ok: false, status: 400, message: `photos[${index}].mimeType is required` };
      }
      if (typeof item.base64 !== "string" || item.base64.trim() === "") {
        return { ok: false, status: 400, message: `photos[${index}].base64 is required` };
      }
      photos.push({
        filename: item.filename,
        mimeType: item.mimeType,
        base64: item.base64,
      });
    }
  }

  return {
    ok: true,
    value: {
      gmailThreadId: gmailThreadId.value,
      gmailMessageId: gmailMessageId.value,
      locationLine: locationLine.value,
      description: description.value,
      priority,
      notes,
      receivedAt: receivedAt.value,
      dryRun: record.dryRun === true,
      photos,
    },
  };
}

function photoBase64(raw: string, mime: ImageMime, index: number): { ok: true; base64: string } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (trimmed.startsWith("data:")) {
    const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
    if (!match) return { ok: false, message: `photos[${index}] data URL is invalid` };
    const headerMime = normalizeMime(match[1]);
    if (headerMime !== mime) {
      return { ok: false, message: `photos[${index}] data URL type does not match mimeType` };
    }
    return { ok: true, base64: match[2] };
  }
  return { ok: true, base64: trimmed };
}

export function decodeEmailJobPhotos(
  photos: readonly IncomingEmailPhoto[],
): { ok: true; value: DecodedEmailPhoto[] } | { ok: false; message: string } {
  const budget = photoBudgetMessage(photos.map(() => 0));
  if (budget && photos.length > EMAIL_JOB_LIMITS.maxPhotos) {
    return { ok: false, message: budget };
  }
  const decoded: DecodedEmailPhoto[] = [];
  let totalBytes = 0;
  for (let index = 0; index < photos.length; index += 1) {
    const photo = photos[index];
    const mime = normalizeMime(photo.mimeType);
    if (!mime) {
      return { ok: false, message: `photos[${index}] must be a jpeg, png, gif, webp, heic, or heif image` };
    }
    const filename = safePhotoFilename(photo.filename, mime);
    if (!filename) {
      return { ok: false, message: `photos[${index}].filename is invalid` };
    }
    const base64 = photoBase64(photo.base64, mime, index);
    if (!base64.ok) return base64;
    const maxChars = Math.ceil(EMAIL_JOB_LIMITS.maxPhotoBytes / 3) * 4 + 4;
    if (base64.base64.replace(/\s/g, "").length > maxChars) {
      return { ok: false, message: `photos[${index}] is larger than 10MB` };
    }
    const buffer = decodeBase64(base64.base64);
    if (!buffer || buffer.length === 0) {
      return { ok: false, message: `photos[${index}].base64 is invalid` };
    }
    if (buffer.length > EMAIL_JOB_LIMITS.maxPhotoBytes) {
      return { ok: false, message: `photos[${index}] is larger than 10MB` };
    }
    if (!matchesMagic(mime, buffer)) {
      return { ok: false, message: `photos[${index}] contents do not match ${mime}` };
    }
    totalBytes += buffer.length;
    if (totalBytes > EMAIL_JOB_LIMITS.maxTotalPhotoBytes) {
      const totalMb = EMAIL_JOB_LIMITS.maxTotalPhotoBytes / (1024 * 1024);
      return { ok: false, message: `Photos must be ${totalMb}MB or smaller combined` };
    }
    decoded.push({ filename, mimeType: mime, buffer });
  }
  const combined = photoBudgetMessage(decoded.map((photo) => photo.buffer.length));
  if (combined) return { ok: false, message: combined };
  return { ok: true, value: decoded };
}

export function buildEmailJobInsert(input: {
  jobNumber: string;
  address: string;
  description: string;
  priority?: EmailJobPriority;
  notes?: string;
  externalId: string;
  now: Date;
  /** Email Date header. Omitted means the job card create time (`now`). */
  receivedAt?: Date;
}): Record<string, unknown> {
  return {
    customerId: GDC_CUSTOMER_ID,
    jobNumber: input.jobNumber,
    title: "",
    description: input.description,
    address: input.address,
    status: "work_order",
    scheduledDate: null,
    priority: input.priority ?? null,
    notes: input.notes ?? null,
    externalId: input.externalId,
    importSource: EMAIL_JOB_IMPORT_SOURCE,
    leadSource: "repeat",
    receivedAt: input.receivedAt ?? input.now,
    metricsEligible: true,
    metricsStartDate: input.now,
    lastActivityAt: input.now,
    lineItems: [],
  };
}

export function buildEmailDiaryEntry(input: {
  jobId: string;
  parsed: ParsedEmailJob;
  photoUrls: readonly string[];
  followUp?: boolean;
}): EmailJobDiaryInput {
  const count = input.photoUrls.length;
  const title = count > 1
    ? `${count} Photos Added`
    : count === 1
      ? "Photo Added"
      : input.followUp
        ? "Email update"
        : "Email work request";
  return {
    jobId: input.jobId,
    entryType: count > 0 ? "photo" : "note",
    title,
    description: composeDiaryDescription(input.parsed.locationLine, input.parsed.description, input.parsed.notes),
    authorName: "Email",
    authorRole: "system",
    isPrivate: false,
    tags: ["email"],
    ...(count > 0
      ? { photoUrl: input.photoUrls[0], photos: [...input.photoUrls] }
      : {}),
    metadata: {
      source: "email-jobs",
      gmailThreadId: input.parsed.gmailThreadId,
      gmailMessageId: input.parsed.gmailMessageId,
      locationLine: input.parsed.locationLine,
      photoCount: count,
      priority: input.parsed.priority ?? null,
      notes: input.parsed.notes ?? null,
    },
  };
}
