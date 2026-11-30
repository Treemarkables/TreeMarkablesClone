import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { formatKm, nzCalendarDate } from "@shared/fleetCompliance";

interface RucPurchase {
  id: string;
  licenceEndKm: number;
  cost: string | null;
  purchaseDate: string | null;
  odometerKm: number | null;
  createdAt: string;
}

interface RucHistory {
  purchases: RucPurchase[];
  totalSpendNzd: string;
}

interface RecordedPurchase {
  equipment: {
    rucLicenceEndKm: number | null;
    currentOdometerKm: number | null;
    paysRuc: boolean;
  };
  purchases: RucPurchase[];
  totalSpendNzd: string;
}

function todayInputValue(): string {
  return nzCalendarDate(new Date()) ?? "";
}

function purchaseWhen(row: RucPurchase): string {
  const raw = row.purchaseDate || row.createdAt;
  const nz = raw ? nzCalendarDate(raw) : null;
  if (!nz) return "Date not recorded";
  const [year, month, day] = nz.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${Number(day)} ${months[Number(month) - 1]} ${year}`;
}

export default function RucPurchaseDialog({
  equipmentId,
  equipmentName,
  open,
  onOpenChange,
  onRecorded,
}: {
  equipmentId: string;
  equipmentName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRecorded?: (result: RecordedPurchase) => void;
}) {
  const { toast } = useToast();
  const [licenceEndKm, setLicenceEndKm] = useState("");
  const [cost, setCost] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(todayInputValue);
  const [odometerKm, setOdometerKm] = useState("");

  useEffect(() => {
    if (!open) return;
    setLicenceEndKm("");
    setCost("");
    setPurchaseDate(todayInputValue());
    setOdometerKm("");
  }, [open, equipmentId]);

  const history = useQuery<{ success: boolean; data: RucHistory }>({
    queryKey: ["/api/equipment", equipmentId, "ruc-purchases"],
    enabled: open && !!equipmentId,
  });

  const save = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/equipment/${equipmentId}/ruc-purchases`, {
        licenceEndKm,
        cost: cost.trim() || null,
        purchaseDate: purchaseDate || null,
        odometerKm: odometerKm.trim() || null,
      });
      return res.json() as Promise<{ success: boolean; data: RecordedPurchase }>;
    },
    onSuccess: (body) => {
      queryClient.invalidateQueries({ queryKey: ["/api/equipment"] });
      queryClient.invalidateQueries({ queryKey: ["/api/equipment", equipmentId, "ruc-purchases"] });
      queryClient.invalidateQueries({ queryKey: ["/api/today-overview"] });
      onRecorded?.(body.data);
      setLicenceEndKm("");
      setCost("");
      setOdometerKm("");
    },
    onError: (error: Error) => {
      toast({
        variant: "destructive",
        title: "Couldn't record the RUC purchase",
        description: error.message || "Please try again.",
      });
    },
  });

  const purchases = history.data?.data.purchases ?? [];
  const total = history.data?.data.totalSpendNzd ?? "0.00";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto p-4 sm:p-6" data-testid="dialog-ruc-purchase">
        <DialogHeader>
          <DialogTitle>Record RUC purchase</DialogTitle>
          <p className="text-sm text-muted-foreground">{equipmentName}</p>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="ruc-licence-end">New licence end (km)</Label>
            <Input
              id="ruc-licence-end"
              type="number"
              min={0}
              step={1}
              required
              value={licenceEndKm}
              onChange={(event) => setLicenceEndKm(event.target.value)}
              placeholder="160000"
              data-testid="input-ruc-purchase-end"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="ruc-cost">Cost (NZD, optional)</Label>
              <Input
                id="ruc-cost"
                type="number"
                min={0}
                step="0.01"
                value={cost}
                onChange={(event) => setCost(event.target.value)}
                placeholder="245.50"
                data-testid="input-ruc-purchase-cost"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ruc-date">Purchase date (optional)</Label>
              <Input
                id="ruc-date"
                type="date"
                value={purchaseDate}
                onChange={(event) => setPurchaseDate(event.target.value)}
                data-testid="input-ruc-purchase-date"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="ruc-odo">Odometer reading (km, optional)</Label>
            <Input
              id="ruc-odo"
              type="number"
              min={0}
              step={1}
              value={odometerKm}
              onChange={(event) => setOdometerKm(event.target.value)}
              placeholder="151200"
              data-testid="input-ruc-purchase-odometer"
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={save.isPending} data-testid="button-save-ruc-purchase">
              {save.isPending ? "Saving..." : "Save purchase"}
            </Button>
          </div>
        </form>

        <div className="border-t pt-4 space-y-2" data-testid="ruc-purchase-history">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-medium">Purchase history</p>
            <p className="text-sm text-muted-foreground" data-testid="ruc-total-spend">
              Total spend ${total} NZD
            </p>
          </div>
          {history.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading</p>
          ) : purchases.length === 0 ? (
            <p className="text-sm text-muted-foreground">No RUC purchases recorded yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {purchases.map((row) => (
                <li key={row.id} className="py-2 text-sm" data-testid={`ruc-purchase-${row.id}`}>
                  <p className="font-medium">Licence to {formatKm(row.licenceEndKm)} km</p>
                  <p className="text-muted-foreground">
                    {purchaseWhen(row)}
                    {row.cost != null ? ` · $${Number(row.cost).toFixed(2)} NZD` : ""}
                    {row.odometerKm != null ? ` · odometer ${formatKm(row.odometerKm)} km` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
