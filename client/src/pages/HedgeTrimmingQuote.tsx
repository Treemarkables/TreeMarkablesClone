import AdsQuoteLanding from "@/components/AdsQuoteLanding";
import { HEDGE_QUOTE_PAGE } from "@shared/treemarkablesPageCopy";

export default function HedgeTrimmingQuote() {
  return (
    <AdsQuoteLanding
      page={HEDGE_QUOTE_PAGE}
      heroSrc="/hedge-trimming-hero.jpg"
      heroAlt="Hedge trimming in Gisborne"
      serviceLabel="Hedge trimming"
      defaultMessage="Free quote request for hedge trimming in Gisborne."
      persuasionHeading="Crisp hedges, section left tidy"
      persuasionBody={[
        "Gisborne hedges grow fast in the coastal weather. We cut a straight, even finish so the boundary looks sharp from the street and from the house.",
        "Tall and overgrown hedges are welcome, including shelter belts and hard-to-reach runs. We have the gear to work at height safely.",
        "Clippings and green waste go with us. Book a one-off tidy-up, or a regular trim so the hedge stays in shape through the year.",
      ]}
      highlights={[
        { title: "Crisp, straight finishes", desc: "Even height and a clean face, shaped so the hedge can grow back densely." },
        { title: "Tall and overgrown hedges", desc: "Big hedges and shelter belts cut back safely, including tight spots." },
        { title: "Full green-waste removal", desc: "Clippings cleared and taken away. The section is left tidy." },
        { title: "One-off or regular", desc: "A single tidy-up, or a scheduled trim so the hedge stays sharp." },
      ]}
    />
  );
}
