/**
 * Titles, descriptions, H1s and FAQ copy for the Treemarkables marketing
 * pages. The server prerender and the React pages both read this so the
 * first HTML byte and the painted page say the same thing.
 *
 * No aggregateRating. Review wording is the one claim below, plain text only.
 * Stump grinder hire is omitted: the stump page says the grinder is not a
 * hire-shop machine.
 */

/**
 * The only review claim on the marketing site.
 * Jullian should confirm a live Google count before any number is added here.
 * This wording is true without a precise total.
 */
export const MARKETING_REVIEW_CLAIM = "5-star rated on Google";

export interface FaqItem {
  q: string;
  a: string;
}

export interface CopySection {
  heading: string;
  paragraphs: string[];
}

export interface ServiceLink {
  href: string;
  label: string;
}

export interface SourceLink {
  href: string;
  label: string;
}

export interface MarketingPage {
  path: string;
  title: string;
  description: string;
  h1: string;
  lede: string;
  ogImage: string;
  sections?: CopySection[];
  serviceHeading?: string;
  services?: ServiceLink[];
  faqs?: FaqItem[];
  faqHeading?: string;
  sources?: SourceLink[];
  citedStats?: CitedStat[];
  paragraphSources?: ParagraphSource[];
}

export interface CitedStat {
  figure: string;
  country: string;
  label: string;
  sourceHref: string;
  sourceLabel: string;
}

export interface ParagraphSource {
  startsWith: string;
  href: string;
  label: string;
}

export const SERVICE_LINKS: ServiceLink[] = [
  { href: "/tree-removal", label: "tree removal Gisborne" },
  { href: "/tree-pruning", label: "tree pruning Gisborne" },
  { href: "/stump-grinding", label: "stump grinding Gisborne" },
  { href: "/hedge-trimming", label: "hedge trimming Gisborne" },
  { href: "/emergency-tree-removal", label: "emergency tree removal" },
  { href: "/mulch", label: "arborist mulch delivery" },
];

const PHONE = "027 216 6882";

/**
 * Suburbs already named on the service pages, plus the Gisborne suburbs
 * listed in the 18 Nov 2026 SEO plan. No streets, and not the old yard.
 */
export const GISBORNE_SERVICE_AREA =
  "We work across Gisborne: Gisborne Central, Kaiti, Whataupoko, Mangapapa, Te Hapara, Elgin, Lytton West, Riverdale, Awapuni, Tamarau, Wainui, Okitu, Makaraka, Patutahi, Manutuke, Ormond and Makorori. We also travel to Wairoa and the Tairāwhiti East Coast.";

export const GISBORNE_REMOVAL_FAQS: FaqItem[] = [
  {
    q: "Who removes the tree?",
    a: "Treemarkables, a residential arborist crew based at 26 Cochrane Street, Gisborne. Qualified arborists do the work. We are fully insured, with $5 million public liability cover, and we can send a certificate of currency if you ask.",
  },
  {
    q: "Where do you remove trees?",
    a: "Across Gisborne, including Gisborne Central, Kaiti, Whataupoko, Mangapapa, Te Hapara, Elgin, Lytton West, Riverdale, Awapuni, Tamarau, Wainui, Okitu, Makaraka, Patutahi, Manutuke, Ormond and Makorori. We also travel to Wairoa and the Tairāwhiti East Coast. Call 027 216 6882.",
  },
  {
    q: "What affects the cost of tree removal?",
    a: "Size, where the tree stands, its condition, access, and whether stump grinding or debris removal is included. A small tree in the open is quicker than a large tree beside a house or power lines. You get a clear, itemised quote before any work begins.",
  },
  {
    q: "How does a tree removal job run?",
    a: "We visit and look at access, the house and the lines. You get a free quote. On the day the crew takes the tree down in a controlled way, clears the branches, and rakes and blows the site before we leave.",
  },
  {
    q: "Do I need council consent to remove a tree in Gisborne?",
    a: "Check with Gisborne District Council for protected or notable trees before any work is booked. The rules also cover heritage trees and certain zones, and a resource consent is sometimes needed. The rules depend on the tree and where it stands. We can help you work out what to ask.",
  },
  {
    q: "How long does tree removal in Gisborne take?",
    a: "It depends on the size of the tree, access, and how close it is to the house, lines or fences. The free on-site quote includes how long we expect to be there.",
  },
  {
    q: "Is cleanup included with tree removal?",
    a: "Yes. Branches and debris are cleared, and the site is raked and blown down before we leave.",
  },
  {
    q: "Do you handle emergencies and storm damage?",
    a: "Yes. Emergency tree removal is 24/7. If a tree has come down or is threatening a home, call 027 216 6882. We respond across Tairāwhiti.",
  },
  {
    q: "Is stump grinding included?",
    a: "It can be. Tell us when you book the quote. We price removal with or without stump grinding as an add-on, and with the debris cleared, so there are no surprises. The narrow-access grinder fits through a standard side gate.",
  },
  {
    q: "Can you remove a tree in a tight Gisborne section?",
    a: "Yes. Most residential jobs are sectional. We climb or use the 16-metre bucket truck, lop the crown, and lower the wood on ropes. That is how a tree beside a house, a fence, a tank or a tight driveway comes down. We plan the rigging, the drop zone and ground protection before the saw starts.",
  },
  {
    q: "A tree is near Firstlight Network power lines. Can you still remove it?",
    a: "Yes, once it is safe to cut. Stay well clear. Never touch a power line, or a tree or branch that is touching one. Firstlight Network asks people to stay at least 10 metres away from downed lines and to call 111 if there is immediate danger, then report the fault on 0800 206 207. Call us on 027 216 6882 as well. We wait until the lines are made safe before we cut.",
  },
];

export const GISBORNE_PRUNING_FAQS: FaqItem[] = [
  {
    q: "Who prunes the trees?",
    a: "Treemarkables, a residential arborist crew based at 26 Cochrane Street, Gisborne. NZQ qualified arborists do the work, with 18+ years on the tools. We are fully insured, with $5 million public liability cover, and we can send a certificate of currency if you ask.",
  },
  {
    q: "Where do you prune?",
    a: "Across Gisborne, including Gisborne Central, Whataupoko, Kaiti, Mangapapa, Te Hapara, Elgin, Makaraka, Wainui Beach, Makorori, Ormond and Patutahi. We also travel to Wairoa and the Tairāwhiti East Coast. Call 027 216 6882.",
  },
  {
    q: "What affects the cost of tree pruning in Gisborne?",
    a: "The size of the tree, the work (deadwooding, crown thinning, crown reduction or shaping), access, and how close it is to the house, driveway or lines. A fruit tree in the open is a different job from a large canopy over a roof. There is no price list on this page. The free on-site assessment includes a clear, itemised quote before we start.",
  },
  {
    q: "How does a pruning job run?",
    a: "We visit, look at the tree, and quote. On the day we prune to keep the tree: deadwood out, and the crown thinned, reduced or shaped as agreed. Clippings are cleared and the site is left tidy.",
  },
  {
    q: "Do I need council consent to prune a tree in Gisborne?",
    a: "Check with Gisborne District Council for protected or notable trees before cutting. The rules also cover heritage trees and certain zones. If you are unsure, ask us when you book the free assessment, and we can help you work out what to ask.",
  },
  {
    q: "When is the best time to prune trees in Gisborne?",
    a: "It depends on the species and the goal. Structural pruning suits late winter to early spring, before the spring flush. Deadwood can come out year-round. Flowering trees are best pruned just after they finish flowering. On exposed coastal sites, crown thinning is often done before the stormier months so the canopy carries less wind.",
  },
  {
    q: "Can crown thinning help a tree in Gisborne's coastal winds?",
    a: "Yes, when the tree is sound. Crown thinning takes selected branches out so wind can pass through the canopy, instead of loading a solid sail. That is regular work on coastal sections at Wainui Beach, Makorori and Kaiti, and on inland sites that still catch the nor'easter. We thin to keep the tree. If the tree is unsafe to keep, we say so.",
  },
  {
    q: "Is cleanup included, and can the mulch stay?",
    a: "Yes. Clippings and green waste are cleared and the site is left tidy. If you want the chip left as mulch on garden beds, say so when we quote. Otherwise we take the green waste away.",
  },
  {
    q: "Can you prune a tree instead of removing it?",
    a: "Often, yes. If the tree is sound, pruning can take weight off a roof, thin a wind-loaded crown, clear a driveway, or lift limbs off a path. Removal is for a tree that is unwanted, unsafe, or in the way. We look on site and tell you which job it is.",
  },
  {
    q: "Can you clear branches off a roof, driveway or power lines?",
    a: "Yes. We prune limbs back from roofs, gutters, driveways and paths. If a limb is on Firstlight Network power lines, or touching one, stay well clear and never touch the tree or the lines. Call us on 027 216 6882. We wait until the lines are made safe before we cut.",
  },
  {
    q: "Do you prune fruit trees and specimen trees?",
    a: "Yes. Fruit trees and specimen trees around Gisborne homes get the same careful cuts: shape, light, deadwood, and a canopy that still looks like the tree. Tell us the species when you book the free quote.",
  },
  {
    q: "How long does tree pruning in Gisborne take?",
    a: "It depends on the tree and the work: deadwooding, crown thinning, crown reduction or shaping. The free assessment includes how long we expect the job to take.",
  },
  {
    q: "Will pruning hurt my tree?",
    a: "Done correctly, no. Proper pruning improves health, structure and safety. We make clean cuts in the right places and do not over-prune.",
  },
  {
    q: "Can you reduce a tree's height without removing it?",
    a: "Yes. Crown reduction lowers the height or the spread and keeps the natural shape. It suits a tree that has outgrown its space.",
  },
];

