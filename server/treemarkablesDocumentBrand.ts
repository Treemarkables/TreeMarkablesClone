/**
 * Host-aware document branding for www.treemarkables.co.nz / treemarkables.co.nz.
 *
 * Google (and other crawlers) see the Inflow PWA shell's <title>/meta/icons
 * on the Treemarkables domain because client/index.html is the Inflow app.
 * This middleware rewrites that first HTML byte — and the web manifest /
 * Inflow icon URLs — on Treemarkables hosts only.
 *
 * Public marketing routes also get a static HTML snapshot in front of #root
 * (real H1, copy, phone, address, links) plus JSON-LD, and the Inflow boot
 * loader is removed for those routes only. The React app still mounts into
 * #root and replaces that snapshot. Staff routes (/login, /dashboard,
 * /dispatch, …) keep the Inflow boot shell. App hosts never get the snapshot.
 *
 * Intentionally NOT the PR #516 cutover:
 *   - same SPA, not a separate treemarkables-site/
 *   - no 301 of /login, /dispatch, etc. off www
 *
 * No-op on Inflow hosts (app.inflowapp.co.nz, www.inflowapp.co.nz) and on
 * the legacy app host (app.treemarkables.co.nz).
 */
import type { IncomingHttpHeaders } from "http";
import type { Request, RequestHandler, Response } from "express";
import fs from "fs";
import { injectTreemarkablesPublicHtml, removeTreemarkablesPublicHtml, treemarkablesJsonLd } from "./treemarkablesPublicHtml";
import { marketingHostAction, renderTreemarkablesNotFoundHtml } from "./treemarkablesMarketingStatus";
import { pageHero } from "@shared/marketingPageHeroes";
import { resolveMetaPixelId, treemarkablesAdsSnippet, treemarkablesMetaPixelSnippet } from "@shared/marketingAnalytics";
import { isTreemarkablesAdsQuotePath, isTreemarkablesPublicPath, normalisePublicPath } from "@shared/treemarkablesMarketingPaths";
import { TREEMARKABLES_YARD_LATITUDE, TREEMARKABLES_YARD_LONGITUDE } from "@shared/treemarkablesYard";
import { applyHtmlCacheHeaders } from "./staticAssetPolicy";
import {
  EAST_COAST_PAGE,
  EMERGENCY_PAGE,
  HEDGE_PAGE,
  HEDGE_QUOTE_PAGE,
  HOME_PAGE,
  MULCH_PAGE,
  STUMP_PAGE,
  STUMP_QUOTE_PAGE,
  TREE_PRUNING_PAGE,
  TREE_PRUNING_QUOTE_PAGE,
  TREE_REMOVAL_PAGE,
  TREE_REMOVAL_QUOTE_PAGE,
  WAIROA_PAGE,
} from "@shared/treemarkablesPageCopy";

export const TREEMARKABLES_DOCUMENT_HOSTS = new Set([
  "www.treemarkables.co.nz",
  "treemarkables.co.nz",
]);

/**
 * Hosts that serve the Inflow app, including the iOS webview start URL.
 * A request whose Host is one of these is never a marketing document, even
 * when X-Forwarded-Host names www.
 */
export const INFLOW_APP_DOCUMENT_HOSTS = new Set([
  "app.inflowapp.co.nz",
  "www.inflowapp.co.nz",
  "app.treemarkables.co.nz",
]);

export const TREEMARKABLES_CANONICAL_ORIGIN = "https://www.treemarkables.co.nz";

const BRAND_START = "<!-- treemarkables-document-brand -->";
const BRAND_END = "<!-- /treemarkables-document-brand -->";

const ICON_BY_SIZE: Record<string, string> = {
  "180": "/treemarkables-logo-green-180.png",
  "192": "/treemarkables-logo-green-192.png",
  "512": "/treemarkables-logo-green-512.png",
};

