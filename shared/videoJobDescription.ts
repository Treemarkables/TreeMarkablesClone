/**
 * Customer walkthrough links in a job description.
 *
 * A video with "Show to customer on their quote" adds one line:
 *   Watch the on-site walkthrough: {APP_URL}/watch/{videoId}
 * The /watch page is public (the id is the access token). The same line is
 * removed when the toggle is off or the video is deleted. Matching is by the
 * watch URL, so a small edit to the words around the link still counts.
 */

const WATCH_URL = /https?:\/\/[^\s]*\/watch\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const TRAILING_PUNCT = /[.,;:!?)\]}>]+$/;

export function watchUrlForVideo(appUrl: string, videoId: string): string {
  const base = appUrl.replace(/\/$/, "");
  return `${base}/watch/${videoId}`;
}

export function videoWalkthroughLine(appUrl: string, videoId: string): string {
  return `Watch the on-site walkthrough: ${watchUrlForVideo(appUrl, videoId)}`;
}

export function applyVideoLinkToDescription(
  description: string | null | undefined,
  watchUrl: string,
  linkLine: string,
  shouldBePresent: boolean,
): string {
  const raw = description ?? "";
  const current = raw.trim();
  const hasLink = watchUrl.length > 0 && current.includes(watchUrl);
  if (shouldBePresent && !hasLink) {
    return current ? `${current}\n\n${linkLine}` : linkLine;
  }
  if (!shouldBePresent && hasLink) {
    const filtered = current.split("\n").filter((line) => !line.includes(watchUrl));
    return filtered.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  return raw;
}

export function applyJobVideoLinks(
  description: string | null | undefined,
  videos: Array<{ id: string; showToCustomer: boolean }>,
  appUrl: string,
): string {
  let next = description ?? "";
  for (const video of videos) {
    if (!video.id) continue;
    next = applyVideoLinkToDescription(
      next,
      watchUrlForVideo(appUrl, video.id),
      videoWalkthroughLine(appUrl, video.id),
      video.showToCustomer,
    );
  }
  return next;
}

/** Description text with walkthrough lines removed. Other paragraphs stay. */
export function descriptionWithoutWatchLines(description: string | null | undefined): string {
  return (description ?? "")
    .split("\n")
    .filter((line) => !WATCH_URL.test(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function watchUrlIn(line: string): string | null {
  const match = line.match(WATCH_URL);
  if (!match) return null;
  return match[0].replace(TRAILING_PUNCT, "");
}

/** Walkthrough lines in `source` whose URL is not already in `visible`. */
export function missingWatchLines(
  visible: string | null | undefined,
  source: string | null | undefined,
): string[] {
  const base = visible ?? "";
  const lines: string[] = [];
  for (const line of (source ?? "").split("\n")) {
    const trimmed = line.trim();
    const url = watchUrlIn(trimmed);
    if (!url) continue;
    if (base.includes(url) || lines.some((existing) => existing.includes(url))) continue;
    lines.push(trimmed);
  }
  return lines;
}

/** Append walkthrough lines from `source` that `visible` does not already contain. */
export function appendMissingWatchLines(
  visible: string | null | undefined,
  source: string | null | undefined,
): string {
  const base = (visible ?? "").trim();
  const extra = missingWatchLines(base, source);
  if (extra.length === 0) return base;
  return base ? `${base}\n\n${extra.join("\n\n")}` : extra.join("\n\n");
}
