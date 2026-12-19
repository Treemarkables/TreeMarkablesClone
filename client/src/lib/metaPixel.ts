import { isTreemarkablesPublicPath } from "@shared/treemarkablesMarketingPaths";

type Fbq = (...args: unknown[]) => void;

function getFbq(): Fbq | undefined {
  if (typeof window === "undefined") return undefined;
  const fbq = (window as Window & { fbq?: Fbq }).fbq;
  return typeof fbq === "function" ? fbq : undefined;
}

/** Fire a Meta Pixel PageView. No-ops when the marketing snippet is absent. */
export function trackMetaPageView(): void {
  getFbq()?.("track", "PageView");
}

/** Fire a Meta Pixel Lead after a successful quote/contact submit. */
export function trackMetaLead(): void {
  getFbq()?.("track", "Lead");
}

/**
 * Decide whether an SPA location change should send PageView.
 * `previousPath === null` is the first mount: the base snippet already fired.
 */
export function nextMetaPixelPath(
  previousPath: string | null,
  nextPath: string,
): { path: string; firePageView: boolean } {
  if (previousPath === null) {
    return { path: nextPath, firePageView: false };
  }
  if (previousPath === nextPath) {
    return { path: previousPath, firePageView: false };
  }
  return {
    path: nextPath,
    firePageView: isTreemarkablesPublicPath(nextPath),
  };
}
