import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowLeft, Phone, Bot, Calendar, Clock } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DEFAULT_WEEKDAY_HOURS,
  normalizeWeeklyHours,
  type VoiceAgentAnswerMode,
  type WeeklyHours,
  type WeekdayKey,
} from "@shared/voiceReceptionist";

interface BusinessSettings {
  id: string;
  voiceAgentEnabled?: boolean | null;
  voiceAgentGreeting?: string | null;
  voiceAgentVoice?: string | null;
  voiceAgentExtraInstructions?: string | null;
  voiceAgentMaxMinutes?: number | null;
  voiceAgentAnswerMode?: VoiceAgentAnswerMode | null;
  voiceAgentTimezone?: string | null;
  voiceAgentBusinessHours?: WeeklyHours | null;
  voiceAgentQuoteHours?: WeeklyHours | null;
  voiceAgentSlotMinutes?: number | null;
  voiceAgentTravelBufferMinutes?: number | null;
  voiceAgentUrgentAlertPhone?: string | null;
  voiceAgentServiceAreaNote?: string | null;
  voiceAgentCalendarId?: string | null;
}

interface SettingsResponse {
  success: boolean;
  data: BusinessSettings;
}

interface CalendarStatus {
  connected?: boolean;
  calendarEmail?: string;
  calendarId?: string;
}

const DEFAULT_GREETING =
  "Thanks for calling {businessName}. For a quick quote with our A.I. assistant, press 1. To speak to {ownerName}, press 2.";

const VOICE_OPTIONS = [
  { value: "marin", label: "Marin" },
  { value: "cedar", label: "Cedar" },
  { value: "alloy", label: "Alloy" },
  { value: "echo", label: "Echo" },
  { value: "shimmer", label: "Shimmer" },
];

const DAY_LABELS: Record<WeekdayKey, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

