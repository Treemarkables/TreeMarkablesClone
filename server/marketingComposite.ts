/**
 * High-resolution branded before/after masters for the Marketing Library.
 * Long side is at least 2160px so the assistant can crop them for ad placements.
 * The existing 1080×1920 diary composite in photoStorage.ts is unchanged.
 */
import sharp from "sharp";
import heicConvert from "heic-convert";
import { contrastRatio, readableOn } from "./emailTemplates";

const SIDE_WIDTH = 3240;
const SIDE_PHOTO_H = 1800;
const SIDE_HEADER = 156;
const SIDE_CAPTION = 168;
const SIDE_FOOTER = 108;
const SIDE_GAP = 16;

const STACK_WIDTH = 2160;
const STACK_PHOTO_H = 1560;
const STACK_HEADER = 140;
const STACK_CAPTION = 150;
const STACK_FOOTER = 100;
const STACK_GAP = 16;

export interface MarketingBrand {
  companyName: string;
  tagline?: string;
  accentColor: string;
  headerColor: string;
  logo?: Buffer | null;
}

export interface ComposedMarketing {
  sideBySide: Buffer;
  stacked: Buffer;
  sideBySideSize: { width: number; height: number };
  stackedSize: { width: number; height: number };
}

type Overlay = { input: Buffer; left: number; top: number };

const escapeXml = (value: string): string =>
  value.replace(/[<>&'"]/g, (char) =>
    ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[char] as string,
  );

function safeHex(color: string, fallback: string): string {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color.trim()) ? color.trim() : fallback;
}

async function toRaster(input: Buffer): Promise<Buffer> {
  try {
    return await sharp(input, { failOn: "none" }).rotate().toBuffer();
  } catch {
    const jpeg = await heicConvert({ buffer: input, format: "JPEG", quality: 0.9 });
    return sharp(Buffer.from(jpeg)).rotate().toBuffer();
  }
}

async function cover(input: Buffer, width: number, height: number): Promise<Buffer> {
  const raster = await toRaster(input);
  return sharp(raster)
    .resize({ width, height, fit: "cover", position: "centre" })
    .jpeg({ quality: 88 })
    .toBuffer();
}

function badge(label: "BEFORE" | "AFTER", accent: string, photoWidth: number): Buffer {
  const fontSize = Math.max(36, Math.round(photoWidth / 16));
  const padX = Math.round(fontSize * 0.7);
  const padY = Math.round(fontSize * 0.35);
  const boxW = Math.round(label.length * fontSize * 0.68 + padX * 2);
  const boxH = Math.round(fontSize + padY * 2);
  const text = readableOn(accent);
  const svg = `<svg width="${boxW}" height="${boxH}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${boxW}" height="${boxH}" rx="${Math.round(boxH / 2)}" fill="${accent}"/>
    <text x="${boxW / 2}" y="${Math.round(boxH / 2 + fontSize * 0.34)}" text-anchor="middle"
      font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="800"
      letter-spacing="2" fill="${text}">${label}</text>
  </svg>`;
  return Buffer.from(svg);
}

async function withLabel(photo: Buffer, label: "BEFORE" | "AFTER", accent: string): Promise<Buffer> {
  const meta = await sharp(photo).metadata();
  const width = meta.width ?? 1000;
  const height = meta.height ?? 1000;
  const svg = badge(label, accent, width);
  const badgeMeta = await sharp(svg).metadata();
  const badgeW = badgeMeta.width ?? 200;
  const badgeH = badgeMeta.height ?? 60;
  const left = Math.round(width * 0.04);
  const top = Math.min(Math.round(height * 0.05), Math.max(12, height - badgeH - 12));
  const png = await sharp(svg).png().toBuffer();
  return sharp(photo)
    .composite([{ input: png, left: Math.min(left, width - badgeW - 8), top }])
    .jpeg({ quality: 88 })
    .toBuffer();
}

function wrapCaption(text: string, maxChars: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (current && next.length > maxChars) {
      lines.push(current);
      current = word;
      if (lines.length === 2) break;
    } else {
      current = next;
    }
  }
  if (lines.length < 2 && current) lines.push(current);
  return lines.slice(0, 2);
}

