import { useState, useEffect } from "react";
import { Link } from "wouter";
import { Phone, Mail, Menu, ChevronDown, ArrowUpRight } from "lucide-react";
import logoImage from "@assets/logo-11_1775755479888.png";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

declare global {
  interface Window {
    gtag?: (...args: any[]) => void;
    gtag_report_conversion?: (url?: string) => boolean;
  }
}

const PHONE = "0272166882";
const EMAIL = "quotes@treemarkables.nz";
// Base path of the home page. Section links and "Get a quote" hash-jump from here.
const HOME = "/";

const serviceLinks = [
  { href: "/tree-removal", label: "Tree removal Gisborne" },
  { href: "/emergency-tree-removal", label: "Emergency" },
  { href: "/tree-pruning", label: "Tree Pruning" },
  { href: "/stump-grinding", label: "Stump Grinding" },
  { href: "/hedge-trimming", label: "Hedge Trimming" },
  { href: "/mulch", label: "Mulch" },
  { href: "/wairoa", label: "Wairoa" },
  { href: "/east-coast", label: "East Coast" },
];

const sectionLinks = [
  { href: `${HOME}#process`, label: "How we work" },
  { href: `${HOME}#reviews`, label: "Reviews" },
  { href: `${HOME}#faq`, label: "FAQ" },
];

export default function HeaderV2() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", onScroll);
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handlePhoneClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (window.gtag) {
      window.gtag("event", "phone_call_click", { event_category: "Contact", event_label: "Phone Number Click" });
    }
    if (window.gtag_report_conversion) {
      window.gtag_report_conversion(`tel:${PHONE}`);
    }
    // Always open the dialer shortly after — even if the conversion callback is slow/blocked.
    setTimeout(() => {
      window.location.href = `tel:${PHONE}`;
    }, 100);
  };

  return (
    <header
      // iOS Safari kitchen-sink for `position: fixed` losing its pin on
      // scroll-down. Same incantation as the older Header.tsx (which pins
      // correctly on the other marketing pages — Mulch / Contact / Blog):
      //   - duplicate `position: fixed` inline so it wins specificity
      //   - WebkitTransform: translateZ(0) promotes to its own compositor layer
      //   - backfaceVisibility: hidden forces hardware compositing
      //   - z-[100] keeps it above anything else on the page
      style={{
        position: "fixed",
        WebkitTransform: "translateZ(0)",
        transform: "translateZ(0)",
        backfaceVisibility: "hidden",
        WebkitBackfaceVisibility: "hidden",
      }}
      className={`fixed top-0 left-0 right-0 z-[100] transition-[background-color,backdrop-filter,box-shadow,border-color] duration-300 ${
        scrolled
          ? "bg-ink/90 backdrop-blur shadow-lg border-b border-white/10"
          : "bg-gradient-to-b from-ink/60 to-transparent"
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-8">
        <div className="flex items-center justify-between h-16 lg:h-24">
          <Link href={HOME} className="flex items-center shrink-0">
            <img src={logoImage} alt="Treemarkables" className="h-20 lg:h-32 w-auto object-contain" />
          </Link>
          <nav className="hidden lg:flex items-center gap-8">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-1 text-xl font-medium text-white/80 hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 rounded-sm">
                  Services <ChevronDown className="h-4 w-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="bg-ink border-white/10 min-w-[200px] mt-2">
                {serviceLinks.map((s) => (
                  <DropdownMenuItem
                    key={s.href}
                    asChild
                    className="text-base text-white/85 focus:bg-white/10 focus:text-white cursor-pointer"
                  >
                    <Link href={s.href}>{s.label}</Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            {sectionLinks.map((l) => (
              <a
                key={l.href}
                href={l.href}
                className="relative text-xl font-medium text-white/80 hover:text-white transition-colors after:absolute after:left-0 after:-bottom-1 after:h-0.5 after:w-0 after:bg-neon after:transition-all after:duration-300 hover:after:w-full after:content-['']"
              >
                {l.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <a
              href={`tel:${PHONE}`}
              onClick={handlePhoneClick}
              aria-label="Call 027 216 6882"
              className="inline-flex items-center justify-center gap-2 h-10 lg:h-11 w-10 lg:w-auto lg:px-5 rounded-full bg-neon text-black font-bold text-base shadow-[0_4px_18px_rgba(57,255,20,0.35)] hover:brightness-95 transition-all"
            >
              <Phone className="h-5 w-5" />
              <span className="hidden lg:inline">027 216 6882</span>
            </a>
            <a
              href={`mailto:${EMAIL}`}
              aria-label={`Email ${EMAIL}`}
              className="inline-flex items-center justify-center h-10 lg:h-11 w-10 lg:w-11 rounded-full bg-neon text-black shadow-[0_4px_18px_rgba(57,255,20,0.35)] hover:brightness-95 transition-all"
            >
              <Mail className="h-5 w-5" />
            </a>
            <a
              href={`${HOME}#contact`}
              className="hidden sm:inline-flex items-center justify-center gap-1.5 h-10 lg:h-11 px-4 sm:px-5 rounded-full bg-neon text-black font-bold text-base shadow-[0_4px_18px_rgba(57,255,20,0.35)] hover:brightness-95 transition-all"
            >
              Get a quote <ArrowUpRight className="h-5 w-5" />
            </a>
            <button
              className="lg:hidden text-white p-2 -mr-1 shrink-0"
              aria-label="Menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <Menu className="h-7 w-7" />
            </button>
          </div>
        </div>
      </div>
      {menuOpen && (
        <div className="lg:hidden bg-ink border-t border-white/10">
          <div className="px-5 py-4 flex flex-col gap-1">
            <div className="px-3 pt-1 pb-1 text-xs font-semibold uppercase tracking-wider text-white/40">Services</div>
            {serviceLinks.map((s) => (
              <Link
                key={s.href}
                href={s.href}
                onClick={() => setMenuOpen(false)}
                className="px-3 py-3 rounded-lg text-white/90 hover:bg-white/5"
              >
                {s.label}
              </Link>
            ))}
            <div className="h-px bg-white/10 my-2" />
            {sectionLinks.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setMenuOpen(false)}
                className="px-3 py-3 rounded-lg text-white/90 hover:bg-white/5"
              >
                {l.label}
              </a>
            ))}
            <a
              href={`${HOME}#contact`}
              onClick={() => setMenuOpen(false)}
              className="sm:hidden mt-1 inline-flex items-center justify-center gap-1.5 h-11 rounded-full bg-neon text-black font-bold text-base shadow-[0_4px_18px_rgba(57,255,20,0.35)]"
            >
              Get a quote <ArrowUpRight className="h-5 w-5" />
            </a>
            <a href={`tel:${PHONE}`} onClick={handlePhoneClick} className="px-3 py-3 rounded-lg text-neon font-semibold">
              Call 027 216 6882
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
