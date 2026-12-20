import { useCallback, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { LeadSourcePrompt } from "@/components/LeadSourcePrompt";
import {
  LEAD_SOURCE_REQUIRED_CODE,
  quoteSendRequiresLeadSource,
  type QuoteSendLeadSourceCustomer,
  type QuoteSendLeadSourceJob,
} from "@shared/quoteSendLeadSource";
import type { StandardLeadSource } from "@shared/leadSource";
import { useToast } from "@/hooks/use-toast";

type JobPayload = {
  success?: boolean;
  data?: QuoteSendLeadSourceJob & {
    customer?: QuoteSendLeadSourceCustomer;
    customerId?: string | null;
  };
};

export function isLeadSourceRequiredError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const body = (error as { body?: { code?: string } }).body;
  return body?.code === LEAD_SOURCE_REQUIRED_CODE;
}

export function useQuoteLeadSourceSendGate(jobId?: string | null) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const pendingRef = useRef<null | (() => void | Promise<void>)>(null);
  const bypassRef = useRef(false);

  const { data, refetch } = useQuery<JobPayload>({
    queryKey: ["/api/jobs", jobId],
    enabled: !!jobId,
  });
  const job = data?.success ? data.data : undefined;
  const customer = job?.customer ?? null;

  const blocked = !!jobId && !!job && quoteSendRequiresLeadSource({ job, customer });

  const ensureThen = useCallback(
    async (action: () => void | Promise<void>) => {
      if (bypassRef.current) {
        await action();
        return;
      }
      let currentJob = job;
      let currentCustomer = customer;
      if (jobId && !currentJob) {
        const fresh = await refetch();
        currentJob = fresh.data?.success ? fresh.data.data : undefined;
        currentCustomer = currentJob?.customer ?? null;
      }
      if (jobId && currentJob && quoteSendRequiresLeadSource({ job: currentJob, customer: currentCustomer })) {
        pendingRef.current = action;
        setOpen(true);
        return;
      }
      await action();
    },
    [blocked, customer, job, jobId, refetch],
  );

  const onPick = useCallback(
    async (value: StandardLeadSource) => {
      if (!jobId) return;
      try {
        await apiRequest("PATCH", `/api/jobs/${jobId}`, { leadSource: value });
        queryClient.setQueryData(["/api/jobs", jobId], (oldData: JobPayload | undefined) => {
          if (!oldData?.data) return oldData;
          return {
            ...oldData,
            data: {
              ...oldData.data,
              leadSource: value,
              storedLeadSource: value,
            },
          };
        });
        await queryClient.invalidateQueries({ queryKey: ["/api/jobs", jobId] });
        setOpen(false);
        const next = pendingRef.current;
        pendingRef.current = null;
        bypassRef.current = true;
        try {
          await next?.();
        } finally {
          bypassRef.current = false;
        }
      } catch (error) {
        toast({
          title: "Could not save Lead Source",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "destructive",
        });
      }
    },
    [jobId, queryClient, toast],
  );

  const prompt = (
    <LeadSourcePrompt
      open={open}
      required
      onPick={(value) => {
        void onPick(value);
      }}
      onSkip={() => {
        pendingRef.current = null;
        setOpen(false);
      }}
    />
  );

  const handleSendError = useCallback((error: unknown) => {
    if (!isLeadSourceRequiredError(error)) return false;
    setOpen(true);
    return true;
  }, []);

  return { blocked, ensureThen, prompt, handleSendError, openRequiredPrompt: () => setOpen(true) };
}