export const HOME_PAGE: MarketingPage = {
  path: "/",
  title: "Arborist Gisborne | Tree Removal & Pruning | Treemarkables",
  description:
    "Tree surgeons in Gisborne for tree removal, pruning, stump grinding, hedges and other tree services. Free quotes.",
  h1: "Qualified Arborists in Gisborne",
  lede:
    "Qualified arborists and tree surgeons in Gisborne. Tree services cover removal, pruning, stump grinding, hedge trimming and mulch delivery. Fully insured, with 18+ years on the tools. Free quotes and short wait times.",
  ogImage: "/team-photo.jpg",
  faqHeading: "Questions about tree care in Gisborne",
  faqs: [
    {
      q: "How much does it cost to remove a tree?",
      a: "Costs vary with size, location, condition and access, and whether stump grinding or debris removal is included. Small trees in open areas are quick and affordable. Large trees near buildings or power lines need more time, gear and care. You get a clear, itemised quote before any work begins.",
    },
    {
      q: "Do you provide free quotes?",
      a: "Yes. All quotes are free and there is no obligation. We visit your property, assess the job in person, and walk you through our recommendations.",
    },
    {
      q: "Do I need council permission to remove a tree?",
      a: "Sometimes. Gisborne District Council has rules around notable, heritage or protected trees and certain zones. We can help you check whether a resource consent is needed.",
    },
    {
      q: "Are you fully insured?",
      a: "Yes. We carry full public liability insurance for every job, and we are happy to provide a certificate of currency on request.",
    },
    {
      q: "Are your arborists qualified?",
      a: "Yes. Treemarkables is a residential arborist crew based at 26 Cochrane Street, Gisborne. The team holds recognised arboricultural qualifications and keeps those skills current.",
    },
    {
      q: "What if something gets damaged?",
      a: "We plan the rigging, the drop zone and ground protection before the saw starts. If something is damaged, our insurance covers it and we put it right.",
    },
    {
      q: "Where are you based, and where do you work?",
      a: "The yard is 26 Cochrane Street, Gisborne. We work across Gisborne, including Kaiti, Whataupoko, Te Hapara, Mangapapa, Elgin, Makaraka, Wainui and Ormond, and we travel to Wairoa and the Tairāwhiti East Coast. Call 027 216 6882. Yard hours are 6:00am to 6:00pm, seven days. Emergency tree removal is 24/7.",
    },
  ],
};

export const TREE_REMOVAL_PAGE: MarketingPage = {
  path: "/tree-removal",
  title: "Tree Removal Gisborne | Qualified, Insured Arborists",
  description:
    "Tree removal in Gisborne by qualified, insured arborists. Tight-access rigging, power lines and stump grinding. Free quote. Call 027 216 6882.",
  h1: "Tree Removal in Gisborne",
  lede:
    "Tree removal in Gisborne by qualified, fully insured tree surgeons. Tree cutting, tree lopping, tight-access rigging, storm damage and 24/7 callouts, with clean-up included. Free quotes.",
  ogImage: "/hazardous-tree-removal.jpg",
  faqs: GISBORNE_REMOVAL_FAQS,
  faqHeading: "Gisborne tree removal questions",
  serviceHeading: "Related tree care",
  services: [
    { href: "/tree-pruning", label: "tree pruning Gisborne" },
    { href: "/stump-grinding", label: "stump grinding Gisborne" },
    { href: "/emergency-tree-removal", label: "emergency tree removal" },
    { href: "/hedge-trimming", label: "hedge trimming Gisborne" },
    { href: "/contact", label: "contact Treemarkables" },
  ],
  sections: [
    {
      heading: "Tree cutting, tree lopping and tree surgeon work",
      paragraphs: [
        "In Gisborne, tree removal, tree cutting and tree lopping are the same phone call. A tree surgeon is the qualified arborist who takes a tree down, or cuts it back, without dropping it on the house.",
        "Some trees can be felled in one piece when the landing zone is clear. Most residential jobs are sectional. We climb or use the 16-metre bucket truck, lop the crown, and lower the wood on ropes. That is how a tree beside a house, a fence, a tank or the power lines comes down.",
        "If the tree is sound and you want to keep it, we will say so. Pruning is the job then, not removal. We take out a tree that is unwanted, unsafe, or in the way.",
      ],
    },
    {
      heading: "Council rules, power lines and tight Gisborne sections",
      paragraphs: [
        "Check with Gisborne District Council for protected or notable trees before any work is booked. The rules also cover heritage trees and certain zones, and a resource consent is sometimes needed. We can help you work out what to ask, and we wait until that is clear.",
        "If a tree is on Firstlight Network power lines, or a limb is touching one, stay well clear. Never touch the tree or the lines. Firstlight Network asks people to stay at least 10 metres away from downed lines and to call 111 if there is immediate danger, then report the fault on 0800 206 207. Call us on 027 216 6882 as well. We wait until the lines are made safe before we cut.",
        "Tight access is normal work on Gisborne sections. A side gate, a steep bank, a deck, or a tree hard against the house is planned on the visit. We plan the rigging, the drop zone and ground protection before the saw starts. The 16-metre bucket truck and climbing crews cover the jobs a ladder cannot.",
      ],
    },
    {
      heading: "Stump grinding after the tree comes out",
      paragraphs: [
        "Stump grinding is an add-on, not an automatic part of every removal. Tell us when you book the quote. We price the removal with or without the stump ground out, so there are no surprises.",
        "A compact narrow-access grinder fits through a standard side gate. The other machine is the biggest stump grinder in Gisborne, for shelter belts, old gums and paddock clearing. Chips can stay as backfill, or we can take them away.",
      ],
    },
    {
      heading: "What affects the cost of tree removal in Gisborne",
      paragraphs: [
        "There is no price list on this page. Two trees that look the same size can be a different day's work, and a made-up number would be wrong for your section. The quote is free, and it is itemised before any saw starts.",
        "Size and species come first. A small ornamental in the open is a short job. A large pine, gum, macrocarpa or palm over a roof takes more time and more gear.",
        "Access is the other big one. An open paddock is simpler than a side gate, a steep section, or a tree we have to rig down past a deck. Power lines and a tight drop zone add care, and care adds time.",
        "Condition matters. Dead, cracked or storm-damaged wood is slower, because it cannot be trusted to hold a climber or to fall where you expect.",
        "What you want included changes the quote too. Stump grinding, and whether we take the chip and the logs away or leave them, are separate lines. You can take the removal on its own, or the full tidy-up.",
        "We come and look, then you get a clear quote with no obligation. Call 027 216 6882, or use the form on this page.",
      ],
    },
  ],
};

export const TREE_PRUNING_PAGE: MarketingPage = {
  path: "/tree-pruning",
  title: "Tree Pruning Gisborne | Qualified, Insured Arborists",
  description:
    "Tree pruning Gisborne by NZQ arborists: tree trimming, crown thinning, reduction and deadwooding. 18+ years, $5M insured. Free quotes. Call 027 216 6882.",
  h1: "Tree Pruning & Tree Trimming in Gisborne",
  lede:
    "Arborist pruning in Gisborne and Tairāwhiti: crown thinning for coastal winds, crown reduction, deadwooding, and clearance over roofs, driveways and lines. NZQ qualified, $5M insured, 18+ years. Free quotes.",
  ogImage: "/tree-pruning.jpg",
  faqs: GISBORNE_PRUNING_FAQS,
  faqHeading: "Gisborne tree pruning questions",
  serviceHeading: "Related tree care",
  services: [
    { href: "/tree-removal", label: "tree removal Gisborne" },
    { href: "/hedge-trimming", label: "hedge trimming Gisborne" },
    { href: "/stump-grinding", label: "stump grinding Gisborne" },
    { href: "/emergency-tree-removal", label: "emergency tree removal" },
    { href: "/blog/why-regular-tree-pruning-protects-your-home-gisborne", label: "why regular tree pruning protects your home in Gisborne" },
    { href: "/contact", label: "contact Treemarkables" },
  ],
  sections: [
    {
      heading: "Tree pruning services for Gisborne homes",
      paragraphs: [
        "Tree pruning Gisborne and tree trimming Gisborne are the same visit. Arborist pruning is the qualified work of cutting a tree so it stays healthy, safe, and in scale with the section.",
        "Structural pruning shapes a young tree so the limbs can carry Gisborne's coastal winds and sit clear of the house. Crown thinning takes selected branches out so wind and light pass through the canopy. Deadwooding removes dead, dying or diseased wood, and it can be done year-round. Crown reduction lowers height or spread and keeps the natural shape when a tree has outgrown its space.",
        "We also prune for clearance: limbs off a roof or gutter, back from a driveway or path, and away from a wall. Fruit trees and specimen trees get the same careful cuts, so the tree still looks like itself after the work.",
      ],
    },
    {
      heading: "Pruning vs removal: when a tree can stay",
      paragraphs: [
        "Most trees that worry a homeowner can stay. Deadwood, a heavy limb over the roof, a crown that catches the nor'easter, or branches rubbing the house are pruning jobs when the trunk and roots are sound.",
        "Removal is the other call. A tree that has split, lifted at the roots, or is too damaged to keep should come out. So should a tree you no longer want in that spot. We look on site and tell you which it is. If the tree can stay, we prune it. If it has to go, that work sits with tree removal Gisborne.",
        "A hedge beside the tree is a different cut. Boundary hedges, overgrown reductions and shelterbelts sit with hedge trimming Gisborne. After a tree does come out, leftover stumps can go to stump grinding.",
      ],
    },
    {
      heading: "Coastal winds, roofs and residential tree care",
      paragraphs: [
        "Gisborne's mild climate grows trees quickly, and the coastal wind loads a thick canopy. Crown thinning reduces that sail. Deadwooding takes out the limbs most likely to fail in a nor'easter. Both jobs protect the house and keep the tree.",
        "Residential sections in town are often tight: a tree hard against the house, a side path, or a canopy over the drive. We plan the cuts, the drop zone and the clean-up on the visit. Larger trees use climbing crews and the same care as a removal, without taking the tree down.",
        "If wind has already put a limb on the roof or across the drive, that is emergency tree removal, day or night. A booked prune is for a tree that is still standing and can be made safer.",
      ],
    },
    {
      heading: "Gisborne suburbs and rural Tairāwhiti",
      paragraphs: [
        "We prune across Gisborne suburbs and the rural edge: Gisborne Central, Whataupoko, Kaiti, Mangapapa, Te Hapara, Elgin, Makaraka, Wainui Beach, Makorori, Ormond and Patutahi. Town sections, hillside homes and lifestyle blocks are all normal work.",
        "Coastal properties at Wainui Beach, Makorori and Kaiti often need crown thinning and salt-exposed deadwood. Inland and rural trees around Ormond, Patutahi and Makaraka are more often clearance, fruit-tree care, or a crown that has grown over a shed or race.",
        "We also travel to Wairoa and the Tairāwhiti East Coast. Call 027 216 6882 if you are not sure we cover your place.",
      ],
    },
    {
      heading: "What affects the cost of tree pruning in Gisborne",
      paragraphs: [
        "There is no price list on this page. Two trees that look the same size can be a different day's work, and a made-up number would be wrong for your section. The quote is free, and it is itemised before any saw starts.",
        "Size and the work come first. Deadwooding a modest tree is quicker than thinning or reducing a large canopy. Access matters too: an open lawn is simpler than a tree over a roof, a deck, or a tight side path.",
        "How close the tree is to the house, driveway or lines changes the care, and care adds time. Green waste is part of the job. Say if you want the chip left as mulch.",
        "We come and look, then you get a clear quote with no obligation. Call 027 216 6882, or use the form on this page.",
      ],
    },
  ],
};

