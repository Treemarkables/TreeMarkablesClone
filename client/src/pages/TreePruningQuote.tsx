import AdsQuoteLanding from "@/components/AdsQuoteLanding";
import { TREE_PRUNING_QUOTE_PAGE } from "@shared/treemarkablesPageCopy";

export default function TreePruningQuote() {
  return (
    <AdsQuoteLanding
      page={TREE_PRUNING_QUOTE_PAGE}
      heroSrc="/tree-pruning.jpg"
      heroAlt="Arborist pruning a tree in Gisborne"
      serviceLabel="Tree pruning"
      defaultMessage="Free quote request for tree pruning in Gisborne."
      persuasionHeading="We prune to preserve"
      persuasionBody={[
        "A heavy Gisborne canopy can shut the light out of the house and hide the view you bought the section for. Healthy crown thinning lets that light and those views back in, without stripping the tree.",
        "Coastal wind loads limbs over roofs, driveways and the neighbour's fence. We take the weight out of the crown and storm-proof the branches that would otherwise fail in the next nor'easter.",
        "Removal only if it is truly needed. If the tree is sound, pruning is the job.",
      ]}
      highlights={[
        { title: "Healthy crown thinning", desc: "Selective cuts that keep the tree's shape, let air through, and reduce wind sail." },
        { title: "Light and views", desc: "Open the canopy so the house, garden and outlook get their sun back." },
        { title: "Storm-proofing limbs", desc: "Deadwood out, weak unions reduced, and weight taken off branches over the house." },
        { title: "Preserve first", desc: "We prune to keep a healthy tree. Removal is only recommended when it is truly needed." },
      ]}
    />
  );
}
