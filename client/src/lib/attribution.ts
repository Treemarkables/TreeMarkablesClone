/**
 * Website campaign / click-ID capture.
 *
 * sessionStorage `tm_attribution` holds the current visit. First landing
 * writes it; a later navigation overwrites only when new campaign or click-ID
 * parameters arrive (last paid touch wins).
 *
 * localStorage `tm_first_touch` is unchanged: first visit only.
 */
import { mapAttributionToLeadSource } from "@shared/leadSource";

export type LeadSource = {
  pagePath?: string;
  pageUrl?: string;
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  gclid?: string;
  fbclid?: string;
  landingPageUrl?: string;
  gaClientId?: string;
  firstTouchPagePath?: string;
  firstTouchPageUrl?: string;
  firstTouchReferrer?: string;
  firstTouchUtmSource?: string;
  firstTouchUtmMedium?: string;
  firstTouchUtmCampaign?: string;
};

export const ATTRIBUTION_SESSION_KEY = "tm_attribution";
export const FIRST_TOUCH_KEY = "tm_first_touch";

const CAMPAIGN_PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "gclid",
  "fbclid",
] as const;

export type StoredAttribution = LeadSource & {
  landingPageUrl?: string;
};

function clip(value: string | null | undefined, max: number): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, max);
}

function readSearchParams(search: string): URLSearchParams {
  return new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
}

export function hasCampaignParams(search: string): boolean {
  const params = readSearchParams(search);
  return CAMPAIGN_PARAMS.some((key) => {
    const value = params.get(key);
    return !!value && value.trim() !== "";
  });
}

export function captureAttributionFromLocation(input: {
  href: string;
  pathname: string;
  search: string;
  referrer: string;
}): StoredAttribution {
  const params = readSearchParams(input.search);
  return {
    pagePath: clip(input.pathname, 512),
    pageUrl: clip(input.href, 2048),
    landingPageUrl: clip(input.href, 2048),
    referrer: clip(input.referrer, 2048),
    utmSource: clip(params.get("utm_source"), 255),
    utmMedium: clip(params.get("utm_medium"), 255),
    utmCampaign: clip(params.get("utm_campaign"), 255),
    utmTerm: clip(params.get("utm_term"), 255),
    utmContent: clip(params.get("utm_content"), 255),
    gclid: clip(params.get("gclid"), 255),
    fbclid: clip(params.get("fbclid"), 255),
  };
}

function readJson<T>(storage: Storage, key: string): T | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeFirstTouch(current: StoredAttribution): void {
  const existing = readJson<Record<string, unknown>>(localStorage, FIRST_TOUCH_KEY);
  if (existing) return;
  localStorage.setItem(
    FIRST_TOUCH_KEY,
    JSON.stringify({
      pagePath: current.pagePath,
      pageUrl: current.pageUrl,
      referrer: current.referrer,
      utmSource: current.utmSource,
      utmMedium: current.utmMedium,
      utmCampaign: current.utmCampaign,
      timestamp: new Date().toISOString(),
    }),
  );
}

function applyFirstTouch(current: StoredAttribution): StoredAttribution {
  const first = readJson<{
    pagePath?: string;
    pageUrl?: string;
    referrer?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
  }>(localStorage, FIRST_TOUCH_KEY);
  if (!first) {
    return {
      ...current,
      firstTouchPagePath: current.pagePath,
      firstTouchPageUrl: current.pageUrl,
      firstTouchReferrer: current.referrer,
      firstTouchUtmSource: current.utmSource,
      firstTouchUtmMedium: current.utmMedium,
      firstTouchUtmCampaign: current.utmCampaign,
    };
  }
  return {
    ...current,
    firstTouchPagePath: first.pagePath,
    firstTouchPageUrl: first.pageUrl,
    firstTouchReferrer: first.referrer,
    firstTouchUtmSource: first.utmSource,
    firstTouchUtmMedium: first.utmMedium,
    firstTouchUtmCampaign: first.utmCampaign,
  };
}

function mergePaidTouch(
  previous: StoredAttribution | null,
  current: StoredAttribution,
  search: string,
): StoredAttribution {
  if (!previous) return current;
  if (!hasCampaignParams(search)) {
    return {
      ...previous,
      pagePath: current.pagePath,
      pageUrl: current.pageUrl,
    };
  }
  return {
    ...previous,
    ...current,
    landingPageUrl: current.landingPageUrl || previous.landingPageUrl,
    referrer: current.referrer || previous.referrer,
  };
}

/** Call once on app load (and it is safe to call again on later page views). */
export function initAttribution(): StoredAttribution | null {
  if (typeof window === "undefined") return null;
  const current = captureAttributionFromLocation({
    href: window.location.href,
    pathname: window.location.pathname,
    search: window.location.search,
    referrer: document.referrer || "",
  });
  writeFirstTouch(current);
  const previous = readJson<StoredAttribution>(sessionStorage, ATTRIBUTION_SESSION_KEY);
  const stored = mergePaidTouch(previous, current, window.location.search);
  sessionStorage.setItem(ATTRIBUTION_SESSION_KEY, JSON.stringify(stored));
  return applyFirstTouch(stored);
}

export function getStoredAttribution(): StoredAttribution | null {
  if (typeof window === "undefined") return null;
  const stored = readJson<StoredAttribution>(sessionStorage, ATTRIBUTION_SESSION_KEY);
  if (stored) return applyFirstTouch(stored);
  return initAttribution();
}

/** Payload attached to /api/contact. Never shown to the customer. */
export function getEnquiryLeadSource(): LeadSource | null {
  const stored = getStoredAttribution();
  if (!stored) return null;
  const leadSource: LeadSource = { ...stored };
  if (typeof window !== "undefined") {
    const gtag = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag;
    if (gtag) {
      try {
        gtag("get", "G-VK3PPB6SFW", "client_id", (clientId: string) => {
          if (clientId) leadSource.gaClientId = clientId;
        });
      } catch {
        // GA is optional; attribution still submits without the client id.
      }
    }
  }
  return leadSource;
}

export function getMappedEnquiryLeadSource(hearAbout?: string | null): string {
  return mapAttributionToLeadSource(getStoredAttribution() ?? {}, hearAbout);
}