export interface DocumentBrandMeta {
  title: string;
  description: string;
  canonicalPath: string;
  ogImage: string;
  ogTitle?: string;
  ogDescription?: string;
}

/** Copy already used by client/src/pages/* SEO components — keep first-byte in sync. */
export const DEFAULT_TREEMARKABLES_META: DocumentBrandMeta = {
  title: HOME_PAGE.title,
  description: HOME_PAGE.description,
  canonicalPath: "/",
  ogTitle: HOME_PAGE.title,
  ogDescription: HOME_PAGE.description,
  ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/team-photo.jpg`,
};

const PAGE_META: Record<string, DocumentBrandMeta> = {
  "/": DEFAULT_TREEMARKABLES_META,
  "/tree-removal": {
    title: TREE_REMOVAL_PAGE.title,
    description: TREE_REMOVAL_PAGE.description,
    canonicalPath: "/tree-removal",
    ogTitle: TREE_REMOVAL_PAGE.title,
    ogDescription: TREE_REMOVAL_PAGE.description,
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/hazardous-tree-removal.jpg`,
  },
  "/tree-pruning": {
    title: TREE_PRUNING_PAGE.title,
    description: TREE_PRUNING_PAGE.description,
    canonicalPath: "/tree-pruning",
    ogTitle: TREE_PRUNING_PAGE.title,
    ogDescription: TREE_PRUNING_PAGE.description,
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/tree-pruning.jpg`,
  },
  "/stump-grinding": {
    title: STUMP_PAGE.title,
    description: STUMP_PAGE.description,
    canonicalPath: "/stump-grinding",
    ogTitle: STUMP_PAGE.title,
    ogDescription: STUMP_PAGE.description,
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/stump-grinding.jpg`,
  },
  "/hedge-trimming": {
    title: HEDGE_PAGE.title,
    description: HEDGE_PAGE.description,
    canonicalPath: "/hedge-trimming",
    ogTitle: HEDGE_PAGE.title,
    ogDescription: HEDGE_PAGE.description,
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/hedge-trimming.jpg`,
  },
  "/tree-pruning-quote": {
    title: TREE_PRUNING_QUOTE_PAGE.title,
    description: TREE_PRUNING_QUOTE_PAGE.description,
    canonicalPath: "/tree-pruning-quote",
    ogTitle: TREE_PRUNING_QUOTE_PAGE.title,
    ogDescription: TREE_PRUNING_QUOTE_PAGE.description,
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/tree-pruning.jpg`,
  },
  "/tree-removal-quote": {
    title: TREE_REMOVAL_QUOTE_PAGE.title,
    description: TREE_REMOVAL_QUOTE_PAGE.description,
    canonicalPath: "/tree-removal-quote",
    ogTitle: TREE_REMOVAL_QUOTE_PAGE.title,
    ogDescription: TREE_REMOVAL_QUOTE_PAGE.description,
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/hazardous-tree-removal.jpg`,
  },
  "/stump-grinding-quote": {
    title: STUMP_QUOTE_PAGE.title,
    description: STUMP_QUOTE_PAGE.description,
    canonicalPath: "/stump-grinding-quote",
    ogTitle: STUMP_QUOTE_PAGE.title,
    ogDescription: STUMP_QUOTE_PAGE.description,
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/stump-grinding.jpg`,
  },
  "/hedge-trimming-quote": {
    title: HEDGE_QUOTE_PAGE.title,
    description: HEDGE_QUOTE_PAGE.description,
    canonicalPath: "/hedge-trimming-quote",
    ogTitle: HEDGE_QUOTE_PAGE.title,
    ogDescription: HEDGE_QUOTE_PAGE.description,
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/hedge-trimming.jpg`,
  },
  "/emergency-tree-removal": {
    title: EMERGENCY_PAGE.title,
    description: EMERGENCY_PAGE.description,
    canonicalPath: "/emergency-tree-removal",
    ogTitle: EMERGENCY_PAGE.title,
    ogDescription: EMERGENCY_PAGE.description,
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}${EMERGENCY_PAGE.ogImage}`,
  },
  "/wairoa": {
    title: WAIROA_PAGE.title,
    description: WAIROA_PAGE.description,
    canonicalPath: "/wairoa",
    ogTitle: WAIROA_PAGE.title,
    ogDescription: WAIROA_PAGE.description,
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}${WAIROA_PAGE.ogImage}`,
  },
  "/east-coast": {
    title: EAST_COAST_PAGE.title,
    description: EAST_COAST_PAGE.description,
    canonicalPath: "/east-coast",
    ogTitle: EAST_COAST_PAGE.title,
    ogDescription: EAST_COAST_PAGE.description,
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}${EAST_COAST_PAGE.ogImage}`,
  },
  "/contact": {
    title: "Contact Us – Get a Free Quote | Treemarkables",
    description:
      "Contact Treemarkables for professional tree removal, pruning, stump grinding and hedge trimming services in Gisborne. Get a free quote within 24 hours.",
    canonicalPath: "/contact",
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/team-photo.jpg`,
  },
  "/privacy-policy": {
    title: "Privacy Policy | Treemarkables - Tree Removal Gisborne",
    description:
      "Privacy Policy for Treemarkables tree removal services. Learn how we collect, use, and protect your personal information under the New Zealand Privacy Act 2020.",
    canonicalPath: "/privacy-policy",
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/team-photo.jpg`,
  },
  "/blog": {
    title: "Tree Care Blog – Gisborne Arborist Tips | Treemarkables",
    description:
      "Expert tree care advice from Gisborne's professional arborists. Get tips on tree pruning, removal, and maintenance for your property's safety and health.",
    canonicalPath: "/blog",
    ogTitle: "Tree Care Blog - Expert Tips from Gisborne Arborists",
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/team-photo.jpg`,
  },
  "/blog/hazardous-tree-removal-gisborne-5-signs-dangerous-tree": {
    title: "5 Signs Your Tree Is a Hazard and Needs Removing | Treemarkables Blog",
    description:
      "Worried a tree on your Gisborne property is a hazard? Learn 5 critical signs of a dangerous tree, from dead branches to root decay.",
    canonicalPath: "/blog/hazardous-tree-removal-gisborne-5-signs-dangerous-tree",
    ogTitle: "5 Signs Your Tree Is a Hazard and Needs Removing",
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/hazardous-tree-gisborne.jpg`,
  },
  "/blog/why-regular-tree-pruning-protects-your-home-gisborne": {
    title: "Why Regular Tree Pruning Protects Your Home in Gisborne | Treemarkables Blog",
    description:
      "Gisborne's mild climate and coastal winds create conditions where branches can grow quickly and pose risks to homes. Regular pruning is preventive maintenance.",
    canonicalPath: "/blog/why-regular-tree-pruning-protects-your-home-gisborne",
    ogTitle: "Why Regular Tree Pruning Protects Your Home in Gisborne",
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/tree-pruning.jpg`,
  },
  "/blog/flying-fox-branch-lowering-gisborne": {
    title: "Flying Fox Branch Lowering in Gisborne | Treemarkables",
    description:
      "Need a big branch lowered past a house, fence or garden in Gisborne? See how a flying fox keeps the drop controlled. Call 027 216 6882 for a free quote.",
    canonicalPath: "/blog/flying-fox-branch-lowering-gisborne",
    ogTitle: "How We Lower Big Branches Over Tight Spaces with a Flying Fox",
    ogDescription:
      "Need a big branch lowered past a house, fence or garden in Gisborne? See how a flying fox keeps the drop controlled. Call 027 216 6882 for a free quote.",
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/team-photo.jpg`,
  },
  "/blog/dry-summer-tree-stress-gisborne": {
    title: "Dry Summer Tree Stress in Gisborne | Treemarkables",
    description:
      "After a dry spring, Gisborne trees can wilt, scorch and drop leaves early. How to deep-water the root zone, what to skip in a heat wave, and when to call an arborist. Call 027 216 6882.",
    canonicalPath: "/blog/dry-summer-tree-stress-gisborne",
    ogTitle: "Dry summer tree stress in Gisborne: signs, watering and when to call an arborist",
    ogDescription:
      "After a dry spring, Gisborne trees can wilt, scorch and drop leaves early. How to deep-water the root zone, what to skip in a heat wave, and when to call an arborist. Call 027 216 6882.",
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/team-photo.jpg`,
  },
  "/mulch": {
    title: MULCH_PAGE.title,
    description: MULCH_PAGE.description,
    canonicalPath: "/mulch",
    ogTitle: MULCH_PAGE.title,
    ogDescription: MULCH_PAGE.description,
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}${MULCH_PAGE.ogImage}`,
  },
  "/mulch/thanks": {
    title: "Mulch order received — Treemarkables",
    description: "Thanks for your mulch order. We'll be in touch to confirm delivery.",
    canonicalPath: "/mulch/thanks",
    ogImage: `${TREEMARKABLES_CANONICAL_ORIGIN}/team-photo.jpg`,
  },
};

