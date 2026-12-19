import { useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { nextMetaPixelPath, trackMetaPageView } from "@/lib/metaPixel";

/**
 * Sends Meta Pixel PageView on client-side marketing navigations.
 * The first HTML byte already fires PageView, so the initial mount is skipped.
 */
export default function MetaPixelRouteTracker() {
  const [location] = useLocation();
  const previousPath = useRef<string | null>(null);

  useEffect(() => {
    const next = nextMetaPixelPath(previousPath.current, location);
    previousPath.current = next.path;
    if (next.firePageView) trackMetaPageView();
  }, [location]);

  return null;
}
