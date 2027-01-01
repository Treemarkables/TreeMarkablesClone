import { MARKETING_PHOTOS, type MarketingPhoto } from "./marketingPhotos.generated";

export interface PageHero {
  alt: string;
  sizes: string;
  /** Preload this image. Off when a video is the visual hero. */
  priority: boolean;
  photo: MarketingPhoto;
}

const SPECS: Record<string, { src: string; alt: string; sizes: string; priority: boolean }> = {
  "/": {
    src: "/team-photo.jpg",
    alt: "Treemarkables arborist team in Gisborne",
    sizes: "100vw",
    priority: true,
  },
  "/tree-removal": {
    src: "/hazardous-tree-removal.jpg",
    alt: "Tree removal in Gisborne, with a tree rigged beside a house",
    sizes: "100vw",
    priority: false,
  },
  "/tree-pruning": {
    src: "/tree-pruning.jpg",
    alt: "Arborist pruning a tree in Gisborne",
    sizes: "100vw",
    priority: true,
  },
  "/stump-grinding": {
    src: "/stump-grinding-hero.jpg",
    alt: "Stump grinding in Gisborne",
    sizes: "100vw",
    priority: true,
  },
  "/hedge-trimming": {
    src: "/hedge-trimming-hero.jpg",
    alt: "Hedge trimming in Gisborne",
    sizes: "100vw",
    priority: true,
  },
  "/tree-pruning-quote": {
    src: "/tree-pruning.jpg",
    alt: "Arborist pruning a tree in Gisborne",
    sizes: "(min-width: 1024px) 40vw, 100vw",
    priority: true,
  },
  "/tree-removal-quote": {
    src: "/hazardous-tree-removal.jpg",
    alt: "Tree removal in Gisborne, with a tree rigged beside a house",
    sizes: "(min-width: 1024px) 40vw, 100vw",
    priority: true,
  },
  "/stump-grinding-quote": {
    src: "/stump-grinding-hero.jpg",
    alt: "Stump grinding in Gisborne",
    sizes: "(min-width: 1024px) 40vw, 100vw",
    priority: true,
  },
  "/hedge-trimming-quote": {
    src: "/hedge-trimming-hero.jpg",
    alt: "Hedge trimming in Gisborne",
    sizes: "(min-width: 1024px) 40vw, 100vw",
    priority: true,
  },
  "/emergency-tree-removal": {
    src: "/emergency-tree-removal.jpg",
    alt: "Emergency tree removal after a storm in Gisborne",
    sizes: "100vw",
    priority: true,
  },
  "/wairoa": {
    src: "/hazardous-tree-removal.jpg",
    alt: "Arborist work for homes and farms in Wairoa",
    sizes: "100vw",
    priority: true,
  },
  "/east-coast": {
    src: "/tree-pruning.jpg",
    alt: "Tree care on the Tairāwhiti East Coast",
    sizes: "100vw",
    priority: true,
  },
};

/** First-byte hero for a marketing path, when that page has a key photograph. */
export function pageHero(pathname: string): PageHero | null {
  const spec = SPECS[pathname];
  if (!spec) return null;
  const photo = MARKETING_PHOTOS[spec.src];
  if (!photo) return null;
  return { alt: spec.alt, sizes: spec.sizes, priority: spec.priority, photo };
}
