/**
 * First-byte HTML for public Treemarkables marketing routes.
 *
 * The React app still paints the designed page after load. This snapshot is
 * what a crawler (and a browser before JavaScript) receives: a real H1, the
 * page copy, phone, yard address, internal links and a quote CTA. It sits
 * outside #root so React does not wipe it during the auth check, and it is
 * removed once the real page paints. Injected only for marketing paths.
 * /dispatch, /login, /dashboard and the staff app keep the Inflow shell.
 * A second pass for a different path replaces the block; a staff path
 * removes it. The homepage snapshot must not stick on /tree-removal just
 * because an earlier pass used "/".
 *
 * aggregateRating is intentionally absent. The site shows reviews, but
 * self-serving rating markup can be penalised. Follow-up, not this change.
 */
import { isTreemarkablesPublicPath, normalisePublicPath } from "@shared/treemarkablesMarketingPaths";
import { pageHero } from "@shared/marketingPageHeroes";
import {
  CONTACT_FAQS,
  EAST_COAST_PAGE,
  EMERGENCY_PAGE,
  GISBORNE_SERVICE_AREA,
  HEDGE_PAGE,
  HEDGE_QUOTE_PAGE,
  HOME_PAGE,
  MARKETING_REVIEW_CLAIM,
  MULCH_PAGE,
  STUMP_PAGE,
  STUMP_QUOTE_PAGE,
  TREE_PRUNING_PAGE,
  TREE_PRUNING_QUOTE_PAGE,
  TREE_REMOVAL_PAGE,
  TREE_REMOVAL_QUOTE_PAGE,
  WAIROA_PAGE,
  type FaqItem,
  type MarketingPage,
} from "@shared/treemarkablesPageCopy";
import { TREEMARKABLES_YARD_LATITUDE, TREEMARKABLES_YARD_LONGITUDE } from "@shared/treemarkablesYard";

const ORIGIN = "https://www.treemarkables.co.nz";
const PHONE_DISPLAY = "027 216 6882";
const PHONE_TEL = "+64272166882";
const PHONE_SCHEMA = "+64 27 216 6882";
const ADDRESS_LINE = "260 Cochrane Street, Elgin, Gisborne 4010";

const NAV: Array<[string, string]> = [
  ["/", "Home"],
  ["/tree-removal", "Tree removal"],
  ["/emergency-tree-removal", "Emergency"],
  ["/tree-pruning", "Tree pruning"],
  ["/stump-grinding", "Stump grinding"],
  ["/hedge-trimming", "Hedge trimming"],
  ["/mulch", "Mulch"],
  ["/wairoa", "Wairoa"],
  ["/east-coast", "East Coast"],
  ["/blog", "Blog"],
  ["/contact", "Contact"],
];

