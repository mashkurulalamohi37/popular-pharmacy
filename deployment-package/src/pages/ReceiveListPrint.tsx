import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { apiClient } from "@/lib/api-client";
import { workflowStatusLabel } from "@/lib/document-workflow";
import {
  GrnPrintDocument,
  type GrnPrintData,
} from "@/components/reports/GrnPrintDocument";

export default function ReceiveListPrint() {
  const [searchParams] = useSearchParams();
  const grnId = searchParams.get("id");

  const {
    data: singleGRN,
    isLoading: isLoadingSingle,
    isError: isSingleError,
    error: singleError,
  } = useQuery<GrnPrintData>({
    queryKey: ["grn-print", grnId],
    queryFn: async () => {
      if (!grnId) return null;
      return apiClient.get<GrnPrintData>(`/stock/grn/${grnId}`);
    },
    enabled: !!grnId,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const { data: allGRNs = [], isLoading: isLoadingAll } = useQuery<GrnPrintData[]>({
    queryKey: ["grns-list-print"],
    queryFn: async () => apiClient.get<GrnPrintData[]>("/stock/grn"),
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
    return <GrnPrintDocument grn={singleGRN} title="Goods Receipt Note (GRN)" />;
  }

  if (!grnId && allGRNs.length > 0) {
    return (
      <div className="p-8 text-sm print:p-4 font-sans">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-xl font-semibold">Goods Receipt Note (GRN) List Report</h1>
          <div className="text-xs">{now}</div>
        </div>

        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-gray-100">
              <th className="border px-2 py-1 text-left w-10">Sl</th>
              <th className="border px-2 py-1 text-left">GRN Number</th>
              <th className="border px-2 py-1 text-left">Type</th>
              <th className="border px-2 py-1 text-left">Status</th>
              <th className="border px-2 py-1 text-left">Supplier</th>
              <th className="border px-2 py-1 text-left">Location</th>
              <th className="border px-2 py-1 text-left">PO Number</th>
              <th className="border px-2 py-1 text-left">Invoice Number</th>
              <th className="border px-2 py-1 text-left">Invoice Date</th>
              <th className="border px-2 py-1 text-right">Total Amount</th>
            </tr>
          </thead>
          <tbody>
            {allGRNs.map((row, idx) => (
              <tr key={row.grn_number}>
                <td className="border px-2 py-1 text-center">{idx + 1}</td>
                <td className="border px-2 py-1">{row.grn_number || ""}</td>
                <td className="border px-2 py-1">{row.grn_type || "General Purchase"}</td>
                <td className="border px-2 py-1">{workflowStatusLabel(row.status)}</td>
                <td className="border px-2 py-1">{row.supplier_name || "—"}</td>
                <td className="border px-2 py-1">{row.location_name || "—"}</td>
                <td className="border px-2 py-1">{row.po_number?.trim() || "—"}</td>
                <td className="border px-2 py-1">{row.invoice_number || "—"}</td>
                <td className="border px-2 py-1">
                  {row.invoice_date
                    ? format(new Date(row.invoice_date), "dd/MM/yyyy")
                    : "—"}
                </td>
                <td className="border px-2 py-1 text-right">
                  ৳{Number(row.total_amount || 0).toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (isLoadingSingle || isLoadingAll) {
    return <div className="p-8 text-center text-sm">Loading GRN report…</div>;
  }

  return <div className="p-8 text-center text-sm">No data found</div>;
}
