// Parse vision-model markup for a quoting photo and map it onto the photo
// annotator's native shapes.
//
// The editor stores every coordinate as a fraction of the image WIDTH (x and y
// share that denominator). Vision models usually emit 0–1 or 0–1000 with x
// relative to width and y relative to height, so this module converts, clamps,
// and pairs each mark with a short client-facing label.

export const AI_ANNOTATION_ID_PREFIX = "ai-";
export const MAX_VOICE_ANNOTATIONS = 12;
export const MAX_VOICE_LABEL_CHARS = 32;
export const MAX_VOICE_INSTRUCTION_CHARS = 800;
export const MAX_VOICE_IMAGE_BASE64_CHARS = 8_000_000;

export const ANNOTATOR_COLORS = [
  "#FF3B30",
  "#34C759",
  "#FFFFFF",
  "#000000",
  "#FFCC00",
  "#3498DB",
] as const;

export type AnnotatorColor = (typeof ANNOTATOR_COLORS)[number];

export type NativeAnnotationShape =
  | {
      type: "pen";
      id: string;
      color: string;
      strokeWidth: number;
      points: number[];
    }
  | {
      type: "arrow";
      id: string;
      color: string;
      strokeWidth: number;
      points: [number, number, number, number];
    }
  | {
      type: "rect";
      id: string;
      color: string;
      strokeWidth: number;
      x: number;
      y: number;
      w: number;
      h: number;
    }
  | {
      type: "circle";
      id: string;
      color: string;
      strokeWidth: number;
      x: number;
      y: number;
      r: number;
    }
  | {
      type: "text";
      id: string;
      color: string;
      x: number;
      y: number;
      text: string;
      fontSize: number;
      boxWidth?: number;
      boxHeight?: number;
    };

export type VisionMarkKind = "arrow" | "circle" | "rect" | "cut" | "label";

export interface VisionMark {
  kind: VisionMarkKind;
  label: string;
  color: AnnotatorColor;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  w?: number;
  h?: number;
  r?: number;
  points?: number[];
}

export interface VoiceAnnotateRequest {
  instruction: string;
  imageBase64: string;
  mimeType: string;
  imageWidth: number;
  imageHeight: number;
}

export class VoiceAnnotateError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "VoiceAnnotateError";
    this.status = status;
  }
}

const COLOR_ALIASES: Record<string, AnnotatorColor> = {
  red: "#FF3B30",
  "#ff3b30": "#FF3B30",
  green: "#34C759",
  "#34c759": "#34C759",
  white: "#FFFFFF",
  "#ffffff": "#FFFFFF",
  black: "#000000",
  "#000000": "#000000",
  yellow: "#FFCC00",
  "#ffcc00": "#FFCC00",
  blue: "#3498DB",
  "#3498db": "#3498DB",
};

