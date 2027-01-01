import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Leaf, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import TurnstileCaptcha, { useCaptchaConfig } from "@/components/TurnstileCaptcha";
import { trackGenerateLead } from "@/lib/marketingTracking";
import { getEnquiryLeadSource } from "@/lib/attribution";

interface AdsQuoteFormProps {
  serviceLabel: string;
  defaultMessage: string;
}

export default function AdsQuoteForm({ serviceLabel, defaultMessage }: AdsQuoteFormProps) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [website, setWebsite] = useState("");
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const { enabled: captchaEnabled } = useCaptchaConfig();

  const mutation = useMutation({
    mutationFn: async () => {
      const trimmedNote = note.trim();
      const response = await apiRequest("POST", "/api/contact", {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        hearAbout: "Google Ads",
        message: trimmedNote || defaultMessage,
        leadSource: getEnquiryLeadSource(),
        website,
        captchaToken,
      });
      return response.json();
    },
    onSuccess: () => {
      trackGenerateLead("Inquiry Form");
      setName("");
      setPhone("");
      setEmail("");
      setNote("");
      setSubmitted(true);
    },
    onError: (error: Error) => {
      setCaptchaReset((c) => c + 1);
      toast({
        title: "Submission failed",
        description:
          error.message ||
          "There was an error sending your inquiry. Please try again or call us directly.",
        variant: "destructive",
      });
    },
  });

  const validate = (): string | null => {
    if (!name.trim()) return "Please enter your name";
    if (!phone.trim()) return "Please enter your phone number";
    if (!email.trim()) return "Please enter your email address";
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) return "Please enter a valid email address";
    if (captchaEnabled && !captchaToken) return "Please complete the security check";
    return null;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const error = validate();
    if (error) {
      toast({
        title: "Check the form",
        description: error,
        variant: "destructive",
      });
      return;
    }
    mutation.mutate();
  };

  if (submitted) {
    return (
      <div
        className="bg-white rounded-2xl shadow-xl border border-ink/10 p-6 text-center"
        data-testid="ads-quote-form-success"
      >
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-neon border-2 border-[#32CD32]">
          <Leaf className="h-6 w-6 text-black" />
        </div>
        <h3 className="text-xl font-semibold text-ink mb-2">Quote request sent</h3>
        <p className="text-mute mb-6">
          Jules will personally reply within 24 hours to confirm we've received your inquiry.
        </p>
        <Button type="button" onClick={() => setSubmitted(false)} data-testid="button-ads-send-another">
          Send another inquiry
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="relative bg-white rounded-2xl shadow-xl border border-ink/10 p-5 sm:p-6"
      data-testid="ads-quote-form"
    >
      <div className="mb-4">
        <h2 className="font-display font-bold text-ink text-xl leading-tight">Get a free quote</h2>
        <p className="text-sm text-mute mt-1">
          {serviceLabel} in Gisborne. We usually come back within 24 hours.
        </p>
      </div>

      <div className="space-y-3">
        <div>
          <label htmlFor="adsQuoteName" className="block text-sm font-medium text-ink mb-1">
            Name *
          </label>
          <Input
            id="adsQuoteName"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            data-testid="input-ads-name"
            required
          />
        </div>
        <div>
          <label htmlFor="adsQuotePhone" className="block text-sm font-medium text-ink mb-1">
            Phone *
          </label>
          <Input
            id="adsQuotePhone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="tel"
            data-testid="input-ads-phone"
            required
          />
        </div>
        <div>
          <label htmlFor="adsQuoteEmail" className="block text-sm font-medium text-ink mb-1">
            Email *
          </label>
          <Input
            id="adsQuoteEmail"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            data-testid="input-ads-email"
            required
          />
        </div>
        <div>
          <label htmlFor="adsQuoteNote" className="block text-sm font-medium text-ink mb-1">
            Suburb or brief note
          </label>
          <Textarea
            id="adsQuoteNote"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Kaiti — large tree over the driveway"
            className="min-h-[72px]"
            data-testid="textarea-ads-note"
          />
        </div>

        <div className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
          <label htmlFor="adsQuoteWebsite">Website</label>
          <input
            id="adsQuoteWebsite"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </div>

        <TurnstileCaptcha onToken={setCaptchaToken} resetSignal={captchaReset} />
      </div>

      <Button
        type="submit"
        disabled={mutation.isPending}
        className="mt-4 w-full bg-neon text-black border-2 border-[#32CD32] font-bold min-h-12"
        data-testid="button-ads-quote-submit"
      >
        {mutation.isPending ? "Sending..." : "Request my free quote"}
      </Button>

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 mt-4 text-xs text-mute">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-forest" />
          Fully insured
        </span>
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-forest" />
          Qualified arborists
        </span>
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-forest" />
          Gisborne local
        </span>
      </div>
    </form>
  );
}