export const TREEMARKABLES_WEB_MANIFEST = {
  name: "Treemarkables",
  short_name: "Treemarkables",
  description: DEFAULT_TREEMARKABLES_META.description,
  start_url: "/",
  display: "browser",
  background_color: "#000000",
  theme_color: "#39FF14",
  icons: [
    {
      src: "/treemarkables-logo-green-192.png",
      sizes: "192x192",
      type: "image/png",
      purpose: "any",
    },
    {
      src: "/treemarkables-logo-green-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "any",
    },
  ],
};

export function normalizeHostname(hostHeader: string | undefined): string {
  if (!hostHeader) return "";
  return hostHeader.split(":")[0].trim().toLowerCase().replace(/\.$/, "");
}

function firstHostname(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return "";
  return normalizeHostname(raw.split(",")[0]);
}

/**
 * Public host for this request.
 *
 * DigitalOcean often presents its own hostname in Host and the custom domain
 * in X-Forwarded-Host. That forwarded value wins for platform hosts.
 * When Host is already an app host or www, it wins: a forwarded www must not
 * turn app.inflowapp.co.nz into a marketing document.
 */
export function hostFromHeaders(headers: IncomingHttpHeaders, fallbackHost?: string): string {
  const forwarded = firstHostname(headers["x-forwarded-host"]);
  const direct = firstHostname(headers.host) || normalizeHostname(fallbackHost);
  if (INFLOW_APP_DOCUMENT_HOSTS.has(direct) || TREEMARKABLES_DOCUMENT_HOSTS.has(direct)) {
    return direct;
  }
  return forwarded || direct;
}