export const HEDGE_FAQS: FaqItem[] = [
  {
    q: "Who trims the hedges?",
    a: "Treemarkables, a residential arborist crew based at 26 Cochrane Street, Gisborne. Qualified arborists do the work. We are fully insured, with $5 million public liability cover, and we can send a certificate of currency if you ask.",
  },
  {
    q: "Where do you trim hedges?",
    a: "Across Gisborne, including Gisborne Central, Kaiti, Whataupoko, Te Hapara, Mangapapa, Elgin, Makaraka, Wainui and Ormond. We also travel to Wairoa and the Tairāwhiti East Coast. Call 027 216 6882.",
  },
  {
    q: "What affects the cost of hedge trimming in Gisborne?",
    a: "Height, length, how overgrown the hedge is, access, and how much green waste comes off. A tall shelterbelt takes longer than a tidy front-boundary hedge. The quote is free and itemised before we start. Call 027 216 6882.",
  },
  {
    q: "How often should hedges be trimmed?",
    a: "Most hedges do best with two trims a year, late spring and early autumn. Fast growers such as pittosporum and griselinia, or a formal shape, may need a little more.",
  },
  {
    q: "When should I trim a flowering hedge?",
    a: "Trim just after it finishes flowering, never before. Cutting early takes off next season's blooms.",
  },
  {
    q: "Can you reduce an overgrown boundary hedge?",
    a: "Yes. We lower tall, overgrown boundary hedges, then shape the sides. Some hedges need the height brought down over more than one visit so the plant can recover. Tell us the height you want when you book the free quote.",
  },
  {
    q: "Do you trim shelterbelts in Gisborne?",
    a: "Yes. Macrocarpa shelterbelts and coastal windbreaks are regular work on lifestyle blocks and farms around Gisborne. We also travel to Wairoa and the Tairāwhiti East Coast. Big hedges are welcome.",
  },
  {
    q: "Can you do tall hedges and tight access?",
    a: "Yes. We trim tall hedges and shelterbelts, including tight spots beside houses, fences and side paths.",
  },
  {
    q: "Do you take the green waste away?",
    a: "Yes. Clippings and green waste are taken away and the section is left tidy. Say if you want the chip left on site.",
  },
  {
    q: "How does a hedge trim run?",
    a: "We look at the hedge on site, agree the height and shape, then trim, clear the clippings and leave the section tidy. You get a free quote before any cutting starts.",
  },
  {
    q: "Do you offer regular hedge maintenance?",
    a: "Yes. We can set up a scheduled program so the hedges stay at the height and shape you want.",
  },
];

export const HEDGE_PAGE: MarketingPage = {
  path: "/hedge-trimming",
  title: "Hedge Trimming Gisborne | Hedge Cutting & Shelterbelts",
  description:
    "Hedge trimming Gisborne: hedge cutting, overgrown hedge reduction and shelterbelt trimming. Green waste removed. Free quote. Call 027 216 6882.",
  h1: "Hedge Trimming & Hedge Cutting in Gisborne",
  lede:
    "Hedge trimming and hedge cutting in Gisborne by qualified, fully insured arborists. Overgrown boundary hedges, tall shelterbelts and coastal windbreaks, with the green waste removed. Free quotes.",
  ogImage: "/hedge-trimming.jpg",
  faqs: HEDGE_FAQS,
  faqHeading: "Gisborne hedge trimming questions",
  serviceHeading: "Related tree care",
  services: [
    { href: "/tree-pruning", label: "tree pruning Gisborne" },
    { href: "/tree-removal", label: "tree removal Gisborne" },
    { href: "/stump-grinding", label: "stump grinding Gisborne" },
    { href: "/contact", label: "contact Treemarkables" },
  ],
  sections: [
    {
      heading: "Gisborne and coastal hedges we trim",
      paragraphs: [
        "Gisborne gardens and lifestyle blocks grow the same hedges: griselinia and pittosporum on town boundaries, bamboo screens, and macrocarpa shelterbelts on the rural edge. Coastal properties at Wainui, Makorori and Kaiti also plant windbreaks that take salt and the nor'easter.",
        "We trim and shape those hedges so they stay dense, even, and at a height that still gives privacy or shelter. Fast growers such as pittosporum and griselinia often need two cuts a year. A formal residential hedge and a farm shelterbelt are different jobs, and the quote reflects that.",
      ],
    },
    {
      heading: "Overgrown hedges, tall shelterbelts and tight access",
      paragraphs: [
        "An overgrown hedge that has gone well above the fence line is a reduction job, not a light tidy. We agree the finished height, cut the top and the sides, and keep the plant as dense as the species allows. Some hedges need the height brought down in more than one visit so they can recover.",
        "Tall hedges and shelterbelts are normal work. Tight access beside a house, a narrow side path, or a hedge hard against a fence is planned on the visit. We bring the gear the site needs.",
        "Green waste is part of the job. Clippings are cleared and taken away, and the section is left tidy. If you want the chip left for the garden, say so when we quote.",
      ],
    },
    {
      heading: "What affects the cost of hedge trimming in Gisborne",
      paragraphs: [
        "There is no price list on this page. Two hedges of the same length can be a different day's work, and a made-up number would be wrong for your section. The quote is free, and it is itemised before any cutting starts.",
        "Height and length come first. A low front-boundary hedge is quicker than a tall shelterbelt. How overgrown it is matters too: a hedge that has missed a season or two takes longer than one kept on a regular trim.",
        "Access changes the time. An open lawn is simpler than a hedge down a narrow side path, on a bank, or hard against a fence.",
        "Green-waste volume is the other line. A light tidy makes a small pile. A height reduction on a long, thick hedge makes a lot of clippings, and taking that away is part of the quote.",
        "We come and look, then you get a clear quote with no obligation. Call 027 216 6882, or use the form on this page.",
      ],
    },
  ],
};

export const STUMP_FAQS: FaqItem[] = [
  {
    q: "Who grinds the stumps?",
    a: "Treemarkables, a residential arborist crew based at 26 Cochrane Street, Gisborne. Qualified arborists and trained operators run the grinders. We are fully insured, with $5 million public liability cover.",
  },
  {
    q: "Where do you grind stumps?",
    a: "Across Gisborne, including Gisborne Central, Kaiti, Whataupoko, Te Hapara, Mangapapa, Elgin, Makaraka, Wainui, Patutahi, Ormond and Makorori, and on rural blocks across Tairāwhiti. We also travel to Wairoa and the East Coast. Call 027 216 6882 if you are not sure we cover your place.",
  },
  {
    q: "What affects the cost of stump grinding?",
    a: "Diameter, how deep you want the stump ground, access, and how many stumps. A stump beside a house or through a side gate takes longer than one in an open paddock. The quote is free. Send photos, or we will come and look.",
  },
  {
    q: "How does stump grinding work?",
    a: "A grinding wheel chews the stump 150 to 300 mm below ground and turns the stump and the surface roots into chips. No chemicals, and no large hole. You can have the chips raked back as backfill, or taken away so you can pave, plant or build.",
  },
  {
    q: "What is the difference between stump grinding and stump removal?",
    a: "Stump grinding chews the stump and the surface roots into chips below ground, so the lawn, driveway and gardens around it stay in place. Full stump removal digs the stump and the main root ball out, which leaves a large hole and disturbs the surrounding ground. For most Gisborne lawns, gardens and lifestyle blocks, grinding is the cleaner way to reclaim the space. If you need the whole root ball gone for a foundation or similar, tell us when you book the free quote.",
  },
  {
    q: "How deep do you grind a stump?",
    a: "Usually 150 to 300 mm below the surface. A lawn or a path needs enough depth to mow, returf or relay. Replanting, or preparing for a driveway or paving, often needs the deeper end of that range, and the chips taken away so the hole can be filled with soil or basecourse. Tell us what you want to do with the spot when we quote.",
  },
  {
    q: "What about underground utilities and pipes?",
    a: "Tell us about known water, sewer, power, irrigation or other services near the stump. We check underground services before the grinder starts, including a beforeUdig check where it applies, and we plan the grind around pipes and cables. If a service is unmarked or too close, we stop and talk it through before cutting.",
  },
  {
    q: "Do you clean up, and can the mulch be reused?",
    a: "Yes. The stump and surface roots become wood chips. Those chips can stay in the hole as backfill, be spread as mulch on garden beds, or be taken away so you can pave, plant or build. The site is raked before we leave. Say which finish you want when you book the free quote.",
  },
  {
    q: "Can you reach stumps in tight spots?",
    a: "Yes. The narrow-access stump grinder fits through a standard side gate and along tight paths beside Gisborne houses.",
  },
  {
    q: "Can you handle big rural stumps?",
    a: "Yes. We run the biggest stump grinder in Gisborne for shelter belts, old gums and paddock clearing on rural blocks across Tairāwhiti.",
  },
];

