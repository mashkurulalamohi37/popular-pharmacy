import { useEffect, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";
import { formatDbDateForDisplay } from "@/utils/formatDbDateForDisplay";
import { entryByUserLabel } from "@/utils/entryByUserLabel";

interface QueueRow {
  id: string;
  requisition_number: string;
  requisition_date: string;
  requisition_from_location?: { name: string };
  requisition_to_location?: { name: string };
  entry_by_user?: { email?: string; username?: string };
}

interface HistoryRow extends QueueRow {
  issue_number: string;
  issue_date: string;
  status: string;
  issuedQtyTotal?: number;
}

function useQueryString() {
  const { search } = useLocation();
  return new URLSearchParams(search);
}

function formatDate(dateStr: string | null | undefined) {
  return formatDbDateForDisplay(dateStr);
}

function statusLabel(s: string | undefined) {
  const v = (s || "").toLowerCase();
  if (v === "issued") return "Issued (awaiting receive)";
  if (v === "received") return "Received";
  return s || "—";
}

/**
 * Print view for store issue queue (pending) or issued history — same layout style as opening stock list print.
 */
export default function RequisitionIssueListPrint() {
  const qs = useQueryString();
  const tab = qs.get("tab") === "history" ? "history" : "pending";
  const locationId = (qs.get("location_id") || "").trim();
  const locationName = (qs.get("location_name") || "").trim();
  const dateFrom = (qs.get("from_date") || "").trim();
  const dateTo = (qs.get("to_date") || "").trim();

  const fetchUrl = useMemo(() => {
    const path = tab === "history" ? "/requisitions/issue-history" : "/requisitions/issue-queue";
    const p = new URLSearchParams();
    if (locationId) p.set("location_id", locationId);
    if (dateFrom) p.set("from_date", dateFrom);
    if (dateTo) p.set("to_date", dateTo);
    const q = p.toString();
    return q ? `${path}?${q}` : path;
  }, [tab, locationId, dateFrom, dateTo]);

  const { data = [], isLoading } = useQuery<(QueueRow | HistoryRow)[]>({
    queryKey: ["requisition-issue-list-print", fetchUrl],
    queryFn: () => apiClient.get<(QueueRow | HistoryRow)[]>(fetchUrl),
  });

  useEffect(() => {
    if (!isLoading) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
  }, [isLoading, data]);

  useEffect(() => {
    const prev = document.title;
    document.title = "";
    return () => {
      document.title = prev;
    };
  }, []);

  const printedAt = format(new Date(), "dd/MM/yy, h:mm a");
  const title =
    tab === "history" ? "Requisition Issue History Report" : "Requisition Pending Issue (Store) Report";
  const filterLine = [
    locationId
      ? `Fulfilling store: ${locationName || locationId}`
      : "Fulfilling store: all stores",
    dateFrom ? `From ${formatDate(dateFrom)}` : null,
    dateTo ? `To ${formatDate(dateTo)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <style>{`
        @page { size: A4; margin: 0; }
        @media print {
          html, body { margin: 0; padding: 0; }
          body { padding: 1cm 1cm 2.2cm 1cm; }
          .print-footer {
            position: fixed;
            bottom: 0.4cm;
            left: 1cm;
            right: 1cm;
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding-top: 4px;
            border-top: 1px solid #cbd5e1;
            font-size: 10px;
            color: #475569;
          }
        }
      `}</style>
      <div className="p-8 text-sm print:p-4 font-sans">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-xl font-semibold">{title}</h1>
          <div className="text-xs">{printedAt}</div>
        </div>
        <p className="text-xs text-muted-foreground mb-3">{filterLine}</p>

        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className="border px-2 py-1 text-left w-10">Sl</th>
              <th className="border px-2 py-1 text-left">Req. No</th>
              <th className="border px-2 py-1 text-left">Req. Date</th>
              {tab === "history" && (
                <>
                  <th className="border px-2 py-1 text-left">Issue No</th>
                  <th className="border px-2 py-1 text-left">Issue Date</th>
                  <th className="border px-2 py-1 text-right">Issued qty</th>
                  <th className="border px-2 py-1 text-left">Status</th>
                </>
              )}
              <th className="border px-2 py-1 text-left">Requesting store</th>
              <th className="border px-2 py-1 text-left">Fulfilling store</th>
              <th className="border px-2 py-1 text-left">Submitted by</th>
            </tr>
          </thead>
          <tbody>
            {!isLoading &&
              data.map((row, idx) => (
                <tr key={String(row.id)}>
                  <td className="border px-2 py-1 text-center">{idx + 1}</td>
                  <td className="border px-2 py-1">{row.requisition_number}</td>
                  <td className="border px-2 py-1">{formatDate(row.requisition_date)}</td>
                  {tab === "history" && (
                    <>
                      <td className="border px-2 py-1">{(row as HistoryRow).issue_number || "—"}</td>
                      <td className="border px-2 py-1">{formatDate((row as HistoryRow).issue_date)}</td>
                      <td className="border px-2 py-1 text-right tabular-nums">
                        {(row as HistoryRow).issuedQtyTotal != null &&
                        Number((row as HistoryRow).issuedQtyTotal) > 0
                          ? Number((row as HistoryRow).issuedQtyTotal).toLocaleString()
                          : "—"}
                      </td>
                      <td className="border px-2 py-1">{statusLabel((row as HistoryRow).status)}</td>
                    </>
                  )}
                  <td className="border px-2 py-1">{row.requisition_from_location?.name || "—"}</td>
                  <td className="border px-2 py-1">{row.requisition_to_location?.name || "—"}</td>
                  <td className="border px-2 py-1">{entryByUserLabel(row.entry_by_user)}</td>
                </tr>
              ))}
            {!isLoading && data.length === 0 && (
              <tr>
                <td className="border px-2 py-2 text-center" colSpan={tab === "history" ? 10 : 6}>
                  No records found
                </td>
              </tr>
            )}
            {isLoading && (
              <tr>
                <td className="border px-2 py-2 text-center" colSpan={tab === "history" ? 10 : 6}>
                  Loading…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="print-footer hidden print:flex">
        <span>{printedAt}</span>
        <span>PulseFlow Pharmacy - Store Management System</span>
      </div>
    </>
  );
}
