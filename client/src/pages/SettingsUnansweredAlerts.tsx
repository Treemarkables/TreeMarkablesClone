import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowLeft, Clock } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  DEFAULT_BUSINESS_HOURS,
  WEEKDAY_KEYS,
  formatWaitingLabel,
  parseBusinessHours,
  type BusinessHours,
  type UnansweredItem,
  type WeekdayKey,
} from "@shared/unansweredAlerts";

type Channel = "email" | "sms" | "both";

interface BusinessSettings {
  id: string;
  unansweredAlertsEnabled?: boolean | null;
  unansweredAlertSlaMinutes?: number | null;
  unansweredAlertChannel?: Channel | null;
  unansweredAlertEmail?: string | null;
  unansweredAlertPhone?: string | null;
  unansweredAlertHours?: unknown;
  businessEmail?: string | null;
  businessPhone?: string | null;
}

interface SettingsResponse {
  success: boolean;
  data: BusinessSettings;
}

interface PreviewResponse {
  success: boolean;
  data: {
    items: UnansweredItem[];
    count: number;
    slaMinutes: number;
    alertsEnabled: boolean;
    withinSendWindow: boolean;
    dryRun: boolean;
    sent: boolean;
  };
}

const DAY_LABELS: Record<WeekdayKey, string> = {
  sun: "Sunday",
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
};

