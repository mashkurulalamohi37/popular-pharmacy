import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";

interface CartItem {
  id: string;
  name: string;
  batchNo: string;
  barcode: string;
  expiry: string;
  mrp: number;
  quantity: number;
  discount: number;
  medicineId?: string;
  batchId?: string;
  unitPrice?: number;
  isService?: boolean;
}

interface SaleData {
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  patientId?: string;
  locationId?: string;
  items: CartItem[];
  subtotal: number;
  discountType?: "percentage" | "fixed";
  discountValue?: number;
  discountAmount: number;
  taxType?: "percentage" | "fixed";
  taxValue?: number;
  taxAmount: number;
  grandTotal: number;
  paymentMethod: string;
  amountReceived?: number;
  changeAmount?: number;
  amountDue?: number;
  advanceAmount?: number;
  excessPaymentOption?: "change" | "advance";
}

interface SaleResult {
  id: string;
  invoiceNumber: string;
  customerId?: string | null;
  amountDue?: number;
  customerTotalDue?: number | null;
  advanceApplied?: number;
  advanceSaved?: number;
  changeAmount?: number;
  remainingCustomerAdvance?: number | null;
  paymentStatus?: string;
}

interface SaleApiResponse {
  id: string;
  invoice_number: string;
  customer_id?: string | null;
  amount_due?: number;
  customer_total_due?: number | null;
  advance_applied?: number;
  advance_saved?: number;
  change_amount?: number;
  remaining_customer_advance?: number | null;
  payment_status?: string;
}

export function useSales() {
  const [isLoading, setIsLoading] = useState(false);
  const queryClient = useQueryClient();

  const createSale = async (saleData: SaleData): Promise<SaleResult | null> => {
    setIsLoading(true);

    try {
      const payload = {
        customer_id: saleData.customerId,
        customer_name: saleData.customerName,
        customer_phone: saleData.customerPhone,
        patient_id: saleData.patientId,
        location_id: saleData.locationId,
        items: saleData.items.map((item) => ({
          medicine_id: item.medicineId,
          batch_id: item.batchId,
          name: item.name,
          batch_no: item.batchNo,
          expiry: item.expiry,
          quantity: item.quantity,
          mrp: item.mrp,
          unit_price: item.unitPrice,
          discount: item.discount ?? 0,
          is_service: Boolean(item.isService),
        })),
        subtotal: saleData.subtotal,
        discount_type: saleData.discountType,
        discount_value: saleData.discountValue ?? 0,
        discount_amount: saleData.discountAmount,
        tax_type: saleData.taxType ?? null,
        tax_value: saleData.taxValue ?? 0,
        tax_amount: saleData.taxAmount,
        grand_total: saleData.grandTotal,
        payment_method: saleData.paymentMethod,
        amount_received: saleData.amountReceived,
        change_amount: saleData.changeAmount ?? 0,
        amount_due:
          saleData.amountDue ??
          Math.max(
            0,
            (saleData.grandTotal ?? 0) - (saleData.amountReceived ?? saleData.grandTotal ?? 0)
          ),
        advance_amount: saleData.advanceAmount && saleData.advanceAmount > 0 ? saleData.advanceAmount : undefined,
        excess_payment_option: saleData.excessPaymentOption,
      };

      const result = (await apiClient.post<SaleApiResponse>("/sales", payload)) as SaleApiResponse;
      const invoice =
        result?.invoice_number ?? (result as { invoiceNumber?: string }).invoiceNumber ?? "";
      const saleId = result?.id as string | undefined;

      queryClient.invalidateQueries({ queryKey: ["sales"] });
      queryClient.invalidateQueries({ queryKey: ["sales-history"] });
      queryClient.invalidateQueries({ queryKey: ["reports-sales"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      await queryClient.refetchQueries({
        queryKey: ["sales-history"],
        type: "all",
      });
      queryClient.invalidateQueries({ queryKey: ["batches"] });
      queryClient.invalidateQueries({ queryKey: ["accountsSummary"] });
      queryClient.invalidateQueries({ queryKey: ["recentTransactions"] });
      queryClient.invalidateQueries({ queryKey: ["accountTransactions"] });
      queryClient.invalidateQueries({ queryKey: ["customerDues"] });
      queryClient.invalidateQueries({ queryKey: ["customerAdvanceBalance"] });
      queryClient.invalidateQueries({ queryKey: ["customerAdvanceSummary"] });

      queryClient.refetchQueries({ queryKey: ["accountsSummary"] });
      queryClient.refetchQueries({ queryKey: ["recentTransactions"] });

      return {
        id: saleId ?? "",
        invoiceNumber: invoice,
        customerId: result?.customer_id ?? null,
        amountDue:
          result?.amount_due !== undefined && result?.amount_due !== null
            ? Number(result.amount_due)
            : undefined,
        customerTotalDue:
          result?.customer_total_due !== undefined && result?.customer_total_due !== null
            ? Number(result.customer_total_due)
            : null,
        advanceApplied:
          result?.advance_applied !== undefined && result?.advance_applied !== null
            ? Number(result.advance_applied)
            : undefined,
        advanceSaved:
          result?.advance_saved !== undefined && result?.advance_saved !== null
            ? Number(result.advance_saved)
            : undefined,
        changeAmount:
          result?.change_amount !== undefined && result?.change_amount !== null
            ? Number(result.change_amount)
            : undefined,
        remainingCustomerAdvance:
          result?.remaining_customer_advance !== undefined &&
          result?.remaining_customer_advance !== null
            ? Number(result.remaining_customer_advance)
            : null,
        paymentStatus: result?.payment_status ?? undefined,
      };
    } catch (error: any) {
      console.error("Failed to create sale:", error);
      toast.error("Failed to save sale. Please try again.");
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  return {
    createSale,
    isLoading,
  };
}
