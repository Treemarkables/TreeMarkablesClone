/**
 * Standard lead-source keys and attribution mapping.
 *
 * jobs.lead_source stores short snake_case keys. The UI shows the friendly
 * labels. Legacy keys stay accepted so existing rows still load.
 *
 * Gisborne District Council (`council`) is a legacy stored value only — it is
 * not one of the 8 staff options and is never auto-assigned here.
 */

export const STANDARD_LEAD_SOURCES = [
  "google_ads",
  "google_organic",
  "google_business_profile",
  "facebook",
  "repeat",
  "referral",
  "website",
  "other",
] as const;

export type StandardLeadSource = (typeof STANDARD_LEAD_SOURCES)[number];

export const LEGACY_LEAD_SOURCES = [
  "ppc",
  "google",
  "seo",
  "google_maps",
  "instagram",
  "friend",
  "word_of_mouth",
  "direct",
  "quote_request",
  "phone",
  "sms",
  "saw_working",
  "advertisement",
  "council",
] as const;

export type LegacyLeadSource = (typeof LEGACY_LEAD_SOURCES)[number];

export const ALL_LEAD_SOURCE_KEYS = [
  ...STANDARD_LEAD_SOURCES,
  ...LEGACY_LEAD_SOURCES,
] as const;

export type LeadSourceKey = (typeof ALL_LEAD_SOURCE_KEYS)[number];

export const STANDARD_LEAD_SOURCE_OPTIONS: ReadonlyArray<{
  value: StandardLeadSource;
  label: string;
}> = [
  { value: "google_ads", label: "Google Ads" },
  { value: "google_organic", label: "Google Organic" },
  { value: "google_business_profile", label: "Google Business Profile" },
  { value: "facebook", label: "Facebook / Instagram" },
  { value: "repeat", label: "Repeat" },
  { value: "referral", label: "Referral" },
  { value: "website", label: "Website Direct" },
  { value: "other", label: "Other" },
];

const STANDARD_LABELS: Record<StandardLeadSource, string> = {
  google_ads: "Google Ads",
  google_organic: "Google Organic",
  google_business_profile: "Google Business Profile",
  facebook: "Facebook / Instagram",
  repeat: "Repeat",
  referral: "Referral",
  website: "Website Direct",
  other: "Other",
};

const LEGACY_TO_STANDARD: Record<LegacyLeadSource, StandardLeadSource | "council"> = {
  ppc: "google_ads",
  google: "google_organic",
  seo: "google_organic",
  google_maps: "google_business_profile",
  instagram: "facebook",
  friend: "referral",
  word_of_mouth: "referral",
  direct: "website",
  quote_request: "website",
  phone: "other",
  sms: "other",
  saw_working: "other",
  advertisement: "other",
  council: "council",
};

const LEGACY_LABELS: Record<LegacyLeadSource, string> = {
  ppc: "Google Ads",
  google: "Google Organic",
  seo: "Google Organic",
  google_maps: "Google Business Profile",
  instagram: "Facebook / Instagram",
  friend: "Referral",
  word_of_mouth: "Referral",
  direct: "Website Direct",
  quote_request: "Website Direct",
  phone: "Other",
  sms: "Other",
  saw_working: "Other",
  advertisement: "Other",
  council: "Council",
};

export function isStandardLeadSource(value: string | null | undefined): value is StandardLeadSource {
  return !!value && (STANDARD_LEAD_SOURCES as readonly string[]).includes(value);
}

export function isKnownLeadSource(value: string | null | undefined): value is LeadSourceKey {
  return !!value && (ALL_LEAD_SOURCE_KEYS as readonly string[]).includes(value);
}

/** Map a stored key (new or legacy) onto a standard bucket. Council stays council. */
export function normalizeLeadSource(
  value: string | null | undefined,
): StandardLeadSource | "council" | null {
  if (!value) return null;
  const key = value.trim();
  if (!key) return null;
  if (isStandardLeadSource(key)) return key;
  if (key in LEGACY_TO_STANDARD) {
    return LEGACY_TO_STANDARD[key as LegacyLeadSource];
  }
  return "other";
}