const KIND_ALIASES: Record<string, VisionMarkKind> = {
  arrow: "arrow",
  pointer: "arrow",
  circle: "circle",
  oval: "circle",
  highlight: "circle",
  rect: "rect",
  rectangle: "rect",
  box: "rect",
  cut: "cut",
  line: "cut",
  cutline: "cut",
  "cut-line": "cut",
  polyline: "cut",
  pen: "cut",
  label: "label",
  text: "label",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function isAiAnnotationId(id: string): boolean {
  return id.startsWith(AI_ANNOTATION_ID_PREFIX);
}

export function shortenClientLabel(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw
    .replace(/[_*`#]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["']+|["']+$/g, "");
  if (!cleaned) return "";
  if (cleaned.length <= MAX_VOICE_LABEL_CHARS) return cleaned;
  const sliced = cleaned.slice(0, MAX_VOICE_LABEL_CHARS);
  const lastSpace = sliced.lastIndexOf(" ");
  return (lastSpace >= 12 ? sliced.slice(0, lastSpace) : sliced).trim();
}

export function resolveAnnotatorColor(
  raw: unknown,
  kind: VisionMarkKind,
  label: string,
): AnnotatorColor {
  if (typeof raw === "string") {
    const mapped = COLOR_ALIASES[raw.trim().toLowerCase()];
    if (mapped) return mapped;
  }
  const text = label.toLowerCase();
  if (/\b(protect|keep clear|avoid|fence|retain|leave)\b/.test(text)) {
    return "#FFCC00";
  }
  if (/\b(keep|retain|leave)\b/.test(text)) return "#34C759";
  if (kind === "label") return "#FFFFFF";
  return "#FF3B30";
}

function normalizeKind(raw: unknown): VisionMarkKind | null {
  if (typeof raw !== "string") return null;
  return KIND_ALIASES[raw.trim().toLowerCase()] ?? null;
}

export type CoordScale = "unit" | "thousand" | "pixel";

export function inferCoordScale(
  values: number[],
  imageWidth: number,
  imageHeight: number,
): CoordScale {
  const max = values.reduce((acc, value) => Math.max(acc, Math.abs(value)), 0);
  if (max <= 1.5) return "unit";
  if (max <= 1000.5) return "thousand";
  const pixelCap = Math.max(imageWidth, imageHeight, 1) * 1.05;
  if (max <= pixelCap) return "pixel";
  return "thousand";
}

function toImageFraction(
  value: number,
  axis: "x" | "y",
  scale: CoordScale,
  imageWidth: number,
  imageHeight: number,
): number {
  if (scale === "unit") return value;
  if (scale === "thousand") return value / 1000;
  const denom = axis === "x" ? imageWidth : imageHeight;
  return denom > 0 ? value / denom : 0;
}

/** Convert image-space fractions (x of width, y of height) to annotator width-fractions. */
export function imageFractionToAnnotator(
  xFrac: number,
  yFrac: number,
  imageWidth: number,
  imageHeight: number,
): { x: number; y: number } {
  const aspect = imageWidth > 0 ? imageHeight / imageWidth : 1;
  return {
    x: clamp(xFrac, 0, 1),
    y: clamp(yFrac, 0, 1) * aspect,
  };
}

function readPoint(
  mark: Record<string, unknown>,
  xKeys: string[],
  yKeys: string[],
): { x: number; y: number } | null {
  let x: number | null = null;
  let y: number | null = null;
  for (const key of xKeys) {
    x = asFiniteNumber(mark[key]);
    if (x != null) break;
  }
  for (const key of yKeys) {
    y = asFiniteNumber(mark[key]);
    if (y != null) break;
  }
  if (x == null || y == null) return null;
  return { x, y };
}

function readPoints(raw: unknown): Array<{ x: number; y: number }> {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  if (raw.every((item) => typeof item === "number" || typeof item === "string")) {
    const nums = raw
      .map((item) => asFiniteNumber(item))
      .filter((item): item is number => item != null);
    const points: Array<{ x: number; y: number }> = [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      points.push({ x: nums[i], y: nums[i + 1] });
    }
    return points;
  }
  const points: Array<{ x: number; y: number }> = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const point = readPoint(item, ["x"], ["y"]);
    if (point) points.push(point);
  }
  return points;
}

function parseOneMark(raw: unknown): VisionMark | null {
  if (!isRecord(raw)) return null;
  const kind = normalizeKind(raw.kind ?? raw.type ?? raw.shape);
  if (!kind) return null;
  const label = shortenClientLabel(raw.label ?? raw.text ?? raw.caption ?? "");
  const start =
    readPoint(raw, ["x", "x1", "cx"], ["y", "y1", "cy"]) ??
    (Array.isArray(raw.points) ? readPoints(raw.points)[0] ?? null : null);
  if (!start && kind !== "cut") return null;
  const end = readPoint(raw, ["x2"], ["y2"]);
  const points = readPoints(raw.points);
  const w = asFiniteNumber(raw.w ?? raw.width);
  const h = asFiniteNumber(raw.h ?? raw.height);
  const r = asFiniteNumber(raw.r ?? raw.radius);
  const origin = start ?? points[0];
  if (!origin) return null;
  return {
    kind,
    label,
    color: resolveAnnotatorColor(raw.color, kind, label),
    x: origin.x,
    y: origin.y,
    x2: end?.x,
    y2: end?.y,
    w: w ?? undefined,
    h: h ?? undefined,
    r: r ?? undefined,
    points: points.length > 0 ? points.flatMap((point) => [point.x, point.y]) : undefined,
  };
}

export function parseVisionAnnotationOutput(raw: unknown): VisionMark[] {
  let payload: unknown = raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      payload = JSON.parse(trimmed);
    } catch {
      const start = trimmed.indexOf("{");
      const end = trimmed.lastIndexOf("}");
      if (start >= 0 && end > start) {
        try {
          payload = JSON.parse(trimmed.slice(start, end + 1));
        } catch {
          return [];
        }
      } else {
        return [];
      }
    }
  }

  const list = Array.isArray(payload)
    ? payload
    : isRecord(payload)
      ? (payload.annotations ?? payload.marks ?? payload.shapes)
      : null;
  if (!Array.isArray(list)) return [];

  const marks: VisionMark[] = [];
  for (const item of list) {
    const mark = parseOneMark(item);
    if (mark) marks.push(mark);
    if (marks.length >= MAX_VOICE_ANNOTATIONS) break;
  }
  return marks;
}

function nextId(index: number, suffix: string): string {
  return `${AI_ANNOTATION_ID_PREFIX}${index}-${suffix}`;
}

function convertPoint(
  x: number,
  y: number,
  scale: CoordScale,
  imageWidth: number,
  imageHeight: number,
): { x: number; y: number } {
  return imageFractionToAnnotator(
    toImageFraction(x, "x", scale, imageWidth, imageHeight),
    toImageFraction(y, "y", scale, imageWidth, imageHeight),
    imageWidth,
    imageHeight,
  );
}

function convertLength(
  value: number,
  axis: "x" | "y",
  scale: CoordScale,
  imageWidth: number,
  imageHeight: number,
): number {
  const frac = toImageFraction(Math.abs(value), axis, scale, imageWidth, imageHeight);
  if (axis === "x") return clamp(frac, 0.01, 1);
  const aspect = imageWidth > 0 ? imageHeight / imageWidth : 1;
  return clamp(frac, 0.01, 1) * aspect;
}

function labelBox(text: string): { boxWidth: number; boxHeight: number; fontSize: number } {
  const fontSize = 0.04;
  const boxWidth = clamp(0.08 + text.length * 0.018, 0.18, 0.46);
  const boxHeight = fontSize * 1.4;
  return { boxWidth, boxHeight, fontSize };
}

function placeLabel(
  text: string,
  anchorX: number,
  anchorY: number,
  imageWidth: number,
  imageHeight: number,
  color: string,
  id: string,
): NativeAnnotationShape {
  const aspect = imageWidth > 0 ? imageHeight / imageWidth : 1;
  const box = labelBox(text);
  const x = clamp(anchorX, 0.01, Math.max(0.01, 1 - box.boxWidth));
  const y = clamp(anchorY - box.boxHeight - 0.01, 0.01, Math.max(0.01, aspect - box.boxHeight));
  return {
    type: "text",
    id,
    color: color === "#000000" ? "#FFFFFF" : color,
    x,
    y,
    text,
    fontSize: box.fontSize,
    boxWidth: box.boxWidth,
    boxHeight: box.boxHeight,
  };
}

export function mapVisionMarksToAnnotationShapes(
  marks: VisionMark[],
  imageWidth: number,
  imageHeight: number,
): NativeAnnotationShape[] {
  const width = imageWidth > 0 ? imageWidth : 1;
  const height = imageHeight > 0 ? imageHeight : 1;
  const scale = inferCoordScale(
    marks.flatMap((mark) => [
      mark.x,
      mark.y,
      mark.x2 ?? 0,
      mark.y2 ?? 0,
      mark.w ?? 0,
      mark.h ?? 0,
      mark.r ?? 0,
      ...(mark.points ?? []),
    ]),
    width,
    height,
  );

  const shapes: NativeAnnotationShape[] = [];
  marks.forEach((mark, index) => {
    const strokeWidth = 4;
    if (mark.kind === "arrow") {
      const start = convertPoint(mark.x, mark.y, scale, width, height);
      const end = convertPoint(mark.x2 ?? mark.x, mark.y2 ?? mark.y, scale, width, height);
      if (Math.hypot(end.x - start.x, end.y - start.y) < 0.02) return;
      shapes.push({
        type: "arrow",
        id: nextId(index, "arrow"),
        color: mark.color,
        strokeWidth,
        points: [start.x, start.y, end.x, end.y],
      });
      if (mark.label) {
        shapes.push(placeLabel(mark.label, start.x, start.y, width, height, mark.color, nextId(index, "label")));
      }
      return;
    }

    if (mark.kind === "circle") {
      const center = convertPoint(mark.x, mark.y, scale, width, height);
      const radius = convertLength(mark.r ?? 80, "x", scale, width, height);
      shapes.push({
        type: "circle",
        id: nextId(index, "circle"),
        color: mark.color,
        strokeWidth,
        x: center.x,
        y: center.y,
        r: Math.max(0.03, radius),
      });
      if (mark.label) {
        shapes.push(
          placeLabel(mark.label, center.x - radius, center.y - radius, width, height, mark.color, nextId(index, "label")),
        );
      }
      return;
    }

    if (mark.kind === "rect") {
      const origin = convertPoint(mark.x, mark.y, scale, width, height);
      const w = convertLength(mark.w ?? 160, "x", scale, width, height);
      const h = convertLength(mark.h ?? 120, "y", scale, width, height);
      shapes.push({
        type: "rect",
        id: nextId(index, "rect"),
        color: mark.color,
        strokeWidth,
        x: origin.x,
        y: origin.y,
        w,
        h,
      });
      if (mark.label) {
        shapes.push(placeLabel(mark.label, origin.x, origin.y, width, height, mark.color, nextId(index, "label")));
      }
      return;
    }

    if (mark.kind === "cut") {
      const rawPoints =
        mark.points && mark.points.length >= 4
          ? mark.points
          : [mark.x, mark.y, mark.x2 ?? mark.x, mark.y2 ?? mark.y];
      const points: number[] = [];
      for (let i = 0; i + 1 < rawPoints.length; i += 2) {
        const point = convertPoint(rawPoints[i], rawPoints[i + 1], scale, width, height);
        points.push(point.x, point.y);
      }
      if (points.length < 4) return;
      shapes.push({
        type: "pen",
        id: nextId(index, "cut"),
        color: mark.color,
        strokeWidth: 6,
        points,
      });
      if (mark.label) {
        shapes.push(placeLabel(mark.label, points[0], points[1], width, height, mark.color, nextId(index, "label")));
      }
      return;
    }

    const origin = convertPoint(mark.x, mark.y, scale, width, height);
    const text = mark.label || "Note";
    shapes.push(placeLabel(text, origin.x, origin.y + 0.05, width, height, mark.color, nextId(index, "label")));
  });

  return shapes;
}

export function visionOutputToAnnotationShapes(
  raw: unknown,
  imageWidth: number,
  imageHeight: number,
): NativeAnnotationShape[] {
  return mapVisionMarksToAnnotationShapes(
    parseVisionAnnotationOutput(raw),
    imageWidth,
    imageHeight,
  );
}

function stripDataUrl(imageBase64: string): { mimeType: string | null; data: string } {
  const match = imageBase64.match(/^data:([^;]+);base64,([\s\S]+)$/);
  if (!match) return { mimeType: null, data: imageBase64.replace(/\s+/g, "") };
  return { mimeType: match[1], data: match[2].replace(/\s+/g, "") };
}

export function decodeVoiceAnnotateImage(imageBase64: string, mimeType?: string): {
  mimeType: string;
  data: string;
  bytes: number;
} {
  const stripped = stripDataUrl(imageBase64);
  const data = stripped.data;
  if (!data || !/^[A-Za-z0-9+/]+=*$/.test(data.slice(0, 80).replace(/\s+/g, ""))) {
    throw new VoiceAnnotateError(400, "Photo data is missing or not valid base64.");
  }
  const bytes = Math.floor((data.length * 3) / 4);
  const mime = (stripped.mimeType || mimeType || "image/jpeg").toLowerCase();
  if (!/^image\/(jpeg|jpg|png|webp)$/.test(mime)) {
    throw new VoiceAnnotateError(400, "Photo must be a JPEG, PNG, or WebP image.");
  }
  return { mimeType: mime === "image/jpg" ? "image/jpeg" : mime, data, bytes };
}

export function validateVoiceAnnotateRequest(body: unknown): VoiceAnnotateRequest {
  if (!isRecord(body)) {
    throw new VoiceAnnotateError(400, "Send the photo and the spoken instruction.");
  }
  const instruction = typeof body.instruction === "string" ? body.instruction.trim() : "";
  if (!instruction) {
    throw new VoiceAnnotateError(400, "Say or type the work to mark on the photo.");
  }
  if (instruction.length > MAX_VOICE_INSTRUCTION_CHARS) {
    throw new VoiceAnnotateError(400, "That instruction is too long. Shorten it and try again.");
  }
  const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
  if (!imageBase64) {
    throw new VoiceAnnotateError(400, "The photo is missing.");
  }
  if (imageBase64.length > MAX_VOICE_IMAGE_BASE64_CHARS) {
    throw new VoiceAnnotateError(400, "The photo is too large to analyse. Try a smaller photo.");
  }
  const imageWidth = asFiniteNumber(body.imageWidth);
  const imageHeight = asFiniteNumber(body.imageHeight);
  if (imageWidth == null || imageHeight == null || imageWidth < 8 || imageHeight < 8) {
    throw new VoiceAnnotateError(400, "Photo width and height are required.");
  }
  const decoded = decodeVoiceAnnotateImage(
    imageBase64,
    typeof body.mimeType === "string" ? body.mimeType : undefined,
  );
  return {
    instruction,
    imageBase64: `data:${decoded.mimeType};base64,${decoded.data}`,
    mimeType: decoded.mimeType,
    imageWidth,
    imageHeight,
  };
}

export function sniffAudioFilename(mimeType: string, originalName?: string): string {
  const mime = mimeType.toLowerCase();
  if (originalName && /\.(mp3|m4a|wav|aac|ogg|webm|mp4)$/i.test(originalName)) {
    return originalName;
  }
  if (mime.includes("mp4") || mime.includes("m4a") || mime.includes("aac")) return "recording.m4a";
  if (mime.includes("wav")) return "recording.wav";
  if (mime.includes("ogg")) return "recording.ogg";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "recording.mp3";
  return "recording.webm";
}