const DISPLAY_DAYS: WeekdayKey[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

function HoursEditor({
  hours,
  onChange,
  disabled,
  idPrefix,
}: {
  hours: WeeklyHours;
  onChange: (next: WeeklyHours) => void;
  disabled: boolean;
  idPrefix: string;
}) {
  return (
    <div className="space-y-2">
      {DISPLAY_DAYS.map((day) => (
        <div key={day} className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 w-32">
            <Checkbox
              id={`${idPrefix}-${day}-enabled`}
              checked={hours[day].enabled}
              disabled={disabled}
              onCheckedChange={(checked) =>
                onChange({
                  ...hours,
                  [day]: { ...hours[day], enabled: checked === true },
                })
              }
            />
            <Label htmlFor={`${idPrefix}-${day}-enabled`}>{DAY_LABELS[day]}</Label>
          </div>
          <Input
            type="time"
            value={hours[day].start}
            disabled={disabled || !hours[day].enabled}
            className="w-[130px]"
            onChange={(e) =>
              onChange({
                ...hours,
                [day]: { ...hours[day], start: e.target.value || "08:00" },
              })
            }
          />
          <span className="text-sm text-muted-foreground">to</span>
          <Input
            type="time"
            value={hours[day].end}
            disabled={disabled || !hours[day].enabled}
            className="w-[130px]"
            onChange={(e) =>
              onChange({
                ...hours,
                [day]: { ...hours[day], end: e.target.value || "17:00" },
              })
            }
          />
        </div>
      ))}
    </div>
  );
}

export default function SettingsVoiceAgent() {
  const { toast } = useToast();

  const { data, isLoading } = useQuery<SettingsResponse>({
    queryKey: ["/api/business-settings"],
  });
  const { data: calendarStatus } = useQuery<CalendarStatus>({
    queryKey: ["/api/google-calendar/status"],
  });

  const settings = data?.data;

  const [enabled, setEnabled] = useState(false);
  const [greeting, setGreeting] = useState(DEFAULT_GREETING);
  const [voice, setVoice] = useState("marin");
  const [extraInstructions, setExtraInstructions] = useState("");
  const [maxMinutes, setMaxMinutes] = useState(10);
  const [answerMode, setAnswerMode] = useState<VoiceAgentAnswerMode>("ivr");
  const [timezone, setTimezone] = useState("Pacific/Auckland");
  const [businessHours, setBusinessHours] = useState<WeeklyHours>(DEFAULT_WEEKDAY_HOURS);
  const [quoteHours, setQuoteHours] = useState<WeeklyHours>(DEFAULT_WEEKDAY_HOURS);
  const [slotMinutes, setSlotMinutes] = useState(30);
  const [travelBuffer, setTravelBuffer] = useState(15);
  const [urgentPhone, setUrgentPhone] = useState("");
  const [serviceArea, setServiceArea] = useState("");
  const [calendarId, setCalendarId] = useState("primary");

  useEffect(() => {
    if (!settings) return;
    setEnabled(settings.voiceAgentEnabled ?? false);
    setGreeting(settings.voiceAgentGreeting ?? DEFAULT_GREETING);
    setVoice(settings.voiceAgentVoice ?? "marin");
    setExtraInstructions(settings.voiceAgentExtraInstructions ?? "");
    setMaxMinutes(settings.voiceAgentMaxMinutes ?? 10);
    setAnswerMode(settings.voiceAgentAnswerMode ?? "ivr");
    setTimezone(settings.voiceAgentTimezone ?? "Pacific/Auckland");
    setBusinessHours(normalizeWeeklyHours(settings.voiceAgentBusinessHours));
    setQuoteHours(normalizeWeeklyHours(settings.voiceAgentQuoteHours));
    setSlotMinutes(settings.voiceAgentSlotMinutes ?? 30);
    setTravelBuffer(settings.voiceAgentTravelBufferMinutes ?? 15);
    setUrgentPhone(settings.voiceAgentUrgentAlertPhone ?? "");
    setServiceArea(settings.voiceAgentServiceAreaNote ?? "");
    setCalendarId(settings.voiceAgentCalendarId ?? "primary");
  }, [settings]);

  const saveMutation = useMutation({
    mutationFn: async (updates: Partial<BusinessSettings>) => {
      const res = await apiRequest("PUT", "/api/business-settings", updates);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/business-settings"] });
    },
    onError: (err: any) => {
      toast({
        title: "Couldn't save settings",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleSave = () => {
    saveMutation.mutate({
      voiceAgentEnabled: enabled,
      voiceAgentGreeting: greeting.trim() || DEFAULT_GREETING,
      voiceAgentVoice: voice,
      voiceAgentExtraInstructions: extraInstructions,
      voiceAgentMaxMinutes: Math.min(Math.max(maxMinutes || 10, 2), 30),
      voiceAgentAnswerMode: enabled ? answerMode : "off",
      voiceAgentTimezone: timezone.trim() || "Pacific/Auckland",
      voiceAgentBusinessHours: businessHours,
      voiceAgentQuoteHours: quoteHours,
      voiceAgentSlotMinutes: Math.min(Math.max(slotMinutes || 30, 15), 120),
      voiceAgentTravelBufferMinutes: Math.min(Math.max(travelBuffer || 0, 0), 120),
      voiceAgentUrgentAlertPhone: urgentPhone.trim(),
      voiceAgentServiceAreaNote: serviceArea.trim(),
      voiceAgentCalendarId: calendarId.trim() || "primary",
    });
  };

  if (isLoading) {
    return <div className="p-6 text-muted-foreground">Loading settings…</div>;
  }

  const receptionistOn = enabled && answerMode !== "off";

  return (
    <div className="flex flex-col min-h-full overflow-y-auto p-6 space-y-6 max-w-2xl">
      <div className="flex items-center gap-3">
        <Link href="/settings">
          <Button variant="ghost" size="icon" data-testid="button-back-to-settings">
            <ArrowLeft className="w-4 h-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">AI Receptionist</h1>
          <p className="text-sm text-gray-600">
            Per-business phone answering, site-visit booking, and after-hours cover.
            Other Inflow businesses can opt in independently.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Phone className="w-5 h-5" />
            Answer mode
          </CardTitle>
          <CardDescription>
            With the assistant off, calls ring straight through exactly as they do today.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label className="text-base">Enable AI receptionist</Label>
              <p className="text-sm text-muted-foreground">
                Turns on the phone assistant for this business only.
              </p>
            </div>
            <Switch
              checked={enabled}
              onCheckedChange={setEnabled}
              data-testid="switch-voice-agent-enabled"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="voice-agent-answer-mode">When to answer</Label>
            <Select
              value={answerMode}
              onValueChange={(value) => setAnswerMode(value as VoiceAgentAnswerMode)}
              disabled={!enabled}
            >
              <SelectTrigger
                id="voice-agent-answer-mode"
                data-testid="select-voice-agent-answer-mode"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="missed_after_hours">Missed calls and after hours</SelectItem>
                <SelectItem value="always">Always answer with the receptionist</SelectItem>
                <SelectItem value="ivr">Call menu (press 1 for AI, press 2 to ring through)</SelectItem>
                <SelectItem value="off">Off — ring through as usual</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Missed calls and after hours rings the business first during opening hours.
              If nobody answers, the receptionist takes the call instead of voicemail.
              Outside those hours, callers go straight to the receptionist.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="voice-agent-greeting">Menu greeting</Label>
            <Textarea
              id="voice-agent-greeting"
              value={greeting}
              onChange={(e) => setGreeting(e.target.value)}
              disabled={!enabled || answerMode !== "ivr"}
              rows={3}
              maxLength={500}
              data-testid="textarea-voice-agent-greeting"
            />
            <p className="text-xs text-muted-foreground">
              Used only in call-menu mode. Available variables:{" "}
              <code className="text-xs bg-muted px-1 py-0.5 rounded">{"{businessName}"}</code>{" "}
              <code className="text-xs bg-muted px-1 py-0.5 rounded">{"{ownerName}"}</code>
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="w-5 h-5" />
            Hours and timezone
          </CardTitle>
          <CardDescription>
            Defaults are Monday to Friday, 8:00 AM to 5:00 PM in the business timezone.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="voice-agent-timezone">Timezone</Label>
            <Input
              id="voice-agent-timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              disabled={!receptionistOn}
              className="max-w-[260px]"
              data-testid="input-voice-agent-timezone"
            />
          </div>
          <div className="space-y-2">
            <Label>Business hours</Label>
            <HoursEditor
              hours={businessHours}
              onChange={setBusinessHours}
              disabled={!receptionistOn}
              idPrefix="business-hours"
            />
          </div>
          <div className="space-y-2">
            <Label>Quote visit hours</Label>
            <p className="text-xs text-muted-foreground">
              Site visits are only offered inside these hours.
            </p>
            <HoursEditor
              hours={quoteHours}
              onChange={setQuoteHours}
              disabled={!receptionistOn}
              idPrefix="quote-hours"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calendar className="w-5 h-5" />
            Site visits
          </CardTitle>
          <CardDescription>
            Bookings go onto the connected Google Calendar. The dispatch board is left unchanged.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="rounded-lg border border-border bg-card p-3 text-sm">
            {calendarStatus?.connected ? (
              <p>
                Google Calendar connected
                {calendarStatus.calendarEmail ? ` as ${calendarStatus.calendarEmail}` : ""}.
                Target calendar: {calendarId || calendarStatus.calendarId || "primary"}.
              </p>
            ) : (
              <p>
                Google Calendar is not connected. The receptionist will capture preferred
                days and times instead of booking a live slot.{" "}
                <Link href="/integrations" className="underline">
                  Connect it in Integrations
                </Link>
                .
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="voice-agent-calendar-id">Target calendar</Label>
            <Input
              id="voice-agent-calendar-id"
              value={calendarId}
              onChange={(e) => setCalendarId(e.target.value)}
              disabled={!receptionistOn}
              placeholder="primary"
              data-testid="input-voice-agent-calendar-id"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="voice-agent-slot-minutes">Slot length (minutes)</Label>
              <Input
                id="voice-agent-slot-minutes"
                type="number"
                min={15}
                max={120}
                value={slotMinutes}
                onChange={(e) => setSlotMinutes(parseInt(e.target.value, 10) || 30)}
                disabled={!receptionistOn}
                data-testid="input-voice-agent-slot-minutes"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="voice-agent-travel-buffer">Travel buffer (minutes)</Label>
              <Input
                id="voice-agent-travel-buffer"
                type="number"
                min={0}
                max={120}
                value={travelBuffer}
                onChange={(e) => setTravelBuffer(parseInt(e.target.value, 10) || 0)}
                disabled={!receptionistOn}
                data-testid="input-voice-agent-travel-buffer"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="voice-agent-service-area">Service area note</Label>
            <Textarea
              id="voice-agent-service-area"
              value={serviceArea}
              onChange={(e) => setServiceArea(e.target.value)}
              disabled={!receptionistOn}
              rows={3}
              maxLength={1000}
              placeholder="e.g. We cover Gisborne city and the East Coast as far as Tolaga Bay."
              data-testid="textarea-voice-agent-service-area"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="voice-agent-urgent-phone">Urgent alert phone number</Label>
            <Input
              id="voice-agent-urgent-phone"
              value={urgentPhone}
              onChange={(e) => setUrgentPhone(e.target.value)}
              disabled={!receptionistOn}
              placeholder="027 xxx xxxx"
              data-testid="input-voice-agent-urgent-phone"
            />
            <p className="text-xs text-muted-foreground">
              Immediate SMS for storm damage, blocked access, power lines, and other hazardous jobs.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bot className="w-5 h-5" />
            Assistant behaviour
          </CardTitle>
          <CardDescription>
            The receptionist collects name, phone, site address, and job details.
            It never quotes prices — a site visit is needed to price the work.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="voice-agent-voice">Voice</Label>
            <Select value={voice} onValueChange={setVoice} disabled={!enabled}>
              <SelectTrigger
                id="voice-agent-voice"
                className="max-w-[220px]"
                data-testid="select-voice-agent-voice"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VOICE_OPTIONS.map((v) => (
                  <SelectItem key={v.value} value={v.value}>
                    {v.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="voice-agent-max-minutes">Maximum call length (minutes)</Label>
            <Input
              id="voice-agent-max-minutes"
              type="number"
              min={2}
              max={30}
              value={maxMinutes}
              onChange={(e) => setMaxMinutes(parseInt(e.target.value, 10) || 10)}
              disabled={!enabled}
              className="max-w-[120px]"
              data-testid="input-voice-agent-max-minutes"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="voice-agent-extra">Extra instructions (optional)</Label>
            <Textarea
              id="voice-agent-extra"
              value={extraInstructions}
              onChange={(e) => setExtraInstructions(e.target.value)}
              disabled={!enabled}
              rows={4}
              maxLength={2000}
              placeholder="e.g. Always ask whether the trees are near power lines."
              data-testid="textarea-voice-agent-extra"
            />
          </div>

          <div className="pt-2">
            <Button
              onClick={handleSave}
              disabled={saveMutation.isPending}
              data-testid="button-save-voice-agent"
            >
              {saveMutation.isPending ? "Saving…" : "Save"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}