interface PageCopy {
  h1: string;
  lede: string;
  /** HTML appended inside the first paragraph, after the escaped lede. */
  ledeHtml?: string;
  extra?: string;
  faqs?: FaqItem[];
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function faqHtml(faqs: FaqItem[] | undefined, heading: string | undefined): string {
  if (!faqs?.length) return "";
  const items = faqs
    .map((item) => `<h3>${escapeHtml(item.q)}</h3><p>${escapeHtml(item.a)}</p>`)
    .join("");
  return `<section id="faq"><h2>${escapeHtml(heading || "Questions")}</h2>${items}</section>`;
}

function landingHtml(page: MarketingPage): string {
  const sections = (page.sections || [])
    .map((section) => {
      const paras = section.paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("");
      return `<h2>${escapeHtml(section.heading)}</h2>${paras}`;
    })
    .join("");
  const services = page.services?.length
    ? `<h2>${escapeHtml(page.serviceHeading || "Services")}</h2><ul>${page.services
        .map((service) => `<li><a href="${service.href}">${escapeHtml(service.label)}</a></li>`)
        .join("")}</ul>`
    : "";
  return sections + services + faqHtml(page.faqs, page.faqHeading);
}

const HAZARD_SLUG = "hazardous-tree-removal-gisborne-5-signs-dangerous-tree";
const PRUNING_SLUG = "why-regular-tree-pruning-protects-your-home-gisborne";
const FOX_SLUG = "flying-fox-branch-lowering-gisborne";
const DROUGHT_SLUG = "dry-summer-tree-stress-gisborne";
const FOX_DESCRIPTION =
  "Need a big branch lowered past a house, fence or garden in Gisborne? See how a flying fox keeps the drop controlled. Call 027 216 6882 for a free quote.";
const DROUGHT_DESCRIPTION =
  "After a dry spring, Gisborne trees can wilt, scorch and drop leaves early. How to deep-water the root zone, what to skip in a heat wave, and when to call an arborist. Call 027 216 6882.";

const PAGES: Record<string, PageCopy> = {
  "/": {
    h1: HOME_PAGE.h1,
    lede: HOME_PAGE.lede,
    extra: `
      <h2>Full-service tree care across Tairāwhiti</h2>
      <ul>
        <li><a href="/tree-removal">tree removal Gisborne</a> — safe, controlled removals, from hazardous trees to tight-access sections. 24/7 emergency callouts.</li>
        <li><a href="/emergency-tree-removal">emergency tree removal</a> — storm damage and fallen trees, day or night.</li>
        <li><a href="/tree-pruning">tree pruning Gisborne</a> — crown thinning, reduction and deadwooding for coastal and residential trees.</li>
        <li><a href="/stump-grinding">stump grinding Gisborne</a> — ground out below the surface so you can reclaim the space.</li>
        <li><a href="/hedge-trimming">hedge trimming Gisborne</a> — hedge cutting, overgrown reductions and shelterbelts, with the green waste taken away.</li>
        <li><a href="/mulch">arborist mulch delivery</a> — aged chip from our Gisborne tree work, delivered to your gate.</li>
        <li><a href="/wairoa">arborist in Wairoa</a> — homes and farms, travelling from Gisborne.</li>
        <li><a href="/east-coast">East Coast arborist</a> — tree services along the Tairāwhiti East Coast.</li>
      </ul>
      <p>${escapeHtml(GISBORNE_SERVICE_AREA)} If a tree can stay, see <a href="/tree-pruning">tree pruning Gisborne</a>. If a tree has to come out, see <a href="/tree-removal">tree removal Gisborne</a>. After a tree comes out, leftover stumps can go to <a href="/stump-grinding">stump grinding Gisborne</a>. For boundary hedges and shelterbelts, see <a href="/hedge-trimming">hedge trimming Gisborne</a>.</p>
      <p>${escapeHtml(MARKETING_REVIEW_CLAIM)}. Free, no-obligation quotes. We visit, assess the job in person, and leave a clear itemised price before any work begins. Fully insured. Yard: ${ADDRESS_LINE}.</p>
      ${faqHtml(HOME_PAGE.faqs, HOME_PAGE.faqHeading)}
    `,
    faqs: HOME_PAGE.faqs,
  },
  "/tree-removal": {
    h1: TREE_REMOVAL_PAGE.h1,
    lede: `${TREE_REMOVAL_PAGE.lede} Homes and farms across Gisborne, Wairoa and the East Coast.`,
    extra: `
      <p>We remove trees close to houses, Firstlight Network power lines and tight driveways, and we respond to storm damage day or night. You'll get a clear quote before we start, and the site is raked and blown down when we leave. For a tree that has already come down, see <a href="/emergency-tree-removal">emergency tree removal</a>.</p>
      ${landingHtml(TREE_REMOVAL_PAGE)}
      <p>${escapeHtml(GISBORNE_SERVICE_AREA)}</p>
      <p>${escapeHtml(MARKETING_REVIEW_CLAIM)}. Verified Google reviews on this page include Sue Stone, Richard Childs and Gilbert Go.</p>
      <p>See also <a href="/tree-pruning">tree pruning Gisborne</a>, <a href="/stump-grinding">stump grinding Gisborne</a> and <a href="/hedge-trimming">hedge trimming Gisborne</a>.</p>
    `,
    faqs: TREE_REMOVAL_PAGE.faqs,
  },
  "/tree-pruning": {
    h1: TREE_PRUNING_PAGE.h1,
    lede: TREE_PRUNING_PAGE.lede,
    extra: `
      ${landingHtml(TREE_PRUNING_PAGE)}
      <p>${escapeHtml(GISBORNE_SERVICE_AREA)}</p>
      <p>${escapeHtml(MARKETING_REVIEW_CLAIM)}. NZQ qualified arborists, $5 million public liability cover, and 18+ years on the tools. Free quotes.</p>
      <p>See also <a href="/tree-removal">tree removal Gisborne</a>, <a href="/hedge-trimming">hedge trimming Gisborne</a>, <a href="/stump-grinding">stump grinding Gisborne</a>, <a href="/emergency-tree-removal">emergency tree removal</a>, <a href="/wairoa">Wairoa</a>, the <a href="/east-coast">East Coast</a>, and our <a href="/blog/why-regular-tree-pruning-protects-your-home-gisborne">guide to regular pruning</a>.</p>
    `,
    faqs: TREE_PRUNING_PAGE.faqs,
  },
  "/stump-grinding": {
    h1: STUMP_PAGE.h1,
    lede: STUMP_PAGE.lede,
    extra: `
      ${landingHtml(STUMP_PAGE)}
      <p>${escapeHtml(GISBORNE_SERVICE_AREA)}</p>
      <p>After a tree comes out, leftover stumps can go to stump grinding. If the tree is still standing, see <a href="/tree-removal">tree removal Gisborne</a>. See also <a href="/hedge-trimming">hedge trimming Gisborne</a> and <a href="/mulch">arborist mulch delivery</a>.</p>
    `,
    faqs: STUMP_PAGE.faqs,
  },
  "/mulch": {
    h1: MULCH_PAGE.h1,
    lede: MULCH_PAGE.lede,
    extra: `
      ${landingHtml(MULCH_PAGE)}
      <p>If a stump is still in the bed, grind it out first. See <a href="/stump-grinding">stump grinding Gisborne</a>. Chips from that job can stay as mulch, or we can take them away.</p>
    `,
    faqs: MULCH_PAGE.faqs,
  },
  "/mulch/thanks": {
    h1: "Mulch order received",
    lede: "Thanks for your mulch order. We will call within one working day to confirm delivery across Gisborne.",
    extra: `<p><a href="/mulch">Back to mulch delivery</a></p>`,
  },
  "/hedge-trimming": {
    h1: HEDGE_PAGE.h1,
    lede: HEDGE_PAGE.lede,
    faqs: HEDGE_PAGE.faqs,
    extra: `
      ${landingHtml(HEDGE_PAGE)}
      <p>${escapeHtml(GISBORNE_SERVICE_AREA)}</p>
      <p>See also <a href="/tree-pruning">tree pruning</a>, <a href="/tree-removal">tree removal Gisborne</a>, <a href="/stump-grinding">stump grinding Gisborne</a> and <a href="/contact">contact</a>.</p>
    `,
  },
  "/tree-pruning-quote": {
    h1: TREE_PRUNING_QUOTE_PAGE.h1,
    lede: TREE_PRUNING_QUOTE_PAGE.lede,
    extra: `
      <p>Free on-site quotes across Gisborne. NZQ qualified arborists, $5 million public liability cover, and 18+ years on the tools. ${escapeHtml(MARKETING_REVIEW_CLAIM)}.</p>
      <p>${escapeHtml(GISBORNE_SERVICE_AREA)}</p>
      ${faqHtml(TREE_PRUNING_QUOTE_PAGE.faqs, TREE_PRUNING_QUOTE_PAGE.faqHeading)}
    `,
    faqs: TREE_PRUNING_QUOTE_PAGE.faqs,
  },
  "/tree-removal-quote": {
    h1: TREE_REMOVAL_QUOTE_PAGE.h1,
    lede: TREE_REMOVAL_QUOTE_PAGE.lede,
    extra: `
      <p>Free on-site quotes across Gisborne. NZQ qualified arborists, $5 million public liability cover, and 18+ years on the tools. ${escapeHtml(MARKETING_REVIEW_CLAIM)}.</p>
      <p>${escapeHtml(GISBORNE_SERVICE_AREA)}</p>
      ${faqHtml(TREE_REMOVAL_QUOTE_PAGE.faqs, TREE_REMOVAL_QUOTE_PAGE.faqHeading)}
    `,
    faqs: TREE_REMOVAL_QUOTE_PAGE.faqs,
  },
  "/stump-grinding-quote": {
    h1: STUMP_QUOTE_PAGE.h1,
    lede: STUMP_QUOTE_PAGE.lede,
    extra: `
      <p>Free on-site quotes across Gisborne. NZQ qualified arborists, $5 million public liability cover, and 18+ years on the tools. ${escapeHtml(MARKETING_REVIEW_CLAIM)}.</p>
      <p>${escapeHtml(GISBORNE_SERVICE_AREA)}</p>
      ${faqHtml(STUMP_QUOTE_PAGE.faqs, STUMP_QUOTE_PAGE.faqHeading)}
    `,
    faqs: STUMP_QUOTE_PAGE.faqs,
  },
  "/hedge-trimming-quote": {
    h1: HEDGE_QUOTE_PAGE.h1,
    lede: HEDGE_QUOTE_PAGE.lede,
    extra: `
      <p>Free on-site quotes across Gisborne. NZQ qualified arborists, $5 million public liability cover, and 18+ years on the tools. ${escapeHtml(MARKETING_REVIEW_CLAIM)}.</p>
      <p>${escapeHtml(GISBORNE_SERVICE_AREA)}</p>
      ${faqHtml(HEDGE_QUOTE_PAGE.faqs, HEDGE_QUOTE_PAGE.faqHeading)}
    `,
    faqs: HEDGE_QUOTE_PAGE.faqs,
  },
  "/blog": {
    h1: "Tree Care Insights",
    lede:
      "Expert advice and tips from Gisborne's professional arborists. Learn how to keep your trees healthy and your property safe.",
    extra: `
      <article>
        <h2><a href="/blog/${DROUGHT_SLUG}">Dry summer tree stress in Gisborne: signs, watering and when to call an arborist</a></h2>
        <p>${DROUGHT_DESCRIPTION}</p>
      </article>
      <article>
        <h2><a href="/blog/${FOX_SLUG}">How We Lower Big Branches Over Tight Spaces with a Flying Fox</a></h2>
        <p>${FOX_DESCRIPTION}</p>
      </article>
      <article>
        <h2><a href="/blog/${HAZARD_SLUG}">5 Signs Your Tree Is a Hazard and Needs Removing</a></h2>
        <p>Worried a tree on your Gisborne property is a hazard? Learn 5 critical signs of a dangerous tree, from dead branches to root decay. Contact Treemarkables for a free assessment.</p>
      </article>
      <article>
        <h2><a href="/blog/${PRUNING_SLUG}">Why Regular Tree Pruning Protects Your Home in Gisborne</a></h2>
        <p>Gisborne's mild climate and coastal winds create conditions where branches can grow quickly and pose risks to homes. Learn why regular pruning is essential preventive maintenance.</p>
      </article>
    `,
  },
  "/contact": {
    h1: "Get in Touch",
    lede:
      "Ready to transform your outdoor space? Contact our qualified arborists for a free, no-obligation quote. We usually come back within 24 hours.",
    extra: `
      <p>Phone <a href="tel:${PHONE_TEL}">${PHONE_DISPLAY}</a>. Email <a href="mailto:quotes@treemarkables.nz">quotes@treemarkables.nz</a>.</p>
      <p>Yard: ${ADDRESS_LINE}. Yard hours are 6:00am to 6:00pm, seven days. Emergency tree removal is 24/7. We serve Gisborne, Tairāwhiti, Wairoa and the East Coast.</p>
      <p>For a removal, see <a href="/tree-removal">tree removal Gisborne</a>. Mulch orders are on <a href="/mulch">arborist mulch delivery</a>.</p>
      <ul>
        <li><a href="/tree-removal">tree removal Gisborne</a></li>
        <li><a href="/tree-pruning">Tree pruning</a></li>
        <li><a href="/stump-grinding">Stump grinding</a></li>
        <li><a href="/hedge-trimming">Hedge trimming</a></li>
        <li><a href="/emergency-tree-removal">Emergency tree removal</a></li>
        <li><a href="/mulch">Arborist mulch</a></li>
        <li><a href="/wairoa">Arborist in Wairoa</a></li>
        <li><a href="/east-coast">East Coast arborist</a></li>
      </ul>
      ${faqHtml(CONTACT_FAQS, "Contact questions")}
    `,
    faqs: CONTACT_FAQS,
  },
  "/privacy-policy": {
    h1: "Privacy Policy",
    lede:
      "Treemarkables LTD is committed to protecting your privacy in accordance with the New Zealand Privacy Act 2020. This policy explains how we collect, use, disclose and safeguard your information when you visit our website or ask for a quote. Effective date: 11 February 2026.",
    extra: `
      <h2>Information we collect</h2>
      <p>We may collect your name, email address, phone number, billing and shipping address, payment details processed by our payment provider, and anything you send us through a form. We also collect technical data such as IP address, browser type and the pages you visit.</p>
      <h2>Contact us</h2>
      <p>Treemarkables LTD, ${ADDRESS_LINE}. Email <a href="mailto:quotes@treemarkables.nz">quotes@treemarkables.nz</a>. Phone <a href="tel:${PHONE_TEL}">${PHONE_DISPLAY}</a>.</p>
    `,
  },
  [`/blog/${HAZARD_SLUG}`]: {
    h1: "5 Signs Your Tree Is a Hazard and Needs Removing",
    lede:
      "Worried a tree on your Gisborne property is a hazard? These five signs — dead branches, trunk damage, leaning and root problems, included bark, and proximity to a target — mean it is time for a professional look.",
    ledeHtml: ` See <a href="/tree-removal">tree removal in Gisborne</a> if it has to come out.`,
    extra: `
      <p>As a homeowner in Gisborne, your trees are a valuable asset. A hazardous tree has structural defects that make it likely to fail, posing a risk to people or property. Recognising the warning signs early matters. Ignoring them can damage a home or vehicle, or injure someone.</p>
      <h2>1. Large, dead or hanging branches (widow-makers)</h2>
      <p>Dead branches that stay attached can fall without warning, with or without wind. Look for branches with no leaves in the growing season, missing bark, or heavy limbs that are cracked. That is a job for a qualified arborist, not a ladder.</p>
      <h2>2. Trunk damage and cavities</h2>
      <p>Deep cracks, splits or hollows let rot into the core. If more than about 30% of the trunk is damaged or hollow, treat the tree as a significant hazard and get it assessed.</p>
      <h2>3. Leaning and root problems</h2>
      <p>A new lean, heaving soil, exposed roots on the opposite side, or fungi at the base can mean the roots are failing. Saturated ground after heavy rain makes this more dangerous. A tree with compromised roots can fall without further warning.</p>
      <h2>4. Included bark at branch unions</h2>
      <p>Bark trapped in a tight V-shaped fork does not form a strong wood union. The crotch can look solid and still split, often in summer storms or under a heavy canopy. A wide U-shaped union is the stronger shape.</p>
      <h2>5. Proximity to targets</h2>
      <p>A decaying tree in an empty paddock is not the same risk as a tree within falling distance of a house, driveway, play area or power line. If any warning sign above sits over a target, proactive removal is a safety measure.</p>
      <p>Treemarkables assesses and removes hazardous trees across Gisborne and the East Coast. Call ${PHONE_DISPLAY} or <a href="/contact">request a free assessment</a>. If the tree can be kept, <a href="/tree-pruning">pruning</a> may be the better job.</p>
    `,
  },
  [`/blog/${DROUGHT_SLUG}`]: {
    h1: "Dry summer tree stress in Gisborne: signs, watering and when to call an arborist",
    lede:
      "A dry spring leaves Gisborne and Tairāwhiti gardens short of soil moisture just as summer heat arrives. These are the signs of drought stress, how to deep-water the root zone, what to skip in a heat wave, and when to call an arborist.",
    extra: `
      <h2>Signs of drought stress</h2>
      <p>Walk around the tree in the cool of the morning. Wilt that is still there at breakfast is a clearer warning than afternoon droop. Look for wilting, leaf scorch, early leaf drop, a thinning canopy, dieback at the tips, and bark cracking.</p>
      <h2>How to deep-water the root zone</h2>
      <p>Water the soil under the canopy, slowly and deeply, then wait until that moisture has been used. A daily sprinkle on the surface does little. Aged arborist chip over the root zone holds moisture. Keep the mulch off the trunk. See <a href="/mulch">arborist mulch</a>.</p>
      <h2>What not to do in a heat wave</h2>
      <p>Do not heavy-prune or fertilise a stressed tree in the heat. Planned shaping belongs with <a href="/tree-pruning">tree pruning</a> when the weather has eased. Dead wood over a path, roof or play area is a safety job, not a tidy-up.</p>
      <h2>When drought stress becomes a safety risk</h2>
      <p>Dead limbs, sudden branch drop, a new lean, and root issues are reasons to keep people clear. If the tree cannot stay, see <a href="/tree-removal">tree removal</a>.</p>
      <h2>When to call an arborist</h2>
      <p>Call if you cannot tell drought stress from decline, if dead wood is over a target, or if the tree has leant or dropped a limb. Phone <a href="tel:${PHONE_TEL}">${PHONE_DISPLAY}</a> or use the <a href="/contact">contact and quote form</a>.</p>
      <h2>Questions we get asked</h2>
      <h3>How can I tell drought stress from ordinary summer leaf drop?</h3>
      <p>A few older leaves dropping can be normal. Drought stress usually shows as several signs together: wilt that is still there in the cool of the morning, brown leaf edges, leaves dropping while they are still green, a thinner canopy, or tips dying back.</p>
      <h3>How should I water a stressed tree?</h3>
      <p>Water the root zone slowly and deeply, then let the soil take it in before you water again. Keep aged mulch over the root zone, with a gap around the trunk.</p>
      <h3>Should I prune or fertilise a tree that is struggling in the heat?</h3>
      <p>No. Heavy pruning and fertiliser both ask more of a tree that is already short of water. Wait until the heat has eased. Dead wood over a target is a safety job.</p>
      <h3>When is a dry-season tree a safety risk?</h3>
      <p>Call if you see dead limbs, a branch that has dropped on a still day, a new lean, cracks or lifting soil at the base, or bark splitting on a limb over a target. Do not climb it or cut it from a ladder.</p>
    `,
    faqs: [
      {
        q: "How can I tell drought stress from ordinary summer leaf drop?",
        a: "A few older leaves dropping can be normal. Drought stress usually shows as several signs together: wilt that is still there in the cool of the morning, brown leaf edges, leaves dropping while they are still green, a thinner canopy, or tips dying back. If you are unsure, leave the tree and ask for a look.",
      },
      {
        q: "How should I water a stressed tree?",
        a: "Water the root zone slowly and deeply, then let the soil take it in before you water again. A daily sprinkle on the surface does little. Keep aged mulch over the root zone, with a gap around the trunk.",
      },
      {
        q: "Should I prune or fertilise a tree that is struggling in the heat?",
        a: "No. Heavy pruning and fertiliser both ask more of a tree that is already short of water. Wait until the heat has eased. Dead wood over a path, roof or play area is a safety job, not a tidy-up.",
      },
      {
        q: "When is a dry-season tree a safety risk?",
        a: "Call if you see dead limbs, a branch that has dropped on a still day, a new lean, cracks or lifting soil at the base, or bark splitting on a limb over a target. Do not climb it or cut it from a ladder.",
      },
    ],
  },
  [`/blog/${FOX_SLUG}`]: {
    h1: "How We Lower Big Branches Over Tight Spaces with a Flying Fox",
    lede:
      "Some branches cannot be dropped straight down. They sit over a house, a fence, a garden, a driveway, or power lines. When that happens, we lower the wood with a flying fox.",
    extra: `
      <p>A flying fox is a tensioned line from the tree to a safe landing zone. The branch is rigged to that line, cut free, and sent along it under control. People also call this a zip-line. The wood travels to the landing zone, clear of whatever sits underneath. That spot might be the berm, an open piece of lawn, or another place we agree with you before the saw starts.</p>
      <h2>When we use a flying fox</h2>
      <p>We set one up when the ground under the branch is not a safe drop zone. Around Gisborne homes that usually means one of these:</p>
      <ul>
        <li>The limb hangs over a house, garage, or deck.</li>
        <li>A fence is hard against the tree, or the wood would land in a neighbour's place.</li>
        <li>A garden, veggie beds, or a glasshouse sit underneath.</li>
        <li>The driveway is in use, or cars are parked below.</li>
        <li>Power lines run through the canopy, or close beside it.</li>
        <li>There is no open ground under the tree at all.</li>
      </ul>
      <p>An open lawn under the tree usually does not need a line. A flying fox suits the job where the only clear ground is off to the side, so the branch has to travel sideways as well as down.</p>
      <p>Keeping the tree, and only taking limbs, sits with our <a href="/tree-pruning">tree pruning</a>. Taking the whole tree out of a tight section is <a href="/tree-removal">tree removal Gisborne</a>, and the same line sends pieces to a landing zone instead of through the garden. If wind has already put a tree on a roof or across a drive, that is <a href="/emergency-tree-removal">emergency tree removal</a>.</p>
      <h2>Why it looks after your property</h2>
      <p>A branch that looks light from the lawn can still crack tiles, bend a fence, or flatten a garden. The line carries that weight to the landing zone. The branch is tied in before the cut, so on a tree you are keeping, the wood comes away without tearing bark on the way down.</p>
      <h2>Why it keeps the crew safe</h2>
      <p>People on the ground should not stand where the wood will fall. The crew receiving the branch are at the landing zone, off to the side of the trunk. The climber stays tied in. The wood arrives on the line, so nobody has to catch it. If a person, a pet, or a vehicle moves into the path, the cut waits.</p>
      <h2>What to expect on the day</h2>
      <p>We visit, look at the tree, and agree where the wood can land. You get a free quote before the job is booked. On the day, a good part of the time is setup. If the line has to cross a boundary, we talk it through with you and the neighbour before we tension anything. The line runs from the tree to a solid anchor at the far end.</p>
      <p>Crew roles stay simple. One person is in the tree, rigging each piece and making the cut. Another manages the line. Another receives the wood at the landing zone and helps break it down. Branches come down one at a time. We then cut the wood up there, move it out as agreed, and rake and blow the work area so the site is left tidy. If gear has to come through the garden, we protect that path before the first cut.</p>
      <h2>Questions we get asked</h2>
      <h3>Is a flying fox more expensive?</h3>
      <p>It depends on the job. The line, the anchor, and the extra setup can take longer than dropping wood onto an open lawn, so some jobs cost more. On a tight section it can also be the only sensible way to do the work. We price the tree in front of us. The quote is free. Call <a href="tel:${PHONE_TEL}">${PHONE_DISPLAY}</a> or <a href="/contact">ask for a quote</a> and we will tell you what this tree needs.</p>
      <h3>Will my garden be damaged?</h3>
      <p>Avoiding that is the point of a flying fox. The branch should land in the zone we set. We still need access for people and gear, and a solid place to anchor the line. We walk that with you first. The aim is to finish with the garden as we found it, apart from the limb that had to come off.</p>
      <h3>Do you do this in Wairoa and on the East Coast?</h3>
      <p>Yes. We are based at 260 Cochrane Street, Elgin, Gisborne 4010, and we travel for this work. See our <a href="/wairoa">Wairoa</a> page and our <a href="/east-coast">East Coast</a> page. If the drop zone is wrong, we look at a flying fox there too.</p>
      <h2>Talk to us before that branch comes down</h2>
      <p>If a limb is over the house, the fence, or the garden you want to keep, leave it until we have looked. A ladder is the wrong tool for a cut over a roof. Phone <a href="tel:${PHONE_TEL}">${PHONE_DISPLAY}</a> or <a href="/contact">request a free quote</a>. We will say whether a flying fox is the right way to lower it, or whether a simpler prune or a removal will do.</p>
    `,
    faqs: [
      {
        q: "Is a flying fox more expensive?",
        a: "It depends on the job. The line, the anchor, and the extra setup can take longer than dropping wood onto an open lawn, so some jobs cost more. On a tight section it can also be the only sensible way to do the work. We price the tree in front of us. The quote is free. Call 027 216 6882 or ask for a quote and we will tell you what this tree needs.",
      },
      {
        q: "Will my garden be damaged?",
        a: "Avoiding that is the point of a flying fox. The branch should land in the zone we set. We still need access for people and gear, and a solid place to anchor the line. We walk that with you first. The aim is to finish with the garden as we found it, apart from the limb that had to come off.",
      },
      {
        q: "Do you do this in Wairoa and on the East Coast?",
        a: "Yes. We are based at 260 Cochrane Street, Elgin, Gisborne 4010, and we travel for this work. See our Wairoa page and our East Coast page. If the drop zone is wrong, we look at a flying fox there too.",
      },
    ],
  },
  [`/blog/${PRUNING_SLUG}`]: {
    h1: "Why Regular Tree Pruning Protects Your Home in Gisborne",
    lede:
      "Gisborne's mild climate and coastal winds help trees thrive, and they also grow heavy limbs that fail in a nor'easter. Regular pruning is preventive maintenance for the house, the people under the tree, and the tree itself.",
    ledeHtml: ` The work is <a href="/tree-pruning">tree pruning Gisborne</a>.`,
    extra: `
      <p>We are often called after high winds or heavy rain to deal with broken limbs that a scheduled prune would have taken off while they were still small. Pruning is not only about the look of the tree.</p>
      <h2>Promote tree health</h2>
      <p>Removing dead, diseased or crossing branches lets the tree put energy into sound wood. Air and light through the canopy also dry foliage faster in Gisborne's humid summers, which helps with fungal problems.</p>
      <h2>Protect the house</h2>
      <p>Limbs over a roof can smash tiles and start leaks. Limbs in power lines or rubbing a wall are a fire and outage risk. Reducing weight and wind sail makes a failure less likely. Norfolk pines and eucalyptus around Gisborne drop heavy wood without much warning.</p>
      <h2>When to prune, and who should do it</h2>
      <p>Most trees are best pruned in the late dormant season — in Gisborne, late winter to early spring (August to September) — before new growth. Large trees need a qualified crew: the wrong cut damages the tree, and the work is dangerous around lines and roofs. If you are unsure whether a tree is protected, check with Gisborne District Council before cutting. We can help with that.</p>
      <p>Call ${PHONE_DISPLAY} or <a href="/contact">ask for a quote</a>. Book the work on <a href="/tree-pruning">tree pruning Gisborne</a>. For a tree that should come out rather than be pruned, see <a href="/tree-removal">tree removal Gisborne</a>.</p>
    `,
  },
  "/emergency-tree-removal": {
    h1: EMERGENCY_PAGE.h1,
    lede: EMERGENCY_PAGE.lede,
    extra: `
      ${landingHtml(EMERGENCY_PAGE)}
      <p>${escapeHtml(GISBORNE_SERVICE_AREA)}</p>
      <p>See also <a href="/tree-removal">tree removal Gisborne</a>, <a href="/tree-pruning">tree pruning Gisborne</a> and <a href="/stump-grinding">stump grinding Gisborne</a>.</p>
    `,
    faqs: EMERGENCY_PAGE.faqs,
  },
  "/wairoa": {
    h1: WAIROA_PAGE.h1,
    lede: WAIROA_PAGE.lede,
    extra: landingHtml(WAIROA_PAGE),
    faqs: WAIROA_PAGE.faqs,
  },
  "/east-coast": {
    h1: EAST_COAST_PAGE.h1,
    lede: EAST_COAST_PAGE.lede,
    extra: landingHtml(EAST_COAST_PAGE),
    faqs: EAST_COAST_PAGE.faqs,
  },
};

const UNKNOWN_BLOG: PageCopy = {
  h1: "Post not found",
  lede: "That blog post is not on this site. The tree care notes we have published are listed on the blog.",
  extra: `<p><a href="/blog">Back to the blog</a></p>`,
};

function pageCopy(pathname: string): PageCopy {
  const path = normalisePublicPath(pathname);
  if (path === "/home") return PAGES["/"];
  if (PAGES[path]) return PAGES[path];
  if (path.startsWith("/blog/")) return UNKNOWN_BLOG;
  return PAGES["/"];
}

function navHtml(): string {
  const links = NAV.map(
    ([href, label]) => `<a href="${href}">${label}</a>`,
  ).join(" ");
  return `<nav aria-label="Services">${links} <a href="tel:${PHONE_TEL}">${PHONE_DISPLAY}</a></nav>`;
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/"/g, "&quot;");
}

const PRERENDER_START = "<!-- tm-prerender-start -->";
const PRERENDER_END = "<!-- tm-prerender-end -->";

function heroHtml(pathname: string): string {
  const hero = pageHero(pathname);
  if (!hero) return "";
  const loading = hero.priority ? "eager" : "lazy";
  const priority = hero.priority ? ` fetchpriority="high"` : "";
  return `<picture><source type="image/avif" srcset="${escapeAttr(hero.photo.avifSrcSet)}" sizes="${escapeAttr(hero.sizes)}" /><source type="image/webp" srcset="${escapeAttr(hero.photo.webpSrcSet)}" sizes="${escapeAttr(hero.sizes)}" /><img src="${escapeAttr(hero.photo.src)}" srcset="${escapeAttr(hero.photo.jpegSrcSet)}" sizes="${escapeAttr(hero.sizes)}" alt="${escapeAttr(hero.alt)}" width="${hero.photo.width}" height="${hero.photo.height}" loading="${loading}" decoding="async"${priority} /></picture>`;
}

function pageHtml(pathname: string): string {
  const path = normalisePublicPath(pathname);
  const copy = pageCopy(path);
  return `${PRERENDER_START}<style>
    body:has(#tm-prerender){background:#f6f5f0;color:#161616}
    #tm-prerender{box-sizing:border-box;background:#f6f5f0;color:#161616;font-family:Georgia,"Iowan Old Style",serif;line-height:1.55;padding:1.25rem 1.25rem 3rem;max-width:46rem;margin:0 auto}
    #tm-prerender a{color:#0f5c32}
    #tm-prerender h1{font-size:2.1rem;line-height:1.15;margin:0.6rem 0}
    #tm-prerender h2{font-size:1.25rem;margin:1.25rem 0 0.4rem}
    #tm-prerender nav a{margin-right:0.75rem}
    #tm-prerender .tm-cta{display:inline-block;margin-right:0.75rem;font-weight:700}
    #tm-prerender img{display:block;width:100%;height:auto;border-radius:8px;margin:0.4rem 0 1rem}
    body:has(#root > *) #tm-prerender{display:none !important}
  </style>
  <div id="tm-prerender" data-tm-path="${escapeAttr(path)}">
    <header>
      <p><a href="/">Treemarkables</a> — arborists, Gisborne</p>
      ${navHtml()}
    </header>
    <main>
      <h1>${escapeHtml(copy.h1)}</h1>
      ${heroHtml(path === "/home" ? "/" : path)}
      <p>${escapeHtml(copy.lede)}${copy.ledeHtml || ""}</p>
      ${copy.extra || ""}
      <p>
        <a class="tm-cta" href="/contact">Get a free quote</a>
        <a class="tm-cta" href="tel:${PHONE_TEL}">Call ${PHONE_DISPLAY}</a>
      </p>
    </main>
    <footer>
      <p>Treemarkables. ${ADDRESS_LINE}.</p>
      <p>Yard hours are 6:00am to 6:00pm, seven days. Emergency tree removal is 24/7.</p>
      <p>Phone <a href="tel:${PHONE_TEL}">${PHONE_DISPLAY}</a>. Email <a href="mailto:quotes@treemarkables.nz">quotes@treemarkables.nz</a>.</p>
      <p>Serving <a href="/">Gisborne</a>, <a href="/east-coast">Tairāwhiti East Coast</a> and <a href="/wairoa">Wairoa</a>.</p>
      <p><a href="/privacy-policy">Privacy policy</a></p>
    </footer>
  </div>
  <script>
    window.addEventListener("inflow-booted", function () {
      var el = document.getElementById("tm-prerender");
      if (el) el.remove();
    });
  </script>${PRERENDER_END}`;
}

/** Drop a previously injected snapshot. No-op when the page has none. */
export function removeTreemarkablesPublicHtml(html: string): string {
  const start = html.indexOf(PRERENDER_START);
  const end = html.indexOf(PRERENDER_END);
  if (start === -1 || end === -1 || end < start) return html;
  return html.slice(0, start) + html.slice(end + PRERENDER_END.length);
}

interface BlogMeta {
  slug: string;
  headline: string;
  description: string;
  date: string;
  image?: string;
}

const BLOG_META: Record<string, BlogMeta> = {
  [`/blog/${HAZARD_SLUG}`]: {
    slug: HAZARD_SLUG,
    headline: "5 Signs Your Tree Is a Hazard and Needs Removing",
    description:
      "Worried a tree on your Gisborne property is a hazard? Learn 5 critical signs of a dangerous tree, from dead branches to root decay.",
    date: "2026-02-25",
    image: `${ORIGIN}/hazardous-tree-gisborne.jpg`,
  },
  [`/blog/${PRUNING_SLUG}`]: {
    slug: PRUNING_SLUG,
    headline: "Why Regular Tree Pruning Protects Your Home in Gisborne",
    description:
      "Gisborne's mild climate and coastal winds create conditions where branches can grow quickly and pose risks to homes. Regular pruning is preventive maintenance.",
    date: "2025-09-14",
    image: `${ORIGIN}/tree-pruning.jpg`,
  },
  [`/blog/${FOX_SLUG}`]: {
    slug: FOX_SLUG,
    headline: "How We Lower Big Branches Over Tight Spaces with a Flying Fox",
    description: FOX_DESCRIPTION,
    date: "2026-11-23",
  },
  [`/blog/${DROUGHT_SLUG}`]: {
    slug: DROUGHT_SLUG,
    headline: "Dry summer tree stress in Gisborne: signs, watering and when to call an arborist",
    description: DROUGHT_DESCRIPTION,
    date: "2026-12-31",
  },
};

const BUSINESS_ID = `${ORIGIN}/#business`;

const PAGE_SERVICES: Record<string, { name: string; serviceType: string; description: string }> = {
  "/tree-removal": {
    name: "Tree removal",
    serviceType: "Tree removal",
    description: TREE_REMOVAL_PAGE.description,
  },
  "/tree-pruning": {
    name: "Tree pruning",
    serviceType: "Tree pruning",
    description: TREE_PRUNING_PAGE.description,
  },
  "/stump-grinding": {
    name: "Stump grinding",
    serviceType: "Stump grinding",
    description: STUMP_PAGE.description,
  },
  "/hedge-trimming": {
    name: "Hedge trimming",
    serviceType: "Hedge trimming",
    description: HEDGE_PAGE.description,
  },
  "/tree-pruning-quote": {
    name: "Tree pruning",
    serviceType: "Tree pruning",
    description: TREE_PRUNING_QUOTE_PAGE.description,
  },
  "/tree-removal-quote": {
    name: "Tree removal",
    serviceType: "Tree removal",
    description: TREE_REMOVAL_QUOTE_PAGE.description,
  },
  "/stump-grinding-quote": {
    name: "Stump grinding",
    serviceType: "Stump grinding",
    description: STUMP_QUOTE_PAGE.description,
  },
  "/hedge-trimming-quote": {
    name: "Hedge trimming",
    serviceType: "Hedge trimming",
    description: HEDGE_QUOTE_PAGE.description,
  },
  "/emergency-tree-removal": {
    name: "Emergency tree removal",
    serviceType: "Emergency tree removal",
    description: EMERGENCY_PAGE.description,
  },
  "/mulch": {
    name: "Arborist mulch delivery",
    serviceType: "Mulch delivery",
    description: MULCH_PAGE.description,
  },
};

function localBusiness(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": ["LocalBusiness", "ProfessionalService"],
    "@id": BUSINESS_ID,
    name: "Treemarkables",
    description:
      "Residential arborist and tree care in Gisborne, New Zealand. Tree removal, pruning, stump grinding, hedge trimming and 24/7 emergency callouts across Tairāwhiti, Wairoa and the East Coast. Yard hours 6:00am to 6:00pm, seven days.",
    url: `${ORIGIN}/`,
    telephone: PHONE_SCHEMA,
    email: "quotes@treemarkables.nz",
    image: `${ORIGIN}/team-photo.jpg`,
    priceRange: "$$",
    address: {
      "@type": "PostalAddress",
      streetAddress: "260 Cochrane Street, Elgin",
      addressLocality: "Gisborne",
      addressRegion: "Gisborne",
      postalCode: "4010",
      addressCountry: "NZ",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: TREEMARKABLES_YARD_LATITUDE,
      longitude: TREEMARKABLES_YARD_LONGITUDE,
    },
    areaServed: [
      { "@type": "City", name: "Gisborne" },
      { "@type": "AdministrativeArea", name: "Tairāwhiti" },
      { "@type": "City", name: "Wairoa" },
      { "@type": "AdministrativeArea", name: "East Coast" },
    ],
    // Yard hours confirmed 18 Dec 2026: 6:00am–6:00pm, seven days.
    // 24/7 emergency callouts are a service, not the yard hours.
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
        opens: "06:00",
        closes: "18:00",
      },
    ],
    // Place id already used for Treemarkables review requests in client/src/pages/Reviews.tsx.
    sameAs: [
      "https://www.google.com/maps/search/?api=1&query=Treemarkables&query_place_id=ChIJyW5ncp55Zm0R3_iU47Axcn8",
    ],
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: "Arborist services",
      itemListElement: [
        ["Tree removal", "/tree-removal"],
        ["Tree pruning", "/tree-pruning"],
        ["Stump grinding", "/stump-grinding"],
        ["Hedge trimming", "/hedge-trimming"],
        ["Emergency tree removal", "/emergency-tree-removal"],
        ["Arborist mulch delivery", "/mulch"],
        ["Arborist Wairoa", "/wairoa"],
        ["East Coast arborist", "/east-coast"],
      ].map(([name, path]) => ({
        "@type": "Offer",
        itemOffered: {
          "@type": "Service",
          name,
          url: `${ORIGIN}${path}`,
        },
      })),
    },
  };
}

