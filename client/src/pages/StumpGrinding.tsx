import { useEffect, useState } from "react";
import HeaderV2 from "@/components/HeaderV2";
import RedesignFooter from "@/components/RedesignFooter";
import RedesignReviews from "@/components/RedesignReviews";
import SEO from "@/components/SEO";
import InquiryForm from "@/components/InquiryForm";
import ContactFormModal from "@/components/ContactFormModal";
import { GISBORNE_SERVICE_AREA, MARKETING_REVIEW_CLAIM, STUMP_PAGE } from "@shared/treemarkablesPageCopy";
import MarketingPicture from "@/components/MarketingPicture";
import {
  Phone,
  Mail,
  MapPin,
  ArrowRight,
  Star,
  Plus,
  Settings,
  Footprints,
  Wrench,
  Bug,
  Sprout,
} from "lucide-react";

declare global {
  interface Window {
    gtag?: (...args: any[]) => void;
    gtag_report_conversion?: (url?: string) => boolean;
  }
}

const PHONE = "0272166882";
const heroImage = "/stump-grinding-hero.jpg";

const whyGrind = [
  { icon: Footprints, title: "Trip hazard", desc: "A danger to kids on the lawn and guests at the barbecue." },
  { icon: Wrench, title: "Wrecks mowers", desc: "One hidden stump can cost hundreds in repairs to your mower or ride-on." },
  { icon: Bug, title: "Attracts pests", desc: "Borer, termites and wood-rot fungi love a damp Gisborne stump." },
  { icon: Sprout, title: "Suckers & regrows", desc: "Willow, poplar, gum and wattle throw up new shoots for years if not ground out." },
];

const areas: [string, string][] = [
  ["Gisborne Central", "Urban stump grinding"],
  ["Kaiti", "Coastal property stumps"],
  ["Whataupoko", "Hillside residential"],
  ["Te Hapara", "Residential grinding"],
  ["Mangapapa", "Town and lifestyle"],
  ["Wainui", "Beach property stumps"],
  ["Makaraka", "Semi-rural grinding"],
  ["Elgin", "Farm & estate cleanup"],
  ["Ormond", "Rural & lifestyle"],
  ["Makorori", "Coastal properties"],
  ["Patutahi", "Rural blocks"],
  ["Tairāwhiti", "Rural stump grinding"],
];

const faqs: [string, string][] = (STUMP_PAGE.faqs ?? []).map((item) => [item.q, item.a]);