function captionSvg(width: number, height: number, caption: string): Buffer {
  const lines = wrapCaption(caption, Math.max(18, Math.floor(width / 38)));
  const fontSize = Math.max(32, Math.min(56, Math.floor((width - 96) / 28)));
  const lineGap = Math.round(fontSize * 1.25);
  const blockH = lines.length * lineGap;
  const startY = Math.round((height - blockH) / 2 + fontSize * 0.8);
  const tspans = lines.map((line, index) =>
    `<tspan x="${width / 2}" dy="${index === 0 ? 0 : lineGap}">${escapeXml(line)}</tspan>`,
  ).join("");
  return Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${width}" height="${height}" fill="#f7f7f5"/>
    <text x="${width / 2}" y="${startY}" text-anchor="middle"
      font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="700" fill="#111111">${tspans}</text>
  </svg>`);
}

function wordmarkColor(accent: string, background: string): string {
  return contrastRatio(accent, background) >= 2.5 ? accent : readableOn(background);
}

async function logoOverlay(logo: Buffer | null | undefined, maxHeight: number): Promise<{ buffer: Buffer; width: number; height: number } | null> {
  if (!logo || logo.length < 16) return null;
  try {
    const buffer = await sharp(logo, { failOn: "none" })
      .rotate()
      .resize({ height: maxHeight, width: maxHeight * 3, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    const meta = await sharp(buffer).metadata();
    if (!meta.width || !meta.height) return null;
    return { buffer, width: meta.width, height: meta.height };
  } catch {
    return null;
  }
}

function headerSvg(width: number, height: number, name: string, background: string, accent: string, textX: number, anchor: "start" | "middle"): Buffer {
  const color = wordmarkColor(accent, background);
  const fontSize = Math.max(28, Math.min(54, Math.floor(((width - textX - 48) / Math.max(name.length, 8) - 1) / 0.62)));
  const label = name ? escapeXml(name) : "";
  return Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${width}" height="${height}" fill="${background}"/>
    <rect y="${height - 8}" width="${width}" height="8" fill="${accent}"/>
    <text x="${textX}" y="${Math.round(height / 2 + fontSize * 0.15)}" text-anchor="${anchor}"
      font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="800"
      letter-spacing="2" fill="${color}">${label}</text>
  </svg>`);
}