/**
 * Path of the document being served. `app.use("*")` trims `req.path` down to
 * "/" (the mount consumes the URL), which made every www response inject the
 * homepage snapshot. `originalUrl` is the path the browser asked for.
 */
export function requestDocumentPath(req: { originalUrl?: string; path?: string }): string {
  const raw = req.originalUrl || req.path || "/";
  const pathOnly = (raw.split("#")[0] || "/").split("?")[0] || "/";
  if (!pathOnly.startsWith("/") || pathOnly.startsWith("//")) return "/";
  if (pathOnly.length > 1 && pathOnly.endsWith("/")) return pathOnly.slice(0, -1);
  return pathOnly;
}

export function isTreemarkablesDocumentHost(hostHeader: string | undefined): boolean {
  return TREEMARKABLES_DOCUMENT_HOSTS.has(normalizeHostname(hostHeader));
}

export function requestIsTreemarkablesDocumentHost(req: Pick<Request, "headers" | "hostname">): boolean {
  return TREEMARKABLES_DOCUMENT_HOSTS.has(hostFromHeaders(req.headers, req.hostname));
}

export function isInflowIconPath(pathname: string): boolean {
  const pathOnly = pathname.split("?")[0].toLowerCase();
  return /^\/inflow-icon(?:-[\w.]+)?\.png$/.test(pathOnly);
}

