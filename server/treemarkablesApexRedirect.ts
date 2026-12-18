/**
 * 301 the bare domain onto www.
 *
 * https://treemarkables.co.nz currently fails TLS and http://treemarkables.co.nz
 * does not resolve: the apex has no DNS record, so requests never reach this
 * process until Cloudflare + DigitalOcean are updated (see the PR). Once they
 * do, this preserves the path and query and forces https://www.
 *
 * www.treemarkables.co.nz and the Inflow hosts are unchanged.
 * app.treemarkables.co.nz marketing paths are a separate middleware
 * (treemarkablesAppHostSeo.ts): `/` on that host is the iOS and logged-in
 * app entry and must not 301. /health stays put so a platform health check
 * is not turned into a redirect.
 *
 * treemarkables.nz and www.treemarkables.nz are the same app with no
 * canonical. They were serving the Inflow shell to crawlers. Both 301 to
 * https://www.treemarkables.co.nz. The logged-in app stays on
 * app.inflowapp.co.nz and app.treemarkables.co.nz.
 */
import type { RequestHandler } from "express";
import { hostFromHeaders } from "./treemarkablesDocumentBrand";

export const TREEMARKABLES_APEX_HOST = "treemarkables.co.nz";
export const TREEMARKABLES_WWW_ORIGIN = "https://www.treemarkables.co.nz";

/** Hosts that should be the marketing site, but are not the canonical www host. */
export const TREEMARKABLES_CANONICAL_REDIRECT_HOSTS = new Set([
  TREEMARKABLES_APEX_HOST,
  "treemarkables.nz",
  "www.treemarkables.nz",
]);

export function apexRedirectLocation(host: string, originalUrl: string): string | null {
  const normalised = host.trim().toLowerCase().replace(/\.$/, "").split(":")[0];
  if (!TREEMARKABLES_CANONICAL_REDIRECT_HOSTS.has(normalised)) return null;
  const pathAndQuery = originalUrl.startsWith("/") ? originalUrl : `/${originalUrl}`;
  return `${TREEMARKABLES_WWW_ORIGIN}${pathAndQuery}`;
}

export function createTreemarkablesApexRedirectMiddleware(): RequestHandler {
  return function treemarkablesApexRedirect(req, res, next) {
    const pathOnly = (req.path || "/").split("?")[0] || "/";
    if (pathOnly === "/health") return next();

    const host = hostFromHeaders(req.headers, req.hostname);
    const location = apexRedirectLocation(host, req.originalUrl || "/");
    if (!location) return next();

    res.redirect(301, location);
  };
}