export const STUMP_PAGE: MarketingPage = {
  path: "/stump-grinding",
  title: "Stump Grinding Gisborne | Stump Removal & Free Quotes",
  description:
    "Stump grinding, stump removal and stump grinder work in Gisborne and Tairāwhiti. Tight-access homes and big rural stumps. Free quotes. Call 027 216 6882.",
  h1: "Stump Grinding & Stump Removal Gisborne",
  lede:
    "Free quotes for stump grinding across Gisborne and Tairāwhiti. A narrow-access stump grinder for tight residential sections, and the biggest grinder in Gisborne for large rural stumps.",
  ogImage: "/stump-grinding.jpg",
  faqHeading: "Gisborne stump grinding questions",
  faqs: STUMP_FAQS,
  serviceHeading: "Related tree care",
  services: [
    { href: "/tree-removal", label: "tree removal Gisborne" },
    { href: "/tree-pruning", label: "tree pruning Gisborne" },
    { href: "/hedge-trimming", label: "hedge trimming Gisborne" },
    { href: "/mulch", label: "arborist mulch delivery" },
    { href: "/contact", label: "contact Treemarkables" },
  ],
  sections: [
    {
      heading: "Two grinders for Gisborne stumps",
      paragraphs: [
        "Need a stump grinder in Gisborne? Treemarkables grinds stumps with two machines. A compact narrow-access stump grinder fits through a standard side gate and tight paths. The other is the biggest stump grinder in Gisborne, for shelter belts, old gum stumps and paddock clearing.",
        "One fruit-tree stump beside the house, or a line of pine stumps on a lifestyle block: we grind it below the surface, tidy the chips, and leave the section ready to mow, plant or build on. The quote is free. The crew is fully insured and locally owned. The yard is 26 Cochrane Street, Gisborne.",
      ],
    },
    {
      heading: "Stump grinding vs stump removal",
      paragraphs: [
        "Stump grinding and full stump removal both clear a leftover stump. They do not leave the section in the same state. Grinding uses a cutting wheel to chew the stump and the surface roots into chips, typically 150 to 300 mm below ground. There is no large excavation, and the lawn, driveway and gardens around the stump stay in place.",
        "Full stump removal means digging the stump and the main root ball out of the ground. That leaves a wide hole, disturbs surrounding soil, and is harder on a finished lawn, a driveway edge or a planted garden. For most Gisborne homes and rural blocks, grinding is the cleaner job.",
        "Grinding suits a stump you want gone so you can mow, returf, replant or prepare a path. Digging the whole root ball out is a different job, usually only when a foundation or similar work needs every large root gone. Tell us what you want to do with the space when you book the free quote, and we will say which approach fits.",
      ],
    },
    {
      heading: "Why grind it out",
      paragraphs: [
        "A stump left in the lawn is a trip hazard for children and guests, and it can wreck a mower. A damp Gisborne stump attracts borer and rot. Willow, poplar, gum and wattle send up new shoots for years if the stump stays.",
        "The chips can stay in the hole as backfill, be reused as mulch on the garden, or we can take them away.",
      ],
    },
    {
      heading: "Gisborne suburbs and rural Tairāwhiti",
      paragraphs: [
        "We grind stumps across Gisborne suburbs and the rural edge: Whataupoko, Kaiti, Mangapapa, Wainui, Makorori, Patutahi, and lifestyle and farm blocks across Tairāwhiti. Tight town sections and open paddocks are both normal work.",
        "The narrow-access grinder covers residential side gates in Kaiti, Whataupoko and Mangapapa. The larger machine covers big rural stumps around Patutahi, Ormond and the wider Tairāwhiti countryside. Coastal properties at Wainui and Makorori are on the same round.",
      ],
    },
  ],
};

export const MULCH_PAGE: MarketingPage = {
  path: "/mulch",
  title: "Arborist Mulch Delivery Gisborne | Treemarkables",
  description:
    "Aged arborist mulch delivered across Gisborne. $35 per cubic metre plus GST and $80 delivery, minimum 4 cubic metres. Call 027 216 6882.",
  h1: "Arborist mulch delivery in Gisborne",
  lede:
    "Aged arborist mulch from our chippers, delivered across Gisborne. $35 per cubic metre plus GST, plus $80 delivery. The minimum order is 4 cubic metres.",
  ogImage: "/team-photo.jpg",
  faqHeading: "Mulch delivery questions",
  sections: [
    {
      heading: "What you are ordering",
      paragraphs: [
        "This is arborist mulch from tree work in Gisborne, not bagged garden-centre bark. A few centimetres on a garden bed holds moisture and keeps weeds down.",
        "The yard is 26 Cochrane Street, Gisborne. We deliver across Gisborne. Call 027 216 6882 or use the order form on this page. Yard hours are 6:00am to 6:00pm, seven days.",
      ],
    },
  ],
  faqs: [
    {
      q: "Who delivers the mulch?",
      a: "Treemarkables, the arborist crew at 26 Cochrane Street, Gisborne. Call 027 216 6882.",
    },
    {
      q: "Where do you deliver mulch?",
      a: "Across Gisborne. Tell us the address when you order and we will confirm the truck can get in.",
    },
    {
      q: "What does mulch delivery cost?",
      a: "$35 per cubic metre plus GST, and $80 delivery. The minimum order is 4 cubic metres. The order form shows the total, including GST, before you send it.",
    },
    {
      q: "How does a mulch order run?",
      a: "You tell us how many cubic metres and where to drop them. We call within one working day to confirm the delivery time.",
    },
  ],
};

export const SUMMER_PAGE: MarketingPage = {
  path: "/summer-offer",
  title: "Win up to $1000 Back | Gisborne Tree Care",
  description:
    "Book tree care before 30 November for a 1-in-90 chance to win up to $1000 back. Call 027 216 6882 for a free quote.",
  h1: "Win up to $1000 back on your tree care",
  lede:
    "Book any tree care service before 30 November and stand a 1-in-90 chance to win up to $1000 off your job. Our way of saying thanks to our Gisborne community.",
  ogImage: "/team-photo.jpg",
};

export const EMERGENCY_FAQS: FaqItem[] = [
  {
    q: "Do you come out at night?",
    a: "Yes. Emergency tree removal is 24/7 across Tairāwhiti. Call 027 216 6882.",
  },
  {
    q: "A branch is hanging over the roof. Should I call?",
    a: "If it could fall on people or the house, call. We would rather assess a failed limb than leave it up.",
  },
  {
    q: "Is cleanup included after a fallen tree?",
    a: "Yes. Branches and debris are cleared, and the site is raked and blown down before we leave.",
  },
  {
    q: "When do you prune after a storm, and when do you remove the tree?",
    a: "If the tree is still sound and a hanging or broken limb is the problem, emergency pruning can make it safe. If it has split, lifted at the roots, or is too damaged to keep, we remove it and tell you why.",
  },
  {
    q: "Can I use your quote and invoice for a house insurance claim?",
    a: "Yes. After storm damage, insurers usually want a clear record of the work. You get a free, itemised quote before we start, and an itemised invoice when the job is done. Keep photos of the damage if it is safe to take them. Lodging the claim stays between you and your insurer.",
  },
  {
    q: "A tree is on Firstlight Network power lines. What should I do?",
    a: "Stay well clear. Never touch a power line, or a tree or branch that is touching one. Firstlight Network asks people to stay at least 10 metres away from downed lines and to call 111 if there is immediate danger, then report the fault on 0800 206 207. Call us on 027 216 6882 as well. We wait until the lines are made safe before we cut.",
  },
  {
    q: "How quickly can you respond in Gisborne, Wairoa or on the East Coast?",
    a: "Call 027 216 6882 any time. Emergency tree removal is 24/7. The crew is based at 26 Cochrane Street, Gisborne, and we cover Gisborne suburbs, Wairoa and the Tairāwhiti East Coast. Tell us the address and what the tree is doing, and we will say when we can get there. A street job in Gisborne and a job up the coast are different trips, so we do not publish one arrival time for every call.",
  },
  {
    q: "Do I need council consent after a storm?",
    a: "Check with Gisborne District Council for protected or notable trees. Tell us if you already know the tree is listed.",
  },
  {
    q: "Who does the emergency work?",
    a: "Treemarkables, a residential arborist crew based at 26 Cochrane Street, Gisborne. NZQ qualified arborists do the work, with a 16-metre bucket truck and climbing crews. We are fully insured, with $5 million public liability cover.",
  },
  {
    q: "Where do you cover emergency callouts?",
    a: "Across Gisborne, including Gisborne Central, Kaiti, Whataupoko, Mangapapa, Te Hapara, Elgin, Wainui Beach, Makaraka, Ormond and Makorori. We also travel to Wairoa and the Tairāwhiti East Coast. Call 027 216 6882.",
  },
];

export const EMERGENCY_PAGE: MarketingPage = {
  path: "/emergency-tree-removal",
  title: "Emergency Tree Removal Gisborne | 24/7 Storm Damage",
  description:
    "Emergency Tree Removal Gisborne. 24/7 Storm Damage callouts. Treemarkables answers day or night for fallen trees. Call 027 216 6882.",
  h1: "Emergency Tree Removal Gisborne",
  lede:
    "24/7 storm damage callouts in Gisborne. A tree on the house, a limb hanging over the drive, or the section blocked after wind. Treemarkables' qualified arborists answer day or night. Call " +
    PHONE +
    ".",
  ogImage: "/emergency-tree-removal.jpg",
  serviceHeading: "Tree care once the site is safe",
  services: [
    { href: "/tree-removal", label: "tree removal Gisborne" },
    { href: "/tree-pruning", label: "tree pruning Gisborne" },
    { href: "/stump-grinding", label: "stump grinding Gisborne" },
  ],
  faqHeading: "Emergency tree removal questions",
  sections: [
    {
      heading: "What to do before we arrive",
      paragraphs: [
        "Keep people and pets clear of the tree, any hanging limb, and anything that looks like a power line.",
        "Do not climb the tree, and do not chainsaw a stem that is under tension or lying on a roof. A failed tree can move when it is cut.",
        "If a line is down, or the tree is sitting in the lines, stay back. Never touch a tree that is on the lines. Call Firstlight Network, the local electricity company, as well as us on " +
          PHONE +
          ".",
      ],
    },
    {
      heading: "What an emergency visit covers",
      paragraphs: [
        "We take the weight off a roof, open a drive, or dismantle a tree that has come down or is about to. If a standing tree can be made safe by pruning, we say so. Removal is for trees that have failed or cannot be left.",
        "You still get a clear, itemised quote before we start. Branches and debris are cleared, and the site is raked and blown down, the same finish as a booked removal. The crew is fully insured, with $5 million public liability cover.",
        "The yard is 26 Cochrane Street, Gisborne. Yard hours are 6:00am to 6:00pm, seven days. Emergency tree removal is 24/7. We cover Gisborne and the wider Tairāwhiti, including storm jobs in Wairoa and along the East Coast.",
      ],
    },
    {
      heading: "A booked removal is a different call",
      paragraphs: [
        "A tree you have been meaning to deal with is a booked visit. We look at access, the house and the lines, then quote. That work sits with tree removal Gisborne, or with tree pruning if the tree can stay.",
        "Use the 24/7 number when something has already failed, or when it is threatening the house, a car, or the way in. We answer day or night. After the tree is safe, stump grinding can take the stump out if you want the section clear.",
      ],
    },
  ],
  faqs: EMERGENCY_FAQS,
};

