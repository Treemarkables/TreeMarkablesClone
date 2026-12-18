/**
 * Privacy-safe captions for branded before/after marketing images.
 *
 * The caption is the work type and the suburb. It must not carry a customer
 * name, phone number, email, or street address.
 *
 * AI hook: pass `complete` to resolveCaption when a provider is configured.
 * The server wires this to createChatCompletion (server/openaiModels.ts) when
 * OPENAI_API_KEY is set. With no provider, the template caption is used.
 */

const STREET_WORD =
  /\b(street|st|road|rd|avenue|ave|drive|dr|lane|ln|crescent|cres|place|pl|way|terrace|tce|highway|hwy|parade|pde|close|cl|grove|gr|court|ct|boulevard|blvd|quay|rise|heights|esplanade|track)\b/i;

const STREET_LINE =
  /\b\d{1,5}[a-z]?\s+[A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*){0,4}\s+(?:street|st|road|rd|avenue|ave|drive|dr|lane|ln|crescent|cres|place|pl|way|terrace|tce|highway|hwy|parade|pde|close|cl|grove|gr|court|ct|boulevard|blvd)\b/i;

const PLACEHOLDER_ADDRESS = /^(address not specified|unknown|n\/a|na|tbc|tba)$/i;
const PHONE = /(?:\+?\d[\d\s()-]{7,}\d)/;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

export interface CaptionJob {
  title?: string | null;
  description?: string | null;
  lineItemDescriptions?: string[] | null;
}

export interface PrivacyBlocklist {
  customerName?: string | null;
  phones?: Array<string | null | undefined>;
  emails?: Array<string | null | undefined>;
  streetAddress?: string | null;
}

export interface ResolvedCaption {
  caption: string;
  source: "template" | "ai";
  workType: string;
  suburb: string;
}

