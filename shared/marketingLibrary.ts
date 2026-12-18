/**
 * Public shape of a Marketing Library item.
 * Customer name, phone, email, and street address are not fields on this type.
 */

export type MarketingLibraryStatus = "new" | "approved" | "used";
export type MarketingCaptionSource = "template" | "ai" | "edited";

export interface MarketingLibraryImages {
  sideBySide: string;
  stacked: string;
  beforeOriginal: string;
  afterOriginal: string;
}

export interface MarketingLibraryListItem {
  id: string;
  jobId: string;
  jobNumber: string;
  workType: string;
  suburb: string;
  caption: string;
  captionSource: MarketingCaptionSource;
  status: MarketingLibraryStatus;
  createdAt: string;
  updatedAt: string;
  images: MarketingLibraryImages;
}

export function parseMarketingStatus(value: unknown): MarketingLibraryStatus | null {
  if (value === "new" || value === "approved" || value === "used") return value;
  return null;
}

export function parseSince(value: unknown): { ok: true; since: Date | null } | { ok: false; message: string } {
  if (value == null || value === "") return { ok: true, since: null };
  if (typeof value !== "string" || value.trim() === "") {
    return { ok: false, message: "since must be an ISO date" };
  }
  const since = new Date(value);
  if (Number.isNaN(since.getTime())) return { ok: false, message: "since must be an ISO date" };
  return { ok: true, since };
}

export function absolutePhotoUrl(appUrl: string, photoPath: string): string {
  if (/^https?:\/\//i.test(photoPath)) return photoPath;
  const base = appUrl.replace(/\/$/, "");
  return `${base}${photoPath.startsWith("/") ? photoPath : `/${photoPath}`}`;
}
