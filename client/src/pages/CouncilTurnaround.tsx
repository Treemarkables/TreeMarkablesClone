import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatNZTime } from "@shared/dateUtils";
import {
  formatDurationCell,
  type CouncilTurnaroundReport,
  type CouncilTurnaroundRow,
  type DurationSummary,
} from "@shared/councilTurnaround";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

interface ReportResponse {
  success: boolean;
  data: CouncilTurnaroundReport;
}

function stamp(iso: string | null): string {
  if (!iso) return "—";
  return formatNZTime(iso, "datetime");
}

function duration(days: number | null, hours: number | null): string {
  return formatDurationCell(days, hours) || "—";
}

function statusLabel(status: string): string {
  return status.replace(/_/g, " ");
}

function Stat({
  label,
  summary,
}: {
  label: string;
  summary: DurationSummary;
}) {
  return (
    <div className="bg-card border border-border rounded-lg p-4" data-testid={`stat-${label}`}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold">
        {summary.count === 0 ? "—" : duration(summary.averageDays, summary.averageHours)}
      </p>
      <p className="text-sm text-muted-foreground">
        {summary.count === 0
          ? "No jobs with both times"
          : `Median ${duration(summary.medianDays, summary.medianHours)} · ${summary.count} jobs`}
      </p>
    </div>
  );
}

function JobFacts({ job }: { job: CouncilTurnaroundRow }) {
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
      <div>
        <dt className="text-muted-foreground">Received</dt>
        <dd>{stamp(job.receivedAt)}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Completed</dt>
        <dd>{stamp(job.completedAt)}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Invoiced</dt>
        <dd>{stamp(job.invoicedAt)}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Paid</dt>
        <dd>{stamp(job.paidAt)}</dd>
      </div>
      <div className="col-span-2">
        <dt className="text-muted-foreground">Received to completed</dt>
        <dd>{duration(job.receivedToCompletedDays, job.receivedToCompletedHours)}</dd>
      </div>
      <div className="col-span-2">
        <dt className="text-muted-foreground">Completed to invoiced</dt>
        <dd>{duration(job.completedToInvoicedDays, job.completedToInvoicedHours)}</dd>
      </div>
      <div className="col-span-2">
        <dt className="text-muted-foreground">Received to invoiced</dt>
        <dd>{duration(job.receivedToInvoicedDays, job.receivedToInvoicedHours)}</dd>
      </div>
    </dl>
  );
}