function serviceEntity(pathname: string): Record<string, unknown> | null {
  const service = PAGE_SERVICES[pathname];
  if (!service) return null;
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${ORIGIN}${pathname}#service`,
    name: service.name,
    serviceType: service.serviceType,
    description: service.description,
    url: `${ORIGIN}${pathname}`,
    provider: { "@id": BUSINESS_ID },
    areaServed: { "@type": "City", name: "Gisborne" },
  };
}

function blogPosting(meta: BlogMeta): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "@id": `${ORIGIN}/blog/${meta.slug}#article`,
    headline: meta.headline,
    description: meta.description,
    ...(meta.image ? { image: meta.image } : {}),
    datePublished: meta.date,
    dateModified: meta.date,
    author: { "@type": "Organization", name: "Treemarkables", url: `${ORIGIN}/` },
    publisher: { "@type": "Organization", name: "Treemarkables", url: `${ORIGIN}/` },
    mainEntityOfPage: `${ORIGIN}/blog/${meta.slug}`,
  };
}

function faqPage(faqs: FaqItem[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };
}

function scriptTag(data: Record<string, unknown>): string {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return `<script type="application/ld+json">${json}</script>`;
}

/** JSON-LD for a public route. Empty for staff/app routes. No aggregateRating. */
export function treemarkablesJsonLd(pathname: string): string {
  if (!isTreemarkablesPublicPath(pathname)) return "";
  const path = normalisePublicPath(pathname);
  const blocks = [localBusiness()];
  const service = serviceEntity(path);
  if (service) blocks.push(service);
  const post = BLOG_META[path];
  if (post) blocks.push(blogPosting(post));
  const faqs = pageCopy(path).faqs;
  if (faqs?.length) blocks.push(faqPage(faqs));
  return blocks.map(scriptTag).join("\n    ");
}

