import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  addressKey,
  defaultSiteAddress,
  isMeaningfulAddress,
  type SiteAddressOption,
} from "@shared/customerSiteAddresses";

const DIFFERENT = "__different";

interface CustomerSiteAddressPickerProps {
  customerId: string;
  /** Leave this job out of the history so the address just saved is not a second copy of itself. */
  excludeJobId?: string;
  value: string;
  onSelect: (address: string) => void;
  /** Focus target for "Different address". */
  addressFieldId?: string;
}

/**
 * Radio list of a client's known sites. Renders nothing when they have fewer
 * than two, so a single-address client stays on the address field alone.
 * The first option (primary, otherwise the most recently used site) is
 * written once when the job does not yet have an address.
 */
export function CustomerSiteAddressPicker({
  customerId,
  excludeJobId,
  value,
  onSelect,
  addressFieldId = "job-site-address",
}: CustomerSiteAddressPickerProps) {
  const [filter, setFilter] = useState("");
  const [forcedCustom, setForcedCustom] = useState(false);
  const appliedForCustomer = useRef<string | null>(null);

  useEffect(() => {
    setFilter("");
    setForcedCustom(false);
    appliedForCustomer.current = null;
  }, [customerId]);

  const query = useQuery<{ success?: boolean; data?: SiteAddressOption[] }>({
    queryKey: ["/api/customers", customerId, "site-addresses", excludeJobId ?? ""],
    enabled: !!customerId,
    staleTime: 60_000,
    queryFn: async () => {
      const params = new URLSearchParams();
      if (excludeJobId) params.set("excludeJobId", excludeJobId);
      const qs = params.toString();
      const res = await apiRequest(
        "GET",
        `/api/customers/${customerId}/site-addresses${qs ? `?${qs}` : ""}`,
      );
      return res.json();
    },
  });

  const options = query.data?.data ?? [];

  useEffect(() => {
    if (!customerId || options.length === 0) return;
    if (appliedForCustomer.current === customerId) return;
    if (isMeaningfulAddress(value)) {
      appliedForCustomer.current = customerId;
      return;
    }
    const next = defaultSiteAddress(options);
    if (!next) return;
    appliedForCustomer.current = customerId;
    onSelect(next);
  }, [customerId, options, value, onSelect]);

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return options;
    return options.filter((option) => {
      const haystack = `${option.label} ${option.address} ${option.detail ?? ""}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [filter, options]);

  if (options.length < 2) return null;

  const matched = options.find((option) => addressKey(option.address) === addressKey(value));
  const selected =
    forcedCustom || (isMeaningfulAddress(value) && !matched)
      ? DIFFERENT
      : matched
        ? addressKey(matched.address)
        : "";

  const choose = (next: string) => {
    if (next === DIFFERENT) {
      setForcedCustom(true);
      const field = document.getElementById(addressFieldId);
      if (field instanceof HTMLInputElement) {
        field.focus();
        field.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    setForcedCustom(false);
    const option = options.find((item) => addressKey(item.address) === next);
    if (option) onSelect(option.address);
  };

  return (
    <fieldset
      className="mt-3 space-y-2"
      data-testid="site-address-picker"
    >
      <legend className="text-[13px] font-semibold text-foreground">
        Which address is this job for?
      </legend>
      {options.length > 6 && (
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search addresses"
          className="w-full bg-card border border-border rounded-lg px-3 py-2 text-[14px] outline-none focus:ring-2 focus:ring-ring"
          data-testid="site-address-filter"
        />
      )}
      <RadioGroup
        value={selected}
        onValueChange={choose}
        className="gap-2 max-h-64 overflow-y-auto"
      >
        {visible.length === 0 ? (
          <p className="text-[13px] text-muted-foreground px-1">No saved addresses match.</p>
        ) : (
          visible.map((option, index) => {
            const key = addressKey(option.address);
            const checked = selected === key;
            return (
              <label
                key={key}
                className={`flex items-start gap-3 rounded-lg border px-3 py-3 min-h-11 cursor-pointer ${
                  checked ? "border-foreground bg-secondary/40" : "border-border bg-card"
                }`}
                data-testid={`site-address-option-${index}`}
              >
                <RadioGroupItem value={key} className="mt-1 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold text-muted-foreground">
                    {option.label}
                  </span>
                  <span className="block text-[14px] text-foreground break-words">
                    {option.address}
                  </span>
                </span>
              </label>
            );
          })
        )}
        <label
          className={`flex items-start gap-3 rounded-lg border px-3 py-3 min-h-11 cursor-pointer ${
            selected === DIFFERENT ? "border-foreground bg-secondary/40" : "border-border bg-card"
          }`}
          data-testid="site-address-different"
        >
          <RadioGroupItem value={DIFFERENT} className="mt-1 shrink-0" />
          <span className="min-w-0">
            <span className="block text-[12px] font-semibold text-muted-foreground">
              Different address
            </span>
            <span className="block text-[14px] text-foreground">
              Type a new address below
            </span>
          </span>
        </label>
      </RadioGroup>
    </fieldset>
  );
}
