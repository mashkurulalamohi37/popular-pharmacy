import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";

interface MiscIssueOrder {
  id: string;
  mi_number: string;
  issue_type: string;
  total_amount: number;
  status: string;
  created_at: string;
}

export default function MiscIssueListPrint() {

  const { data = [], isLoading } = useQuery<MiscIssueOrder[]>({
    queryKey: ["misc-issues-list-print"],
    queryFn: () => apiClient.getMiscIssues(),
  });

  useEffect(() => {
    if (!isLoading && data.length > 0) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
  }, [isLoading, data]);

  const now = format(new Date(), "dd/MM/yy, h:mm a");

  return (
    <div className="p-8 text-sm print:p-4 font-sans">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-xl font-semibold">Misc Issue List Report</h1>
        <div className="text-xs">{now}</div>
      </div>

      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className="border px-2 py-1 text-left w-10">Sl</th>
            <th className="border px-2 py-1 text-left">MI Number</th>
            <th className="border px-2 py-1 text-left">Issue Type</th>
            <th className="border px-2 py-1 text-right">Total Amount</th>
            <th className="border px-2 py-1 text-center">Status</th>
            <th className="border px-2 py-1 text-left">Created At</th>
          </tr>
        </thead>
        <tbody>
          {data.map((row, idx) => (
            <tr key={row.id}>
              <td className="border px-2 py-1 text-center">{idx + 1}</td>
              <td className="border px-2 py-1">{row.mi_number || ""}</td>
              <td className="border px-2 py-1">{row.issue_type || "N/A"}</td>
              <td className="border px-2 py-1 text-right">
                {Number(row.total_amount || 0).toFixed(2)}
              </td>
              <td className="border px-2 py-1 text-center">{row.status || ""}</td>
              <td className="border px-2 py-1">
                {format(new Date(row.created_at), "dd/MM/yyyy HH:mm")}
              </td>
            </tr>
          ))}
          {data.length === 0 && !isLoading && (
            <tr>
              <td className="border px-2 py-2 text-center" colSpan={6}>
                No records found
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