export const WAIROA_PAGE: MarketingPage = {
  path: "/wairoa",
  title: "Arborist Wairoa | Tree Removal & Pruning",
  description:
    "Arborist in Wairoa for tree removal, pruning, stump grinding and hedge trimming. Call 027 216 6882 for a free quote.",
  h1: "Arborist Wairoa",
  lede:
    "Treemarkables is based at 26 Cochrane Street, Gisborne, and travels to Wairoa for homes and farms. Tree removal, pruning, stump grinding and hedge trimming, with a free on-site quote before any work starts.",
  ogImage: "/hazardous-tree-removal.jpg",
  serviceHeading: "Arborist services in Wairoa",
  services: SERVICE_LINKS,
  faqHeading: "Wairoa arborist questions",
  sections: [
    {
      heading: "What to send before we drive up",
      paragraphs: [
        "Send the street address, a photo of the whole tree, and a second photo of whatever it is close to: house, shed, tank, fence or lines.",
        "Say whether you want the stump ground out, and whether the chip can stay on site. That lets us plan the gear for the trip.",
        "The price is set on site, once we can see the access and how the tree leans. Call " +
          PHONE +
          " or use the quote form and include those photos.",
      ],
    },
    {
      heading: "Town sections and farm trees",
      paragraphs: [
        "A tree over a house in Wairoa is usually a climbing and rigging job, so the wood comes down in pieces.",
        "Shelter belts, old gums and paddock trees are often a chipper job, plus the stump grinder if you want the stump gone. Say which it is so the right machine comes up from Gisborne.",
        "When we leave, the site is raked and blown down. Chips from stump grinding can stay as mulch or be taken away.",
      ],
    },
    {
      heading: "Storm damage and protected trees",
      paragraphs: [
        "Fallen trees and hanging limbs are the same 24/7 call as in Gisborne: " + PHONE + ".",
        "If the tree might be protected, check with Wairoa District Council before it is cut. We can help you work out what to ask, and we wait until that is clear.",
      ],
    },
  ],
  faqs: [
    {
      q: "Do you come to Wairoa?",
      a: "Yes. The crew travels from Gisborne for tree removal, pruning, stump grinding and hedge trimming on homes and farms. Call 027 216 6882.",
    },
    {
      q: "Can you price a Wairoa job from photos?",
      a: "Photos and the address let us plan the visit. The quote is confirmed on site, the same as a Gisborne job.",
    },
    {
      q: "Do you grind stumps in Wairoa?",
      a: "Yes, with a removal or on its own. Chips can stay as mulch or be taken away.",
    },
    {
      q: "Who do I ask about a protected tree in Wairoa?",
      a: "Check with Wairoa District Council for protected or notable trees before work is booked.",
    },
  ],
};

export const EAST_COAST_PAGE: MarketingPage = {
  path: "/east-coast",
  title: "East Coast Arborist | Tairāwhiti",
  description:
    "Arborist for the Tairāwhiti East Coast: tree removal, pruning, stump grinding and hedge trimming. Call 027 216 6882 for a free quote.",
  h1: "East Coast Arborist",
  lede:
    "Treemarkables works the Tairāwhiti East Coast from Gisborne. Tree removal, pruning, stump grinding and hedge trimming for homes and farms along the coast.",
  ogImage: "/tree-pruning.jpg",
  serviceHeading: "Tree care along the East Coast",
  services: SERVICE_LINKS,
  faqHeading: "East Coast arborist questions",
  sections: [
    {
      heading: "The Tairāwhiti East Coast",
      paragraphs: [
        "Homes and farms along the Tairāwhiti East Coast are part of the round we do from 26 Cochrane Street, Gisborne.",
        "If you are further up the coast, call " +
          PHONE +
          " and we will tell you whether we can take the job before you wait on a visit.",
        "The crew comes from Gisborne with the gear that the site needs. Tell us where the property is when you ask for a quote.",
      ],
    },
    {
      heading: "Wind, salt and a heavy canopy",
      paragraphs: [
        "Coastal wind is hard on a thick canopy. The same nor'easter that hits Gisborne loads limbs over baches, roofs and driveways up the coast.",
        "Where the tree is sound, pruning is the job: deadwood out, and the crown reduced so there is less sail. We prune to keep the tree. Removal is for trees that are unsafe to leave.",
        "Hedges and shelter belts on exposed sections grow fast and lean. A trim keeps the height and the windbreak.",
      ],
    },
    {
      heading: "Access on a coast property",
      paragraphs: [
        "Many places up the coast are down a long drive, a narrow track, or a gate a large truck will not fit. Tell us about the drive, where a vehicle can turn, and whether there is a bridge or a ford.",
        "Tight access is a normal job. We have a narrow-access stump grinder for gates and side paths, and larger gear when the site is open.",
        "For protected or notable trees along the East Coast, check with Gisborne District Council before any cutting.",
      ],
    },
  ],
  faqs: [
    {
      q: "Do you work the Tairāwhiti East Coast?",
      a: "Yes. Tree removal, pruning, stump grinding and hedge trimming for homes and farms along the coast, travelling from Gisborne. Call 027 216 6882 if you are further north and we will say whether we can come.",
    },
    {
      q: "Can you prune a wind-loaded tree instead of removing it?",
      a: "Yes, when the tree is sound. We take out deadwood and reduce the crown. If it is unsafe to keep, we say so and quote the removal.",
    },
    {
      q: "Will the truck fit down a coast drive?",
      a: "Tell us about gates, the drive and turning space. Tight spots use the narrow-access grinder and climbing gear. Open farm work can take the larger machines.",
    },
    {
      q: "Who do I ask about a protected tree on the East Coast?",
      a: "Check with Gisborne District Council for protected or notable trees on the Tairāwhiti East Coast.",
    },
    {
      q: "Who do I call after a coastal storm?",
      a: "Call 027 216 6882 any time. Emergency tree removal is 24/7.",
    },
  ],
};

export const CONTACT_FAQS: FaqItem[] = [
  {
    q: "How do I get a quote?",
    a: "Call 027 216 6882 or send the form. Quotes are free. We visit, look at the tree, and usually come back within 24 hours with a clear price. There is no obligation.",
  },
  {
    q: "Where are you, and what are the hours?",
    a: "The yard is 26 Cochrane Street, Gisborne. Yard hours are 6:00am to 6:00pm, seven days. Emergency tree removal is 24/7.",
  },
  {
    q: "Which areas do you cover?",
    a: GISBORNE_SERVICE_AREA,
  },
  {
    q: "What tree services can I book?",
    a: "Tree removal, tree cutting and tree lopping, pruning, stump grinding, hedge trimming, emergency callouts and arborist mulch delivery across Gisborne.",
  },
];

export const SELLING_FAQS: FaqItem[] = [
  {
    q: "Will tree work increase my Gisborne sale price?",
    a: "No one can promise a sale price for a Gisborne home. Research from the United States and Australia has linked trees, landscaping and tree care with higher sale prices or higher perceived value, and a Sydney study found a street tree too close to a property was linked with a lower price. Those figures are not a Gisborne valuation. Tidying trees and hedges can help the section look cared for, and healthy trees in the right place are often worth keeping.",
  },
  {
    q: "When should I book an arborist before listing photos?",
    a: "As a practical tip, book about 2 to 4 weeks before the photographer comes, so the cuts have settled and the green waste is gone. If you are planting for a spring campaign, realestate.co.nz has advised starting the garden six to eight months ahead. Tree work itself is usually a shorter lead time.",
  },
  {
    q: "Do I need Gisborne District Council consent to prune or remove a tree?",
    a: "Gisborne District Council says there are no rules relating to trees in the General Residential Zone. Rural zones have specific tree and vegetation rules in the Tairāwhiti Resource Management Plan. Check with Council if the property is rural, or if you think a tree is protected. Settled.govt.nz notes that protected trees should be listed on the LIM.",
  },
  {
    q: "What do buyers and building inspectors look for in trees?",
    a: "Settled.govt.nz tells buyers to look for protected trees, roots near the house, overhanging branches that can fall or block gutters, trees that may hide a view or sun, and trees near power lines. Clearing limbs off the roof and gutters, and dealing with dead or hazardous wood, can mean fewer of those points are sitting there on inspection day.",
  },
  {
    q: "Should I remove trees, or prune them, before I sell?",
    a: "Keep a sound tree if it still suits the section. Pruning, crown lifting and deadwooding can open light and tidy the canopy. Removal is for a tree that is unsafe, unwanted, or in the way. Overseas research often finds that trees add value when they are healthy and in the right place, so a pre-sale tidy is not a reason to strip the section bare.",
  },
  {
    q: "Do you take the green waste away?",
    a: "Yes. Branches, hedge clippings and other green waste can be taken away, and the section is left tidy. Say if you want chip left as mulch on the garden.",
  },
  {
    q: "Where do you do pre-sale tree work?",
    a: GISBORNE_SERVICE_AREA + " Call 027 216 6882.",
  },
  {
    q: "How do I get a quote before I list?",
    a: "Call 027 216 6882 or use the form on this page. Quotes are free. We visit, look at the trees, hedges and access, and come back with a clear price before any work starts.",
  },
];

