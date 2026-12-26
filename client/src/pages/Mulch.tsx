import { useState } from "react";
import { useLocation } from "wouter";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import SEO from "@/components/SEO";
import { MULCH_PAGE } from "@shared/treemarkablesPageCopy";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AddressAutocomplete } from "@/components/AddressAutocomplete";
import { useToast } from "@/hooks/use-toast";
import {
  Droplet,
  Sprout,
  Thermometer,
  Leaf,
  CloudRain,
  Sparkles,
  Play,
  Calculator,
  Plus,
  Minus,
  ArrowRight,
  Loader2,
} from "lucide-react";

const AGED_PRICE = 35;
const DELIVERY_FEE = 80;
const MIN_QTY = 4;
const GST_RATE = 0.15;
const COVERAGE_M2_PER_M3 = 12.5;
const COVERAGE_DEPTH_MM = 80;

const NEON = "#39FF14";

const PRODUCT = {
  name: "Aged Mulch",
  price: AGED_PRICE,
};

const benefits = [
  {
    icon: Droplet,
    title: "Holds Moisture",
    desc: "Stops soil drying out — water less often, even in summer.",
  },
  {
    icon: Sprout,
    title: "Smothers Weeds",
    desc: "Blocks weed seeds from germinating. Less weeding, less spray.",
  },
  {
    icon: Thermometer,
    title: "Protects Roots",
    desc: "Keeps soil cool in summer, warm in winter — happier plants.",
  },
  {
    icon: Leaf,
    title: "Feeds Your Soil",
    desc: "Breaks down into rich organic matter, full of nutrients and microbes.",
  },
  {
    icon: CloudRain,
    title: "Stops Erosion",
    desc: "Holds topsoil in place when heavy rain hits.",
  },
  {
    icon: Sparkles,
    title: "Looks Tidy",
    desc: "Finishes off garden beds — instant kerb appeal.",
  },
];

const presetQuantities = [4, 6, 9, 12];

const clampQty = (n: number) => Math.max(MIN_QTY, Math.min(50, n));
const formatPrice = (n: number) => `$${n.toFixed(2)}`;

