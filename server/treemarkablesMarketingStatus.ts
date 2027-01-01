/**
 * What www.treemarkables.co.nz should do with a URL before the SPA fallback.
 *
 * Unknown marketing URLs used to fall through to index.html with HTTP 200
 * and index,follow. That indexed junk. Real pages and the Inflow app routes
 * still get the SPA. The legacy app host is not handled here: its middleware
 * already 301s public marketing paths, and its own client routes must stay.
 */
import { isPublishedBlogSlug } from "./treemarkablesSitemap";
import {
  TREEMARKABLES_PUBLIC_PREFIXES,
  TREEMARKABLES_WWW_ORIGIN,
  isStaticAssetPath,
  isTreemarkablesAdsQuotePath,
  normalisePublicPath,
  retiredMarketingRedirectPath,
} from "@shared/treemarkablesMarketingPaths";

export type MarketingHostAction =
  | { action: "next" }
  | { action: "redirect"; location: string }
  | { action: "not-found" };

/**
 * App routes that must keep returning the SPA on the marketing host.
 * Prefix match is exact or "/prefix/…", so /marketing does not swallow
 * /marketing-tips, and /mulch does not swallow /mulch-drops (that one is listed).
 */
const INFLOW_APP_PREFIXES = [
  "/login",
  "/signup",
  "/crew-board-demo",
  "/dashboard",
  "/job-card-preview",
  "/jobs",
  "/today",
  "/job-dashboard",
  "/metrics",
  "/council-turnaround",
  "/tasks",
  "/videos",
  "/library",
  "/help",
  "/admin",
  "/profitability-calculator",
  "/customer-portal",
  "/proposal",
  "/quote",
  "/quote-follow-ups",
  "/invoice",
  "/invoices",
  "/payment-complete",
  "/review",
  "/timeline",
  "/watch",
  "/opportunities",
  "/follow-up-queue",
  "/reputation",
  "/reviews",
  "/marketing",
  "/inbox",
  "/integrations",
  "/reconciliation",
  "/communications",
  "/supplier-invoices",
  "/calls",
  "/conversation",
  "/unlinked-calls",
  "/templates",
  "/equipment",
  "/dispatch",
  "/dispatch-board",
  "/crews",
  "/vehicle-inspection",
  "/vehicle-inspection-history",
  "/apply-signature",
  "/jha-assessment",
  "/jha-history",
  "/near-miss-report",
  "/near-miss-history",
  "/safety",
  "/calendar",
  "/staff-schedule",
  "/workflows",
  "/mulch-drops",
  "/history",
  "/clients",
  "/hazard-pins",
  "/materials-services",
  "/settings",
  "/staff-induction",
  "/developer",
  "/api",
  "/objects",
  "/assets",
  "/health",
  "/portal",
  "/delete-account",
  "/onboarding-guide",
  "/src",
  "/node_modules",
] as const;

const PASS_EXACT = new Set([
  "/sitemap.xml",
  "/robots.txt",
  "/manifest.json",
  "/manifest.webmanifest",
  "/sw.js",
  "/favicon.ico",
]);

function hasPathPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

export function isKnownMarketingHtmlPath(pathname: string): boolean {
  const path = normalisePublicPath(pathname);
  if (retiredMarketingRedirectPath(path)) return false;
  if (path === "/" || path === "/home" || path === "/blog") return true;
  if (path.startsWith("/blog/")) {
    const slug = path.slice("/blog/".length);
    return slug.length > 0 && !slug.includes("/") && isPublishedBlogSlug(slug);
  }
  if (isTreemarkablesAdsQuotePath(path)) return true;
  return TREEMARKABLES_PUBLIC_PREFIXES.some((prefix) => {
    if (prefix === "/blog") return false;
    return hasPathPrefix(path, prefix);
  });
}

export function isInflowAppDocumentPath(pathname: string): boolean {
  const path = normalisePublicPath(pathname);
  if (PASS_EXACT.has(path)) return true;
  return INFLOW_APP_PREFIXES.some((prefix) => hasPathPrefix(path, prefix));
}

function queryFromOriginalUrl(originalUrl: string | undefined): string {
  if (!originalUrl) return "";
  const at = originalUrl.indexOf("?");
  return at === -1 ? "" : originalUrl.slice(at);
}

/** GET/HEAD on the Treemarkables marketing host. Other methods pass through. */
export function marketingHostAction(
  method: string,
  pathname: string,
  originalUrl?: string,
): MarketingHostAction {
  const verb = (method || "GET").toUpperCase();
  if (verb !== "GET" && verb !== "HEAD") return { action: "next" };
  const path = normalisePublicPath(pathname);
  const retired = retiredMarketingRedirectPath(path);
  if (retired) {
    return {
      action: "redirect",
      location: `${TREEMARKABLES_WWW_ORIGIN}${retired}${queryFromOriginalUrl(originalUrl)}`,
    };
  }
  if (isStaticAssetPath(path) || path.startsWith("/@") || path.startsWith("/__")) {
    return { action: "next" };
  }
  if (isKnownMarketingHtmlPath(path) || isInflowAppDocumentPath(path)) {
    return { action: "next" };
  }
  return { action: "not-found" };
}

/** Small noindex document. Not the SPA, so a 404 cannot be indexed as the homepage. */
export function renderTreemarkablesNotFoundHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Page not found | Treemarkables</title>
    <meta name="robots" content="noindex, follow" />
  </head>
  <body>
    <main>
      <h1>Page not found</h1>
      <p>That address is not a page on the Treemarkables site. We are a residential arborist in Gisborne.</p>
      <p><a href="/">Treemarkables home</a> · <a href="/contact">Request a quote</a> · <a href="tel:+64272166882">027 216 6882</a></p>
      <p>260 Cochrane Street, Elgin, Gisborne 4010.</p>
    </main>
  </body>
</html>
`;
}
