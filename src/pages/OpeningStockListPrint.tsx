import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";

interface OpeningStockEntry {
  id: string;
  chalan_no: string | null;
  entry_date: string;
  store_name: string;
  created_by_email: string;
  status?: string;
  no_of_item: number;
  total_amt: number;
}

function openingStockStatusLabel(raw: string | undefined): string {
  const s = (raw || "").toLowerCase();
  if (s === "draft") return "Pending";
  if (s === "submitted") return "Submitted";
  if (s === "approved") return "Approved";
  return raw ? String(raw) : "—";
}

function useQueryString() {
  const { search } = useLocation();
  return new URLSearchParams(search);
}

export default function OpeningStockListPrint() {
  const qs = useQueryString();

  const { data = [], isLoading } = useQuery<OpeningStockEntry[]>({
    queryKey: ["opening-stock-list-print", qs.toString()],
    queryFn: async () => {
      const params = qs.toString();
      return apiClient.get<OpeningStockEntry[]>(`/stock/opening?${params}`);
    },
  });

  useEffect(() => {
    if (!isLoading && data.length > 0) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
  }, [isLoading, data]);

  const grouped = data.reduce<Record<string, OpeningStockEntry[]>>((acc, row) => {
    const d = new Date(row.entry_date);
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const fy = month >= 7 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
    if (!acc[fy]) acc[fy] = [];
    acc[fy].push(row);
    return acc;
  }, {});

  const fiscalYears = Object.keys(grouped).sort();

  const now = format(new Date(), "dd/MM/yy, h:mm a");

  return (
    <div className="p-8 text-sm print:p-4 font-sans">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-xl font-semibold">Opening Stock List Report</h1>
        <div className="text-xs">{now}</div>
      </div>

      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className="border px-2 py-1 text-left w-10">Sl</th>
            <th className="border px-2 py-1 text-left">Chalan No</th>
            <th className="border px-2 py-1 text-left">Chalan Date</th>
            <th className="border px-2 py-1 text-left">Status</th>
            <th className="border px-2 py-1 text-center">No Of Item</th>
            <th className="border px-2 py-1 text-right">Total Amount</th>
            <th className="border px-2 py-1 text-left">Entry By</th>
          </tr>
        </thead>
        <tbody>
          {fiscalYears.map((fy) => (
            <>
              <tr key={fy}>
                <td className="border px-2 py-1 font-semibold" colSpan={7}>
                  {fy}
                </td>
              </tr>
              {grouped[fy].map((row, idx) => (
                <tr key={row.id}>
                  <td className="border px-2 py-1 text-center">{idx + 1}</td>
                  <td className="border px-2 py-1">{row.chalan_no || ""}</td>
                  <td className="border px-2 py-1">
                    {format(new Date(row.entry_date), "dd/MM/yyyy")}
                  </td>
                  <td className="border px-2 py-1">{openingStockStatusLabel(row.status)}</td>
                  <td className="border px-2 py-1 text-center">{row.no_of_item}</td>
                  <td className="border px-2 py-1 text-right">
                    {Number(row.total_amt || 0).toFixed(2)}
                  </td>
                  <td className="border px-2 py-1">{row.created_by_email || ""}</td>
                </tr>
              ))}
            </>
          ))}
          {fiscalYears.length === 0 && !isLoading && (
            <tr>
              <td className="border px-2 py-2 text-center" colSpan={7}>
                No records found
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

