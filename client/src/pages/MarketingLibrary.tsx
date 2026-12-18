import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Download, ImageIcon, Loader2, RefreshCw } from "lucide-react";
import { formatNZTime } from "@shared/dateUtils";
import type { MarketingLibraryListItem, MarketingLibraryStatus } from "@shared/marketingLibrary";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";

const STATUSES: MarketingLibraryStatus[] = ["new", "approved", "used"];

function photoSrc(url: string): string {
  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.pathname.startsWith("/objects/photos/") || parsed.pathname.startsWith("/photos/")) {
      return `${parsed.pathname}${parsed.search}`;
    }
  } catch {
    return url;
  }
  return url;
}

function statusLabel(status: MarketingLibraryStatus): string {
  if (status === "new") return "New";
  if (status === "approved") return "Approved";
  return "Used";
}

async function readError(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => ({}));
  return typeof body.message === "string" ? body.message : fallback;
}

export default function MarketingLibrary() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<MarketingLibraryStatus | "all">("all");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const libraryQuery = useQuery({
    queryKey: ["/api/ops/marketing-library"],
    queryFn: async () => {
      const response = await fetch("/api/ops/marketing-library", { credentials: "include" });
      if (!response.ok) throw new Error(await readError(response, "Could not load the marketing library"));
      const body = await response.json() as { data?: { items?: MarketingLibraryListItem[] } };
      return body.data?.items ?? [];
    },
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/ops/marketing-library"] });
  };

  const saveCaption = useMutation({
    mutationFn: async ({ id, caption }: { id: string; caption: string }) => {
      const response = await apiRequest("PATCH", `/api/marketing-library/${id}`, { caption });
      return response.json() as Promise<{ data: MarketingLibraryListItem }>;
    },
    onSuccess: (_data, variables) => {
      setDrafts((current) => {
        const next = { ...current };
        delete next[variables.id];
        return next;
      });
      refresh();
    },
    onError: (error: Error) => {
      toast({
        title: "Could not save the caption",
        description: error.message,
        variant: "destructive",
      });
    },
    onSettled: () => setBusyId(null),
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: MarketingLibraryStatus }) => {
      const response = await apiRequest("PATCH", `/api/marketing-library/${id}`, { status });
      return response.json();
    },
    onSuccess: () => refresh(),
    onError: (error: Error) => {
      toast({
        title: "Could not update the status",
        description: error.message,
        variant: "destructive",
      });
    },
    onSettled: () => setBusyId(null),
  });

  const regenerate = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest("POST", `/api/marketing-library/${id}/regenerate`);
      return response.json() as Promise<{ data: MarketingLibraryListItem }>;
    },
    onSuccess: (body) => {
      setDrafts((current) => {
        const next = { ...current };
        delete next[body.data.id];
        return next;
      });
      refresh();
    },
    onError: (error: Error) => {
      toast({
        title: "Could not regenerate the caption",
        description: error.message,
        variant: "destructive",
      });
    },
    onSettled: () => setBusyId(null),
  });

  const items = (libraryQuery.data ?? []).filter((item) => filter === "all" || item.status === filter);

  return (
    <div className="px-4 md:px-6 lg:px-8 pt-6 pb-16">
      <div className="mb-6 max-w-3xl">
        <h1 className="text-2xl font-semibold mb-1">Marketing Library</h1>
        <p className="text-sm text-muted-foreground">
          Branded before-and-after images made from job photos. Each caption is the work type and suburb. Download a copy for ads. Nothing on this page is published.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap gap-2" data-testid="marketing-library-filters">
        {(["all", ...STATUSES] as const).map((value) => (
          <Button
            key={value}
            type="button"
            variant={filter === value ? "default" : "outline"}
            className="h-11"
            onClick={() => setFilter(value)}
            data-testid={`filter-marketing-${value}`}
          >
            {value === "all" ? "All" : statusLabel(value)}
          </Button>
        ))}
      </div>

      {libraryQuery.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-12">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading marketing images
        </div>
      ) : libraryQuery.isError ? (
        <div className="rounded-lg border border-border bg-card p-4 text-sm" data-testid="marketing-library-error">
          <p>{libraryQuery.error instanceof Error ? libraryQuery.error.message : "Could not load the marketing library"}</p>
          <Button type="button" variant="outline" className="mt-3 h-11" onClick={() => libraryQuery.refetch()}>
            Try again
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center" data-testid="marketing-library-empty">
          <ImageIcon className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            No marketing images yet. On a job card, open Photos and mark one photo Before and one photo After.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const caption = drafts[item.id] ?? item.caption;
            const pending = busyId === item.id;
            return (
              <article
                key={item.id}
                className="overflow-hidden rounded-lg border border-border bg-card"
                data-testid={`marketing-item-${item.id}`}
              >
                <div className="flex flex-col md:flex-row">
                  <img
                    src={photoSrc(item.images.sideBySide)}
                    alt={`${item.workType}${item.suburb ? ` in ${item.suburb}` : ""}`}
                    className="w-full md:w-[360px] md:shrink-0 bg-muted object-contain max-h-[420px]"
                  />
                  <div className="min-w-0 flex-1 p-4 space-y-3">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <Link href={`/dispatch?job=${encodeURIComponent(item.jobId)}`} className="font-semibold hover:underline">
                        Job {item.jobNumber || item.jobId}
                      </Link>
                      <span className="text-sm text-muted-foreground">{formatNZTime(item.createdAt, "date")}</span>
                    </div>
                    <p className="text-sm">
                      <span className="font-medium">{item.workType || "Work"}</span>
                      {item.suburb ? <span className="text-muted-foreground"> · {item.suburb}</span> : null}
                    </p>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Status">
                      {STATUSES.map((status) => (
                        <Button
                          key={status}
                          type="button"
                          variant={item.status === status ? "default" : "outline"}
                          className="h-11"
                          disabled={pending}
                          onClick={() => {
                            if (item.status === status) return;
                            setBusyId(item.id);
                            setStatus.mutate({ id: item.id, status });
                          }}
                          data-testid={`status-${item.id}-${status}`}
                        >
                          {statusLabel(status)}
                        </Button>
                      ))}
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground" htmlFor={`caption-${item.id}`}>Caption</label>
                      <Textarea
                        id={`caption-${item.id}`}
                        value={caption}
                        onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: event.target.value }))}
                        className="mt-1 min-h-20"
                        data-testid={`caption-${item.id}`}
                      />
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          className="h-11"
                          disabled={pending || caption.trim() === item.caption}
                          onClick={() => {
                            setBusyId(item.id);
                            saveCaption.mutate({ id: item.id, caption });
                          }}
                          data-testid={`save-caption-${item.id}`}
                        >
                          Save caption
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-11"
                          disabled={pending}
                          onClick={() => {
                            setBusyId(item.id);
                            regenerate.mutate(item.id);
                          }}
                          data-testid={`regenerate-caption-${item.id}`}
                        >
                          <RefreshCw className="h-4 w-4" />
                          Regenerate
                        </Button>
                      </div>
                    </div>
                    <div className="flex gap-3">
                      <figure className="w-20">
                        <img src={photoSrc(item.images.beforeOriginal)} alt="Before photo" className="h-20 w-20 rounded-md object-cover bg-muted" />
                        <figcaption className="mt-1 text-[11px] text-muted-foreground">Before</figcaption>
                      </figure>
                      <figure className="w-20">
                        <img src={photoSrc(item.images.afterOriginal)} alt="After photo" className="h-20 w-20 rounded-md object-cover bg-muted" />
                        <figcaption className="mt-1 text-[11px] text-muted-foreground">After</figcaption>
                      </figure>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
                      <Button type="button" variant="outline" className="h-11" asChild>
                        <a href={photoSrc(item.images.sideBySide)} download={`job-${item.jobNumber}-before-after-side.jpg`}>
                          <Download className="h-4 w-4" />
                          Side by side
                        </a>
                      </Button>
                      <Button type="button" variant="outline" className="h-11" asChild>
                        <a href={photoSrc(item.images.stacked)} download={`job-${item.jobNumber}-before-after-stacked.jpg`}>
                          <Download className="h-4 w-4" />
                          Stacked
                        </a>
                      </Button>
                      <Button type="button" variant="outline" className="h-11" asChild>
                        <a href={photoSrc(item.images.beforeOriginal)} download={`job-${item.jobNumber}-before.jpg`}>
                          <Download className="h-4 w-4" />
                          Before original
                        </a>
                      </Button>
                      <Button type="button" variant="outline" className="h-11" asChild>
                        <a href={photoSrc(item.images.afterOriginal)} download={`job-${item.jobNumber}-after.jpg`}>
                          <Download className="h-4 w-4" />
                          After original
                        </a>
                      </Button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
