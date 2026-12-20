import { Phone, Star, Check, Plus, ArrowRight } from "lucide-react";
import HeaderV2 from "@/components/HeaderV2";
import RedesignFooter from "@/components/RedesignFooter";
import RedesignReviews from "@/components/RedesignReviews";
import SEO from "@/components/SEO";
import AdsQuoteForm from "@/components/AdsQuoteForm";
import MarketingPicture from "@/components/MarketingPicture";
import { Button } from "@/components/ui/button";
import { MARKETING_REVIEW_CLAIM, type FaqItem, type MarketingPage } from "@shared/treemarkablesPageCopy";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    gtag_report_conversion?: (url?: string) => boolean;
  }
}

const PHONE = "0272166882";
const PHONE_TEL = "+64272166882";

export interface AdsQuoteHighlight {
  title: string;
  desc: string;
}

export interface AdsQuoteLandingProps {
  page: MarketingPage;
  heroSrc: string;
  heroAlt: string;
  serviceLabel: string;
  defaultMessage: string;
  highlights: AdsQuoteHighlight[];
  persuasionHeading: string;
  persuasionBody: string[];
}

function handlePhoneClick(e: React.MouseEvent) {
  e.preventDefault();
  if (window.gtag) {
    window.gtag("event", "phone_call_click", { event_category: "Contact", event_label: "Phone Number Click" });
  }
  if (window.gtag_report_conversion) {
    window.gtag_report_conversion(`tel:${PHONE}`);
  }
  setTimeout(() => {
    window.location.href = `tel:${PHONE}`;
  }, 100);
}

function scrollToQuoteForm(e: React.MouseEvent) {
  e.preventDefault();
  const el = document.getElementById("quote-form");
  if (!el) return;
  const headerOffset = 88;
  const top = el.getBoundingClientRect().top + window.scrollY - headerOffset;
  window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
}

const TRUST_ITEMS = [
  "NZQ Qualified Arborists",
  "$5M Public Liability Insured",
  "18+ Years Experience",
  "Free On-Site Quotes in Gisborne",
];

