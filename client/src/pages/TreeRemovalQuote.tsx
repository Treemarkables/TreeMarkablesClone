import AdsQuoteLanding from "@/components/AdsQuoteLanding";
import { TREE_REMOVAL_QUOTE_PAGE } from "@shared/treemarkablesPageCopy";

export default function TreeRemovalQuote() {
  return (
    <AdsQuoteLanding
      page={TREE_REMOVAL_QUOTE_PAGE}
      heroSrc="/hazardous-tree-removal.jpg"
      heroAlt="Tree removal in Gisborne, with a tree rigged beside a house"
      serviceLabel="Tree removal"
      defaultMessage="Free quote request for tree removal in Gisborne."
      persuasionHeading="Safe removal on tight Gisborne sections"
      persuasionBody={[
        "Most residential trees here sit beside a house, a fence, a tank or the lines. We climb or use the bucket truck, take the crown down in sections, and lower the wood on ropes.",
        "Storm-damaged and hazardous trees get the same care. If a limb is hanging or the tree has failed, we make the site safe, then clear it.",
        "Full clean-up and chipping are part of a finished job. Emergency tree removal is 24/7 — call 027 216 6882 any time.",
      ]}
      highlights={[
        { title: "Sectional dismantling", desc: "Controlled piece-by-piece removal when there is no room to fell the tree in one go." },
        { title: "Storm and hazard trees", desc: "Split, leaning or storm-damaged trees taken down without dropping them on the house." },
        { title: "Full clean-up and chipping", desc: "Branches cleared, wood chipped, and the section raked and blown down before we leave." },
        { title: "24/7 emergency callouts", desc: "A tree on the roof or blocking the drive is a day-or-night call across Tairāwhiti." },
      ]}
    />
  );
}