export function isWebManifestPath(pathname: string): boolean {
  const pathOnly = pathname.split("?")[0].toLowerCase();
  return pathOnly === "/manifest.json" || pathOnly === "/manifest.webmanifest";
}

export function metaForPath(pathname: string): DocumentBrandMeta {
  const pathOnly = pathname.split("?")[0];
  const normalised = pathOnly.length > 1 && pathOnly.endsWith("/") ? pathOnly.slice(0, -1) : pathOnly || "/";
  return PAGE_META[normalised] || DEFAULT_TREEMARKABLES_META;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/"/g, "&quot;");
}

function canonicalUrl(canonicalPath: string): string {
  if (canonicalPath === "/") return `${TREEMARKABLES_CANONICAL_ORIGIN}/`;
  return `${TREEMARKABLES_CANONICAL_ORIGIN}${canonicalPath}`;
}

function looksLikeHtmlDocument(body: string): boolean {
  // The body has to start as a document. `includes("<html")` in the first 512
  // characters also matches diary JSON whose newest row is an Apple Mail
  // message (`"content":"<html..."`), and branding that string breaks JSON.
  const start = body.slice(0, 512).trimStart().toLowerCase();
  return start.startsWith("<!doctype html") || start.startsWith("<html");
}

function replaceOrInsertMeta(
  html: string,
  attribute: "name" | "property",
  key: string,
  content: string,
): string {
  const pattern = new RegExp(
    `<meta\\s+${attribute}=["']${key}["']\\s+content=["'][^"']*["']\\s*\\/?>`,
    "i",
  );
  const tag = `<meta ${attribute}="${key}" content="${escapeAttr(content)}" />`;
  if (pattern.test(html)) {
    return html.replace(pattern, tag);
  }
  const altPattern = new RegExp(
    `<meta\\s+content=["'][^"']*["']\\s+${attribute}=["']${key}["']\\s*\\/?>`,
    "i",
  );
  if (altPattern.test(html)) {
    return html.replace(altPattern, tag);
  }
  return html;
}

function shouldLoadMarketingAds(pathname: string): boolean {
  const path = normalisePublicPath(pathname);
  if (isTreemarkablesPublicPath(path)) return true;
  return path === "/mulch" || path.startsWith("/mulch/");
}

const YARD_GEO = `${TREEMARKABLES_YARD_LATITUDE}, ${TREEMARKABLES_YARD_LONGITUDE}`;

function robotsForMarketingPath(pathname: string): "index, follow" | "noindex, follow" | "noindex, nofollow" {
  const path = normalisePublicPath(pathname);
  if (isTreemarkablesAdsQuotePath(path)) return "noindex, nofollow";
  if (path === "/mulch/thanks") return "noindex, follow";
  return "index, follow";
}

