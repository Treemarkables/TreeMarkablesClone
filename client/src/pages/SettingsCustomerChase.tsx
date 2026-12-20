import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowLeft, Pause, Play, Search } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DEFAULT_CUSTOMER_CHASE_CONFIG,
  parseCustomerChaseConfig,
  type CustomerChaseConfig,
} from "@shared/customerChase";

interface SettingsResponse {
  success: boolean;
  data: CustomerChaseConfig;
}

interface PreviewItem {
  kind: "quote" | "invoice";
  sourceId: string;
  jobId: string | null;
  customerId: string | null;
  customerName: string | null;
  documentNumber: string;
  nudgeStep: number;
  days: number;
  channel: string;
  subject: string | null;
  message: string;
  recipientEmail: string | null;
  recipientPhone: string | null;
  amountLabel: string;
}

interface PreviewResponse {
  success: boolean;
  data: {
    dryRun: true;
    withinBusinessHours: boolean;
    quoteFollowUpsEnabled: boolean;
    invoiceRemindersEnabled: boolean;
    due: PreviewItem[];
    skipped: Array<{
      kind: "quote" | "invoice";
      sourceId: string;
      jobId: string | null;
      customerName: string | null;
      documentNumber: string;
      reason: string;
    }>;
  };
}

interface CustomerHit {
  id: string;
  name: string;
}

const SKIP_LABELS: Record<string, string> = {
  excluded_customer: "Excluded customer",
  paused_job: "Paused on this job",
  already_sent: "Already sent",
  no_contact: "No email or phone",
  opted_out: "Customer opted out of reminders",
  customer_reply: "Customer already replied",
  accepted: "Quote accepted",
  declined: "Quote declined",
  paid: "Invoice paid",
  lookback: "Older than 120 days",
};

function daysText(days: number[]): string {
  return days.join(", ");
}

function parseDays(value: string, fallback: number[]): number[] {
  const parsed = value
    .split(/[^0-9]+/)
    .map((part) => parseInt(part, 10))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 90);
  const unique = Array.from(new Set(parsed)).sort((a, b) => a - b).slice(0, 5);
  return unique.length > 0 ? unique : fallback;
}

