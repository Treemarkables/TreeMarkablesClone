import { useEffect, useState } from "react";
import HeaderV2 from "@/components/HeaderV2";
import RedesignFooter from "@/components/RedesignFooter";
import RedesignReviews from "@/components/RedesignReviews";
import SEO from "@/components/SEO";
import InquiryForm from "@/components/InquiryForm";
import ContactFormModal from "@/components/ContactFormModal";
import { GISBORNE_SERVICE_AREA, MARKETING_REVIEW_CLAIM, SELLING_PAGE } from "@shared/treemarkablesPageCopy";
import MarketingPicture from "@/components/MarketingPicture";
import {
  Phone,
  Mail,
  MapPin,
  ArrowRight,
  Star,
  Check,
  Plus,
  Camera,
  Sun,
  ClipboardCheck,
  Shield,
  Clock,
  Home,
} from "lucide-react";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    gtag_report_conversion?: (url?: string) => boolean;
  }
}

const PHONE = "0272166882";
const heroBackground = "/tree-pruning.jpg";

const benefits = [
  { icon: Camera, title: "Street appeal and listing photos", desc: "Buyers often meet the house in the first photograph. Trimmed hedges, a clear path and trees off the roof help that picture look cared for." },
  { icon: Sun, title: "Light and views", desc: "A lifted crown or a tree cut back from a window can let more light into the rooms buyers walk through." },
  { icon: ClipboardCheck, title: "Fewer inspection talking points", desc: "Overhanging limbs, blocked gutters and dead wood are things buyers and inspectors are told to look for. Tidying them can mean fewer of those notes." },
  { icon: Shield, title: "Safety a buyer can see", desc: "A hanging limb or a tree hard against the house is easy to spot at an open home. Dealing with it before you list keeps the visit about the home." },
  { icon: Clock, title: "A calmer campaign", desc: "When Gisborne homes are taking longer to sell, a tidy section helps the listing stand beside the others. It is not a promise of a faster sale." },
  { icon: Home, title: "First impressions at open homes", desc: "Agents keep saying buyers decide how they feel before they reach the door. The trees and hedges are part of that first look." },
];

const checklist = [
  "Walk the street view and note hedges, dead wood and limbs over the path or roof.",
  "Look at gutters, the roof and any power lines before the photographer comes.",
  "Stand in the main rooms and see whether a canopy is cutting light or a view.",
  "Check leftover stumps, lifted paths and trip points on the section.",
  "Ask about Council rules if the property is rural, or if a tree may be protected.",
  "Clear the green waste, then book the listing photos.",
];

const stats = [
  { figure: "$620,750", label: "Gisborne Region median sale price, REINZ year to date, 1 January to 30 November 2026." },
  { figure: "51 days", label: "Gisborne median days to sell over the same REINZ year-to-date period, from 400 sales." },
  { figure: "57 days", label: "Gisborne median days to sell in October 2026, against a 10-year October average of 41 days. REINZ figures reported by Property Brokers." },
  { figure: "9.11%", label: "Average annual capital return on tree-lined streets in a Christchurch study, against 7.75% on poorer streetscapes. New Zealand, 1992 to 2008." },
  { figure: "About 7%", label: "Overseas literature-review trend for the price difference on properties with trees. University of Washington. Not a Gisborne figure." },
  { figure: "3.0%", label: "Overseas Portland study: street trees added about 3.0% of median sale price, and 1.7 fewer days on market. USDA Forest Service." },
];

const faqs: [string, string][] = (SELLING_PAGE.faqs ?? []).map((item) => [item.q, item.a] as [string, string]);

const areas: [string, string][] = [
  ["Gisborne Central", "Town sections"],
  ["Kaiti", "Coastal homes"],
  ["Whataupoko", "Hillside trees"],
  ["Te Hapara", "Residential gardens"],
  ["Mangapapa", "Established trees"],
  ["Wainui Beach", "Coastal shelter"],
  ["Makaraka", "Lifestyle blocks"],
  ["Elgin", "Larger sections"],
  ["Ormond", "Rural edges"],
  ["Makorori", "Coastal properties"],
  ["Wairoa", "Homes and farms"],
  ["East Coast", "Coastal properties"],
];