function brandHeadBlock(meta: DocumentBrandMeta, pathname: string): string {
  const canonical = canonicalUrl(meta.canonicalPath);
  const ogTitle = meta.ogTitle || meta.title;
  const ogDescription = meta.ogDescription || meta.description;
  const jsonLd = treemarkablesJsonLd(pathname);
  const schema = jsonLd ? `\n    ${jsonLd}` : "";
  const ads = shouldLoadMarketingAds(pathname) ? `\n    ${treemarkablesAdsSnippet()}` : "";
  const pixel = shouldLoadMarketingAds(pathname)
    ? `\n    ${treemarkablesMetaPixelSnippet(resolveMetaPixelId(process.env.META_PIXEL_ID || process.env.VITE_META_PIXEL_ID))}`
    : "";
  const hero = pageHero(pathname);
  const preload =
    hero?.priority
      ? `\n    <link rel="preload" as="image" href="${escapeAttr(hero.photo.preloadAvif)}" imagesrcset="${escapeAttr(hero.photo.avifSrcSet)}" imagesizes="${escapeAttr(hero.sizes)}" type="image/avif" fetchpriority="high" />`
      : "";
  return `${BRAND_START}
    <link rel="canonical" href="${escapeAttr(canonical)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Treemarkables" />
    <meta property="og:title" content="${escapeAttr(ogTitle)}" />
    <meta property="og:description" content="${escapeAttr(ogDescription)}" />
    <meta property="og:url" content="${escapeAttr(canonical)}" />
    <meta property="og:image" content="${escapeAttr(meta.ogImage)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:locale" content="en_NZ" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttr(ogTitle)}" />
    <meta name="twitter:description" content="${escapeAttr(ogDescription)}" />
    <meta name="twitter:image" content="${escapeAttr(meta.ogImage)}" />
    <meta name="geo.region" content="NZ-GIS" />
    <meta name="geo.placename" content="Gisborne" />
    <meta name="geo.position" content="${YARD_GEO}" />
    <meta name="ICBM" content="${YARD_GEO}" />
    <meta name="author" content="Treemarkables" />
    <meta name="robots" content="${robotsForMarketingPath(pathname)}" />${preload}${schema}${ads}${pixel}
    ${BRAND_END}`;
}

/**
 * Rewrite an Inflow index.html so the first byte on a Treemarkables host
 * presents Treemarkables branding. Idempotent (safe if applied twice).
 */
export function applyTreemarkablesDocumentHead(html: string, pathname: string = "/"): string {
  const meta = metaForPath(pathname);
  let next = html;

  next = next.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`);
  next = replaceOrInsertMeta(next, "name", "description", meta.description);
  next = replaceOrInsertMeta(next, "name", "apple-mobile-web-app-title", "Treemarkables");

  next = next.replace(
    /\/inflow-icon-(\d+)\.png(?:\?[^"'\s>]*)?/gi,
    (_match, size: string) => ICON_BY_SIZE[size] || "/treemarkables-logo-green-192.png",
  );

  if (!/rel=["']icon["'][^>]*treemarkables-icon-black\.png/i.test(next)) {
    next = next.replace(
      /<link\s+rel=["']icon["'][^>]*>/i,
      '<link rel="icon" type="image/png" href="/treemarkables-icon-black.png">',
    );
  }

  const block = brandHeadBlock(meta, pathname);
  if (next.includes(BRAND_START)) {
    next = next.replace(
      new RegExp(`${BRAND_START.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?${BRAND_END.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
      block,
    );
  } else {
    next = next.replace(/<\/head>/i, `    ${block}\n  </head>`);
  }

  return injectTreemarkablesPublicHtml(next, pathname);
}

/**
 * App-host shell. No marketing snapshot, and a class that hides one if a
 * later pass inserts it. The Inflow boot splash in index.html stays.
 */
export function applyInflowAppShell(html: string): string {
  const withoutSnapshot = removeTreemarkablesPublicHtml(html);
  if (/<html\b[^>]*\binflow-app\b/i.test(withoutSnapshot)) return withoutSnapshot;
  return withoutSnapshot.replace(/<html\b/i, '<html class="inflow-app"');
}

/**
 * HTML for one SPA navigation. Marketing hosts get the snapshot only when
 * `requestDocumentPath` is a public Treemarkables route. Every other host,
 * including the iOS start URL, gets the app shell.
 */
export function htmlForSpaRequest(
  html: string,
  req: Pick<Request, "headers" | "hostname" | "originalUrl" | "path">,
): string {
  if (!requestIsTreemarkablesDocumentHost(req)) return applyInflowAppShell(html);
  return applyTreemarkablesDocumentHead(html, requestDocumentPath(req));
}