function stripInflowBoot(html: string): string {
  const start = html.indexOf('<div id="inflow-boot"');
  const rootAt = html.indexOf('<div id="root"');
  if (start === -1 || rootAt === -1 || start > rootAt) return html;
  return html.slice(0, start) + html.slice(rootAt);
}

function stripAppShellClass(html: string): string {
  return html.replace(/<html class="inflow-app"/gi, "<html");
}

/**
 * Insert the static page just before #root and drop the Inflow boot loader.
 * Idempotent for the same path. A staff/app path removes any snapshot already
 * in the document. A different marketing path replaces it, so a first pass
 * that used "/" cannot leave the homepage copy on /tree-removal.
 */
export function injectTreemarkablesPublicHtml(html: string, pathname: string): string {
  const path = normalisePublicPath(pathname);
  if (!isTreemarkablesPublicPath(path)) return removeTreemarkablesPublicHtml(html);
  const marked = `data-tm-path="${escapeAttr(path)}"`;
  const unclassed = stripAppShellClass(html);
  if (unclassed.includes(PRERENDER_START) && unclassed.includes(marked)) return unclassed;
  const withoutBoot = stripInflowBoot(removeTreemarkablesPublicHtml(unclassed));
  const rootTag = '<div id="root">';
  const at = withoutBoot.indexOf(rootTag);
  if (at === -1) return withoutBoot;
  return withoutBoot.slice(0, at) + pageHtml(path) + withoutBoot.slice(at);
}
