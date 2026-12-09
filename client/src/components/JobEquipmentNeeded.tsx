/**
 * Equipment needed on a job card. Multi-select from this business's Equipment
 * register, plus free-text gear that is not in the register. Warnings for a
 * double booking or an overdue rego / CoF / WOF / service are shown here and
 * do not block saving.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, X } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  cleanEquipmentSelection,
  selectionFromItems,
  type EquipmentSelection,
  type ResolvedEquipmentItem,
} from "@shared/jobEquipmentLinks";

interface EquipmentRow {
  id: string;
  name: string;
  type?: string | null;
  isActive?: boolean | null;
  registrationNumber?: string | null;
}

interface EquipmentView {
  items: ResolvedEquipmentItem[];
  messages: string[];
}

interface EquipmentResponse {
  success?: boolean;
  data?: EquipmentView;
}

export function JobEquipmentNeeded({
  jobId,
  draft,
  onDraftChange,
  hideHeading = false,
}: {
  jobId?: string;
  draft?: EquipmentSelection;
  onDraftChange?: (next: EquipmentSelection) => void;
  hideHeading?: boolean;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [other, setOther] = useState("");

  const { data: registerData } = useQuery<{ success?: boolean; data?: EquipmentRow[] }>({
    queryKey: ["/api/job-equipment/register"],
  });
  const register = (registerData?.data ?? []).filter((item) => item?.id && item.name);

  const { data: saved, isLoading } = useQuery<EquipmentResponse>({
    queryKey: ["/api/jobs", jobId ?? "", "equipment"],
    enabled: !!jobId,
  });

  const selection: EquipmentSelection = jobId
    ? selectionFromItems(saved?.data?.items ?? [])
    : cleanEquipmentSelection(draft ?? { equipmentIds: [], otherLabels: [] });

  const preview = useQuery<EquipmentResponse>({
    queryKey: [
      "/api/job-equipment/preview",
      selection.equipmentIds.join("|"),
      selection.otherLabels.join("|"),
    ],
    enabled: !jobId && (selection.equipmentIds.length + selection.otherLabels.length) > 0,
    queryFn: async () => {
      const res = await apiRequest("POST", "/api/job-equipment/preview", {
        ...selection,
        jobDates: [],
      });
      return res.json();
    },
  });

  const messages = jobId
    ? saved?.data?.messages ?? []
    : preview.data?.data?.messages ?? [];

  const save = useMutation({
    mutationFn: async (next: EquipmentSelection) => {
      const res = await apiRequest("PUT", `/api/jobs/${jobId}/equipment`, next);
      return res.json() as Promise<EquipmentResponse>;
    },
    onSuccess: (result) => {
      if (!jobId) return;
      queryClient.setQueryData(["/api/jobs", jobId, "equipment"], result);
      queryClient.invalidateQueries({ queryKey: ["/api/job-equipment/warnings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/today-overview"] });
      queryClient.invalidateQueries({ queryKey: ["/api/equipment"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Could not save equipment",
        description: error.message,
        variant: "destructive",
      });
      if (jobId) queryClient.invalidateQueries({ queryKey: ["/api/jobs", jobId, "equipment"] });
    },
  });

  function commit(next: EquipmentSelection) {
    const cleaned = cleanEquipmentSelection(next);
    if (jobId) save.mutate(cleaned);
    else onDraftChange?.(cleaned);
  }

  function toggle(id: string) {
    const equipmentIds = selection.equipmentIds.includes(id)
      ? selection.equipmentIds.filter((existing) => existing !== id)
      : [...selection.equipmentIds, id];
    commit({ equipmentIds, otherLabels: selection.otherLabels });
  }

  function addOther() {
    const label = other.trim();
    if (!label) return;
    commit({ equipmentIds: selection.equipmentIds, otherLabels: [...selection.otherLabels, label] });
    setOther("");
  }

  function removeOther(label: string) {
    commit({
      equipmentIds: selection.equipmentIds,
      otherLabels: selection.otherLabels.filter((existing) => existing !== label),
    });
  }

  const needle = search.trim().toLowerCase();
  const visible = register
    .filter((item) => item.isActive !== false || selection.equipmentIds.includes(item.id))
    .filter((item) => {
      if (!needle) return true;
      const haystack = `${item.name} ${item.registrationNumber ?? ""} ${item.type ?? ""}`.toLowerCase();
      return haystack.includes(needle);
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en"));

  const selectedRows = selection.equipmentIds.map((id) => {
    const row = register.find((item) => item.id === id);
    const savedItem = saved?.data?.items?.find((item) => item.equipmentId === id);
    return { id, label: row?.name || savedItem?.label || "Equipment" };
  });

  return (
    <div className="space-y-2" data-testid="job-equipment-needed">
      {hideHeading ? null : <div className="text-[12.5px] font-semibold">Equipment needed</div>}
      {jobId && isLoading ? (
        <p className="text-sm text-muted-foreground">Loading equipment…</p>
      ) : null}

      {(selectedRows.length > 0 || selection.otherLabels.length > 0) && (
        <div className="flex flex-wrap gap-1.5">
          {selectedRows.map((item) => (
            <button
              key={item.id}
              type="button"
              className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-semibold"
              onClick={() => toggle(item.id)}
              data-testid={`job-equipment-chip-${item.id}`}
            >
              {item.label}
              <X className="h-3 w-3" />
            </button>
          ))}
          {selection.otherLabels.map((label) => (
            <button
              key={label}
              type="button"
              className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-semibold"
              onClick={() => removeOther(label)}
              data-testid={`job-equipment-other-chip-${label}`}
            >
              {label}
              <X className="h-3 w-3" />
            </button>
          ))}
        </div>
      )}

      <Input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search the equipment register"
        className="h-10"
        data-testid="job-equipment-search"
      />
      <div className="max-h-52 overflow-y-auto rounded-md border border-border">
        {visible.length === 0 ? (
          <p className="px-3 py-3 text-sm text-muted-foreground">
            {register.length === 0
              ? "Nothing in the equipment register yet. Add other gear below."
              : "No equipment matches that search."}
          </p>
        ) : (
          visible.map((item) => {
            const checked = selection.equipmentIds.includes(item.id);
            return (
              <label
                key={item.id}
                className="flex min-h-11 items-center gap-3 border-b border-border px-3 py-2 last:border-b-0"
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={() => toggle(item.id)}
                  data-testid={`job-equipment-option-${item.id}`}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{item.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {[item.type?.replace(/_/g, " "), item.registrationNumber ? `Rego ${item.registrationNumber}` : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </label>
            );
          })
        )}
      </div>

      <div className="flex gap-2">
        <Input
          value={other}
          onChange={(event) => setOther(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              addOther();
            }
          }}
          placeholder="Other gear not in the register"
          className="h-10"
          data-testid="job-equipment-other-input"
        />
        <Button type="button" variant="outline" className="h-10 shrink-0" onClick={addOther} data-testid="job-equipment-other-add">
          Add
        </Button>
      </div>

      {messages.length > 0 && (
        <div
          role="status"
          className="space-y-1 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
          data-testid="job-equipment-warnings"
        >
          {messages.map((message) => (
            <p key={message} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{message}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
