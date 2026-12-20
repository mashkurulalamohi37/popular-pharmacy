import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { apiClient } from "@/lib/api-client";
import { workflowStatusLabel } from "@/lib/document-workflow";
import {
  GrnPrintDocument,
  type GrnPrintData,
} from "@/components/reports/GrnPrintDocument";

export default function ReceiveApprovePrint() {
  const [searchParams] = useSearchParams();
  const grnId = searchParams.get("id");
  const statusFilter = searchParams.get("status") || "approved";

  const {
    data: singleGRN,
    isLoading: isLoadingSingle,
    isError: isSingleError,
    error: singleError,
  } = useQuery<GrnPrintData>({
    queryKey: ["grn-approve-print", grnId],
    queryFn: async () => {
      if (!grnId) return null;
      return apiClient.get<GrnPrintData>(`/stock/grn/${grnId}`);
    },
    enabled: !!grnId,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const { data: allGRNs = [], isLoading: isLoadingAll } = useQuery<GrnPrintData[]>({
    queryKey: ["grns-approve-print", statusFilter],
    queryFn: async () => {
      return apiClient.get<GrnPrintData[]>(`/stock/grn?status=${statusFilter}`);
    },
    enabled: !grnId,
    staleTime: 0,
    refetchOnMount: "always",
  });

  useEffect(() => {
    if (grnId && !isLoadingSingle && singleGRN && !isSingleError) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
    if (!grnId && !isLoadingAll && allGRNs.length > 0) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
  }, [isLoadingSingle, isLoadingAll, singleGRN, allGRNs, grnId, isSingleError]);

  const now = format(new Date(), "dd/MM/yy, h:mm a");

  if (grnId && isSingleError) {
    const message =
      singleError instanceof Error ? singleError.message : "Failed to load GRN";
    return (
      <div className="p-8 text-center text-sm text-destructive">
        Could not load GRN report: {message}
      </div>
    );
  }

  if (grnId && singleGRN) {
    return (
      <GrnPrintDocument
        grn={singleGRN}
        title="Goods Receipt Note (GRN) Report"
      />
    );
  }

  if (!grnId && allGRNs.length > 0) {
    return (
      <div className="p-8 text-sm print:p-4 font-sans">
        <div className="mb-6">
          <div className="flex justify-between items-center mb-4">
            <h1 className="text-2xl font-bold">Approved GRN Report</h1>
            <div className="text-xs">{now}</div>
          </div>

          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100">
                <th className="border px-2 py-2 text-left">SL</th>
                <th className="border px-2 py-2 text-left">GRN Number</th>
                <th className="border px-2 py-2 text-left">Type</th>
                <th className="border px-2 py-2 text-left">Status</th>
                <th className="border px-2 py-2 text-left">Supplier</th>
                <th className="border px-2 py-2 text-left">Location</th>
                <th className="border px-2 py-2 text-left">PO Number</th>
                <th className="border px-2 py-2 text-left">Invoice No</th>
                <th className="border px-2 py-2 text-left">Date</th>
                <th className="border px-2 py-2 text-right">Total Amount</th>
              </tr>
            </thead>
            <tbody>
              {allGRNs.map((grn, idx) => (
                <tr key={grn.grn_number}>
                  <td className="border px-2 py-2">{idx + 1}</td>
                  <td className="border px-2 py-2 font-medium">{grn.grn_number}</td>
                  <td className="border px-2 py-2">{grn.grn_type || "General Purchase"}</td>
                  <td className="border px-2 py-2">
                    {workflowStatusLabel(grn.status)}
                  </td>
                  <td className="border px-2 py-2">{grn.supplier_name || "—"}</td>
                  <td className="border px-2 py-2">{grn.location_name || "—"}</td>
                  <td className="border px-2 py-2">{grn.po_number?.trim() || "Direct"}</td>
                  <td className="border px-2 py-2">{grn.invoice_number || "—"}</td>
                  <td className="border px-2 py-2">
                    {format(new Date(grn.created_at), "dd/MM/yyyy")}
                  </td>
                  <td className="border px-2 py-2 text-right">
                    ৳{Number(grn.total_amount || 0).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-gray-50 font-semibold">
                <td colSpan={9} className="border px-2 py-2 text-right">
                  Grand Total:
                </td>
                <td className="border px-2 py-2 text-right">
                  ৳
                  {Number(
                    allGRNs.reduce((sum, grn) => sum + Number(grn.total_amount || 0), 0)
                  ).toFixed(2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    );
  }

  if (isLoadingSingle || isLoadingAll) {
    return <div className="p-8 text-center text-sm">Loading GRN report…</div>;
  }

  return <div className="p-8 text-center text-sm">No data found</div>;
}
