/**
 * Dispatch-board job deletion.
 *
 * Reuses DELETE /api/jobs/bulk-delete (admin-only, hard delete) — the same
 * endpoint All Jobs and the job-card More menu already call. Single-job
 * delete is the bulk endpoint with a one-id array, matching useJobActions.
 */
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckSquare, Loader2, MoreHorizontal, Trash2, X } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import {
  DISPATCH_JOBS_QUERY_KEY,
  removeDispatchJobsFromCache,
} from "@/lib/dispatchJobsCache";
import { useToast } from "@/hooks/use-toast";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

export type DispatchDeleteJob = {
  id: string;
  jobNumber?: string;
  customerName?: string;
};

type BulkDeleteResult = {
  success?: boolean;
  deleted?: number;
  failed?: number;
  errors?: string[];
  message?: string;
};

type ConfirmState =
  | { kind: "single"; job: DispatchDeleteJob }
  | { kind: "bulk"; jobIds: string[] }
  | null;

function jobLabel(job: DispatchDeleteJob): string {
  const number = job.jobNumber ? `#${job.jobNumber}` : "";
  const name = job.customerName?.trim() || "";
  if (number && name) return `${number} ${name}`;
  return number || name || "this job";
}

export function useDispatchJobDelete(opts: {
  canDelete: boolean;
  visibleJobs: DispatchDeleteJob[];
  onDeleted?: (jobIds: string[]) => void;
}) {
  const { canDelete, visibleJobs, onDeleted } = opts;
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<ConfirmState>(null);

  const visibleIds = useMemo(
    () => visibleJobs.map((job) => job.id),
    [visibleJobs],
  );

  const selectedCount = selectedIds.size;
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  const enterSelectMode = () => {
    if (!canDelete) return;
    setSelectMode(true);
  };

  const toggleJob = (jobId: string, checked?: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const shouldSelect = checked ?? !next.has(jobId);
      if (shouldSelect) next.add(jobId);
      else next.delete(jobId);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedIds(new Set(visibleIds));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const deleteJobs = useMutation({
    mutationFn: async (jobIds: string[]) => {
      const res = await apiRequest("DELETE", "/api/jobs/bulk-delete", { jobIds });
      return (await res.json()) as BulkDeleteResult;
    },
    onSuccess: async (result, jobIds) => {
      await removeDispatchJobsFromCache(jobIds);
      queryClient.invalidateQueries({ queryKey: ["/api/jobs"] });
      queryClient.invalidateQueries({ queryKey: [DISPATCH_JOBS_QUERY_KEY] });
      queryClient.invalidateQueries({ queryKey: ["/api/staff-assignments"] });
      setConfirm(null);
      setSelectedIds(new Set());
      setSelectMode(false);
      onDeleted?.(jobIds);
      if ((result?.failed ?? 0) > 0) {
        toast({
          title: "Some jobs could not be deleted",
          description: `${result.deleted ?? 0} deleted, ${result.failed} failed.${
            result.errors?.length ? ` First error: ${result.errors[0]}` : ""
          }`,
          variant: "destructive",
        });
      }
    },
    onError: (err: Error) => {
      toast({
        title: "Couldn't delete job",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const requestDeleteJob = (job: DispatchDeleteJob) => {
    if (!canDelete) return;
    setConfirm({ kind: "single", job });
  };

  const requestBulkDelete = () => {
    if (!canDelete || selectedIds.size === 0) return;
    setConfirm({ kind: "bulk", jobIds: Array.from(selectedIds) });
  };

  const confirmCount =
    confirm?.kind === "single" ? 1 : confirm?.kind === "bulk" ? confirm.jobIds.length : 0;

  const confirmTitle =
    confirm?.kind === "single"
      ? `Delete ${jobLabel(confirm.job)}?`
      : confirm?.kind === "bulk"
        ? `Delete ${confirm.jobIds.length} ${confirm.jobIds.length === 1 ? "job" : "jobs"}?`
        : "Delete jobs?";

  const confirmDescription =
    confirm?.kind === "single"
      ? "This job will be permanently deleted, including its proposals, quotes, invoices, photos, and diary. This can't be undone."
      : confirm?.kind === "bulk"
        ? `${confirm.jobIds.length} selected ${
            confirm.jobIds.length === 1 ? "job" : "jobs"
          } will be permanently deleted, including proposals, quotes, invoices, photos, and diary entries. This can't be undone.`
        : "";

  const handleConfirm = () => {
    if (!confirm || deleteJobs.isPending) return;
    const jobIds = confirm.kind === "single" ? [confirm.job.id] : confirm.jobIds;
    deleteJobs.mutate(jobIds);
  };

  return {
    canDelete,
    selectMode,
    selectedIds,
    selectedCount,
    allVisibleSelected,
    visibleCount: visibleIds.length,
    isPending: deleteJobs.isPending,
    confirmOpen: confirm !== null,
    confirmTitle,
    confirmDescription,
    confirmCount,
    enterSelectMode,
    exitSelectMode,
    toggleJob,
    selectAllVisible,
    clearSelection,
    requestDeleteJob,
    requestBulkDelete,
    setConfirmOpen: (open: boolean) => {
      if (!open && !deleteJobs.isPending) setConfirm(null);
    },
    handleConfirm,
  };
}

export function DispatchSelectModeButton({
  canDelete,
  selectMode,
  onEnter,
  onExit,
}: {
  canDelete: boolean;
  selectMode: boolean;
  onEnter: () => void;
  onExit: () => void;
}) {
  if (!canDelete) return null;
  if (selectMode) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onExit}
        data-testid="button-dispatch-exit-select"
      >
        Done
      </Button>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onEnter}
      data-testid="button-dispatch-select-mode"
    >
      <CheckSquare className="h-3.5 w-3.5" />
      Select
    </Button>
  );
}

export function DispatchBulkActionBar({
  selectedCount,
  visibleCount,
  allVisibleSelected,
  isPending,
  onSelectAll,
  onClear,
  onBulkDelete,
}: {
  selectedCount: number;
  visibleCount: number;
  allVisibleSelected: boolean;
  isPending: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  onBulkDelete: () => void;
}) {
  return (
    <div
      className="flex flex-col gap-2 rounded-2xl border border-border bg-muted/60 p-2 sm:flex-row sm:items-center sm:justify-between"
      data-testid="dispatch-bulk-action-bar"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="text-sm font-medium"
          data-testid="dispatch-selected-count"
        >
          {selectedCount} selected
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={allVisibleSelected ? onClear : onSelectAll}
          disabled={visibleCount === 0}
          data-testid="button-dispatch-select-all"
        >
          {allVisibleSelected ? "Clear" : `Select all (${visibleCount})`}
        </Button>
        {selectedCount > 0 && !allVisibleSelected && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClear}
            data-testid="button-dispatch-clear-selection"
          >
            Clear
          </Button>
        )}
      </div>
      <Button
        type="button"
        variant="destructive"
        size="sm"
        onClick={onBulkDelete}
        disabled={selectedCount === 0 || isPending}
        data-testid="button-dispatch-bulk-delete"
      >
        <Trash2 className="h-3.5 w-3.5" />
        Delete{selectedCount > 0 ? ` (${selectedCount})` : ""}
      </Button>
    </div>
  );
}

export function DispatchJobSelectCheckbox({
  jobId,
  checked,
  onCheckedChange,
}: {
  jobId: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div
      className="flex h-11 w-11 shrink-0 items-center justify-center md:h-8 md:w-8"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <Checkbox
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
        aria-label="Select job"
        data-testid={`checkbox-dispatch-job-${jobId}`}
        className="h-5 w-5"
      />
    </div>
  );
}

export function DispatchJobOverflowMenu({
  job,
  disabled,
  onDelete,
}: {
  job: DispatchDeleteJob;
  disabled?: boolean;
  onDelete: (job: DispatchDeleteJob) => void;
}) {
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-11 w-11 md:h-8 md:w-8"
          aria-label={`Job actions for ${jobLabel(job)}`}
          data-testid={`button-dispatch-job-menu-${job.id}`}
          disabled={disabled}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onClick={(e) => e.stopPropagation()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DropdownMenuItem
          className="text-red-600 focus:bg-red-50 focus:text-red-700"
          data-testid={`menu-dispatch-delete-job-${job.id}`}
          onClick={(e) => {
            e.stopPropagation();
            onDelete(job);
          }}
        >
          <Trash2 className="h-4 w-4" />
          Delete Job
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    </div>
  );
}

export function DispatchDeleteConfirmDialog({
  open,
  title,
  description,
  pending,
  confirmCount,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  pending: boolean;
  confirmCount: number;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid="dialog-dispatch-delete-jobs">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending} data-testid="button-dispatch-delete-cancel">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            data-testid="button-dispatch-delete-confirm"
            className={cn(buttonVariants({ variant: "destructive" }))}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {pending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Deleting…
              </>
            ) : confirmCount > 1 ? (
              `Delete ${confirmCount} jobs`
            ) : (
              "Delete job"
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function DispatchSelectModeHint({
  selectMode,
  onExit,
}: {
  selectMode: boolean;
  onExit: () => void;
}) {
  if (!selectMode) return null;
  return (
    <div className="flex items-center justify-between gap-2 px-1">
      <p className="text-xs text-muted-foreground">
        Tap jobs to select them, then delete.
      </p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onExit}
        className="md:hidden"
        data-testid="button-dispatch-exit-select-mobile"
      >
        <X className="h-3.5 w-3.5" />
        Done
      </Button>
    </div>
  );
}
