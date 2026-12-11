import OpenAI from "openai";
import { clientSafeErrorText } from "./httpErrorText";

/**
 * Screenshot → lead details for the Create Lead from Message dialog.
 *
 * OpenAI shut down `gpt-5` on 11 Dec 2026 (replacement: `gpt-6.2-sol`).
 * Override with OPENAI_VISION_MODEL if a key cannot use that id.
 * The key is OPENAI_API_KEY, the same client the rest of the server uses.
 */
export const DEFAULT_LEAD_SCREENSHOT_MODEL = "gpt-6.2-sol";

/** Decoded image cap. The JSON body limit is already 50mb; this fails clearly before the model call. */
export const MAX_SCREENSHOT_BYTES = 15 * 1024 * 1024;

/** Output budget includes reasoning tokens on GPT-6. 1024 was small enough to truncate the JSON. */
const MAX_COMPLETION_TOKENS = 4096;
const VISION_TIMEOUT_MS = 45_000;

export const LEAD_SCREENSHOT_PROMPT = `You extract customer details from a screenshot of a messaging conversation (iPhone Messages, SMS, WhatsApp, Messenger, or Android Messages) for a field-service business in New Zealand.

Return JSON with exactly these string keys: "name", "phone", "email", "address", "description". Use an empty string when a value is not visible. Do not invent details.

Phone — read the header, not only the bubbles:
- The customer's number is often only at the TOP of the screen: the conversation title (an unsaved contact is shown as the number itself, for example "+64 21 555 0100") or the grey subtitle under a saved name.
- Copy that header number into "phone" even when the message bubbles never repeat it.
- Keep the number as shown, including a leading +64.

Also extract:
- name: the customer's name from the header (when it is a name, not a number) or from the message. If no name is written, derive one from an email local part (the text before @): split on dots, underscores, hyphens or digits, drop the digits, and Title Case the words. Example: "jules.hal@example.com" → "Jules Hal". Do not do this for generic local parts: info, admin, contact, hello, sales, office, enquiries, noreply.
- email: any email address in the messages.
- address: the service address (street, road, suburb). Ignore addresses that are only in a business signature.
- description: a short summary of the work they are asking for.`;

export class LeadScreenshotError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "LeadScreenshotError";
    this.status = status;
  }
}

export type LeadExtract = {
  name: string;
  phone: string;
  email: string;
  address: string;
  description: string;
};

export type ScreenshotMime =
  | "image/png"
  | "image/jpeg"
  | "image/gif"
  | "image/webp"
  | "image/heic"
  | "image/heif";

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "heif", "mif1", "msf1"]);

export function leadScreenshotModel(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.OPENAI_VISION_MODEL?.trim();
  return configured || DEFAULT_LEAD_SCREENSHOT_MODEL;
}

export function sniffImageMime(bytes: Buffer): ScreenshotMime | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length >= 6) {
    const gif = bytes.subarray(0, 6).toString("ascii");
    if (gif === "GIF87a" || gif === "GIF89a") return "image/gif";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  const brands = ftypBrands(bytes);
  if (brands.some((brand) => HEIC_BRANDS.has(brand))) {
    return brands.includes("heif") || brands.includes("mif1") || brands.includes("msf1")
      ? "image/heif"
      : "image/heic";
  }
  return null;
}

function ftypBrands(bytes: Buffer): string[] {
  if (bytes.length < 12 || bytes.subarray(4, 8).toString("ascii") !== "ftyp") return [];
  const boxSize = bytes.readUInt32BE(0);
  const end = Math.min(bytes.length, boxSize >= 16 ? boxSize : Math.min(bytes.length, 64));
  const brands: string[] = [];
  for (let i = 8; i + 4 <= end; i += 4) {
    const brand = bytes.subarray(i, i + 4).toString("ascii").toLowerCase().replace(/\0/g, "").trim();
    if (/^[a-z0-9]{4}$/.test(brand)) brands.push(brand);
  }
  return brands;
}

const DATA_URL = /^data:([^;,]+)?;base64,([\s\S]*)$/i;

export function decodeScreenshotImage(image: unknown): { bytes: Buffer; dataUrl: string; mime: ScreenshotMime } {
  if (typeof image !== "string" || !image.trim()) {
    throw new LeadScreenshotError(400, "Screenshot image is required");
  }
  let payload = image.trim();
  const dataUrl = payload.match(DATA_URL);
  if (dataUrl) payload = dataUrl[2] ?? "";
  payload = payload.replace(/\s/g, "");
  if (!payload) throw new LeadScreenshotError(400, "Screenshot image is required");

  const bytes = Buffer.from(payload, "base64");
  if (bytes.length === 0) {
    throw new LeadScreenshotError(400, "Screenshot image is empty");
  }
  if (bytes.length > MAX_SCREENSHOT_BYTES) {
    throw new LeadScreenshotError(
      413,
      "This screenshot is too large to read. The app compresses photos before upload — try again from the Screenshot tab, or choose a smaller image.",
    );
  }

  const mime = sniffImageMime(bytes);
  if (mime === "image/heic" || mime === "image/heif") {
    throw new LeadScreenshotError(
      400,
      "This photo is in HEIC format, which screenshot reading can't open. Save it as a JPEG, or upload a screenshot (those are PNG).",
    );
  }
  if (!mime) {
    throw new LeadScreenshotError(
      400,
      "That file isn't a PNG, JPEG, GIF, or WEBP image. iPhone HEIC photos need to be saved as JPEG first.",
    );
  }

  return { bytes, mime, dataUrl: `data:${mime};base64,${bytes.toString("base64")}` };
}