function footerSvg(width: number, height: number, tagline: string, background: string, accent: string): Buffer {
  const color = wordmarkColor(accent, background);
  const fontSize = Math.max(22, Math.min(36, Math.floor((width - 80) / Math.max(tagline.length, 8) / 0.62)));
  return Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${width}" height="${height}" fill="${background}"/>
    <text x="${width / 2}" y="${Math.round(height / 2 + fontSize * 0.32)}" text-anchor="middle"
      font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="700"
      letter-spacing="3" fill="${color}">${escapeXml(tagline)}</text>
  </svg>`);
}

async function assemble(input: {
  width: number;
  height: number;
  accent: string;
  overlays: Overlay[];
}): Promise<{ buffer: Buffer; width: number; height: number }> {
  const buffer = await sharp({
    create: {
      width: input.width,
      height: input.height,
      channels: 3,
      background: input.accent,
    },
  })
    .composite(input.overlays)
    .jpeg({ quality: 88 })
    .toBuffer();
  const meta = await sharp(buffer).metadata();
  return { buffer, width: meta.width ?? input.width, height: meta.height ?? input.height };
}

export async function composeMarketingLayouts(
  beforeInput: Buffer,
  afterInput: Buffer,
  options: { caption: string; brand: MarketingBrand },
): Promise<ComposedMarketing> {
  const accent = safeHex(options.brand.accentColor, "#39FF14");
  const header = safeHex(options.brand.headerColor, "#0b0b0b");
  const companyName = options.brand.companyName.replace(/\s+/g, " ").trim();
  const tagline = (options.brand.tagline || companyName).replace(/\s+/g, " ").trim();
  const caption = options.caption.replace(/\s+/g, " ").trim() || "Before and after";
  const logo = await logoOverlay(options.brand.logo, 96);

  const sidePhotoW = Math.floor((SIDE_WIDTH - SIDE_GAP) / 2);
  const sideHeight = SIDE_HEADER + SIDE_PHOTO_H + SIDE_CAPTION + SIDE_FOOTER;
  const [sideBefore, sideAfter] = await Promise.all([
    cover(beforeInput, sidePhotoW, SIDE_PHOTO_H).then((buf) => withLabel(buf, "BEFORE", accent)),
    cover(afterInput, sidePhotoW, SIDE_PHOTO_H).then((buf) => withLabel(buf, "AFTER", accent)),
  ]);
  const sideTextX = logo ? 48 + logo.width + 28 : SIDE_WIDTH / 2;
  const sideOverlays: Overlay[] = [
    { input: await sharp(headerSvg(SIDE_WIDTH, SIDE_HEADER, companyName, header, accent, sideTextX, logo ? "start" : "middle")).png().toBuffer(), left: 0, top: 0 },
    { input: sideBefore, left: 0, top: SIDE_HEADER },
    { input: sideAfter, left: sidePhotoW + SIDE_GAP, top: SIDE_HEADER },
    { input: await sharp(captionSvg(SIDE_WIDTH, SIDE_CAPTION, caption)).png().toBuffer(), left: 0, top: SIDE_HEADER + SIDE_PHOTO_H },
  ];
  if (tagline) {
    sideOverlays.push({
      input: await sharp(footerSvg(SIDE_WIDTH, SIDE_FOOTER, tagline, header, accent)).png().toBuffer(),
      left: 0,
      top: sideHeight - SIDE_FOOTER,
    });
  }
  if (logo) {
    sideOverlays.push({
      input: logo.buffer,
      left: 40,
      top: Math.max(8, Math.round((SIDE_HEADER - logo.height) / 2)),
    });
  }

  const stackHeight = STACK_HEADER + STACK_PHOTO_H + STACK_GAP + STACK_PHOTO_H + STACK_CAPTION + STACK_FOOTER;
  const [stackBefore, stackAfter] = await Promise.all([
    cover(beforeInput, STACK_WIDTH, STACK_PHOTO_H).then((buf) => withLabel(buf, "BEFORE", accent)),
    cover(afterInput, STACK_WIDTH, STACK_PHOTO_H).then((buf) => withLabel(buf, "AFTER", accent)),
  ]);
  const stackTextX = logo ? 40 + Math.min(logo.width, 280) + 24 : STACK_WIDTH / 2;
  const stackOverlays: Overlay[] = [
    { input: await sharp(headerSvg(STACK_WIDTH, STACK_HEADER, companyName, header, accent, stackTextX, logo ? "start" : "middle")).png().toBuffer(), left: 0, top: 0 },
    { input: stackBefore, left: 0, top: STACK_HEADER },
    { input: stackAfter, left: 0, top: STACK_HEADER + STACK_PHOTO_H + STACK_GAP },
    {
      input: await sharp(captionSvg(STACK_WIDTH, STACK_CAPTION, caption)).png().toBuffer(),
      left: 0,
      top: STACK_HEADER + STACK_PHOTO_H + STACK_GAP + STACK_PHOTO_H,
    },
  ];
  if (tagline) {
    stackOverlays.push({
      input: await sharp(footerSvg(STACK_WIDTH, STACK_FOOTER, tagline, header, accent)).png().toBuffer(),
      left: 0,
      top: stackHeight - STACK_FOOTER,
    });
  }
  if (logo) {
    const fitted = logo.height > 88
      ? await logoOverlay(options.brand.logo, 80)
      : logo;
    if (fitted) {
      stackOverlays.push({
        input: fitted.buffer,
        left: 32,
        top: Math.max(8, Math.round((STACK_HEADER - fitted.height) / 2)),
      });
    }
  }

  const [sideBySide, stacked] = await Promise.all([
    assemble({ width: SIDE_WIDTH, height: sideHeight, accent, overlays: sideOverlays }),
    assemble({ width: STACK_WIDTH, height: stackHeight, accent, overlays: stackOverlays }),
  ]);

  return {
    sideBySide: sideBySide.buffer,
    stacked: stacked.buffer,
    sideBySideSize: { width: sideBySide.width, height: sideBySide.height },
    stackedSize: { width: stacked.width, height: stacked.height },
  };
}

export function longSide(size: { width: number; height: number }): number {
  return Math.max(size.width, size.height);
}
