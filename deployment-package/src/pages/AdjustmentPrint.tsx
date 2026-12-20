import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";

interface AdjustmentItem {
  id: string;
  medicine_name: string;
  adjusted_qty: number;
  adjust_type: string;
  lot_number: string | null;
  barcode?: string | null;
  dosage_form?: string | null; // Backend returns as dosage_form
  category?: string | null;
  au?: string | null;
  expiry_date?: string | null;
}

interface AdjustmentEntry {
  id: string;
  chalan_no: string | null;
  entry_date: string;
  store_name: string;
  created_by_email: string;
  status?: string;
  items: AdjustmentItem[];
}

function adjustmentStatusLabel(raw: string | undefined): string {
  const s = (raw || "").toLowerCase();
  if (s === "draft") return "Pending";
  if (s === "submitted") return "Submitted";
  if (s === "approved") return "Approved";
  return raw ? String(raw) : "—";
}

export default function AdjustmentPrint() {
  const { id } = useParams();

  const { data, isLoading } = useQuery<AdjustmentEntry | null>({
    queryKey: ["adjustment-print", id],
    enabled: !!id,
    queryFn: async () => {
      if (!id) return null;
      return apiClient.get<AdjustmentEntry>(`/stock/adjustment/${id}`);
    },
  });

  useEffect(() => {
    if (!isLoading && data) {
      const t = setTimeout(() => {
        window.print();
      }, 300);
      return () => clearTimeout(t);
    }
  }, [isLoading, data]);

  if (!id) {
    return <div className="p-8 text-center text-sm">Invalid chalan id.</div>;
  }

  if (isLoading || !data) {
    return <div className="p-8 text-center text-sm">Loading...</div>;
  }

  const chalanDate = format(new Date(data.entry_date), "dd/MM/yyyy");
  const statusLabel = adjustmentStatusLabel(data.status);

  return (
    <div className="p-8 text-sm print:p-4 font-sans">
      <h1 className="text-center text-xl font-semibold mb-4">
        Adjustment Stock Chalan Report
      </h1>

      <div className="mb-4 grid grid-cols-2 gap-y-1">
        <div>
          <div>
            <span className="font-semibold">Challan No :</span>{" "}
            {data.chalan_no || "-"}
          </div>
          <div>
            <span className="font-semibold">Challan Date :</span>{" "}
            {chalanDate}
          </div>
        </div>
        <div className="text-right">
          <div>
            <span className="font-semibold">Store Name :</span>{" "}
            {data.store_name}
          </div>
          <div>
            <span className="font-semibold">Entry By :</span>{" "}
            {data.created_by_email || "-"}
          </div>
        </div>
      </div>

      <div className="mb-4 rounded border border-slate-400 bg-slate-50 px-3 py-2 text-sm print:border-slate-800 print:bg-white">
        <span className="font-semibold">Chalan status :</span> <span>{statusLabel}</span>
      </div>

      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className="border px-2 py-1 text-left w-12">Sl</th>
            <th className="border px-2 py-1 text-left">Batch No.</th>
            <th className="border px-2 py-1 text-left">Item Code</th>
            <th className="border px-2 py-1 text-left">Item Name</th>
            <th className="border px-2 py-1 text-left w-16">A/U</th>
            <th className="border px-2 py-1 text-right w-16">Adjusted Qty</th>
            <th className="border px-2 py-1 text-left">Adjust Type</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border px-2 py-1 font-semibold" colSpan={7}>
              MEDICINE
            </td>
          </tr>
          {data.items.map((item, idx) => (
            <tr key={item.id}>
              <td className="border px-2 py-1 text-center">{idx + 1}</td>
              <td className="border px-2 py-1">
                {item.lot_number || "-"}
              </td>
              <td className="border px-2 py-1">
                {item.barcode || "-"}
              </td>
              <td className="border px-2 py-1">
                {item.medicine_name}
              </td>
              <td className="border px-2 py-1 text-center">
                {item.au || "-"}
              </td>
              <td className="border px-2 py-1 text-right">
                {item.adjusted_qty}
              </td>
              <td className="border px-2 py-1">
                {item.adjust_type === "positive" ? "Write on" : "Write off"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

