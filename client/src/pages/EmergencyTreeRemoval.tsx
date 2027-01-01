import { useEffect, useState } from "react";
import { Link } from "wouter";
import HeaderV2 from "@/components/HeaderV2";
import RedesignFooter from "@/components/RedesignFooter";
import RedesignReviews from "@/components/RedesignReviews";
import SEO from "@/components/SEO";
import InquiryForm from "@/components/InquiryForm";
import ContactFormModal from "@/components/ContactFormModal";
import {
  Phone,
  Mail,
  MapPin,
  ArrowRight,
  Star,
  Check,
  ShieldCheck,
  Plus,
  Zap,
  AlertTriangle,
} from "lucide-react";
import {
  EMERGENCY_PAGE,
  GISBORNE_SERVICE_AREA,
  MARKETING_REVIEW_CLAIM,
} from "@shared/treemarkablesPageCopy";
import MarketingPicture from "@/components/MarketingPicture";

declare global {
  interface Window {
    gtag?: (...args: any[]) => void;
    gtag_report_conversion?: (url?: string) => boolean;
  }
}

const PHONE = "0272166882";

const whyChoose = [
  { icon: Zap, title: "24/7 emergency response", desc: "Storm damage or a fallen tree? We answer day or night, anywhere in Tairāwhiti." },
  { icon: ShieldCheck, title: "The Treemarkables guarantee", desc: "If we haven't delivered on what we agreed, we'll come back and sort it. No fuss." },
  { icon: MapPin, title: "Locally owned & operated", desc: "Born and based in Gisborne — your trusted local tree care team since day one." },
];

const reliable = [
  "16-metre bucket truck, climbing crews, chippers & stump grinders",
  "Trees of any size — handled safely with the right gear",
  "Free on-site quote, full debris cleanup, the Treemarkables guarantee",
];

const areas: [string, string][] = [
  ["Gisborne Central", "City centre & suburbs"],
  ["Kaiti", "Residential & coastal"],
  ["Whataupoko", "Hillside homes"],
  ["Mangapapa", "Rural & lifestyle blocks"],
  ["Te Hapara", "Suburban homes & farms"],
  ["Elgin", "Rural farms & estates"],
  ["Wainui Beach", "Coastal & beach homes"],
  ["Makaraka", "Semi-rural properties"],
  ["Ormond", "Rural & lifestyle blocks"],
  ["Makorori", "Coastal properties"],
];

const faqs: [string, string][] = (EMERGENCY_PAGE.faqs ?? []).map((item) => [item.q, item.a]);

