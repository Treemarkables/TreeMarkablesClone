import MarketingLanding from "@/components/MarketingLanding";
import { WAIROA_PAGE } from "@shared/treemarkablesPageCopy";

const wairoaPage = {
  ...WAIROA_PAGE,
  services: [
    ...(WAIROA_PAGE.services ?? []),
    {
      href: "/blog/hazardous-tree-removal-gisborne-5-signs-dangerous-tree",
      label: "when a Wairoa tree should come out",
    },
    {
      href: "/blog/why-regular-tree-pruning-protects-your-home-gisborne",
      label: "keeping a sound tree with regular pruning",
    },
  ],
};

export default function Wairoa() {
  return (
    <MarketingLanding
      page={wairoaPage}
      eyebrow="Arborist · Wairoa"
      imageAlt="Tree work for homes and farms, travelling from Gisborne to Wairoa"
    />
  );
}