function clip(value: string, max: number): string {
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (trimmed.length <= max) return trimmed;
  return trimmed.slice(0, max - 1).trimEnd() + "…";
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function blockedPhrases(block: PrivacyBlocklist): string[] {
  const phrases: string[] = [];
  const name = block.customerName?.replace(/\s+/g, " ").trim();
  if (name && name.length >= 4) phrases.push(name);
  const street = block.streetAddress?.split(/[,|]/)[0]?.replace(/\s+/g, " ").trim();
  if (street && street.length >= 4 && (/\d/.test(street) || STREET_WORD.test(street))) {
    phrases.push(street);
  }
  return phrases;
}

export function suburbFromAddress(address: string | null | undefined): string {
  if (!address) return "";
  const localities: string[] = [];
  for (const part of address.split(/[,|]/)) {
    const cleaned = part
      .replace(/\b\d{4}\b/g, "")
      .replace(/\bnew zealand\b/gi, "")
      .replace(/\bnz\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleaned || PLACEHOLDER_ADDRESS.test(cleaned)) continue;
    if (/\d/.test(cleaned) || STREET_WORD.test(cleaned)) continue;
    if (cleaned.length < 3 || cleaned.length > 40) continue;
    localities.push(cleaned);
  }
  return localities[0] ?? "";
}

export function redactPrivate(text: string, block: PrivacyBlocklist): string {
  let out = text;
  out = out.replace(EMAIL, " ");
  out = out.replace(PHONE, " ");
  out = out.replace(STREET_LINE, " ");
  for (const phrase of blockedPhrases(block)) {
    out = out.replace(new RegExp(escapeRegExp(phrase), "ig"), " ");
  }
  for (const phone of block.phones ?? []) {
    const raw = phone?.trim();
    if (raw && raw.replace(/\D/g, "").length >= 6) {
      out = out.replace(new RegExp(escapeRegExp(raw), "ig"), " ");
    }
  }
  for (const email of block.emails ?? []) {
    const raw = email?.trim();
    if (raw && raw.includes("@")) {
      out = out.replace(new RegExp(escapeRegExp(raw), "ig"), " ");
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

export function marketingWorkType(job: CaptionJob, block: PrivacyBlocklist): string {
  const candidates = [
    job.title,
    ...(job.lineItemDescriptions ?? []),
    job.description?.split(/[\n.]/)[0],
  ];
  for (const candidate of candidates) {
    const cleaned = redactPrivate(candidate ?? "", block).replace(/^[-–—:\s]+|[-–—:\s]+$/g, "");
    if (cleaned.length >= 3 && !PLACEHOLDER_ADDRESS.test(cleaned)) return clip(cleaned, 60);
  }
  return "Completed work";
}

export function templateCaption(workType: string, suburb: string): string {
  const work = workType.trim();
  const place = suburb.trim();
  if (work && place && work !== "Completed work") return clip(`${work} in ${place}`, 120);
  if (place) return clip(`Completed work in ${place}`, 120);
  if (work) return clip(work, 120);
  return "Completed work";
}

export function captionIsPrivateSafe(caption: string, block: PrivacyBlocklist): boolean {
  const text = caption.trim();
  if (!text) return false;
  if (EMAIL.test(text) || PHONE.test(text) || STREET_LINE.test(text)) return false;
  const lower = text.toLowerCase();
  const digits = text.replace(/\D/g, "");
  for (const phrase of blockedPhrases(block)) {
    if (lower.includes(phrase.toLowerCase())) return false;
  }
  for (const phone of block.phones ?? []) {
    const phoneDigits = (phone ?? "").replace(/\D/g, "");
    if (phoneDigits.length >= 6 && digits.includes(phoneDigits)) return false;
  }
  for (const email of block.emails ?? []) {
    const raw = email?.trim().toLowerCase();
    if (raw && raw.includes("@") && lower.includes(raw)) return false;
  }
  return true;
}

export function buildCaptionPrompt(workType: string, suburb: string, notes: string): string {
  return [
    "Write one short marketing caption for a before-and-after photo of completed trade work in New Zealand.",
    "Maximum 90 characters. NZ English. No emoji. No hashtags. No quotation marks.",
    "Use only the work type and suburb below.",
    "Do not include a person's name, phone number, email, street name, or street number.",
    `Work type: ${workType || "Completed work"}`,
    suburb ? `Suburb: ${suburb}` : "Suburb: unknown. Do not invent a place.",
    notes ? `Work notes, already stripped of private details: ${notes.slice(0, 400)}` : "",
    'Reply with JSON: {"caption":"..."}',
  ].filter(Boolean).join("\n");
}

function parseAiCaption(raw: string): string {
  const trimmed = raw.trim();
  try {
    const parsed = JSON.parse(trimmed) as { caption?: unknown };
    if (typeof parsed.caption === "string") return parsed.caption.trim();
  } catch {
    // The model sometimes returns the caption as plain text.
  }
  return trimmed.replace(/^["']|["']$/g, "").trim();
}

export async function resolveCaption(input: {
  job: CaptionJob;
  address?: string | null;
  block: PrivacyBlocklist;
  complete?: (prompt: string) => Promise<string>;
}): Promise<ResolvedCaption> {
  const suburb = suburbFromAddress(input.address);
  const workType = marketingWorkType(input.job, input.block);
  const fallback: ResolvedCaption = {
    caption: templateCaption(workType, suburb),
    source: "template",
    workType,
    suburb,
  };
  if (!input.complete) return fallback;
  const notes = redactPrivate(input.job.description ?? "", input.block);
  const prompt = buildCaptionPrompt(workType, suburb, notes);
  try {
    const caption = clip(parseAiCaption(await input.complete(prompt)), 120);
    if (!captionIsPrivateSafe(caption, input.block)) return fallback;
    return { caption, source: "ai", workType, suburb };
  } catch {
    return fallback;
  }
}

export function acceptEditedCaption(
  caption: string,
  block: PrivacyBlocklist,
): { ok: true; caption: string } | { ok: false; message: string } {
  const text = caption.replace(/\s+/g, " ").trim();
  if (text.length < 2 || text.length > 160) {
    return { ok: false, message: "Caption must be between 2 and 160 characters" };
  }
  if (!captionIsPrivateSafe(text, block)) {
    return {
      ok: false,
      message: "Caption can only describe the work and the suburb",
    };
  }
  return { ok: true, caption: text };
}

export type PhotoRole = "before" | "after" | "none";

export function applyPhotoRole(
  before: readonly string[],
  after: readonly string[],
  photoUrl: string,
  role: PhotoRole,
): { beforePhotos: string[]; afterPhotos: string[] } {
  const url = photoUrl.trim();
  const beforePhotos = before.filter((item) => item !== url);
  const afterPhotos = after.filter((item) => item !== url);
  if (role === "before") beforePhotos.push(url);
  if (role === "after") afterPhotos.push(url);
  return { beforePhotos, afterPhotos };
}

export function isJobPhotoUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (trimmed.length < 8 || trimmed.length > 500 || trimmed.includes("..")) return false;
  return trimmed.startsWith("/objects/photos/") || trimmed.startsWith("/photos/");
}
