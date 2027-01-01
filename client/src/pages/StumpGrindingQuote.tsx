import AdsQuoteLanding from "@/components/AdsQuoteLanding";
import { STUMP_QUOTE_PAGE } from "@shared/treemarkablesPageCopy";

export default function StumpGrindingQuote() {
  return (
    <AdsQuoteLanding
      page={STUMP_QUOTE_PAGE}
      heroSrc="/stump-grinding-hero.jpg"
      heroAlt="Stump grinding in Gisborne"
      serviceLabel="Stump grinding"
      defaultMessage="Free quote request for stump grinding in Gisborne."
      persuasionHeading="Two grinders for Gisborne stumps"
      persuasionBody={[
        "A stump left in the lawn is a trip hazard and hard on the mower. We grind it below the surface so the ground is clean, ready for lawn or replanting.",
        "Tight side gates are a normal job. The narrow-access grinder fits through a standard gate and along tight paths. For shelter belts, old gums and paddock clearing we bring Gisborne's biggest stump grinder.",
        "Chips can stay as backfill, or we can take them away so you can sow grass or plant.",
      ]}
      highlights={[
        { title: "Biggest grinder in Gisborne", desc: "Open sites, shelter belts and large rural stumps handled with the heavy machine." },
        { title: "Tight-access machine", desc: "A compact grinder for narrow gates, side paths and stumps beside the house." },
        { title: "Ready for lawn", desc: "Ground below the surface so you can rake, fill and mow or replant." },
        { title: "Free on-site quote", desc: "We look at diameter, depth and access, then give you a clear price before we start." },
      ]}
    />
  );
}
