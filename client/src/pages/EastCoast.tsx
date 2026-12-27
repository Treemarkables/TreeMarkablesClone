import MarketingLanding from "@/components/MarketingLanding";
import { EAST_COAST_PAGE } from "@shared/treemarkablesPageCopy";

const eastCoastPage = {
  ...EAST_COAST_PAGE,
  services: [
    ...(EAST_COAST_PAGE.services ?? []),
    {
      href: "/blog/hazardous-tree-removal-gisborne-5-signs-dangerous-tree",
      label: "signs a coast tree is unsafe to leave",
    },
    {
      href: "/blog/flying-fox-branch-lowering-gisborne",
      label: "lowering limbs over a bach or driveway",
    },
  ],
};

export default function EastCoast() {
  return (
    <MarketingLanding
      page={eastCoastPage}
      eyebrow="Tairāwhiti East Coast"
      imageAlt="Tree pruning on a coastal Tairāwhiti property"
    />
  );
}
