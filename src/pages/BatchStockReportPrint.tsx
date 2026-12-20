import { useEffect, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";

interface BatchStockItem {
  sl: number;
  batch: string;
  rawBatch?: string;
  itemCode: string;
  dosageForm: string;
  itemName: string;
  au: string;
  expiryDate: string;
  itemCategory: string;
  balanceQty: number;
  batchId: string;
  medicineId: string;
  reorderLevel?: number;
}

interface Location {
  id: string;
  name: string;
}

function useQueryString(search: string) {
  return useMemo(() => new URLSearchParams(search), [search]);
}

function isReorderOnly(qs: URLSearchParams): boolean {
  const v = (qs.get("reorder_only") || "").toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

export default function BatchStockReportPrint() {
  const { search } = useLocation();
  const qs = useQueryString(search);
  const locationId = qs.get("location_id");
  const reorderOnly = isReorderOnly(qs);

  const { data: location } = useQuery<Location | null>({
    queryKey: ["location", locationId],
    queryFn: async () => {
      if (!locationId) return null;
      const locations = await apiClient.get<Location[]>("/inventory/locations");
      return locations.find((l) => l.id === locationId) || null;
    },
    enabled: !!locationId,
  });

  const { data = [], isLoading } = useQuery<BatchStockItem[]>({
    queryKey: ["batch-stock-print", qs.toString()],
    queryFn: async () => {
      const params = new URLSearchParams(qs);
      const q = params.toString();
      const url = `/inventory/batch-stock-report${q ? `?${q}` : ""}`;
      return apiClient.get<BatchStockItem[]>(url);
    },
  });

  useEffect(() => {
    if (!isLoading) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
  }, [isLoading]);

  const sorted = [...data].sort((a, b) => {
    const n = a.itemName.localeCompare(b.itemName);
    if (n !== 0) return n;
    return String(a.batch).localeCompare(String(b.batch));
  });

  const now = format(new Date(), "dd/MM/yy, h:mm a");
  const colCount = reorderOnly ? 10 : 9;
  const title = reorderOnly ? "Re-Order Level Report (Batch)" : "Batch Wise Stock Work List";

  return (
    <div className="p-8 text-sm print:p-4 font-sans">
      <style>{`
        @media print {
          @page {
            margin: 1cm;
          }
          body {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .no-print {
            display: none;
          }
          .print-powered-by {
            position: fixed;
            bottom: 8mm;
            right: 10mm;
            font-size: 9pt;
            color: #475569;
            font-weight: 500;
            z-index: 9999;
          }
        }
      `}</style>

      <div className="text-center mb-4">
        <h1 className="text-xl font-semibold mb-2">{title}</h1>
        {location && (
          <div className="text-sm text-left">
            <strong>Department:</strong> {location.name}
          </div>
        )}
      </div>

      <table className="w-full border-collapse text-xs border border-black">
        <thead>
          <tr className="bg-slate-600 text-white">
            <th className="border border-black px-2 py-1 text-left w-12">SL</th>
            <th className="border border-black px-2 py-1 text-left">Batch</th>
            <th className="border border-black px-2 py-1 text-left">Item Code</th>
            <th className="border border-black px-2 py-1 text-left">Dosage Form</th>
            <th className="border border-black px-2 py-1 text-left">Item Name</th>
            <th className="border border-black px-2 py-1 text-left">A/U</th>
            <th className="border border-black px-2 py-1 text-left">Expiry</th>
            <th className="border border-black px-2 py-1 text-left">Category</th>
            <th className="border border-black px-2 py-1 text-right">Balance Qty</th>
            {reorderOnly && (
              <th className="border border-black px-2 py-1 text-right">Reorder Lvl</th>
            )}
          </tr>
        </thead>
        <tbody>
          {sorted.map((item, idx) => (
            <tr key={item.batchId}>
              <td className="border border-black px-2 py-1 text-center">{idx + 1}</td>
              <td className="border border-black px-2 py-1 font-mono">{item.batch || "-"}</td>
              <td className="border border-black px-2 py-1">{item.itemCode || "-"}</td>
              <td className="border border-black px-2 py-1">{item.dosageForm || "-"}</td>
              <td className="border border-black px-2 py-1">{item.itemName}</td>
              <td className="border border-black px-2 py-1">{item.au || "Nos"}</td>
              <td className="border border-black px-2 py-1">
                {item.expiryDate ? format(new Date(item.expiryDate), "yyyy-MM-dd") : ""}
              </td>
              <td className="border border-black px-2 py-1">{item.itemCategory || "-"}</td>
              <td className="border border-black px-2 py-1 text-right">
                {Number(item.balanceQty ?? 0).toFixed(1)}
              </td>
              {reorderOnly && (
                <td className="border border-black px-2 py-1 text-right">
                  {item.reorderLevel != null ? Number(item.reorderLevel).toFixed(1) : "—"}
                </td>
              )}
            </tr>
          ))}
          {sorted.length === 0 && !isLoading && (
            <tr>
              <td className="border border-black px-2 py-2 text-center" colSpan={colCount}>
                No records found
              </td>
            </tr>
          )}
          {isLoading && (
            <tr>
              <td className="border border-black px-2 py-2 text-center" colSpan={colCount}>
                Loading...
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-2 text-xs text-muted-foreground">
        <span>Generated on {now}</span>
        <span className="ml-auto print-powered-by">Powered by Xactpulse</span>
      </div>
    </div>
  );
}