export default function SettingsUnansweredAlerts() {
  const { toast } = useToast();
  const { data, isLoading } = useQuery<SettingsResponse>({
    queryKey: ["/api/business-settings"],
  });
  const settings = data?.data;

  const [enabled, setEnabled] = useState(false);
  const [slaValue, setSlaValue] = useState(2);
  const [slaUnit, setSlaUnit] = useState<"minutes" | "hours">("hours");
  const [channel, setChannel] = useState<Channel>("email");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [hours, setHours] = useState<BusinessHours>(DEFAULT_BUSINESS_HOURS);
  const [preview, setPreview] = useState<PreviewResponse["data"] | null>(null);

  useEffect(() => {
    if (!settings) return;
    setEnabled(!!settings.unansweredAlertsEnabled);
    const minutes = settings.unansweredAlertSlaMinutes ?? 120;
    if (minutes % 60 === 0) {
      setSlaUnit("hours");
      setSlaValue(minutes / 60);
    } else {
      setSlaUnit("minutes");
      setSlaValue(minutes);
    }
    setChannel((settings.unansweredAlertChannel ?? "email") as Channel);
    setEmail(settings.unansweredAlertEmail || settings.businessEmail || "");
    setPhone(settings.unansweredAlertPhone || settings.businessPhone || "");
    setHours(parseBusinessHours(settings.unansweredAlertHours));
  }, [settings]);

  const slaMinutes = slaUnit === "hours" ? Math.round(slaValue * 60) : Math.round(slaValue);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PUT", "/api/business-settings", {
        unansweredAlertsEnabled: enabled,
        unansweredAlertSlaMinutes: slaMinutes,
        unansweredAlertChannel: channel,
        unansweredAlertEmail: email.trim(),
        unansweredAlertPhone: phone.trim(),
        unansweredAlertHours: hours,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/business-settings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/unanswered-alerts"] });
    },
    onError: (err: Error) => {
      toast({
        title: "Couldn't save settings",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  const previewMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/unanswered-alerts/preview");
      return res.json() as Promise<PreviewResponse>;
    },
    onSuccess: (body) => {
      setPreview(body.data);
    },
    onError: (err: Error) => {
      toast({
        title: "Couldn't check unanswered items",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  const updateDay = (key: WeekdayKey, patch: Partial<BusinessHours[WeekdayKey]>) => {
    setHours((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  };

  if (isLoading) {
    return <div className="p-6 text-muted-foreground">Loading settings…</div>;
  }

  const showEmail = channel === "email" || channel === "both";
  const showSms = channel === "sms" || channel === "both";

  return (
    <div className="flex flex-col min-h-full overflow-y-auto p-4 sm:p-6 space-y-6 max-w-2xl">
      <div className="flex items-center gap-3">
        <Link href="/settings">
          <Button variant="ghost" size="icon" aria-label="Back to settings" data-testid="button-back-to-settings">
            <ArrowLeft className="w-4 h-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold">Unanswered alerts</h1>
          <p className="text-sm text-muted-foreground">
            Get a digest when a customer enquiry or inbox message sits without a staff reply. Customers are never messaged from this.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="w-5 h-5" />
            Reply SLA
          </CardTitle>
          <CardDescription>
            Off until you turn it on. The clock only counts the business hours below, in New Zealand time.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-0.5">
              <Label className="text-base">Alert me about unanswered enquiries</Label>
              <p className="text-sm text-muted-foreground">
                Disabled by default. Check Now still lists current items without sending.
              </p>
            </div>
            <Switch
              checked={enabled}
              onCheckedChange={setEnabled}
              data-testid="switch-unanswered-alerts"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="sla-value">Reply within</Label>
              <Input
                id="sla-value"
                type="number"
                min={slaUnit === "hours" ? 1 : 15}
                max={slaUnit === "hours" ? 168 : 10080}
                value={slaValue}
                onChange={(e) => setSlaValue(Number(e.target.value))}
                data-testid="input-unanswered-sla"
              />
            </div>
            <div className="space-y-2">
              <Label>Unit</Label>
              <Select value={slaUnit} onValueChange={(value) => setSlaUnit(value as "minutes" | "hours")}>
                <SelectTrigger data-testid="select-unanswered-sla-unit">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="minutes">Minutes</SelectItem>
                  <SelectItem value="hours">Hours</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Alert channel</Label>
            <Select value={channel} onValueChange={(value) => setChannel(value as Channel)}>
              <SelectTrigger data-testid="select-unanswered-channel">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="email">Email</SelectItem>
                <SelectItem value="sms">SMS</SelectItem>
                <SelectItem value="both">Email and SMS</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {showEmail && (
            <div className="space-y-2">
              <Label htmlFor="alert-email">Alert email</Label>
              <Input
                id="alert-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@example.nz"
                data-testid="input-unanswered-email"
              />
            </div>
          )}

          {showSms && (
            <div className="space-y-2">
              <Label htmlFor="alert-phone">Alert mobile</Label>
              <Input
                id="alert-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="027 000 0000"
                data-testid="input-unanswered-phone"
              />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Business hours</CardTitle>
          <CardDescription>
            Alerts send only inside these hours. Default is weekdays 8:00 AM to 6:00 PM Pacific/Auckland.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {WEEKDAY_KEYS.map((key) => (
            <div key={key} className="grid grid-cols-1 sm:grid-cols-[7rem_1fr_1fr_auto] gap-2 items-center border rounded-lg p-3">
              <Label className="font-medium">{DAY_LABELS[key]}</Label>
              <Input
                type="time"
                value={hours[key].start}
                onChange={(e) => updateDay(key, { start: e.target.value })}
                disabled={!hours[key].enabled}
                aria-label={`${DAY_LABELS[key]} start`}
              />
              <Input
                type="time"
                value={hours[key].end}
                onChange={(e) => updateDay(key, { end: e.target.value })}
                disabled={!hours[key].enabled}
                aria-label={`${DAY_LABELS[key]} end`}
              />
              <div className="flex items-center gap-2 justify-between sm:justify-end">
                <span className="text-sm text-muted-foreground sm:hidden">Open</span>
                <Switch
                  checked={hours[key].enabled}
                  onCheckedChange={(checked) => updateDay(key, { enabled: checked })}
                  data-testid={`switch-unanswered-hours-${key}`}
                />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex flex-col sm:flex-row gap-3">
        <Button
          onClick={() => saveMutation.mutate()}
          disabled={saveMutation.isPending || slaMinutes < 15}
          data-testid="button-save-unanswered-alerts"
        >
          {saveMutation.isPending ? "Saving…" : "Save"}
        </Button>
        <Button
          variant="outline"
          onClick={() => previewMutation.mutate()}
          disabled={previewMutation.isPending}
          data-testid="button-check-unanswered-now"
        >
          {previewMutation.isPending ? "Checking…" : "Check Now"}
        </Button>
      </div>

      {preview && (
        <Card data-testid="unanswered-preview-results">
          <CardHeader>
            <CardTitle>Currently unanswered</CardTitle>
            <CardDescription>
              Preview only — nothing was sent.
              {preview.withinSendWindow ? "" : " Alerts are outside business hours right now."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {preview.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No enquiries are past the reply SLA.</p>
            ) : (
              preview.items.map((item) => (
                <Link key={`${item.kind}-${item.id}`} href={item.href}>
                  <div className="border rounded-lg p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium truncate">{item.title}</p>
                      <Badge variant="secondary">{formatWaitingLabel(item.waitingMinutes)}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground uppercase tracking-wide">{item.source}</p>
                    <p className="text-sm text-muted-foreground">{item.preview}</p>
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