export function parseModelJson(raw: string): unknown {
  let body = raw.trim();
  const wrapped = body.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (wrapped?.[1]) body = wrapped[1].trim();
  try {
    return JSON.parse(body);
  } catch {
    const start = body.indexOf("{");
    const end = body.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(body.slice(start, end + 1));
    throw new SyntaxError("Model output was not JSON");
  }
}

const PHONE_ONLY = /^\+?[\d\s().-]{8,}$/;

function textField(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function digitCount(value: string): number {
  return value.replace(/\D/g, "").length;
}

/** A header that is only a phone number is sometimes returned as the name. */
export function normalizeLeadExtract(raw: Record<string, unknown>): LeadExtract {
  let name = textField(raw.name);
  let phone = textField(raw.phone);
  if (!phone && PHONE_ONLY.test(name) && digitCount(name) >= 8) {
    phone = name;
    name = "";
  }
  return {
    name,
    phone,
    email: textField(raw.email),
    address: textField(raw.address),
    description: textField(raw.description),
  };
}

export function parseLeadModelOutput(raw: string): LeadExtract {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new LeadScreenshotError(
      502,
      "The screenshot reader returned an empty response. Try again, or paste the message text.",
    );
  }
  let parsed: unknown;
  try {
    parsed = parseModelJson(trimmed);
  } catch {
    throw new LeadScreenshotError(
      502,
      "The screenshot reader returned details that were not valid JSON. Try again.",
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new LeadScreenshotError(
      502,
      "The screenshot reader returned details in an unexpected shape. Try again.",
    );
  }
  return normalizeLeadExtract(parsed as Record<string, unknown>);
}

function readStatus(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === "number") return status;
  }
  return undefined;
}

export function mapLeadScreenshotFailure(error: unknown): LeadScreenshotError {
  if (error instanceof LeadScreenshotError) return error;
  const status = readStatus(error);
  const detail = clientSafeErrorText(error, "Failed to extract details from screenshot")
    .replace(/[A-Za-z0-9+/]{80,}={0,2}/g, "[image]");
  const lower = detail.toLowerCase();

  if (status === 401 || /incorrect api key|invalid api key|missing api key/.test(lower)) {
    return new LeadScreenshotError(503, "Screenshot reading is not configured (the AI key was rejected).");
  }
  if (
    /model/.test(lower) &&
    /does not exist|not found|deprecated|shutdown|retired|no access|invalid/.test(lower)
  ) {
    return new LeadScreenshotError(
      503,
      `Screenshot reading is unavailable because the AI model was rejected: ${detail}`,
    );
  }
  if (/heic|heif/.test(lower) || /invalid image|unsupported image|could not process image|image_url/.test(lower)) {
    return new LeadScreenshotError(
      400,
      "That image could not be read. Use a PNG or JPEG screenshot. iPhone HEIC photos need to be saved as JPEG first.",
    );
  }
  if (status === 429 || /rate limit|too many requests/.test(lower)) {
    return new LeadScreenshotError(429, "The AI service is busy. Wait a moment and try the screenshot again.");
  }
  if (status === 408 || status === 504 || /timeout|timed out|\baborted\b|\babort\b/.test(lower)) {
    return new LeadScreenshotError(
      504,
      "Reading the screenshot took too long. Try again, or paste the message text instead.",
    );
  }
  if (detail === "Failed to extract details from screenshot") {
    return new LeadScreenshotError(500, detail);
  }
  return new LeadScreenshotError(502, `Could not read the screenshot: ${detail}`);
}

export type LeadScreenshotRequest = {
  model: string;
  prompt: string;
  dataUrl: string;
};

export async function extractLeadFromScreenshot(options: {
  image: unknown;
  apiKey: string | undefined;
  model: string;
  complete: (request: LeadScreenshotRequest) => Promise<string>;
}): Promise<LeadExtract> {
  if (!options.apiKey?.trim()) {
    throw new LeadScreenshotError(503, "Screenshot reading is not configured (OPENAI_API_KEY is missing).");
  }
  const prepared = decodeScreenshotImage(options.image);
  let raw: string;
  try {
    raw = await options.complete({
      model: options.model,
      prompt: LEAD_SCREENSHOT_PROMPT,
      dataUrl: prepared.dataUrl,
    });
  } catch (error) {
    throw mapLeadScreenshotFailure(error);
  }
  return parseLeadModelOutput(raw);
}

type VisionMessage = {
  content?: string | null;
  refusal?: string | null;
};

/**
 * One vision call. `reasoning_effort: "low"` keeps a short extraction inside the
 * timeout; the token cap includes reasoning tokens. Temperature is omitted.
 */
export async function completeLeadScreenshot(
  openai: OpenAI,
  request: LeadScreenshotRequest,
): Promise<string> {
  const response = await openai.chat.completions.create(
    {
      model: request.model,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: request.prompt },
            { type: "image_url", image_url: { url: request.dataUrl, detail: "high" } },
          ],
        },
      ],
      response_format: { type: "json_object" },
      max_completion_tokens: MAX_COMPLETION_TOKENS,
      reasoning_effort: "low",
    },
    { timeout: VISION_TIMEOUT_MS },
  );
  const message = response.choices[0]?.message as VisionMessage | undefined;
  if (message?.refusal) {
    throw new LeadScreenshotError(
      422,
      "The screenshot reader declined to read this image. Try a screenshot of just the conversation.",
    );
  }
  return message?.content ?? "";
}