export function leadSourceLabel(value: string | null | undefined): string {
  if (!value) return "";
  if (isStandardLeadSource(value)) return STANDARD_LABELS[value];
  if (value in LEGACY_LABELS) return LEGACY_LABELS[value as LegacyLeadSource];
  return value;
}

/** Options for a select: the 8 standards, plus the stored legacy value if needed. */
export function leadSourceSelectOptions(
  currentValue?: string | null,
): Array<{ value: string; label: string }> {
  const options: Array<{ value: string; label: string }> = STANDARD_LEAD_SOURCE_OPTIONS.map(
    (option) => ({ value: option.value, label: option.label }),
  );
  if (currentValue && !isStandardLeadSource(currentValue)) {
    options.unshift({
      value: currentValue,
      label: leadSourceLabel(currentValue) || currentValue,
    });
  }
  return options;
}

export type AttributionInput = {
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  utmTerm?: string | null;
  gclid?: string | null;
  fbclid?: string | null;
  referrer?: string | null;
  firstTouchReferrer?: string | null;
  firstTouchUtmSource?: string | null;
  firstTouchUtmMedium?: string | null;
  pageUrl?: string | null;
  landingPageUrl?: string | null;
};

function lower(value: string | null | undefined): string {
  return (value || "").trim().toLowerCase();
}

function hasTrackingTags(attr: AttributionInput | null | undefined): boolean {
  if (!attr) return false;
  return Boolean(
    attr.gclid ||
      attr.fbclid ||
      attr.utmSource ||
      attr.utmMedium ||
      attr.utmCampaign ||
      attr.utmContent ||
      attr.utmTerm,
  );
}

function referrerHost(referrer: string | null | undefined): string {
  const raw = (referrer || "").trim();
  if (!raw) return "";
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return raw.toLowerCase();
  }
}

function isExternalReferrer(referrer: string | null | undefined, pageUrl?: string | null): boolean {
  const host = referrerHost(referrer);
  if (!host) return false;
  if (!pageUrl) return true;
  try {
    const pageHost = new URL(pageUrl).hostname.toLowerCase();
    return host !== pageHost;
  } catch {
    return true;
  }
}

const HEAR_ABOUT_MAP: Record<string, StandardLeadSource> = {
  google: "google_organic",
  "google search": "google_organic",
  "google ads": "google_ads",
  ppc: "google_ads",
  "google maps": "google_business_profile",
  "google business": "google_business_profile",
  facebook: "facebook",
  instagram: "facebook",
  "facebook / instagram": "facebook",
  friend: "referral",
  referral: "referral",
  "word of mouth": "referral",
  "word of mouth/referral": "referral",
  advertisement: "other",
  "local advertising": "other",
  ad: "other",
  website: "website",
  repeat: "repeat",
  "previous customer": "repeat",
  direct: "website",
  phone: "other",
  "saw you working": "other",
  other: "other",
};

export function mapHearAboutToLeadSource(
  hearAbout: string | null | undefined,
): StandardLeadSource | null {
  const key = lower(hearAbout);
  if (!key || key === "not specified") return null;
  return HEAR_ABOUT_MAP[key] ?? "other";
}

/**
 * First match wins. Shared so the website, contact API, and job-create path
 * agree on the mapped jobs.lead_source / conversations.lead_source value.
 *
 * Customer's "How they heard about us" is used only when no tracking signal
 * exists (no click ID, no UTM tags, and no Google/Facebook/Instagram referrer).
 */