export default function EmergencyTreeRemoval() {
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
        title={EMERGENCY_PAGE.title}
        description={EMERGENCY_PAGE.description}
        keywords="emergency tree removal Gisborne, 24/7 storm damage, fallen tree Gisborne, storm damaged tree, Wairoa emergency arborist, Treemarkables"
        ogTitle={EMERGENCY_PAGE.title}
        ogDescription={EMERGENCY_PAGE.description}
        ogImage="https://www.treemarkables.co.nz/emergency-tree-removal.jpg"
        canonicalUrl="https://www.treemarkables.co.nz/emergency-tree-removal"
      />
      <HeaderV2 />

      <section id="top" className="relative min-h-[100svh] flex items-end overflow-hidden bg-ink">
        <MarketingPicture
          src="/emergency-tree-removal.jpg"
          alt="Emergency tree removal after storm damage in Gisborne"
          sizes="100vw"
          priority
          className="absolute inset-0 block h-full w-full"
          imgClassName="h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/50 to-ink/10" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink/70 via-transparent to-transparent" />
        <div className="relative z-10 w-full max-w-7xl mx-auto px-5 sm:px-8 pb-16 pt-32">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-neon/40 bg-neon/10 px-4 py-1.5 mb-6">
              <span className="h-1.5 w-1.5 rounded-full bg-neon" />
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-neon">24/7 Storm Damage · Gisborne &amp; East Coast</span>
            </div>
            <h1 className="font-display font-bold text-white leading-[0.95] tracking-tight" style={{ fontSize: "clamp(40px,6.5vw,84px)" }}>
              {EMERGENCY_PAGE.h1}
            </h1>
            <p className="mt-6 text-lg md:text-xl text-white/70 max-w-xl leading-relaxed">
              {EMERGENCY_PAGE.lede}
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <a href={`tel:${PHONE}`} onClick={handlePhoneClick} className="inline-flex items-center gap-2 bg-neon text-black font-bold text-base px-7 py-4 rounded-full hover:brightness-95 transition-all shadow-[0_8px_30px_rgba(57,255,20,0.4)]">
                <Phone className="h-5 w-5" /> Call 027 216 6882
              </a>
              <a href="#contact" onClick={(e) => { e.preventDefault(); setIsQuoteOpen(true); }} className="inline-flex items-center gap-2 text-white font-semibold text-base px-7 py-4 rounded-full border border-white/25 hover:bg-white/10 transition-colors backdrop-blur-sm">
                Get a free quote <ArrowRight className="h-5 w-5" />
              </a>
            </div>
            <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
              <div className="flex items-center gap-2">
                <div className="flex">
                  {[...Array(5)].map((_, i) => <Star key={i} className="h-4 w-4 fill-neon text-neon" />)}
                </div>
                <span className="text-sm text-white/80">{MARKETING_REVIEW_CLAIM}</span>
              </div>
              <div className="flex items-center gap-2 text-white/70 text-sm"><Zap className="h-4 w-4 text-neon" /> 24/7 emergency callouts</div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-ink2 border-y border-white/5">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-10 grid grid-cols-2 md:grid-cols-5 gap-8">
          {[
            ["$5M", "Public liability cover"],
            ["NZQ", "Qualified arborists"],
            ["16m", "Bucket truck & climbers"],
            ["24/7", "Emergency response"],
            ["Free", "On-site quotes"],
          ].map(([big, small]) => (
            <div key={small} className="text-center md:text-left">
              <div className="font-display font-bold text-neon" style={{ fontSize: "clamp(26px,3.4vw,40px)" }}>{big}</div>
              <div className="text-sm text-white/60 mt-1">{small}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-paper py-20 md:py-28">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <div className="relative order-1 lg:order-none">
            <div className="absolute -inset-3 rounded-[2rem] bg-neon/15 -z-10" />
            <MarketingPicture
              src="/emergency-tree-removal.jpg"
              alt="Storm-damaged tree after high wind in Gisborne"
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="block"
              imgClassName="rounded-[1.5rem] w-full h-[440px] object-cover shadow-xl"
            />
          </div>
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">Stay clear until we arrive</div>
            <h2 className="font-display font-bold text-ink leading-[1.05] tracking-tight" style={{ fontSize: "clamp(30px,4vw,52px)" }}>
              What to do before we arrive
            </h2>
            <p className="text-mute mt-5 text-lg leading-relaxed">
              Keep people and pets clear of the tree, any hanging limb, and anything that looks like a power line. Do not climb the tree, and do not chainsaw a stem that is under tension or lying on a roof.
            </p>
            <div className="mt-6 rounded-2xl border-l-4 border-neon bg-white p-5 shadow-sm">
              <p className="text-ink/80 leading-relaxed flex gap-3">
                <AlertTriangle className="h-5 w-5 text-forest shrink-0 mt-0.5" />
                <span>
                  <strong className="text-ink">If a tree is on Firstlight Network power lines, stay at least 10 metres back.</strong> Never touch the tree or the lines. Call 111 if there is immediate danger, report the fault to Firstlight Network on 0800 206 207, then call us on 027 216 6882.
                </span>
              </p>
            </div>
            <a href={`tel:${PHONE}`} onClick={handlePhoneClick} className="inline-flex items-center gap-2 mt-8 bg-ink text-white font-bold px-7 py-4 rounded-full hover:bg-ink2 transition-colors">
              Call 24/7 <ArrowRight className="h-5 w-5 text-neon" />
            </a>
          </div>
        </div>
      </section>

      <section className="bg-paper pb-20 md:pb-28">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">Why Treemarkables</div>
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight" style={{ fontSize: "clamp(28px,3.8vw,48px)" }}>
              Why Gisborne homeowners call us after a storm
            </h2>
          </div>
          <div className="grid md:grid-cols-3 gap-5">
            {whyChoose.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="bg-white border border-ink/10 rounded-2xl p-7 shadow-sm">
                <div className="h-14 w-14 rounded-2xl bg-neon flex items-center justify-center mb-5 shadow-[0_8px_30px_rgba(57,255,20,0.3)]">
                  <Icon className="h-6 w-6 text-black" />
                </div>
                <h3 className="font-display font-semibold text-ink text-xl mb-2">{title}</h3>
                <p className="text-mute leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-[#0b1d0b]">
        <div className="flex flex-col md:flex-row min-h-[360px] md:min-h-[460px]">
          <div className="relative w-full min-h-[260px] md:min-h-0 md:w-[48%] flex-shrink-0" style={{ clipPath: "polygon(0 0,93% 0,100% 100%,0 100%)" }}>
            <MarketingPicture src="/cta-drone.jpg" alt="Treemarkables arborist climbing high in a tree" sizes="(min-width: 768px) 48vw, 100vw" className="absolute inset-0 block h-full w-full" imgClassName="h-full w-full object-cover object-center" />
            <div className="absolute inset-0 bg-black/20" />
          </div>
          <div className="flex-1 flex flex-col justify-center px-8 py-14 md:py-0 md:pl-10 md:pr-16 lg:pl-14 lg:pr-24">
            <p className="font-display font-bold mb-8 text-neon" style={{ fontSize: "clamp(28px,3.5vw,52px)" }}>Need a crew on site?</p>
            <div>
              <a href={`tel:${PHONE}`} onClick={handlePhoneClick} className="inline-block bg-neon hover:brightness-95 text-ink font-bold uppercase tracking-[0.12em] px-10 py-4 rounded-md transition text-sm shadow-[0_8px_30px_rgba(57,255,20,0.35)]">
                Call 027 216 6882
              </a>
            </div>
          </div>
        </div>
      </section>

      <RedesignReviews />

      <section className="bg-paper pb-20 md:pb-28">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">Local &amp; equipped</div>
            <h2 className="font-display font-bold text-ink leading-[1.05] tracking-tight" style={{ fontSize: "clamp(30px,4vw,52px)" }}>
              Storm damage, made safe.
            </h2>
            <p className="text-mute mt-5 text-lg leading-relaxed">
              A locally owned crew servicing Gisborne, Tairāwhiti and the wider East Coast. We take the weight off a roof, open a drive, or dismantle a tree that has come down. If a standing tree can be made safe by pruning, we say so.
            </p>
            <ul className="mt-7 space-y-3.5">
              {reliable.map((item) => (
                <li key={item} className="flex gap-3.5">
                  <span className="mt-0.5 h-6 w-6 shrink-0 rounded-full bg-neon/15 border border-neon/40 flex items-center justify-center">
                    <Check className="h-3.5 w-3.5 text-forest" />
                  </span>
                  <span className="text-ink/80">{item}</span>
                </li>
              ))}
            </ul>
            <p className="text-mute mt-6 leading-relaxed">
              Once the site is safe, booked work sits with{" "}
              <Link href="/tree-removal" className="text-forest font-semibold">tree removal</Link>
              {", "}
              <Link href="/tree-pruning" className="text-forest font-semibold">tree pruning</Link>
              {" or "}
              <Link href="/stump-grinding" className="text-forest font-semibold">stump grinding</Link>.
            </p>
            <a href="#contact" onClick={(e) => { e.preventDefault(); setIsQuoteOpen(true); }} className="inline-flex items-center gap-2 mt-8 bg-ink text-white font-bold px-7 py-4 rounded-full hover:bg-ink2 transition-colors">
              Get in touch <ArrowRight className="h-5 w-5 text-neon" />
            </a>
          </div>
          <div className="relative order-first lg:order-last">
            <div className="absolute -inset-3 rounded-[2rem] bg-neon/15 -z-10" />
            <MarketingPicture
              src="/hazardous-tree-removal.jpg"
              alt="Treemarkables crew making a hazardous tree safe in Gisborne"
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="block"
              imgClassName="rounded-[1.5rem] w-full h-[440px] object-cover shadow-xl"
            />
          </div>
        </div>
      </section>

      <section id="areas" className="relative bg-paper py-20 md:py-28 overflow-hidden">
        <div className="absolute -top-32 -left-24 w-96 h-96 rounded-full" style={{ background: "radial-gradient(circle,rgba(57,255,20,0.10),transparent 70%)" }} />
        <div className="relative max-w-7xl mx-auto px-5 sm:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">Where we work</div>
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight inline-block bg-neon rounded-full px-8 py-3" style={{ fontSize: "clamp(28px,3.8vw,48px)" }}>
              Emergency callouts across Tairāwhiti
            </h2>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {areas.map(([t, d]) => (
              <div key={t} className="bg-white border border-ink/10 rounded-2xl p-5 shadow-sm hover:border-neon transition-colors">
                <div className="flex items-center gap-2 mb-1.5">
                  <MapPin className="h-4 w-4 text-forest" />
                  <span className="text-ink font-semibold">{t}</span>
                </div>
                <p className="text-mute text-sm">{d}</p>
              </div>
            ))}
          </div>
          <p className="text-mute text-center mt-8 max-w-3xl mx-auto leading-relaxed">
            {GISBORNE_SERVICE_AREA} See also{" "}
            <Link href="/tree-removal" className="text-forest font-semibold">tree removal</Link>,{" "}
            <Link href="/tree-pruning" className="text-forest font-semibold">tree pruning</Link> and{" "}
            <Link href="/stump-grinding" className="text-forest font-semibold">stump grinding</Link>.
          </p>
        </div>
      </section>

      {(EMERGENCY_PAGE.sections || []).filter((section) => section.heading !== "What to do before we arrive").map((section) => (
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

      {EMERGENCY_PAGE.services && EMERGENCY_PAGE.services.length > 0 && (
        <section className="bg-paper pb-16 md:pb-20">
          <div className="max-w-3xl mx-auto px-5 sm:px-8">
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight" style={{ fontSize: "clamp(28px,3.6vw,44px)" }}>
              {EMERGENCY_PAGE.serviceHeading || "Services"}
            </h2>
            <ul className="mt-6 grid sm:grid-cols-2 gap-3">
              {EMERGENCY_PAGE.services.map((service) => (
                <li key={service.href}>
                  <Link href={service.href} className="flex items-center gap-2 rounded-2xl border border-ink/10 bg-white px-4 py-4 text-ink font-semibold hover:border-neon transition-colors">
                    <ArrowRight className="h-4 w-4 text-forest shrink-0" />
                    {service.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section id="faq" className="bg-paper pb-20 md:pb-28">
        <div className="max-w-3xl mx-auto px-5 sm:px-8">
          <div className="text-center mb-12">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">FAQ</div>
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight" style={{ fontSize: "clamp(28px,3.8vw,48px)" }}>
              {EMERGENCY_PAGE.faqHeading}
            </h2>
          </div>
          <div className="space-y-3">
            {faqs.map(([q, a]) => (
              <details
                key={q}
                className="group bg-white rounded-2xl border border-ink/10 open:border-ink/20 open:shadow-sm transition [&[open]_.faq-plus]:rotate-45"
              >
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

      <section id="contact" className="relative bg-paper py-20 md:py-28 overflow-hidden">
        <div className="relative max-w-7xl mx-auto px-5 sm:px-8 grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <div>
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-forest/70 mb-3">24/7 callout</div>
            <h2 className="font-display font-bold text-ink leading-[1.05] tracking-tight inline-block bg-neon rounded-full px-8 py-4" style={{ fontSize: "clamp(34px,4.8vw,60px)" }}>
              Call us now.
            </h2>
            <p className="text-mute mt-5 text-lg max-w-md leading-relaxed">
              Tell us the address and what the tree is doing. Emergency tree removal is 24/7. Free, no-obligation quotes across Gisborne, Wairoa and the East Coast.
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