export default function SettingsCustomerChase() {
  const { toast } = useToast();
  const { data, isLoading } = useQuery<SettingsResponse>({
    queryKey: ["/api/customer-chase/settings"],
  });

  const [config, setConfig] = useState<CustomerChaseConfig>(DEFAULT_CUSTOMER_CHASE_CONFIG);
  const [quoteDays, setQuoteDays] = useState("3, 7");
  const [invoiceDays, setInvoiceDays] = useState("7, 14");
  const [patternDraft, setPatternDraft] = useState("Gisborne District Council");
  const [customerQuery, setCustomerQuery] = useState("");
  const [preview, setPreview] = useState<PreviewResponse["data"] | null>(null);

  useEffect(() => {
    if (!data?.data) return;
    const next = parseCustomerChaseConfig(data.data);
    setConfig(next);
    setQuoteDays(daysText(next.quoteNudgeDays));
    setInvoiceDays(daysText(next.invoiceOverdueDays));
  }, [data]);

  const { data: customerHits } = useQuery<CustomerHit[]>({
    queryKey: ["/api/customers", customerQuery],
    enabled: customerQuery.trim().length >= 2,
    queryFn: async () => {
      const res = await fetch(`/api/customers?search=${encodeURIComponent(customerQuery.trim())}`, {
        credentials: "include",
      });
      const body = await res.json();
      const rows = Array.isArray(body) ? body : body?.data ?? [];
      return rows.map((row: { id: string; name: string }) => ({ id: row.id, name: row.name }));
    },
  });

  const excludedCustomers = useQuery<CustomerHit[]>({
    queryKey: ["/api/customers", "chase-excluded", config.excludedCustomerIds.join(",")],
    enabled: config.excludedCustomerIds.length > 0,
    queryFn: async () => {
      const hits: CustomerHit[] = [];
      for (const id of config.excludedCustomerIds) {
        const res = await fetch(`/api/customers/${id}`, { credentials: "include" });
        if (!res.ok) continue;
        const body = await res.json();
        const row = body?.data ?? body;
        if (row?.id && row?.name) hits.push({ id: row.id, name: row.name });
      }
      return hits;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (next: CustomerChaseConfig) => {
      const res = await apiRequest("PUT", "/api/customer-chase/settings", next);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/customer-chase/settings"] });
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
      const res = await apiRequest("GET", "/api/customer-chase/preview");
      return res.json() as Promise<PreviewResponse>;
    },
    onSuccess: (body) => {
      setPreview(body.data);
    },
    onError: (err: Error) => {
      toast({
        title: "Couldn't preview reminders",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  const pauseMutation = useMutation({
    mutationFn: async ({ jobId, paused }: { jobId: string; paused: boolean }) => {
      const res = await apiRequest("POST", `/api/customer-chase/jobs/${jobId}/pause`, { paused });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/customer-chase/settings"] });
      previewMutation.mutate();
    },
    onError: (err: Error) => {
      toast({
        title: "Couldn't update the job pause",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    },
  });

  const excludedLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of excludedCustomers.data ?? []) map.set(row.id, row.name);
    return map;
  }, [excludedCustomers.data]);

  const handleSave = () => {
    const next = parseCustomerChaseConfig({
      ...config,
      quoteNudgeDays: parseDays(quoteDays, [3, 7]),
      invoiceOverdueDays: parseDays(invoiceDays, [7, 14]),
    });
    setConfig(next);
    saveMutation.mutate(next);
  };

  const addCustomer = (customer: CustomerHit) => {
    if (config.excludedCustomerIds.includes(customer.id)) return;
    setConfig({
      ...config,
      excludedCustomerIds: [...config.excludedCustomerIds, customer.id],
    });
    setCustomerQuery("");
  };

  const addPattern = () => {
    const pattern = patternDraft.trim();
    if (!pattern) return;
    if (config.excludedNamePatterns.some((item) => item.toLowerCase() === pattern.toLowerCase())) return;
    setConfig({
      ...config,
      excludedNamePatterns: [...config.excludedNamePatterns, pattern],
    });
    setPatternDraft("");
  };

  if (isLoading) {
    return <div className="p-6 text-muted-foreground">Loading settings…</div>;
  }

  return (
    <div className="flex flex-col min-h-full overflow-y-auto p-4 sm:p-6 space-y-6 max-w-3xl">
      <div className="flex items-start gap-3">
        <Link href="/settings">
          <Button variant="ghost" size="icon" aria-label="Back to settings" data-testid="button-back-to-settings">
            <ArrowLeft className="w-4 h-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Quote and invoice chasers</h1>
          <p className="text-sm text-gray-600">
            Native follow-ups for quiet quotes and overdue invoices. Both stay off until you turn them on.
            Messages use the templates below and are logged on the job card. Nothing is sent outside weekday business hours.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Quote follow-ups</CardTitle>
          <CardDescription>
            Sent quotes that have not been accepted or declined. A customer reply stops later steps.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label className="text-base">Send quote follow-ups automatically</Label>
              <p className="text-sm text-muted-foreground">Off by default. Turning this on lets the hourly job email or text the customer.</p>
            </div>
            <Switch
              checked={config.quoteFollowUpsEnabled}
              onCheckedChange={(checked) => setConfig({ ...config, quoteFollowUpsEnabled: checked })}
              data-testid="switch-quote-chase-enabled"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="quote-nudge-days">Follow up after these days</Label>
            <Input
              id="quote-nudge-days"
              value={quoteDays}
              onChange={(e) => setQuoteDays(e.target.value)}
              className="max-w-[240px]"
              data-testid="input-quote-chase-days"
            />
            <p className="text-xs text-muted-foreground">Default is 3 and 7. Each step is sent once per quote.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Unpaid invoice reminders</CardTitle>
          <CardDescription>
            Sent invoices that are still unpaid after the due date. Paid and cancelled invoices are left alone.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label className="text-base">Send invoice reminders automatically</Label>
              <p className="text-sm text-muted-foreground">Off by default. Days are counted from the invoice due date.</p>
            </div>
            <Switch
              checked={config.invoiceRemindersEnabled}
              onCheckedChange={(checked) => setConfig({ ...config, invoiceRemindersEnabled: checked })}
              data-testid="switch-invoice-chase-enabled"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="invoice-overdue-days">Remind after these overdue days</Label>
            <Input
              id="invoice-overdue-days"
              value={invoiceDays}
              onChange={(e) => setInvoiceDays(e.target.value)}
              className="max-w-[240px]"
              data-testid="input-invoice-chase-days"
            />
            <p className="text-xs text-muted-foreground">Default is 7 and 14 days overdue. Each step is sent once per invoice.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sending rules</CardTitle>
          <CardDescription>
            Weekdays 8:00 AM to 5:00 PM Pacific/Auckland. Preview still works outside those hours.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="chase-channel">Preferred channel</Label>
            <Select
              value={config.channel}
              onValueChange={(value) => setConfig({ ...config, channel: value as CustomerChaseConfig["channel"] })}
            >
              <SelectTrigger id="chase-channel" className="max-w-[220px]" data-testid="select-chase-channel">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="email">Email</SelectItem>
                <SelectItem value="sms">SMS</SelectItem>
                <SelectItem value="both">Email and SMS</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="chase-hours-start">Business hours start</Label>
              <Input
                id="chase-hours-start"
                value={config.hours.start}
                onChange={(e) => setConfig({ ...config, hours: { ...config.hours, start: e.target.value } })}
                data-testid="input-chase-hours-start"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="chase-hours-end">Business hours end</Label>
              <Input
                id="chase-hours-end"
                value={config.hours.end}
                onChange={(e) => setConfig({ ...config, hours: { ...config.hours, end: e.target.value } })}
                data-testid="input-chase-hours-end"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Templates</CardTitle>
          <CardDescription>
            Placeholders: {"{firstName}"}, {"{customerName}"}, {"{quoteNumber}"}, {"{invoiceNumber}"}, {"{amount}"}, {"{dueDate}"}, {"{daysOverdue}"}, {"{daysQuiet}"}, {"{businessName}"}, {"{jobAddress}"}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="quote-email-subject">Quote email subject</Label>
            <Input
              id="quote-email-subject"
              value={config.quoteEmailSubject}
              onChange={(e) => setConfig({ ...config, quoteEmailSubject: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="quote-email-body">Quote email</Label>
            <Textarea
              id="quote-email-body"
              value={config.quoteEmailBody}
              onChange={(e) => setConfig({ ...config, quoteEmailBody: e.target.value })}
              rows={6}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="quote-sms-body">Quote SMS</Label>
            <Textarea
              id="quote-sms-body"
              value={config.quoteSmsBody}
              onChange={(e) => setConfig({ ...config, quoteSmsBody: e.target.value })}
              rows={3}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="invoice-email-subject">Invoice email subject</Label>
            <Input
              id="invoice-email-subject"
              value={config.invoiceEmailSubject}
              onChange={(e) => setConfig({ ...config, invoiceEmailSubject: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="invoice-email-body">Invoice email</Label>
            <Textarea
              id="invoice-email-body"
              value={config.invoiceEmailBody}
              onChange={(e) => setConfig({ ...config, invoiceEmailBody: e.target.value })}
              rows={7}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="invoice-sms-body">Invoice SMS</Label>
            <Textarea
              id="invoice-sms-body"
              value={config.invoiceSmsBody}
              onChange={(e) => setConfig({ ...config, invoiceSmsBody: e.target.value })}
              rows={3}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Excluded customers</CardTitle>
          <CardDescription>
            Council accounts and anyone else who should never get an automatic chase. Name matching is enough for Gisborne District Council.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              value={patternDraft}
              onChange={(e) => setPatternDraft(e.target.value)}
              placeholder="Customer name contains"
              data-testid="input-exclude-name"
            />
            <Button type="button" variant="outline" onClick={addPattern} data-testid="button-add-exclude-name">
              Add name
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {config.excludedNamePatterns.map((pattern) => (
              <Button
                key={pattern}
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setConfig({
                  ...config,
                  excludedNamePatterns: config.excludedNamePatterns.filter((item) => item !== pattern),
                })}
              >
                {pattern} ×
              </Button>
            ))}
          </div>
          <div className="space-y-2">
            <Label htmlFor="exclude-customer-search">Find a customer</Label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
              <Input
                id="exclude-customer-search"
                className="pl-9"
                value={customerQuery}
                onChange={(e) => setCustomerQuery(e.target.value)}
                placeholder="Search customers"
                data-testid="input-exclude-customer-search"
              />
            </div>
            {customerQuery.trim().length >= 2 && (
              <div className="border border-border rounded-lg divide-y">
                {(customerHits ?? []).slice(0, 8).map((customer) => (
                  <Button
                    key={customer.id}
                    type="button"
                    variant="ghost"
                    className="w-full justify-start rounded-none h-11"
                    onClick={() => addCustomer(customer)}
                  >
                    {customer.name}
                  </Button>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-2">
            {config.excludedCustomerIds.map((id) => (
              <div key={id} className="flex items-center justify-between gap-3 border border-border rounded-lg px-3 py-2">
                <span className="text-sm">{excludedLookup.get(id) || id}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfig({
                    ...config,
                    excludedCustomerIds: config.excludedCustomerIds.filter((item) => item !== id),
                  })}
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Preview due reminders</CardTitle>
          <CardDescription>
            Dry run only. This lists who would be contacted next and does not send anything.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => previewMutation.mutate()}
            disabled={previewMutation.isPending}
            data-testid="button-preview-chase"
          >
            {previewMutation.isPending ? "Checking…" : "Preview / Dry Run"}
          </Button>
          {preview && (
            <div className="space-y-4" data-testid="chase-preview-results">
              <p className="text-sm text-muted-foreground">
                {preview.due.length === 0
                  ? "No quotes or invoices would be contacted next."
                  : `${preview.due.length} reminder${preview.due.length === 1 ? "" : "s"} would be sent next.`}
                {!preview.withinBusinessHours ? " Live sending is waiting for weekday business hours." : ""}
                {!preview.quoteFollowUpsEnabled && !preview.invoiceRemindersEnabled
                  ? " Both automations are still off, so the hourly job will not send these."
                  : ""}
              </p>
              <div className="space-y-3">
                {preview.due.map((item) => (
                  <div key={`${item.kind}-${item.sourceId}`} className="border border-border rounded-lg p-3 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                      <div>
                        <p className="font-medium">
                          {item.kind === "invoice" ? "Invoice" : "Quote"} {item.documentNumber}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {item.customerName || "Customer"} · {item.days} days · step {item.nudgeStep} · {item.channel}
                        </p>
                      </div>
                      {item.jobId && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => pauseMutation.mutate({ jobId: item.jobId!, paused: true })}
                          data-testid={`button-pause-job-${item.jobId}`}
                        >
                          <Pause className="w-4 h-4 mr-1" />
                          Pause job
                        </Button>
                      )}
                    </div>
                    {item.subject && <p className="text-sm font-medium">{item.subject}</p>}
                    <p className="text-sm whitespace-pre-wrap">{item.message}</p>
                  </div>
                ))}
              </div>
              {preview.skipped.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Held back</p>
                  {preview.skipped.slice(0, 20).map((item) => (
                    <p key={`${item.kind}-${item.sourceId}-${item.reason}`} className="text-sm text-muted-foreground">
                      {item.kind === "invoice" ? "Invoice" : "Quote"} {item.documentNumber}
                      {item.customerName ? ` · ${item.customerName}` : ""}
                      {" · "}
                      {SKIP_LABELS[item.reason] || item.reason}
                    </p>
                  ))}
                </div>
              )}
              {config.pausedJobIds.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Paused jobs</p>
                  {config.pausedJobIds.map((jobId) => (
                    <div key={jobId} className="flex items-center justify-between gap-3 border border-border rounded-lg px-3 py-2">
                      <span className="text-sm break-all">{jobId}</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => pauseMutation.mutate({ jobId, paused: false })}
                      >
                        <Play className="w-4 h-4 mr-1" />
                        Resume
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-col sm:flex-row gap-3 pb-8">
        <Button
          onClick={handleSave}
          disabled={saveMutation.isPending}
          data-testid="button-save-chase-settings"
        >
          {saveMutation.isPending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
