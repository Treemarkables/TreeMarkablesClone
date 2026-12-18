/**
 * Resize marketing photographs and the two hero videos.
 * Writes WebP/AVIF/JPEG variants under client/public/media and replaces each
 * original JPEG with the largest resized JPEG so existing URLs stay small.
 * Run: node scripts/compressMarketingPhotos.mjs
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const publicDir = path.join(root, "client/public");
const mediaDir = path.join(publicDir, "media");
const longSides = [480, 768, 1200, 1600];

const publicPhotos = [
  "team-photo.jpg",
  "team-photo-real.jpg",
  "tree-pruning.jpg",
  "hedge-trimming.jpg",
  "hedge-trimming-hero.jpg",
  "stump-grinding.jpg",
  "stump-grinding-hero.jpg",
  "hazardous-tree-removal.jpg",
  "hazardous-tree-gisborne.jpg",
  "emergency-tree-removal.jpg",
  "cta-drone.jpg",
  "arborist-drone.jpg",
];

const bundledPhotos = [
  "attached_assets/generated_images/E0AAF8BC-CFB4-4F84-ABE2-2B1493FE147D.jpeg",
  "attached_assets/generated_images/C145D020-049C-4424-9E2F-A852B84FCA59_1_102_o.jpeg",
  "attached_assets/generated_images/59A2C278-76AD-4BB7-A475-408D758C5760_1_102_a.jpeg",
  "attached_assets/generated_images/DCF3191F-E513-401F-AC8B-FF6F329C4A83_1_102_o.jpeg",
  "attached_assets/generated_images/085E9CAA-804B-4CAB-9ACC-5F01FCC57C40_4_5005_c.jpeg",
  "attached_assets/generated_images/669C2196-13EE-400F-847C-8CC0E1BCBC49_1_101_o.jpeg",
  "attached_assets/generated_images/2766DDE9-E1CE-4202-9826-C98136F33554_1_105_c.jpeg",
  "attached_assets/generated_images/F3D7C8A2-F7D8-4CAB-B547-224297C35A84_1_102_o.jpeg",
];

function even(n) {
  const v = Math.max(2, Math.round(n));
  return v % 2 === 0 ? v : v - 1;
}

function probe(file) {
  const out = spawnSync(
    "ffprobe",
    ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file],
    { encoding: "utf8" },
  );
  if (out.status !== 0) throw new Error(`ffprobe failed for ${file}: ${out.stderr}`);
  const [w, h] = out.stdout.trim().split(",").map((n) => Number(n));
  if (!w || !h) throw new Error(`no dimensions for ${file}`);
  return { w, h };
}

function runFfmpeg(args) {
  const out = spawnSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], { encoding: "utf8" });
  if (out.status !== 0) {
    throw new Error(`ffmpeg failed: ${args.join(" ")}\n${out.stderr}`);
  }
}

function sizeOf(file) {
  return fs.statSync(file).size;
}

function fit(w, h, longSide) {
  const scale = Math.min(1, longSide / Math.max(w, h));
  return { tw: even(w * scale), th: even(h * scale) };
}

fs.mkdirSync(mediaDir, { recursive: true });

const beforePublic = publicPhotos.reduce((sum, name) => sum + sizeOf(path.join(publicDir, name)), 0);
const beforeVideo =
  sizeOf(path.join(publicDir, "tree-removal-hero.mov")) + sizeOf(path.join(publicDir, "stump-video.mov"));

const photos = {};

for (const name of publicPhotos) {
  const input = path.join(publicDir, name);
  const before = sizeOf(input);
  const { w, h } = probe(input);
  const id = name.replace(/\.(jpe?g|png)$/i, "");
  const full = fit(w, h, 1600);
  const targets = [];
  for (const longSide of longSides) {
    if (longSide > Math.max(w, h) && targets.length > 0) continue;
    const box = fit(w, h, Math.min(longSide, Math.max(w, h)));
    if (targets.some((item) => item.tw === box.tw)) continue;
    targets.push(box);
  }
  if (!targets.some((item) => item.tw === full.tw)) targets.push(full);

  const variants = [];
  for (const box of targets) {
    const scale = `scale=${box.tw}:${box.th}:flags=lanczos`;
    const base = path.join(mediaDir, `${id}-${box.tw}`);
    runFfmpeg(["-i", input, "-vf", scale, "-frames:v", "1", "-q:v", "3", `${base}.jpg`]);
    runFfmpeg(["-i", input, "-vf", scale, "-frames:v", "1", "-c:v", "libwebp", "-quality", "76", `${base}.webp`]);
    runFfmpeg([
      "-i",
      input,
      "-vf",
      scale,
      "-frames:v",
      "1",
      "-c:v",
      "libsvtav1",
      "-crf",
      "30",
      "-preset",
      "8",
      "-pix_fmt",
      "yuv420p",
      "-still-picture",
      "1",
      `${base}.avif`,
    ]);
    const actual = probe(`${base}.jpg`);
    variants.push({ width: actual.w, height: actual.h, base: `/media/${id}-${actual.w}` });
  }

  const largest = variants[variants.length - 1];
  fs.copyFileSync(path.join(mediaDir, `${id}-${largest.width}.jpg`), input);
  const preload = variants.reduce((best, item) =>
    Math.abs(item.width - 768) < Math.abs(best.width - 768) ? item : best,
  );
  const srcSet = (ext) => variants.map((item) => `${item.base}.${ext} ${item.width}w`).join(", ");
  photos[`/${name}`] = {
    width: largest.width,
    height: largest.height,
    src: `/${name}`,
    avifSrcSet: srcSet("avif"),
    webpSrcSet: srcSet("webp"),
    jpegSrcSet: srcSet("jpg"),
    preloadAvif: `${preload.base}.avif`,
  };
  console.log(
    `${name}: ${before} -> jpg ${sizeOf(input)}, avif768 ${sizeOf(path.join(publicDir, preload.base.slice(1) + ".avif"))}`,
  );
}

for (const rel of bundledPhotos) {
  const input = path.join(root, rel);
  if (!fs.existsSync(input)) {
    console.log(`skip missing ${rel}`);
    continue;
  }
  const before = sizeOf(input);
  const { w, h } = probe(input);
  const box = fit(w, h, 1600);
  const temp = `${input}.tmp.jpg`;
  runFfmpeg(["-i", input, "-vf", `scale=${box.tw}:${box.th}:flags=lanczos`, "-frames:v", "1", "-q:v", "3", temp]);
  if (sizeOf(temp) < before) fs.renameSync(temp, input);
  else fs.rmSync(temp);
  console.log(`${rel}: ${before} -> ${sizeOf(input)}`);
}

function transcode(inputName, outputName, width) {
  const input = path.join(publicDir, inputName);
  const output = path.join(publicDir, outputName);
  const before = sizeOf(input);
  runFfmpeg([
    "-i",
    input,
    "-vf",
    `scale=${width}:-2:flags=lanczos,fps=30`,
    "-c:v",
    "libx264",
    "-crf",
    "28",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-an",
    "-movflags",
    "+faststart",
    output,
  ]);
  console.log(`${inputName}: ${before} -> ${outputName} ${sizeOf(output)}`);
  if (sizeOf(output) < before) fs.rmSync(input);
}

transcode("tree-removal-hero.mov", "tree-removal-hero.mp4", 1280);
transcode("stump-video.mov", "stump-video.mp4", 720);

const lines = [
  `export interface MarketingPhoto {`,
  `  width: number;`,
  `  height: number;`,
  `  src: string;`,
  `  avifSrcSet: string;`,
  `  webpSrcSet: string;`,
  `  jpegSrcSet: string;`,
  `  preloadAvif: string;`,
  `}`,
  ``,
  `/** Built by scripts/compressMarketingPhotos.mjs. Regenerate with that script. */`,
  `export const MARKETING_PHOTOS: Record<string, MarketingPhoto> = ${JSON.stringify(photos, null, 2)};`,
  ``,
];
fs.writeFileSync(path.join(root, "shared/marketingPhotos.generated.ts"), lines.join("\n"));

const afterPublic = publicPhotos.reduce((sum, name) => sum + sizeOf(path.join(publicDir, name)), 0);
const afterVideo =
  sizeOf(path.join(publicDir, "tree-removal-hero.mp4")) + sizeOf(path.join(publicDir, "stump-video.mp4"));
const report = [
  `public photo bytes before ${beforePublic} after ${afterPublic}`,
  `hero video bytes before ${beforeVideo} after ${afterVideo}`,
].join("\n");
fs.writeFileSync("/tmp/marketing-image-weight.txt", report);
console.log(report);