export default function StumpGrinding() {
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
        title={STUMP_PAGE.title}
        description={STUMP_PAGE.description}
        keywords="stump grinding Gisborne, stump removal Gisborne, stump grinder Gisborne, tight access stump grinding, rural stump grinding, Tairāwhiti stump grinding"
        ogTitle={STUMP_PAGE.title}
        ogDescription={STUMP_PAGE.description}
        ogImage="https://www.treemarkables.co.nz/stump-grinding.jpg"
        canonicalUrl="https://www.treemarkables.co.nz/stump-grinding"
      />
      <HeaderV2 />

      {/* Hero */}
      <section id="top" className="relative min-h-[100svh] flex items-end overflow-hidden bg-ink">
        <MarketingPicture src={heroImage} alt="Stump grinding in Gisborne" sizes="100vw" priority className="absolute inset-0 block h-full w-full" imgClassName="h-full w-full object-cover object-center" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/50 to-ink/10" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink/70 via-transparent to-transparent" />
        <div className="relative z-10 w-full max-w-7xl mx-auto px-5 sm:px-8 pb-16 pt-32">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-neon/40 bg-neon/10 px-4 py-1.5 mb-6">
              <span className="h-1.5 w-1.5 rounded-full bg-neon" />
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-neon">Stump Grinding · Gisborne &amp; East Coast</span>
            </div>
            <h1 className="font-display font-bold text-white leading-[0.95] tracking-tight" style={{ fontSize: "clamp(40px,6.5vw,84px)" }}>
              {STUMP_PAGE.h1}
            </h1>
            <p className="mt-6 text-lg md:text-xl text-white/70 max-w-xl leading-relaxed">
              {STUMP_PAGE.lede}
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
              <div className="flex items-center gap-2 text-white/70 text-sm"><Settings className="h-4 w-4 text-neon" /> No stump too big, no spot too tight</div>
            </div>
          </div>
        </div>
      </section>

      {/* Trust bar */}
      <section className="bg-ink2 border-y border-white/5">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 grid grid-cols-2 md:grid-cols-4 gap-8">
          {[["$5M", "Public liability cover"], ["2", "Stump grinders"], ["#1", "Biggest grinder in Gisborne"], ["Free", "On-site quotes"]].map(([big, small]) => (
            <div key={small} className="text-center md:text-left">
              <div className="font-display font-bold text-neon" style={{ fontSize: "clamp(26px,3.4vw,40px)" }}>{big}</div>
              <div className="text-sm text-white/60 mt-1">{small}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Time-lapse video + intro */}
      <section className="w-full bg-paper">
        <div className="grid grid-cols-1 md:grid-cols-2 items-stretch">
          <div className="relative min-h-[280px] md:min-h-[560px] bg-black">
            <video className="absolute inset-0 w-full h-full object-cover" muted autoPlay loop playsInline preload="none" poster="/media/stump-grinding-hero-678.jpg">
              <source src="/stump-video.mp4" type="video/mp4" />
            </video>
          </div>
          <div className="bg-white px-6 py-12 md:px-12 md:py-16 flex flex-col justify-center">
            <div className="max-w-xl">
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">Tree stump grinding · Gisborne</div>
              <h2 className="font-display font-bold text-ink leading-[1.05] tracking-tight mb-6" style={{ fontSize: "clamp(28px,3.6vw,46px)" }}>
                Two grinders. Any job, any access.
              </h2>
              <div className="space-y-5 text-ink/75 leading-relaxed">
                <p>Got a stump that needs gone? We've got two stump grinders to handle any job in Gisborne — a compact narrow-access stump grinder that fits through standard side gates and tight spots most operators can't reach, and the biggest stump grinder in Gisborne for taking on massive shelter belts, old gum stumps and rural clearing work.</p>
                <p>Whether it's one fruit-tree stump down the side of the house or a paddock full of pine stumps on a lifestyle block, we'll grind it below the surface, tidy up the chips, and leave your section ready to mow, plant or build on. Free quotes, fully insured, locally owned. We cover Gisborne suburbs and rural blocks across Tairāwhiti.</p>
              </div>
              <a href="#contact" onClick={(e) => { e.preventDefault(); setIsQuoteOpen(true); }} className="inline-flex items-center gap-2 mt-8 bg-ink text-white font-bold px-7 py-4 rounded-full hover:bg-ink2 transition-colors">
                Get a free quote <ArrowRight className="h-5 w-5 text-neon" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Why grind */}
      <section className="bg-paper py-20 md:py-28">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">Why bother</div>
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight" style={{ fontSize: "clamp(28px,3.8vw,48px)" }}>
              Why grind it out?
            </h2>
            <p className="text-mute mt-4 text-lg">Most "she'll be right" stumps cause regret within a year or two.</p>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {whyGrind.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="bg-white border border-ink/10 rounded-2xl p-6 shadow-sm">
                <div className="h-12 w-12 rounded-xl bg-neon/15 border border-neon/40 flex items-center justify-center mb-4">
                  <Icon className="h-5 w-5 text-forest" />
                </div>
                <h3 className="font-display font-semibold text-ink text-lg mb-2">{title}</h3>
                <p className="text-mute text-sm leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {(STUMP_PAGE.sections || [])
        .filter((section) => section.heading !== "Two grinders for Gisborne stumps" && section.heading !== "Why grind it out")
        .map((section) => (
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
          </div>
        </section>
      ))}

      {STUMP_PAGE.services?.length ? (
        <section className="bg-paper pb-16 md:pb-20">
          <div className="max-w-3xl mx-auto px-5 sm:px-8">
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight" style={{ fontSize: "clamp(28px,3.6vw,44px)" }}>
              {STUMP_PAGE.serviceHeading || "Related tree care"}
            </h2>
            <ul className="mt-5 space-y-2 text-lg">
              {STUMP_PAGE.services.map((service) => (
                <li key={service.href}>
                  <a href={service.href} className="text-forest font-semibold">{service.label}</a>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {/* CTA banner */}
      <section className="relative overflow-hidden bg-[#0b1d0b]">
        <div className="flex flex-col md:flex-row min-h-[360px] md:min-h-[460px]">
          <div className="relative w-full min-h-[260px] md:min-h-0 md:w-[48%] flex-shrink-0" style={{ clipPath: "polygon(0 0,93% 0,100% 100%,0 100%)" }}>
            <MarketingPicture src="/stump-grinding.jpg" alt="Treemarkables grinding a stump" sizes="(min-width: 768px) 48vw, 100vw" className="absolute inset-0 block h-full w-full" imgClassName="h-full w-full object-cover object-center" />
            <div className="absolute inset-0 bg-black/20" />
          </div>
          <div className="flex-1 flex flex-col justify-center px-8 py-14 md:py-0 md:pl-10 md:pr-16 lg:pl-14 lg:pr-24">
            <p className="font-display font-bold mb-8 text-neon" style={{ fontSize: "clamp(28px,3.5vw,52px)" }}>Get a free quote.</p>
            <div>
              <a href="#contact" onClick={(e) => { e.preventDefault(); setIsQuoteOpen(true); }} className="inline-block bg-neon hover:brightness-95 text-ink font-bold uppercase tracking-[0.12em] px-10 py-4 rounded-md transition text-sm shadow-[0_8px_30px_rgba(57,255,20,0.35)]">
                Request a Quote
              </a>
            </div>
          </div>
        </div>
      </section>

      <RedesignReviews />

      {/* Service areas */}
      <section id="areas" className="relative bg-paper py-20 md:py-28 overflow-hidden">
        <div className="absolute -top-32 -left-24 w-96 h-96 rounded-full" style={{ background: "radial-gradient(circle,rgba(57,255,20,0.10),transparent 70%)" }} />
        <div className="relative max-w-7xl mx-auto px-5 sm:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">Where we work</div>
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight inline-block bg-neon rounded-full px-8 py-3" style={{ fontSize: "clamp(28px,3.8vw,48px)" }}>
              Stump grinding across Tairāwhiti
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
            {GISBORNE_SERVICE_AREA} If the tree is still standing, see <a href="/tree-removal" className="text-forest font-semibold">tree removal Gisborne</a>. See also <a href="/hedge-trimming" className="text-forest font-semibold">hedge trimming Gisborne</a> and <a href="/mulch" className="text-forest font-semibold">arborist mulch delivery</a>.
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="bg-paper pb-20 md:pb-28">
        <div className="max-w-3xl mx-auto px-5 sm:px-8">
          <div className="text-center mb-12">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">FAQ</div>
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight" style={{ fontSize: "clamp(28px,3.8vw,48px)" }}>
              {STUMP_PAGE.faqHeading}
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

      {/* Contact */}
      <section id="contact" className="relative bg-paper py-20 md:py-28 overflow-hidden">
        <div className="relative max-w-7xl mx-auto px-5 sm:px-8 grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">Free quote</div>
            <h2 className="font-display font-bold text-ink leading-[1.05] tracking-tight inline-block bg-neon rounded-full px-8 py-4" style={{ fontSize: "clamp(34px,4.8vw,60px)" }}>
              Let's grind that stump.
            </h2>
            <p className="text-mute mt-5 text-lg max-w-md leading-relaxed">
              Send us a photo or two and we'll give you a real number, fast — or we'll come take a look. Free, no pressure, across Gisborne and the East Coast.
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
                <span>260 Cochrane Street, Elgin, Gisborne 4010</span>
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