export default function Mulch() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [qty, setQty] = useState(6);
  const [address, setAddress] = useState("");
  const [accessNotes, setAccessNotes] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // honeypot — hidden field bots fill in
  const [submitting, setSubmitting] = useState(false);

  const mulchCost = qty * PRODUCT.price;
  const gst = (mulchCost + DELIVERY_FEE) * GST_RATE;
  const total = mulchCost + DELIVERY_FEE + gst;
  const coverage = Math.round(qty * COVERAGE_M2_PER_M3);

  const handleSubmit = async () => {
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    const trimmedEmail = email.trim();
    const trimmedAddress = address.trim();

    if (!trimmedName || !trimmedAddress || (!trimmedPhone && !trimmedEmail)) {
      toast({
        variant: "destructive",
        title: "Missing details",
        description:
          "Please fill in your name, a street address, and either a phone or email so we can confirm your delivery.",
      });
      return;
    }

    setSubmitting(true);
    try {
      // Public session-less endpoint — the order lands in the Inbox as a
      // conversation the operator converts via "Create Job from Lead".
      const res = await fetch("/api/public/mulch-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          phone: trimmedPhone || undefined,
          email: trimmedEmail || undefined,
          address: trimmedAddress,
          accessNotes: accessNotes.trim() || undefined,
          qty,
          website,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || `Submit failed (${res.status})`);
      }

      sessionStorage.setItem(
        "mulchOrderSummary",
        JSON.stringify({
          qty,
          productName: PRODUCT.name,
          pricePerM3: PRODUCT.price,
          deliveryFee: DELIVERY_FEE,
          total,
          coverage,
          customerName: trimmedName,
        }),
      );

      setLocation("/mulch/thanks");
    } catch (err) {
      console.error("Mulch order submit failed:", err);
      toast({
        variant: "destructive",
        title: "Couldn't book your delivery",
        description:
          err instanceof Error
            ? err.message
            : "Something went wrong. Please try again or call us.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background pt-20">
      <SEO
        title={MULCH_PAGE.title}
        description={MULCH_PAGE.description}
        canonicalUrl="https://www.treemarkables.co.nz/mulch"
      />
      <Header />

      {/* Hero */}
      <section className="px-4 py-9 text-center border-b bg-muted/30">
        <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight leading-tight max-w-2xl mx-auto">
          Order{" "}
          <span
            className="px-2 rounded text-black"
            style={{ background: NEON }}
          >
            Mulch
          </span>{" "}
          Delivered
        </h1>
        <p className="text-muted-foreground mt-2 text-sm md:text-base">
          Quality arborist mulch, delivered across Gisborne.
        </p>
        <p className="text-muted-foreground mt-3 text-sm max-w-xl mx-auto">
          If a stump is still in the bed, grind it out first. See{" "}
          <a href="/stump-grinding" className="font-semibold underline underline-offset-2">
            stump grinding Gisborne
          </a>
          . Chips from that job can stay as mulch, or we can take them away.
        </p>
      </section>

      {/* Benefits */}
      <section className="px-4 py-10 border-b">
        <h2 className="text-2xl font-extrabold text-center mb-2 tracking-tight">
          Why{" "}
          <span
            className="px-1.5 rounded text-black"
            style={{ background: NEON }}
          >
            Mulch?
          </span>
        </h2>
        <p className="text-center text-sm text-muted-foreground mb-7 max-w-xl mx-auto">
          A few centimetres of mulch does more for your garden than almost
          anything else you can do.
        </p>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 max-w-3xl mx-auto">
          {benefits.map((b) => (
            <div
              key={b.title}
              className="bg-card border border-border rounded-lg p-4"
            >
              <b.icon className="w-6 h-6 mb-2" />
              <div className="font-bold text-sm">{b.title}</div>
              <div className="text-xs text-muted-foreground leading-snug mt-1">
                {b.desc}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Video */}
      <section className="px-4 py-10 border-b">
        <h2 className="text-2xl font-extrabold text-center mb-2 tracking-tight">
          How It{" "}
          <span
            className="px-1.5 rounded text-black"
            style={{ background: NEON }}
          >
            Works
          </span>
        </h2>
        <p className="text-center text-sm text-muted-foreground mb-7">
          Watch the 60-second walkthrough — from order to delivery.
        </p>
        <div className="relative w-full aspect-video bg-black rounded-xl border-2 border-black overflow-hidden cursor-pointer max-w-xl mx-auto group">
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center shadow-lg transition-transform group-hover:scale-110"
              style={{
                background: NEON,
                boxShadow: "0 4px 20px rgba(57,255,20,0.4)",
              }}
            >
              <Play
                className="w-7 h-7 text-black ml-1"
                fill="currentColor"
              />
            </div>
            <div className="text-white text-xs font-bold tracking-wider uppercase opacity-95 text-center px-5">
              Ordering Mulch with Treemarkables
            </div>
          </div>
          <div className="absolute bottom-3 right-3 bg-black/75 text-white text-[11px] px-2 py-0.5 rounded font-semibold">
            1:00
          </div>
        </div>
        <p className="text-center text-sm text-muted-foreground mt-4">
          See exactly how your mulch gets from our chippers to your driveway.
        </p>
      </section>

      {/* Form */}
      <section className="px-4 py-8 border-b">
        <div className="max-w-xl mx-auto">
          {/* Step 1 — quantity */}
          <div className="mb-9">
            <div className="flex items-center mb-3.5">
              <span
                className="inline-flex w-6 h-6 text-black rounded-full items-center justify-center font-extrabold text-xs mr-2"
                style={{ background: NEON }}
              >
                1
              </span>
              <span className="font-bold text-base">How much mulch?</span>
            </div>
            <div className="flex items-center gap-2 mb-3">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setQty(clampQty(qty - 1))}
                className="h-11 w-10 flex-shrink-0"
                aria-label="Decrease quantity"
              >
                <Minus className="w-5 h-5" />
              </Button>
              <Input
                type="number"
                min={MIN_QTY}
                max={50}
                value={qty}
                onChange={(e) =>
                  setQty(clampQty(parseInt(e.target.value) || MIN_QTY))
                }
                className="flex-1 h-11 border-2 border-black text-center text-xl font-bold"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setQty(clampQty(qty + 1))}
                className="h-11 w-10 flex-shrink-0"
                aria-label="Increase quantity"
              >
                <Plus className="w-5 h-5" />
              </Button>
              <div className="text-xs text-muted-foreground text-center leading-tight flex-shrink-0">
                cubic
                <br />
                metres
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {presetQuantities.map((p) => {
                const isActive = qty === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setQty(p)}
                    className={`px-3 py-1.5 border rounded-full text-xs font-semibold transition-colors ${
                      isActive
                        ? "border-black text-black"
                        : "border-border text-muted-foreground"
                    }`}
                    style={isActive ? { background: NEON } : undefined}
                  >
                    {p} m³
                  </button>
                );
              })}
            </div>

            <div
              className="mt-4 rounded-lg p-3.5 flex gap-3 items-start border-l-[3px]"
              style={{ background: "#f5fff0", borderLeftColor: NEON }}
            >
              <Calculator className="w-5 h-5 mt-0.5 flex-shrink-0 text-black" />
              <div className="text-sm leading-snug">
                <div className="font-bold text-black">
                  Covers about {Math.round(qty * COVERAGE_M2_PER_M3)} m²
                </div>
                <div className="text-xs text-muted-foreground mt-1">
                  Based on an {COVERAGE_DEPTH_MM} mm layer — 1 m³ covers around{" "}
                  {COVERAGE_M2_PER_M3} m². Thick enough to suppress weeds and
                  lock in moisture.
                </div>
              </div>
            </div>
          </div>

          {/* Step 2 — contact */}
          <div className="mb-9">
            <div className="flex items-center mb-3.5">
              <span
                className="inline-flex w-6 h-6 text-black rounded-full items-center justify-center font-extrabold text-xs mr-2"
                style={{ background: NEON }}
              >
                2
              </span>
              <span className="font-bold text-base">Your details</span>
            </div>
            <div className="space-y-2">
              <Input
                placeholder="Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Input
                placeholder="Phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <Input
                placeholder="Email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              {/* Honeypot — real users never see or fill this */}
              <input
                type="text"
                name="website"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="absolute -left-[9999px] h-0 w-0 opacity-0"
              />
            </div>
          </div>

          {/* Step 3 — address */}
          <div>
            <div className="flex items-center mb-3.5">
              <span
                className="inline-flex w-6 h-6 text-black rounded-full items-center justify-center font-extrabold text-xs mr-2"
                style={{ background: NEON }}
              >
                3
              </span>
              <span className="font-bold text-base">Delivery address</span>
            </div>
            <div className="space-y-2">
              <AddressAutocomplete
                value={address}
                onChange={setAddress}
                placeholder="Start typing your address..."
              />
              <Input
                placeholder="Access notes (gate width, tip location)"
                value={accessNotes}
                onChange={(e) => setAccessNotes(e.target.value)}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Summary */}
      <section className="px-4 py-8 bg-muted/30">
        <div className="max-w-xl mx-auto">
          <div className="text-xs uppercase tracking-widest font-bold mb-4">
            Order Summary
          </div>
          <div className="flex justify-between py-2.5 border-b text-sm">
            <span className="text-muted-foreground">Quantity</span>
            <span className="font-semibold">{qty} m³</span>
          </div>
          <div className="flex justify-between py-2.5 border-b text-sm">
            <span className="text-muted-foreground">
              {PRODUCT.name} (${PRODUCT.price}/m³ ex GST)
            </span>
            <span className="font-semibold">{formatPrice(mulchCost)}</span>
          </div>
          <div className="flex justify-between py-2.5 border-b text-sm">
            <span className="text-muted-foreground">Delivery (ex GST)</span>
            <span className="font-semibold">{formatPrice(DELIVERY_FEE)}</span>
          </div>
          <div className="flex justify-between py-2.5 border-b text-sm">
            <span className="text-muted-foreground">GST (15%)</span>
            <span className="font-semibold">{formatPrice(gst)}</span>
          </div>
          <div className="flex justify-between border-t-2 border-black mt-2.5 pt-4 text-2xl font-extrabold">
            <span>Total</span>
            <span>{formatPrice(total)}</span>
          </div>
          <div className="text-[11px] text-muted-foreground/70 text-right mb-4">
            Incl. GST
          </div>

          <Button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="w-full bg-black text-white font-extrabold tracking-wide h-12 text-sm hover:bg-black/85"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Booking...
              </>
            ) : (
              <>
                Book Delivery
                <ArrowRight className="w-4 h-4 ml-1" />
              </>
            )}
          </Button>
          <div className="text-center text-xs text-muted-foreground mt-2">
            No payment now — invoice on delivery
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