function invokeSendFileCallback(optionsOrCb: unknown, maybeCb: unknown, err?: Error): void {
  const cb = typeof maybeCb === "function" ? maybeCb : typeof optionsOrCb === "function" ? optionsOrCb : undefined;
  if (typeof cb === "function") {
    (cb as (error?: Error) => void)(err);
  }
}

function interceptHtmlResponses(res: Response, pathname: string): void {
  const originalSend = res.send.bind(res);
  const originalSendFile = res.sendFile.bind(res);
  const originalEnd = res.end.bind(res);

  const brand = (html: string) => applyTreemarkablesDocumentHead(html, pathname);

  res.send = ((body?: unknown) => {
    if (typeof body === "string" && looksLikeHtmlDocument(body)) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      applyHtmlCacheHeaders(res);
      return originalSend(brand(body));
    }
    return originalSend(body as Parameters<Response["send"]>[0]);
  }) as Response["send"];

  res.sendFile = ((filePath: string, options?: unknown, callback?: unknown) => {
    const normalised = filePath.replace(/\\/g, "/");
    if (normalised.endsWith("/index.html") || normalised.endsWith("index.html")) {
      try {
        const html = fs.readFileSync(filePath, "utf8");
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        applyHtmlCacheHeaders(res);
        originalSend(brand(html));
        invokeSendFileCallback(options, callback);
        return res;
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error));
        invokeSendFileCallback(options, callback, err);
        return res;
      }
    }
    return originalSendFile(
      filePath,
      options as Parameters<Response["sendFile"]>[1],
      callback as Parameters<Response["sendFile"]>[2],
    );
  }) as Response["sendFile"];

  res.end = ((chunk?: unknown, encoding?: unknown, cb?: unknown) => {
    if (typeof chunk === "string" && looksLikeHtmlDocument(chunk)) {
      if (!res.headersSent) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        applyHtmlCacheHeaders(res);
      }
      return originalEnd(brand(chunk), encoding as BufferEncoding, cb as () => void);
    }
    if (Buffer.isBuffer(chunk)) {
      const asText = chunk.toString("utf8");
      if (looksLikeHtmlDocument(asText)) {
        if (!res.headersSent) {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          applyHtmlCacheHeaders(res);
        }
        return originalEnd(Buffer.from(brand(asText), "utf8"), encoding as BufferEncoding, cb as () => void);
      }
    }
    return originalEnd(chunk as never, encoding as never, cb as never);
  }) as Response["end"];
}

export function createTreemarkablesDocumentBrandMiddleware(): RequestHandler {
  return function treemarkablesDocumentBrand(req, res, next) {
    if (!requestIsTreemarkablesDocumentHost(req)) {
      return next();
    }

    const pathname = requestDocumentPath(req);
    const action = marketingHostAction(req.method || "GET", pathname, req.originalUrl);
    if (action.action === "redirect") {
      res.redirect(301, action.location);
      return;
    }
    if (action.action === "not-found") {
      res.status(404);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("X-Robots-Tag", "noindex, follow");
      res.setHeader("Cache-Control", "no-store");
      res.send(renderTreemarkablesNotFoundHtml());
      return;
    }

    if (isWebManifestPath(pathname)) {
      res.status(200);
      res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      res.send(JSON.stringify(TREEMARKABLES_WEB_MANIFEST));
      return;
    }

    if (isInflowIconPath(pathname)) {
      res.status(404);
      res.setHeader("Cache-Control", "no-store");
      res.type("text/plain").send("Not found");
      return;
    }

    // API bodies stay JSON. A diary row can embed a full HTML email; sniffing
    // that and rewriting the 200 is what Safari reports as a JSON parse error.
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      return next();
    }

    interceptHtmlResponses(res, pathname);
    next();
  };
}