export default function CouncilTurnaround() {
  const { toast } = useToast();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [downloading, setDownloading] = useState(false);
  const rangeInvalid = from !== "" && to !== "" && from > to;

  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const qs = params.toString();
  const path = `/api/reports/council-turnaround${qs ? `?${qs}` : ""}`;

  const { data, isLoading, isError, error } = useQuery<ReportResponse>({
    queryKey: [path],
    enabled: !rangeInvalid,
  });

  const report = data?.data;

  async function downloadCsv() {
    setDownloading(true);
    try {
      const sep = path.includes("?") ? "&" : "?";
      const res = await fetch(`${path}${sep}format=csv`, { credentials: "include" });
      if (!res.ok) {
        let message = "Couldn't download the CSV";
        try {
          const body = await res.json() as { message?: string };
          if (body.message) message = body.message;
        } catch {
          /* keep the fallback */
        }
        toast({ title: message, variant: "destructive" });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "council-turnaround.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast({ title: "Couldn't download the CSV", variant: "destructive" });
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex flex-col h-full overflow-auto" data-testid="council-turnaround">
      <div className="p-4 md:p-6 space-y-4 max-w-6xl">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="text-2xl font-bold">Council turnaround</h1>
            <p className="text-muted-foreground text-sm mt-1 max-w-xl">
              Gisborne District Council jobs for this account. Times are Pacific/Auckland.
              Received is the work-order email time, or when the job card was created.
              Completed is when the job was marked completed. Invoiced is when the invoice
              was sent, or when it was created if it has not been sent.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={downloadCsv}
            disabled={downloading || rangeInvalid || isLoading || !report}
            data-testid="btn-council-csv"
          >
            {downloading ? "Preparing CSV…" : "Download CSV"}
          </Button>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <Label htmlFor="council-from">From</Label>
            <Input
              id="council-from"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              data-testid="input-council-from"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="council-to">To</Label>
            <Input
              id="council-to"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              data-testid="input-council-to"
            />
          </div>
          {(from || to) && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setFrom("");
                setTo("");
              }}
              data-testid="btn-council-clear-dates"
            >
              All dates
            </Button>
          )}
        </div>

        {rangeInvalid && (
          <p className="text-sm text-destructive" data-testid="council-range-error">
            From must be on or before to.
          </p>
        )}

        {isLoading && <p className="text-sm text-muted-foreground">Loading council jobs…</p>}

        {isError && (
          <p className="text-sm text-destructive" data-testid="council-load-error">
            {error instanceof Error ? error.message : "Couldn't load the council turnaround report."}
          </p>
        )}

        {report && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="bg-card border border-border rounded-lg p-4" data-testid="stat-count">
                <p className="text-sm text-muted-foreground">Jobs</p>
                <p className="mt-1 text-lg font-semibold">{report.count}</p>
                <p className="text-sm text-muted-foreground">{report.open} still open</p>
              </div>
              <Stat label="Received to completed" summary={report.receivedToCompleted} />
              <Stat label="Completed to invoiced" summary={report.completedToInvoiced} />
              <Stat label="Received to invoiced" summary={report.receivedToInvoiced} />
            </div>

            {report.jobs.length === 0 ? (
              <p className="text-sm text-muted-foreground" data-testid="council-empty">
                No Gisborne District Council jobs in this date range.
              </p>
            ) : (
              <>
                <ul className="md:hidden space-y-3" data-testid="council-job-cards">
                  {report.jobs.map((job) => (
                    <li key={job.jobId} className="bg-card border border-border rounded-lg p-4 space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="font-semibold">Job {job.jobNumber}</p>
                        <p className="text-sm text-muted-foreground capitalize">{statusLabel(job.status)}</p>
                      </div>
                      <p className="text-sm">{job.site || "—"}</p>
                      <JobFacts job={job} />
                    </li>
                  ))}
                </ul>

                <div className="hidden md:block overflow-x-auto bg-card border border-border rounded-lg" data-testid="council-job-table">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left">
                        <th className="p-3 font-medium">Job</th>
                        <th className="p-3 font-medium">Site</th>
                        <th className="p-3 font-medium">Received</th>
                        <th className="p-3 font-medium">Completed</th>
                        <th className="p-3 font-medium">Invoiced</th>
                        <th className="p-3 font-medium">Paid</th>
                        <th className="p-3 font-medium">Received to completed</th>
                        <th className="p-3 font-medium">Completed to invoiced</th>
                        <th className="p-3 font-medium">Received to invoiced</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.jobs.map((job) => (
                        <tr key={job.jobId} className="border-b border-border last:border-0 align-top">
                          <td className="p-3 whitespace-nowrap">
                            <div className="font-medium">{job.jobNumber}</div>
                            <div className="text-muted-foreground capitalize">{statusLabel(job.status)}</div>
                          </td>
                          <td className="p-3 min-w-40">{job.site || "—"}</td>
                          <td className="p-3 whitespace-nowrap">{stamp(job.receivedAt)}</td>
                          <td className="p-3 whitespace-nowrap">{stamp(job.completedAt)}</td>
                          <td className="p-3 whitespace-nowrap">{stamp(job.invoicedAt)}</td>
                          <td className="p-3 whitespace-nowrap">{stamp(job.paidAt)}</td>
                          <td className="p-3 whitespace-nowrap">{duration(job.receivedToCompletedDays, job.receivedToCompletedHours)}</td>
                          <td className="p-3 whitespace-nowrap">{duration(job.completedToInvoicedDays, job.completedToInvoicedHours)}</td>
                          <td className="p-3 whitespace-nowrap">{duration(job.receivedToInvoicedDays, job.receivedToInvoicedHours)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