export default function AdsQuoteLanding({
  page,
  heroSrc,
  heroAlt,
  serviceLabel,
  defaultMessage,
  highlights,
  persuasionHeading,
  persuasionBody,
}: AdsQuoteLandingProps) {
  const faqs: FaqItem[] = page.faqs ?? [];

  return (
    <div className="scroll-smooth bg-paper text-ink antialiased selection:bg-neon selection:text-black pb-24 md:pb-0">
      <SEO
        title={page.title}
        description={page.description}
        ogTitle={page.title}
        ogDescription={page.description}
        ogImage={`https://www.treemarkables.co.nz${page.ogImage}`}
        canonicalUrl={`https://www.treemarkables.co.nz${page.path}`}
        robots="noindex, nofollow"
      />
      <HeaderV2 />

      <section className="bg-ink text-white pt-20 lg:pt-28 pb-8 md:pb-12">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 grid lg:grid-cols-2 gap-6 lg:gap-12 items-start">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-neon mb-3">
              {serviceLabel} · Gisborne
            </p>
            <h1 className="font-display font-bold text-white leading-[1.05] tracking-tight text-[1.85rem] sm:text-4xl lg:text-5xl">
              {page.h1}
            </h1>
            <p className="mt-3 text-base sm:text-lg text-white/75 leading-relaxed max-w-xl">{page.lede}</p>
            <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-neon/40 bg-neon/10 px-3 py-1.5">
              <span className="flex">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} className="h-3.5 w-3.5 fill-neon text-neon" />
                ))}
              </span>
              <span className="text-sm text-white/90">{MARKETING_REVIEW_CLAIM}</span>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button asChild className="bg-neon text-black font-bold min-h-12 px-6">
                <a href="#quote-form" onClick={scrollToQuoteForm}>
                  Get a free quote <ArrowRight className="h-5 w-5" />
                </a>
              </Button>
              <Button asChild variant="outline" className="border-white/25 text-white font-semibold min-h-12 px-6 bg-transparent">
                <a href={`tel:${PHONE_TEL}`} onClick={handlePhoneClick}>
                  <Phone className="h-5 w-5" /> Call 027 216 6882
                </a>
              </Button>
            </div>
            <ul className="mt-4 grid grid-cols-2 gap-2 lg:hidden">
              {TRUST_ITEMS.map((item) => (
                <li key={item} className="flex items-start gap-1.5 text-white/90">
                  <Check className="h-3.5 w-3.5 text-neon mt-0.5 shrink-0" />
                  <span className="text-xs font-medium leading-snug">{item}</span>
                </li>
              ))}
            </ul>
            <div className="relative mt-5 hidden lg:block h-52 overflow-hidden rounded-2xl">
              <MarketingPicture
                src={heroSrc}
                alt={heroAlt}
                sizes="(min-width: 1024px) 40vw, 100vw"
                priority
                className="absolute inset-0 block h-full w-full"
                imgClassName="h-full w-full object-cover object-center"
              />
            </div>
          </div>
          <div id="quote-form" className="lg:sticky lg:top-28 scroll-mt-24">
            <AdsQuoteForm serviceLabel={serviceLabel} defaultMessage={defaultMessage} />
          </div>
        </div>
      </section>

      <section className="hidden lg:block bg-ink2 border-y border-white/5">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
          {TRUST_ITEMS.map((item) => (
            <div key={item} className="flex items-start gap-2 text-white">
              <Check className="h-4 w-4 text-neon mt-0.5 shrink-0" />
              <span className="text-sm font-medium leading-snug">{item}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="lg:hidden bg-ink px-5 pb-6">
        <div className="relative h-28 overflow-hidden rounded-2xl">
          <MarketingPicture
            src={heroSrc}
            alt={heroAlt}
            sizes="100vw"
            className="absolute inset-0 block h-full w-full"
            imgClassName="h-full w-full object-cover object-center"
          />
        </div>
      </section>

      <RedesignReviews />

      <section className="bg-paper py-14 md:py-20">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <h2 className="font-display font-bold text-ink leading-tight tracking-tight text-3xl md:text-4xl mb-4">
            {persuasionHeading}
          </h2>
          <div className="max-w-3xl space-y-4 text-mute text-lg leading-relaxed">
            {persuasionBody.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
          <div className="mt-10 grid sm:grid-cols-2 gap-4">
            {highlights.map((item) => (
              <div key={item.title} className="bg-white border border-ink/10 rounded-2xl p-5 shadow-sm">
                <h3 className="font-display font-semibold text-ink text-lg mb-2">{item.title}</h3>
                <p className="text-mute text-sm leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {faqs.length > 0 && (
        <section id="faq" className="bg-paper pb-16 md:pb-24">
          <div className="max-w-3xl mx-auto px-5 sm:px-8">
            <h2 className="font-display font-bold text-ink leading-tight tracking-tight text-3xl mb-8 text-center">
              {page.faqHeading || "Questions"}
            </h2>
            <div className="space-y-3">
              {faqs.map((item) => (
                <details
                  key={item.q}
                  className="group bg-white rounded-2xl border border-ink/10 open:border-ink/20 open:shadow-sm transition [&[open]_.faq-plus]:rotate-45"
                >
                  <summary className="cursor-pointer flex items-center justify-between gap-4 p-5 list-none [&::-webkit-details-marker]:hidden">
                    <span className="font-semibold text-ink">{item.q}</span>
                    <span className="faq-plus shrink-0 h-7 w-7 rounded-full bg-paper border border-ink/10 flex items-center justify-center transition-transform">
                      <Plus className="h-4 w-4 text-forest" />
                    </span>
                  </summary>
                  <div className="px-5 pb-5 -mt-1 text-mute leading-relaxed">{item.a}</div>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      <RedesignFooter />

      <div className="md:hidden fixed bottom-0 inset-x-0 z-[90] border-t border-white/10 bg-ink/95 backdrop-blur px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-2 gap-2">
          <Button asChild className="bg-neon text-black font-bold min-h-12">
            <a href={`tel:${PHONE_TEL}`} onClick={handlePhoneClick}>
              <Phone className="h-5 w-5" /> Call 027 216 6882
            </a>
          </Button>
          <Button asChild variant="outline" className="border-white/25 text-white font-bold min-h-12 bg-transparent">
            <a href="#quote-form" onClick={scrollToQuoteForm}>
              Free Quote
            </a>
          </Button>
        </div>
      </div>
    </div>
  );
}
