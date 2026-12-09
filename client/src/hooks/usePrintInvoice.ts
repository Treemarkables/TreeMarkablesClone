import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { printInvoice } from "@/lib/printInvoice";

export function usePrintInvoice() {
  const { toast } = useToast();
  const [printingId, setPrintingId] = useState<string | null>(null);

  const printInvoiceById = async (invoiceId: string, invoiceNumber?: string | null) => {
    setPrintingId(invoiceId);
    try {
      const result = await printInvoice(invoiceId, { invoiceNumber });
      if (!result.ok) {
        toast({
          title: "Couldn't print invoice",
          description: result.message,
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Couldn't print invoice",
        description: "Could not prepare the invoice. Please try again.",
        variant: "destructive",
      });
    } finally {
      setPrintingId(null);
    }
  };

  return { printInvoiceById, printingId };
}