export function mapAttributionToLeadSource(
  attr: AttributionInput | null | undefined,
  hearAbout?: string | null,
): StandardLeadSource {
  const utmSource = lower(attr?.utmSource);
  const utmMedium = lower(attr?.utmMedium);
  const gclid = (attr?.gclid || "").trim();
  const fbclid = (attr?.fbclid || "").trim();

  if (gclid || (utmSource === "google" && ["cpc", "ppc", "paid"].includes(utmMedium))) {
    return "google_ads";
  }
  if (
    ["google_business", "gbp", "google_maps"].includes(utmSource) ||
    ["gbp", "business_profile", "maps"].includes(utmMedium)
  ) {
    return "google_business_profile";
  }
  if (fbclid || ["facebook", "fb", "instagram", "ig", "meta"].includes(utmSource)) {
    return "facebook";
  }
  if (utmSource) {
    return "other";
  }

  const referrer = attr?.referrer || attr?.firstTouchReferrer || "";
  const hostOrRaw = `${referrerHost(referrer)} ${lower(referrer)}`;
  if (hostOrRaw.includes("google.")) {
    return "google_organic";
  }
  if (hostOrRaw.includes("facebook.") || hostOrRaw.includes("instagram.")) {
    return "facebook";
  }

  if (!hasTrackingTags(attr)) {
    const fromAnswer = mapHearAboutToLeadSource(hearAbout);
    if (fromAnswer) return fromAnswer;
  }

  if (!isExternalReferrer(referrer, attr?.pageUrl || attr?.landingPageUrl)) {
    return "website";
  }
  return "other";
}

export const JOB_ATTRIBUTION_FIELDS = [
  "utmSource",
  "utmMedium",
  "utmCampaign",
  "utmContent",
  "utmTerm",
  "gclid",
  "fbclid",
  "landingPageUrl",
  "sourceConversationId",
] as const;

export type JobAttributionField = (typeof JOB_ATTRIBUTION_FIELDS)[number];

const JOB_ATTRIBUTION_MAX: Record<JobAttributionField, number> = {
  utmSource: 255,
  utmMedium: 255,
  utmCampaign: 255,
  utmContent: 255,
  utmTerm: 255,
  gclid: 255,
  fbclid: 255,
  landingPageUrl: 2048,
  sourceConversationId: 255,
};

export type JobAttributionFields = {
  [K in JobAttributionField]?: string | null;
};

function clip(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

/** Length-limit attribution columns before they are written to jobs. */
export function clipJobAttribution(input: Record<string, unknown> | null | undefined): JobAttributionFields {
  const out: JobAttributionFields = {};
  if (!input) return out;
  for (const field of JOB_ATTRIBUTION_FIELDS) {
    if (!(field in input)) continue;
    out[field] = clip(input[field], JOB_ATTRIBUTION_MAX[field]);
  }
  return out;
}

export function attributionFromLeadSourceJson(
  leadSource: AttributionInput | Record<string, unknown> | null | undefined,
): JobAttributionFields {
  if (!leadSource || typeof leadSource !== "object") return {};
  const src = leadSource as Record<string, unknown>;
  return clipJobAttribution({
    utmSource: src.utmSource,
    utmMedium: src.utmMedium,
    utmCampaign: src.utmCampaign,
    utmContent: src.utmContent,
    utmTerm: src.utmTerm,
    gclid: src.gclid,
    fbclid: src.fbclid,
    landingPageUrl: src.landingPageUrl || src.pageUrl || src.firstTouchPageUrl,
  });
}

export function jobAttributionFromConversation(conversation: {
  id?: string | null;
  attribution?: AttributionInput | Record<string, unknown> | null;
  leadSource?: string | null;
} | null | undefined): JobAttributionFields & { leadSource?: string | null } {
  if (!conversation) return {};
  const fields = attributionFromLeadSourceJson(conversation.attribution ?? undefined);
  if (conversation.id) {
    fields.sourceConversationId = String(conversation.id).slice(0, 255);
  }
  return {
    ...fields,
    leadSource: conversation.leadSource ?? null,
  };
}