export default function SellingYourHomeTreeWork() {
  const [isQuoteOpen, setIsQuoteOpen] = useState(false);
  useEffect(() => {
    const script = document.createElement("script");
    script.innerHTML = `gtag('event', 'Formsubmission', {});`;
    document.head.appendChild(script);
    return () => {
      const scripts = document.head.querySelectorAll("script");
      scripts.forEach((s) => {
        if (s.innerHTML.includes("Formsubmission")) document.head.removeChild(s);
      });
    };
  }, []);

  const handlePhoneClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (window.gtag) {
      window.gtag("event", "phone_call_click", { event_category: "Contact", event_label: "Phone Number Click" });
    }
    if (window.gtag_report_conversion) {
      window.gtag_report_conversion(`tel:${PHONE}`);
    }
    setTimeout(() => { window.location.href = `tel:${PHONE}`; }, 100);
  };

  return (
    <div className="scroll-smooth bg-paper text-ink antialiased selection:bg-neon selection:text-black">
      <SEO
        title={SELLING_PAGE.title}
        description={SELLING_PAGE.description}
        keywords="tree work before selling house, prepare garden for sale NZ, street appeal trees Gisborne, arborist before selling house"
        ogTitle={SELLING_PAGE.title}
        ogDescription={SELLING_PAGE.description}
        ogImage="https://www.treemarkables.co.nz/tree-pruning.jpg"
        canonicalUrl="https://www.treemarkables.co.nz/selling-your-home-tree-work"
      />
      <HeaderV2 />

      <section id="top" className="relative min-h-[100svh] flex items-end overflow-hidden bg-ink">
        <MarketingPicture src={heroBackground} alt="Arborist pruning a tree in Gisborne" sizes="100vw" priority className="absolute inset-0 block h-full w-full" imgClassName="h-full w-full object-cover object-center" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/50 to-ink/10" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink/70 via-transparent to-transparent" />
        <div className="relative z-10 w-full max-w-7xl mx-auto px-5 sm:px-8 pb-16 pt-32">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-neon/40 bg-neon/10 px-4 py-1.5 mb-6">
              <span className="h-1.5 w-1.5 rounded-full bg-neon" />
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-neon">Selling your home · Gisborne</span>
            </div>
            <h1 className="font-display font-bold text-white leading-[0.95] tracking-tight" style={{ fontSize: "clamp(36px,6vw,76px)" }}>
              {SELLING_PAGE.h1}
            </h1>
            <p className="mt-6 text-lg md:text-xl text-white/70 max-w-xl leading-relaxed">
              {SELLING_PAGE.lede}
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <a href="#contact" onClick={(e) => { e.preventDefault(); setIsQuoteOpen(true); }} className="inline-flex items-center gap-2 bg-neon text-black font-bold text-base px-7 py-4 rounded-full hover:brightness-95 transition-all shadow-[0_8px_30px_rgba(57,255,20,0.4)]">
                Get a free quote <ArrowRight className="h-5 w-5" />
              </a>
              <a href={`tel:${PHONE}`} onClick={handlePhoneClick} className="inline-flex items-center gap-2 text-white font-semibold text-base px-7 py-4 rounded-full border border-white/25 hover:bg-white/10 transition-colors backdrop-blur-sm">
                <Phone className="h-5 w-5" /> 027 216 6882
              </a>
            </div>
            <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
              <div className="flex items-center gap-2">
                <div className="flex">{[...Array(5)].map((_, i) => <Star key={i} className="h-4 w-4 fill-neon text-neon" />)}</div>
                <span className="text-sm text-white/80">{MARKETING_REVIEW_CLAIM}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-ink2 border-y border-white/5">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 grid grid-cols-2 md:grid-cols-4 gap-8">
          {[["$5M", "Public liability cover"], ["NZQ", "Qualified arborists"], ["Free", "On-site quotes"], ["Tidy", "Green waste cleared"]].map(([big, small]) => (
            <div key={small} className="text-center md:text-left">
              <div className="font-display font-bold text-neon" style={{ fontSize: "clamp(26px,3.4vw,40px)" }}>{big}</div>
              <div className="text-sm text-white/60 mt-1">{small}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-paper py-20 md:py-28">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <div className="max-w-3xl mb-10">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">Sourced figures</div>
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight" style={{ fontSize: "clamp(28px,3.6vw,44px)" }}>
              What the numbers actually say
            </h2>
            <p className="text-mute mt-4 text-lg leading-relaxed">
              These figures come from the sources named under each one. None of them is a promise about your sale price. Overseas studies are labelled as overseas.
            </p>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
            {stats.map((stat) => (
              <div key={stat.figure} className="bg-white border border-ink/10 rounded-2xl p-6 shadow-sm">
                <div className="font-display font-bold text-forest" style={{ fontSize: "clamp(28px,3vw,40px)" }}>{stat.figure}</div>
                <p className="text-mute mt-3 leading-relaxed">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-paper pb-16 md:pb-20">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {benefits.map((benefit) => (
            <div key={benefit.title} className="bg-white border border-ink/10 rounded-2xl p-6 shadow-sm">
              <div className="h-12 w-12 rounded-xl bg-neon/15 border border-neon/40 flex items-center justify-center mb-4">
                <benefit.icon className="h-5 w-5 text-forest" />
              </div>
              <h3 className="font-display font-semibold text-ink text-xl mb-2">{benefit.title}</h3>
              <p className="text-mute leading-relaxed">{benefit.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {(SELLING_PAGE.sections || []).map((section) => (
        <section key={section.heading} className="bg-paper pb-16 md:pb-20">
          <div className="max-w-3xl mx-auto px-5 sm:px-8">
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight" style={{ fontSize: "clamp(28px,3.6vw,44px)" }}>
              {section.heading}
            </h2>
            <div className="mt-5 space-y-4 text-lg text-mute leading-relaxed">
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
            {section.heading.startsWith("A simple pre-sale") && (
              <ul className="mt-7 space-y-3.5">
                {checklist.map((item) => (
                  <li key={item} className="flex gap-3.5">
                    <span className="mt-0.5 h-6 w-6 shrink-0 rounded-full bg-neon/15 border border-neon/40 flex items-center justify-center">
                      <Check className="h-3.5 w-3.5 text-forest" />
                    </span>
                    <span className="text-ink/80">{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ))}

      {SELLING_PAGE.services?.length ? (
        <section className="bg-paper pb-16 md:pb-20">
          <div className="max-w-3xl mx-auto px-5 sm:px-8">
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight" style={{ fontSize: "clamp(28px,3.6vw,44px)" }}>
              {SELLING_PAGE.serviceHeading}
            </h2>
            <ul className="mt-5 space-y-2 text-lg">
              {SELLING_PAGE.services.map((service) => (
                <li key={service.href}>
                  <a href={service.href} className="text-forest font-semibold">{service.label}</a>
                </li>
              ))}
            </ul>
            <a href="#contact" onClick={(e) => { e.preventDefault(); setIsQuoteOpen(true); }} className="inline-flex items-center gap-2 mt-8 bg-ink text-white font-bold px-7 py-4 rounded-full hover:bg-ink2 transition-colors">
              Get a free quote <ArrowRight className="h-5 w-5 text-neon" />
            </a>
          </div>
        </section>
      ) : null}

      <section className="bg-paper pb-16 md:pb-20">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 grid md:grid-cols-3 gap-4">
          <MarketingPicture src="/hedge-trimming.jpg" alt="Trimmed hedge in Gisborne" sizes="(min-width: 768px) 33vw, 100vw" imgClassName="rounded-2xl w-full h-56 object-cover" />
          <MarketingPicture src="/stump-grinding.jpg" alt="Stump grinding in Gisborne" sizes="(min-width: 768px) 33vw, 100vw" imgClassName="rounded-2xl w-full h-56 object-cover" />
          <MarketingPicture src="/hazardous-tree-removal.jpg" alt="Tree work beside a Gisborne house" sizes="(min-width: 768px) 33vw, 100vw" imgClassName="rounded-2xl w-full h-56 object-cover" />
        </div>
      </section>

      <section className="relative overflow-hidden bg-[#0b1d0b]">
        <div className="flex flex-col md:flex-row min-h-[360px] md:min-h-[460px]">
          <div className="relative w-full min-h-[260px] md:min-h-0 md:w-[48%] flex-shrink-0">
            <img src="/tree-pruning.jpg" alt="Tree pruning before a Gisborne home is listed" loading="lazy" className="absolute inset-0 w-full h-full object-cover object-center" />
            <div className="absolute inset-0 bg-black/20" />
          </div>
          <div className="flex-1 flex flex-col justify-center px-8 py-14 md:py-0 md:pl-10 md:pr-16 lg:pl-14 lg:pr-24">
            <p className="font-display font-bold mb-8 text-neon" style={{ fontSize: "clamp(28px,3.5vw,52px)" }}>Tidy the section before the photos.</p>
            <div>
              <a href="#contact" onClick={(e) => { e.preventDefault(); setIsQuoteOpen(true); }} className="inline-block bg-neon hover:brightness-95 text-ink font-bold uppercase tracking-[0.12em] px-10 py-4 rounded-md transition text-sm shadow-[0_8px_30px_rgba(57,255,20,0.35)]">
                Request a Quote
              </a>
            </div>
          </div>
        </div>
      </section>

      <RedesignReviews />

      <section id="areas" className="relative bg-paper py-20 md:py-28 overflow-hidden">
        <div className="relative max-w-7xl mx-auto px-5 sm:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">Where we work</div>
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight inline-block bg-neon rounded-full px-8 py-3" style={{ fontSize: "clamp(28px,3.8vw,48px)" }}>
              Pre-sale tree work across Tairāwhiti
            </h2>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {areas.map(([t, d]) => (
              <div key={t} className="bg-white border border-ink/10 rounded-2xl p-5 shadow-sm hover:border-neon transition-colors">
                <div className="flex items-center gap-2 mb-1.5"><MapPin className="h-4 w-4 text-forest" /><span className="text-ink font-semibold">{t}</span></div>
                <p className="text-mute text-sm">{d}</p>
              </div>
            ))}
          </div>
          <p className="text-mute text-center mt-8 max-w-3xl mx-auto leading-relaxed">
            {GISBORNE_SERVICE_AREA}
          </p>
        </div>
      </section>

      <section id="faq" className="bg-paper pb-20 md:pb-28">
        <div className="max-w-3xl mx-auto px-5 sm:px-8">
          <div className="text-center mb-12">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">FAQ</div>
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight" style={{ fontSize: "clamp(28px,3.8vw,48px)" }}>
              {SELLING_PAGE.faqHeading}
            </h2>
          </div>
          <div className="space-y-3">
            {faqs.map(([q, a]) => (
              <details key={q} className="group bg-white rounded-2xl border border-ink/10 open:border-ink/20 open:shadow-sm transition [&[open]_.faq-plus]:rotate-45">
                <summary className="cursor-pointer flex items-center justify-between gap-4 p-5 list-none [&::-webkit-details-marker]:hidden">
                  <span className="font-semibold text-ink">{q}</span>
                  <span className="faq-plus shrink-0 h-7 w-7 rounded-full bg-paper border border-ink/10 flex items-center justify-center transition-transform">
                    <Plus className="h-4 w-4 text-forest" />
                  </span>
                </summary>
                <div className="px-5 pb-5 -mt-1 text-mute leading-relaxed">{a}</div>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section id="sources" className="bg-paper pb-20 md:pb-28">
        <div className="max-w-3xl mx-auto px-5 sm:px-8">
          <h2 className="font-display font-bold text-ink leading-tight tracking-tight" style={{ fontSize: "clamp(28px,3.6vw,44px)" }}>
            Sources
          </h2>
          <p className="text-mute mt-4 leading-relaxed">
            Every figure on this page is taken from one of these sources. Overseas research is marked as overseas.
          </p>
          <ul className="mt-6 space-y-3 text-mute">
            {(SELLING_PAGE.sources ?? []).map((source) => (
              <li key={source.href}>
                <a href={source.href} className="text-forest font-semibold" rel="noopener noreferrer" target="_blank">{source.label}</a>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="contact" className="relative bg-paper py-20 md:py-28 overflow-hidden">
        <div className="relative max-w-7xl mx-auto px-5 sm:px-8 grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">Free quote</div>
            <h2 className="font-display font-bold text-ink leading-[1.05] tracking-tight inline-block bg-neon rounded-full px-8 py-4" style={{ fontSize: "clamp(32px,4.5vw,56px)" }}>
              Book the tidy before you list.
            </h2>
            <p className="text-mute mt-5 text-lg max-w-md leading-relaxed">
              Tell us you are getting ready to sell, and we will look at the trees, hedges and access. Free quotes across Gisborne and the East Coast.
            </p>
            <div className="mt-8 space-y-4">
              <a href={`tel:${PHONE}`} onClick={handlePhoneClick} className="flex items-center gap-3 text-ink hover:text-forest transition-colors">
                <span className="h-10 w-10 rounded-full bg-forest/10 text-forest flex items-center justify-center"><Phone className="h-5 w-5" /></span>
                <span className="font-semibold">027 216 6882</span>
              </a>
              <a href="mailto:quotes@treemarkables.nz" className="flex items-center gap-3 text-ink hover:text-forest transition-colors">
                <span className="h-10 w-10 rounded-full bg-forest/10 text-forest flex items-center justify-center"><Mail className="h-5 w-5" /></span>
                <span className="font-semibold">quotes@treemarkables.nz</span>
              </a>
              <div className="flex items-center gap-3 text-mute">
                <span className="h-10 w-10 rounded-full bg-forest/10 text-forest flex items-center justify-center"><MapPin className="h-5 w-5" /></span>
                <span>26 Cochrane Street, Gisborne, NZ</span>
              </div>
            </div>
          </div>
          <div>
            <InquiryForm />
          </div>
        </div>
      </section>

      <ContactFormModal open={isQuoteOpen} onOpenChange={setIsQuoteOpen} />
      <RedesignFooter />
    </div>
  );
}