export const SELLING_PAGE: MarketingPage = {
  path: "/selling-your-home-tree-work",
  title: "Tree Work Before Selling | Gisborne Homes",
  description:
    "Tree work before selling in Gisborne: prune, crown lift and tidy hedges before listing photos. Free quote. Call 027 216 6882.",
  h1: "Tree work before you sell your Gisborne home",
  lede:
    "Getting a Gisborne home ready to sell? Research from the United States and Australia links well-kept trees and landscaping with higher sale prices, and trees too close to a house with a lower one. Tidying the trees, lifting limbs off the roof and shaping the hedges can help the section look cared for. None of those figures is a promise about your price. We prune, remove, grind stumps and clear the green waste. Free quotes.",
  ogImage: "/tree-pruning.jpg",
  faqHeading: "Selling and tree work questions",
  faqs: SELLING_FAQS,
  serviceHeading: "Pre-sale tree work we can quote",
  services: [
    { href: "/tree-pruning", label: "tree pruning Gisborne" },
    { href: "/tree-removal", label: "tree removal Gisborne" },
    { href: "/stump-grinding", label: "stump grinding Gisborne" },
    { href: "/hedge-trimming", label: "hedge trimming Gisborne" },
    { href: "/mulch", label: "arborist mulch delivery" },
    { href: "/contact", label: "contact Treemarkables" },
  ],
  sections: [
    {
      heading: "What spending on trees and landscaping has been linked with",
      paragraphs: [
        "There is no published Gisborne study that says a tidy-up adds a set percentage to a sale price. The figures below are from the United States and Australia. They show that buyers and agents have put a value on trees, landscaping and tree care. They are not a promise about a Gisborne sale.",
        "United States. The National Association of Realtors and the National Association of Landscape Professionals, in the 2023 Remodeling Impact Report: Outdoor Features, asked Realtors how much of each project's cost a seller could recover. Standard lawn care service recovered 217 percent of its cost, landscape maintenance 104 percent, and an overall landscape upgrade 100 percent. Tree care recovered 87 percent. The tree-care project in that report included fertiliser, spraying, trimming and pruning, and removal of one 30-foot tree. 74 percent of Realtors recommended landscape maintenance before selling, and 44 percent recommended tree care. These are Realtor estimates of cost recovery, not a measured Gisborne sale price.",
        "United States. Virginia Cooperative Extension, summarising Behe and colleagues (2005), says moving from a lawn-only yard to a well-landscaped one raised perceived home value by 5.5 percent in Louisiana to 11.4 percent in South Carolina. A Michigan study using the same method found a 12.7 percent increase from the least valued landscape to the most valued one. Those survey figures are perceived value. The same Virginia Tech page cites Greenville, South Carolina, sales from 1996-97: prices were 4 percent to 5 percent higher when landscaping went from average to good, and 6 percent to 7 percent higher from good to excellent.",
        "United States. Anderson and Cordell of the USDA Forest Service studied 844 single-family sales in Athens, Georgia, from 1978 to 1980. Landscaping with trees was associated with a 3.5%-4.5% increase in sales prices. The average house had five front-yard trees, and the increase was largely due to trees in the intermediate and large size classes.",
        "Australia. University of Technology Sydney research published in Cities, reported by UTS in February 2026, looked at more than 1,500 house sales in the City of Sydney from 2021 to 2024. One additional street tree 10-20 metres from a home increased value by about 1.16%, worth an average of $30,310. One additional street tree within 10 metres of the centre of the property reduced value by 2.96%, a $70,290 cost on an average sale of $2,613,000. Trees further than 20 metres away showed no price difference. For a seller, that is the practical point: a tree in the right place can add value, and a tree too close to the house can cost value. Pruning, or removing a tree that cannot stay, is how that risk is dealt with before the photos.",
        "Australia. Plant, Rambaldi and Sipe, in Ecological Economics in 2017, modelled 2,299 house sales in Brisbane. Home-buyers were willing to pay 3.73% more for houses in streets with target levels of footpath tree cover, defined as 50% tree canopy coverage of the footpath zone, nearby within 100 metres.",
        "Australia. The Plant Value Report from Greener Spaces Better Places and Domain, October 2025, found houses marketed with greenery achieved 17.4% higher prices, $140,000 on the median, and attracted 7% more buyer views. That is a correlation between listings that showed greenery and the prices those homes achieved. It is not a guaranteed return from planting or tree work.",
      ],
    },
    {
      heading: "Gisborne market, and a New Zealand streetscape study",
      paragraphs: [
        "REINZ year-to-date figures for 1 January to 30 November 2026 put the Gisborne Region median sale price at $620,750, down 3.8 percent on the same months of 2025. Median days to sell were 51, one day longer than the year before, from 400 sales. In October 2026 the Gisborne median was $597,000 from 41 sales, and median days to sell were 57, against a 10-year October average of 41 days. Buyers have had time to compare homes. The first photos and the view from the street matter in that kind of market.",
        "A 2009 study of a lower to middle income suburb in Christchurch used REINZ sales from 1992 to 2008. Streets with established trees had a higher median price than adjoining streets with no significant tree plantings. Average annual capital return was 9.11 percent on the tree-lined streets and 7.75 percent on the streets with a poorer streetscape. Average days to sell were 58.4 on the tree-lined streets and 53.4 on the poorer streets, so the study did not find that a better streetscape always sold faster. In the 2001 to 2006 boom, the tree-lined streets did sell faster. This is streetscape, not a private-garden tidy, and it is Christchurch, not Gisborne.",
      ],
    },
    {
      heading: "Street appeal, listing photos and the first open home",
      paragraphs: [
        "Vanessa Williams, general manager of customer at realestate.co.nz, said in 2026 that the first person a seller should talk to is a gardener, because the first area a buyer sees is the garden. She called kerb appeal number one. The same interview said listings with video had almost a 200 percent increase in engagements, meaning enquiries, emails, calls or saves. Photos still come first: buyers need to like that first image before they click.",
        "LJ Hooker New Zealand tells sellers that most people's first impression is the online photographs, and that the camera magnifies anything that does not look finished. Their outdoor checklist includes a trimmed lawn and pruned bushes and trees before the photographer arrives.",
        "Harcourts advice published in January 2026 says a tidy garden signals that the property has been cared for, and that hedges and trees should be trimmed before a campaign. OneRoof quoted Harcourts sales consultant Maree Gray in 2018: lawns mown and hedges trimmed tell buyers the house has been looked after, and overgrown trees should be cut back if they hang over the spouting or block light. OneRoof also quoted Devonport agent Cheryl Crane in 2021, after a cottage sale, saying trimming hedges and trees added to that home's appeal. Those are agent observations, not a measured price premium.",
        "NZ Herald reporting makes the same first-impression point. In 2016, agent Mike Pero said buyers may not get out of the car if the street view is poor, and the basics included trimming trees. In October 2026, Ray White agent Robyn Ellson said an overgrown garden can set a negative feeling before a buyer reaches the front door.",
      ],
    },
    {
      heading: "Light, views, and fewer inspection surprises",
      paragraphs: [
        "Settled.govt.nz, the government buying-and-selling guide, tells buyers to look at the trees before they make an offer. The points it lists are protected trees on the LIM, roots near the house that can affect foundations, pipes, retaining walls, paths and driveways, overhanging branches that may fall or drop leaves into gutters, deciduous trees that can block a view or sun once they leaf up, and trees that could interfere with power lines.",
        "A second Settled.govt.nz note says large roots can work into retaining walls, foundations or drains, and that branches can reduce sunlight and leaves can block gutters. Clearing limbs off the roof, lifting a crown, and dealing with dead wood will not rewrite a building report. It can mean fewer of those tree issues are still sitting there when the inspector walks around.",
        "Gisborne District Council says a LIM summarises Council records, including zoning, consents and heritage information, and it recommends buyers request one before an offer. Council also says there are no rules relating to trees in the General Residential Zone, while rural zones have specific tree and vegetation rules. Check before you book work on a rural or lifestyle block.",
      ],
    },
    {
      heading: "Safety, insurance and trees that worry a buyer",
      paragraphs: [
        "The Insurance Council of New Zealand says house policies generally do not cover the trees themselves. Damage that falling trees or branches cause to insured structures such as houses, garages and fences generally is covered, and so is removing the parts of the tree that caused that damage. A homeowner is generally not liable for storm damage to someone else's property, unless negligence can be shown, such as leaving a rotten tree after requests to remove it.",
        "ICNZ also advises owners to assess trees before and after severe weather, and to prune or remove ones that look weakened, after checking Council rules. That is maintenance advice, not a promise about a buyer's insurance. A dead limb over the drive, or a tree leaning toward the house, is still something a careful buyer will notice at an open home.",
      ],
    },
    {
      heading: "Overseas research, labelled as overseas",
      paragraphs: [
        "Kathleen Wolf's University of Washington review, supported by the USDA Forest Service, says that across studies properties with trees are generally preferred, with a price increase of about 7 percent. The same review lists about 2 percent for mature yard trees over 9 inches in diameter, about 3 percent for larger street trees, 3 to 5 percent for trees in front-yard landscaping, 6 to 9 percent for good neighbourhood tree cover, and 10 to 15 percent for mature trees in high-income neighbourhoods. Those figures are from overseas studies. They are not a Gisborne valuation.",
        "A USDA Forest Service study of Portland, Oregon, found street trees added $8,870 to the sale price on average, about 3.0 percent of the median sales price, and reduced time on market by 1.7 days. The dollar figure is in US dollars, from Portland sales, not New Zealand.",
        "A Perth study found street-verge tree cover was linked to higher prices, while tree cover on the private section itself was not statistically significant. A 10 percent increase in street-verge cover above the median was associated with about AU$3,250 on a median house price of AU$765,000. That is Australian evidence about street trees. It is a reason to keep healthy trees in good order, not a reason to clear a Gisborne section.",
      ],
    },
    {
      heading: "A simple pre-sale tree checklist",
      paragraphs: [
        "Walk the street view first. Note hedges that have lost their line, trees hanging over the path or the roof, and dead wood a buyer will see from the gate.",
        "Look up at gutters, the roof and any power lines. Settled.govt.nz flags overhanging branches, blocked gutters and trees near lines as buyer checks.",
        "Stand in the main rooms and look out. If a canopy is cutting light or a view, crown lifting or thinning may be enough. Removal is the call only if the tree cannot stay.",
        "Check stumps, lifted paths and trip points. A leftover stump is a tidy-up job, and grinding can clear it before photos.",
        "Ask about Council rules if the property is rural, or if a tree may be protected. Town residential sections in Gisborne are a different rule set from rural zones.",
        "Book the work, clear the green waste, then take the listing photos. As a practical tip, allow about 2 to 4 weeks before the photographer, so the section is settled and tidy. That timing is advice, not a measured statistic.",
      ],
    },
    {
      heading: "What Treemarkables does before you list",
      paragraphs: [
        "A pre-sale visit is usually a mix of jobs, not one cut. We prune and crown-lift trees that can stay, take out a tree that is unsafe or unwanted, grind leftover stumps, trim boundary hedges, and clear the green waste. Chip can stay as mulch if you want the beds finished for photos.",
        "We work across Gisborne, including Gisborne Central, Kaiti, Whataupoko, Mangapapa, Te Hapara, Elgin, Makaraka, Wainui and Ormond, and we travel to Wairoa and the Tairāwhiti East Coast. The yard is 26 Cochrane Street, Gisborne. Call 027 216 6882 or ask for a free quote.",
      ],
    },
  ],
  citedStats: [
    { figure: "217%", country: "United States", label: "Cost recovery Realtors estimated for standard lawn care service. NAR and NALP, 2023.", sourceHref: "https://www.nar.realtor/sites/default/files/documents/2023-03-remodeling-impact-outdoor-features-03-17-2023.pdf", sourceLabel: "NAR/NALP 2023 outdoor features report" },
    { figure: "104%", country: "United States", label: "Cost recovery Realtors estimated for landscape maintenance. 74% recommended it before selling. NAR and NALP, 2023.", sourceHref: "https://www.nar.realtor/sites/default/files/documents/2023-03-remodeling-impact-outdoor-features-03-17-2023.pdf", sourceLabel: "NAR/NALP 2023 outdoor features report" },
    { figure: "100%", country: "United States", label: "Cost recovery Realtors estimated for an overall landscape upgrade. NAR and NALP, 2023.", sourceHref: "https://www.nar.realtor/sites/default/files/documents/2023-03-remodeling-impact-outdoor-features-03-17-2023.pdf", sourceLabel: "NAR/NALP 2023 outdoor features report" },
    { figure: "87%", country: "United States", label: "Cost recovery Realtors estimated for tree care. 44% recommended tree care before selling. NAR and NALP, 2023.", sourceHref: "https://www.nar.realtor/sites/default/files/documents/2023-03-remodeling-impact-outdoor-features-03-17-2023.pdf", sourceLabel: "NAR/NALP 2023 outdoor features report" },
    { figure: "5.5% to 11.4%", country: "United States", label: "Rise in perceived home value from a lawn-only yard to a well-landscaped one. Behe et al. 2005, via Virginia Tech.", sourceHref: "https://www.pubs.ext.vt.edu/426/426-087/426-087.html", sourceLabel: "Virginia Tech, landscape plants and perceived home value" },
    { figure: "12.7%", country: "United States", label: "Michigan increase in perceived value from the least valued landscape to the most valued. Virginia Tech summary.", sourceHref: "https://www.pubs.ext.vt.edu/426/426-087/426-087.html", sourceLabel: "Virginia Tech, landscape plants and perceived home value" },
    { figure: "4% to 5%", country: "United States", label: "Greenville, South Carolina, sale-price lift from average to good landscaping. Cited by Virginia Tech.", sourceHref: "https://www.pubs.ext.vt.edu/426/426-087/426-087.html", sourceLabel: "Virginia Tech, landscape plants and perceived home value" },
    { figure: "6% to 7%", country: "United States", label: "Greenville, South Carolina, sale-price lift from good to excellent landscaping. Cited by Virginia Tech.", sourceHref: "https://www.pubs.ext.vt.edu/426/426-087/426-087.html", sourceLabel: "Virginia Tech, landscape plants and perceived home value" },
    { figure: "3.5%-4.5%", country: "United States", label: "Athens, Georgia, sales linked with landscaping with trees, mostly intermediate and large trees. Anderson and Cordell, USDA Forest Service.", sourceHref: "https://www.srs.fs.usda.gov/pubs/ja/ja_anderson003.pdf", sourceLabel: "Anderson and Cordell, USDA Forest Service" },
    { figure: "1.16%", country: "Australia", label: "Sydney: one street tree 10-20 m from a home, about A$30,310. UTS, Cities, 2026.", sourceHref: "https://www.uts.edu.au/news/2026/02/one-street-tree-can-boost-sydney-house-prices", sourceLabel: "UTS Sydney street tree study" },
    { figure: "2.96%", country: "Australia", label: "Sydney: one street tree within 10 m of the centre of a property cut value, about A$70,290. UTS, Cities, 2026.", sourceHref: "https://www.uts.edu.au/news/2026/02/one-street-tree-can-boost-sydney-house-prices", sourceLabel: "UTS Sydney street tree study" },
    { figure: "3.73%", country: "Australia", label: "Brisbane buyers paid more for houses on streets with target footpath tree cover within 100 m. Plant et al., 2017.", sourceHref: "https://www.sciencedirect.com/science/article/abs/pii/S0921800916303585", sourceLabel: "Plant, Rambaldi and Sipe, Ecological Economics" },
    { figure: "17.4%", country: "Australia", label: "Houses marketed with greenery sold for more. Plant Value Report, Domain. A correlation, not a guaranteed return.", sourceHref: "https://www.greenerspacesbetterplaces.com.au/wp-content/uploads/2025/10/The-Plant-Value-Report.pdf", sourceLabel: "Plant Value Report, Domain and Greener Spaces Better Places" },
    { figure: "$620,750", country: "New Zealand", label: "Gisborne Region median sale price, REINZ year to date, 1 January to 30 November 2026.", sourceHref: "https://www.reinz.co.nz/common/Uploaded%20files/REINZ%20Year%20to%20Date%20Jan%2030%20Nov%202026%202025.pdf", sourceLabel: "REINZ 2026 year-to-date report" },
    { figure: "51 days", country: "New Zealand", label: "Gisborne median days to sell over the same REINZ year-to-date period, from 400 sales.", sourceHref: "https://www.reinz.co.nz/common/Uploaded%20files/REINZ%20Year%20to%20Date%20Jan%2030%20Nov%202026%202025.pdf", sourceLabel: "REINZ 2026 year-to-date report" },
    { figure: "57 days", country: "New Zealand", label: "Gisborne median days to sell in October 2026, against a 10-year October average of 41 days. REINZ figures reported by Property Brokers.", sourceHref: "https://www.propertybrokers.co.nz/news/regional-price-strength-stands-out-as-october-sales-pace-slows-reinz-stats-october-2026", sourceLabel: "Property Brokers, REINZ October 2026" },
    { figure: "9.11%", country: "New Zealand", label: "Average annual capital return on tree-lined streets in a Christchurch study, against 7.75% on poorer streetscapes. 1992 to 2008.", sourceHref: "https://eprints.qut.edu.au/28461", sourceLabel: "Eves, Ingaramo and Voisin, Christchurch streetscape study" },
    { figure: "About 7%", country: "United States", label: "Literature-review trend for the price difference on properties with trees. University of Washington. Not a Gisborne figure.", sourceHref: "https://depts.washington.edu/hhwb/Thm_Economics.html", sourceLabel: "University of Washington, Kathleen Wolf" },
    { figure: "3.0%", country: "United States", label: "Portland: street trees added about 3.0% of median sale price, and 1.7 fewer days on market. USDA Forest Service.", sourceHref: "https://www.fs.usda.gov/pnw/pubs/journals/pnw_2010_donovan001.pdf", sourceLabel: "Donovan and Butry, Portland street trees" },
  ],
  paragraphSources: [
    { startsWith: "United States. The National Association of Realtors", href: "https://www.nar.realtor/sites/default/files/documents/2023-03-remodeling-impact-outdoor-features-03-17-2023.pdf", label: "NAR/NALP 2023 outdoor features report" },
    { startsWith: "United States. Virginia Cooperative Extension", href: "https://www.pubs.ext.vt.edu/426/426-087/426-087.html", label: "Virginia Tech, landscape plants and perceived home value" },
    { startsWith: "United States. Anderson and Cordell", href: "https://www.srs.fs.usda.gov/pubs/ja/ja_anderson003.pdf", label: "Anderson and Cordell, USDA Forest Service" },
    { startsWith: "Australia. University of Technology Sydney", href: "https://www.uts.edu.au/news/2026/02/one-street-tree-can-boost-sydney-house-prices", label: "UTS Sydney street tree study" },
    { startsWith: "Australia. Plant, Rambaldi and Sipe", href: "https://www.sciencedirect.com/science/article/abs/pii/S0921800916303585", label: "Plant, Rambaldi and Sipe, Ecological Economics" },
    { startsWith: "Australia. The Plant Value Report", href: "https://www.greenerspacesbetterplaces.com.au/wp-content/uploads/2025/10/The-Plant-Value-Report.pdf", label: "Plant Value Report" },
    { startsWith: "REINZ year-to-date figures", href: "https://www.reinz.co.nz/common/Uploaded%20files/REINZ%20Year%20to%20Date%20Jan%2030%20Nov%202026%202025.pdf", label: "REINZ 2026 year-to-date report" },
    { startsWith: "A 2009 study of a lower to middle income suburb in Christchurch", href: "https://eprints.qut.edu.au/28461", label: "Christchurch streetscape study" },
    { startsWith: "Vanessa Williams, general manager of customer at realestate.co.nz", href: "https://www.realestate.co.nz/news/buying-and-selling/selling-smarter/what-gets-you-a-better-price-for-your-house-in-new-zealand-making-cents-podcast-with-frances-cook", label: "realestate.co.nz" },
    { startsWith: "LJ Hooker New Zealand tells sellers", href: "https://www.ljhooker.co.nz/blog/preparing-your-home-to-maximise-photo-potential", label: "LJ Hooker New Zealand" },
    { startsWith: "Harcourts advice published in January 2026", href: "https://harcourts.net/nz/office/team-group/resources/selling/how-your-garden-can-add-serious-value-when-selling-your-home", label: "Harcourts New Zealand" },
    { startsWith: "Harcourts advice published in January 2026", href: "https://www.oneroof.co.nz/news/how-good-landscaping-can-improve-your-sale-chances-35764", label: "OneRoof, 2018" },
    { startsWith: "Harcourts advice published in January 2026", href: "https://www.oneroof.co.nz/news/never-underestimate-the-power-of-landscaping-40121", label: "OneRoof, 2021" },
    { startsWith: "NZ Herald reporting makes the same first-impression point", href: "https://www.nzherald.co.nz/viva/fashion/selling-your-house-avoid-these-common-mistakes-before-putting-your-home-on-the-market/premium/U7HQK73RCRH2HM52GV64JT6OJM/", label: "NZ Herald, Ray White first impressions" },
    { startsWith: "NZ Herald reporting makes the same first-impression point", href: "https://www.nzherald.co.nz/property/cultivate-some-street-appeal/2NQ5SFYOSYLWVJGAMO2JLBFFM4/", label: "NZ Herald, street appeal" },
    { startsWith: "Settled.govt.nz, the government buying-and-selling guide", href: "https://www.settled.govt.nz/buying-a-home/researching-the-property/learning-about-the-property/", label: "Settled.govt.nz, learning about the property" },
    { startsWith: "A second Settled.govt.nz note", href: "https://www.settled.govt.nz/blog/buying-a-property-with-trees/", label: "Settled.govt.nz, buying with trees" },
    { startsWith: "Gisborne District Council says a LIM", href: "https://www.gdc.govt.nz/property/land-information-memorandum", label: "Gisborne District Council LIM" },
    { startsWith: "Gisborne District Council says a LIM", href: "https://www.gdc.govt.nz/property/resource-consent/talk-to-our-planner", label: "Gisborne District Council tree rules" },
    { startsWith: "The Insurance Council of New Zealand says", href: "https://www.icnz.org.nz/wp-content/uploads/2024/09/ICNZ-Consumer-Guide-2023-%E2%80%93-Trees-and-Insurance.pdf", label: "ICNZ trees and insurance" },
    { startsWith: "ICNZ also advises owners", href: "https://www.icnz.org.nz/wp-content/uploads/2024/09/ICNZ-Consumer-Guide-2023-%E2%80%93-Trees-and-Insurance.pdf", label: "ICNZ trees and insurance" },
    { startsWith: "Kathleen Wolf's University of Washington review", href: "https://depts.washington.edu/hhwb/Thm_Economics.html", label: "University of Washington, Kathleen Wolf" },
    { startsWith: "A USDA Forest Service study of Portland", href: "https://www.fs.usda.gov/pnw/pubs/journals/pnw_2010_donovan001.pdf", label: "Donovan and Butry, Portland" },
    { startsWith: "A Perth study found street-verge tree cover", href: "https://doi.org/10.22004/ag.econ.124357", label: "Pandit, Polyakov and Sadler, Perth" },
  ],
  sources: [
    {
      href: "https://www.nar.realtor/sites/default/files/documents/2023-03-remodeling-impact-outdoor-features-03-17-2023.pdf",
      label: "NAR and NALP, 2023 Remodeling Impact Report: Outdoor Features (United States)",
    },
    {
      href: "https://www.nar.realtor/research-and-statistics/research-reports/remodeling-impact-report-outdoor-features",
      label: "NAR, Remodeling Impact Report: Outdoor Features, report page (United States)",
    },
    {
      href: "https://www.pubs.ext.vt.edu/426/426-087/426-087.html",
      label: "Virginia Cooperative Extension, Niemiera, landscape plants and perceived home value, citing Behe et al. 2005 (United States)",
    },
    {
      href: "https://www.uts.edu.au/news/2026/02/one-street-tree-can-boost-sydney-house-prices",
      label: "University of Technology Sydney, street trees and Sydney house prices, 2026 (Australia)",
    },
    {
      href: "https://www.srs.fs.usda.gov/pubs/ja/ja_anderson003.pdf",
      label: "Anderson and Cordell, USDA Forest Service, trees and sale prices in Athens, Georgia, 1988 (United States)",
    },
    {
      href: "https://research.fs.usda.gov/treesearch/26940",
      label: "USDA Forest Service Treesearch record for Anderson and Cordell 1988 (United States)",
    },
    {
      href: "https://www.sciencedirect.com/science/article/abs/pii/S0921800916303585",
      label: "Plant, Rambaldi and Sipe, footpath tree cover and Brisbane house prices, Ecological Economics 2017 (Australia)",
    },
    {
      href: "https://www.greenerspacesbetterplaces.com.au/wp-content/uploads/2025/10/The-Plant-Value-Report.pdf",
      label: "Greener Spaces Better Places and Domain, The Plant Value Report, October 2025 (Australia)",
    },
    {
      href: "https://www.domain.com.au/news/the-fast-track-to-boosting-your-propertys-value-starts-with-a-pot-plant-1449287/",
      label: "Domain, report on the Plant Value Report greenery premium, October 2025 (Australia)",
    },
    {
      href: "https://www.reinz.co.nz/common/Uploaded%20files/REINZ%20Year%20to%20Date%20Jan%2030%20Nov%202026%202025.pdf",
      label: "REINZ 2026 year-to-date property report, Gisborne Region, 1 January to 30 November",
    },
    {
      href: "https://www.propertybrokers.co.nz/news/regional-price-strength-stands-out-as-october-sales-pace-slows-reinz-stats-october-2026",
      label: "Property Brokers summary of REINZ October 2026 statistics, Gisborne Region",
    },
    {
      href: "https://eprints.qut.edu.au/28461",
      label: "Eves, Ingaramo and Voisin, streetscape and Christchurch house sales, ERES 2009",
    },
    {
      href: "https://www.realestate.co.nz/news/buying-and-selling/selling-smarter/what-gets-you-a-better-price-for-your-house-in-new-zealand-making-cents-podcast-with-frances-cook",
      label: "realestate.co.nz, Vanessa Williams on garden presentation and listing engagement, 2026",
    },
    {
      href: "https://www.ljhooker.co.nz/blog/preparing-your-home-to-maximise-photo-potential",
      label: "LJ Hooker New Zealand, preparing a home for listing photographs",
    },
    {
      href: "https://harcourts.net/nz/office/team-group/resources/selling/how-your-garden-can-add-serious-value-when-selling-your-home",
      label: "Harcourts New Zealand, garden presentation when selling, January 2026",
    },
    {
      href: "https://www.oneroof.co.nz/news/how-good-landscaping-can-improve-your-sale-chances-35764",
      label: "OneRoof, Harcourts advice on hedges, trees and sale presentation, 2018",
    },
    {
      href: "https://www.oneroof.co.nz/news/never-underestimate-the-power-of-landscaping-40121",
      label: "OneRoof, Devonport agent on trimming hedges and trees, 2021",
    },
    {
      href: "https://www.nzherald.co.nz/property/cultivate-some-street-appeal/2NQ5SFYOSYLWVJGAMO2JLBFFM4/",
      label: "NZ Herald, street appeal advice including trimming trees, 2016",
    },
    {
      href: "https://www.nzherald.co.nz/viva/fashion/selling-your-house-avoid-these-common-mistakes-before-putting-your-home-on-the-market/premium/U7HQK73RCRH2HM52GV64JT6OJM/",
      label: "NZ Herald, Ray White agent on first impressions and overgrown gardens, October 2026",
    },
    {
      href: "https://www.settled.govt.nz/buying-a-home/researching-the-property/learning-about-the-property/",
      label: "Settled.govt.nz, trees to check before buying a property",
    },
    {
      href: "https://www.settled.govt.nz/blog/buying-a-property-with-trees/",
      label: "Settled.govt.nz, buying a property with trees",
    },
    {
      href: "https://www.gdc.govt.nz/property/land-information-memorandum",
      label: "Gisborne District Council, land information memorandum",
    },
    {
      href: "https://www.gdc.govt.nz/property/resource-consent/talk-to-our-planner",
      label: "Gisborne District Council, tree rules by zone",
    },
    {
      href: "https://www.icnz.org.nz/wp-content/uploads/2024/09/ICNZ-Consumer-Guide-2023-%E2%80%93-Trees-and-Insurance.pdf",
      label: "Insurance Council of New Zealand, trees and insurance consumer guide",
    },
    {
      href: "https://depts.washington.edu/hhwb/Thm_Economics.html",
      label: "University of Washington, Kathleen Wolf, community economics literature review (overseas)",
    },
    {
      href: "https://www.fs.usda.gov/pnw/pubs/journals/pnw_2010_donovan001.pdf",
      label: "Donovan and Butry, street trees and house prices in Portland, Oregon (overseas)",
    },
    {
      href: "https://doi.org/10.22004/ag.econ.124357",
      label: "Pandit, Polyakov and Sadler, tree cover and house prices in Perth (overseas)",
    },
  ],
};

export const MARKETING_PAGES: Record<string, MarketingPage> = {
  "/": HOME_PAGE,
  "/tree-removal": TREE_REMOVAL_PAGE,
  "/tree-pruning": TREE_PRUNING_PAGE,
  "/hedge-trimming": HEDGE_PAGE,
  "/stump-grinding": STUMP_PAGE,
  "/mulch": MULCH_PAGE,
  "/emergency-tree-removal": EMERGENCY_PAGE,
  "/wairoa": WAIROA_PAGE,
  "/east-coast": EAST_COAST_PAGE,
  "/selling-your-home-tree-work": SELLING_PAGE,
};
