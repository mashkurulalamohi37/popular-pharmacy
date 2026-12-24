import { useEffect, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { apiClient } from "@/lib/api-client";
import { formatDbDateForDisplay } from "@/utils/formatDbDateForDisplay";

interface DemandLine {
  batch_no: string;
  item_code: string;
  type: string;
  item_name: string;
  au: string;
  category: string;
  requisition_qty: number;
  issue_qty: number;
}

interface DemandDocument {
  id: string;
  requisition_number: string;
  requisition_date: string;
  issue_number: string;
  issue_date: string;
  requesting_store_name: string;
  fulfilling_store_name: string;
  lines: DemandLine[] | string | Record<string, unknown>;
}

function useQueryString() {
  const { search } = useLocation();
  return new URLSearchParams(search);
}

function normalizeLines(raw: DemandLine[] | string | Record<string, unknown> | null | undefined): DemandLine[] {
  if (raw == null) return [];
  if (Array.isArray(raw)) return raw as DemandLine[];
  if (typeof raw === "string") {
    try {
      const p = JSON.parse(raw) as unknown;
      return Array.isArray(p) ? (p as DemandLine[]) : [];
    } catch {
      return [];
    }
  }
  if (typeof raw === "object") {
    const v = (raw as { lines?: unknown }).lines;
    if (Array.isArray(v)) return v as DemandLine[];
  }
  return [];
}

function groupByCategory(lines: DemandLine[]): { category: string; items: DemandLine[] }[] {
  const map = new Map<string, DemandLine[]>();
  for (const ln of lines) {
    const c = (ln.category || "MEDICINE").trim() || "MEDICINE";
    if (!map.has(c)) map.set(c, []);
    map.get(c)!.push(ln);
  }
  return Array.from(map.entries()).map(([category, items]) => ({ category, items }));
}

const COL_COUNT = 7;

/**
 * Print view after issue: same PDF layout as {@link RequisitionPrint} with an **Issue qty** column (one row per requisition line).
 */
export default function RequisitionIssueDemandSummaryPrint() {
  const qs = useQueryString();
  const locationId = (qs.get("location_id") || "").trim();
  const dateFrom = (qs.get("from_date") || "").trim();
  const dateTo = (qs.get("to_date") || "").trim();
  const singleRequisitionPk = (qs.get("id") || "").trim();

  const fetchUrl = useMemo(() => {
    const p = new URLSearchParams();
    if (singleRequisitionPk) {
      p.set("requisition_pk_no", singleRequisitionPk);
    } else {
      if (locationId) p.set("location_id", locationId);
      if (dateFrom) p.set("from_date", dateFrom);
      if (dateTo) p.set("to_date", dateTo);
    }
    const q = p.toString();
    return q ? `/requisitions/issue-history/demand-summary?${q}` : "/requisitions/issue-history/demand-summary";
  }, [locationId, dateFrom, dateTo, singleRequisitionPk]);

  const { data = [], isLoading, isError, error } = useQuery<DemandDocument[]>({
    queryKey: ["requisition-issue-demand-summary-print", fetchUrl],
    queryFn: () => apiClient.get<DemandDocument[]>(fetchUrl),
  });

  useEffect(() => {
    if (!isLoading && !isError) {
      const t = setTimeout(() => window.print(), 350);
      return () => clearTimeout(t);
    }
  }, [isLoading, isError, data]);

  useEffect(() => {
    const prev = document.title;
    document.title = "Requisition detail report";
    return () => {
      document.title = prev;
    };
  }, []);

  const printedAt = format(new Date(), "dd/MM/yy, h:mm a");

  const docs = (data || []).map((d) => ({
    ...d,
    lines: normalizeLines(d.lines),
  }));

  return (
    <>
      <style>{`
        @page { size: A4; margin: 0; }
        @media print {
          html, body { margin: 0; padding: 0; }
          body { padding: 1cm 1cm 2.2cm 1cm; }
          .demand-issue-doc + .demand-issue-doc { page-break-before: always; }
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

      <div className="p-8 text-sm print:p-4 font-sans text-foreground">
        {isLoading ? (
          <p className="py-8 text-center text-muted-foreground">Loading…</p>
        ) : isError ? (
          <p className="py-8 text-center text-destructive text-sm">
            Could not load demand summary
            {error instanceof Error ? `: ${error.message}` : "."}
          </p>
        ) : docs.length === 0 ? (
          <p className="py-8 text-center text-muted-foreground">No issued records for this filter.</p>
        ) : (
          docs.map((doc, docIdx) => {
            const groups = groupByCategory(doc.lines);
            const requisitionDate = doc.requisition_date ? formatDbDateForDisplay(doc.requisition_date) : "—";
            const issueDate =
              doc.issue_date && String(doc.issue_date).trim() ? formatDbDateForDisplay(String(doc.issue_date)) : "—";
            let serialNumber = 1;
            const tableRows: { type: "category" | "item"; category?: string; item?: DemandLine; sl?: number }[] = [];
            for (const g of groups) {
              tableRows.push({ type: "category", category: g.category });
              for (const item of g.items) {
                tableRows.push({ type: "item", item, sl: serialNumber++ });
              }
            }

            return (
              <section key={`${doc.id}-${doc.issue_number}-${docIdx}`} className="demand-issue-doc mb-8 last:mb-0">
                <h1 className="text-center text-xl font-semibold mb-4">Requisition Detail Report</h1>

                <div className="mb-4 grid grid-cols-2 gap-y-1 text-sm">
                  <div>
                    <div>
                      <span className="font-semibold">Requisition No :</span> {doc.requisition_number || "—"}
                    </div>
                    <div>
                      <span className="font-semibold">Requisition Date :</span> {requisitionDate}
                    </div>
                    <div>
                      <span className="font-semibold">Requesting store :</span> {doc.requesting_store_name || "—"}
                    </div>
                  </div>
                  <div className="text-right">
                    <div>
                      <span className="font-semibold">Fulfilling store :</span> {doc.fulfilling_store_name || "—"}
                    </div>
                    {doc.issue_number && (
                      <div>
                        <span className="font-semibold">Issue No :</span> {doc.issue_number}
                      </div>
                    )}
                    <div>
                      <span className="font-semibold">Issue Date :</span> {issueDate}
                    </div>
                  </div>
                </div>

                <div className="mb-4 rounded border border-slate-400 bg-slate-50 px-3 py-2 text-sm print:border-slate-800 print:bg-white">
                  <span className="font-semibold">Status :</span> Issued (awaiting receive)
                </div>

                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th className="border px-2 py-1 text-left w-12">Sl</th>
                      <th className="border px-2 py-1 text-left">Item code</th>
                      <th className="border px-2 py-1 text-left w-20">Dosage</th>
                      <th className="border px-2 py-1 text-left">Item name</th>
                      <th className="border px-2 py-1 text-left w-16">A/U</th>
                      <th className="border px-2 py-1 text-right w-24">Req. qty</th>
                      <th className="border px-2 py-1 text-right w-24">Issue qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.lines.length === 0 ? (
                      <tr>
                        <td colSpan={COL_COUNT} className="border px-2 py-3 text-center text-muted-foreground">
                          No line items recorded for this issue.
                        </td>
                      </tr>
                    ) : (
                      tableRows.map((row, idx) => {
                        if (row.type === "category") {
                          return (
                            <tr key={`cat-${row.category}-${idx}`}>
                              <td className="border px-2 py-1 font-semibold bg-slate-50 print:bg-white" colSpan={COL_COUNT}>
                                {row.category}
                              </td>
                            </tr>
                          );
                        }
                        if (row.type === "item" && row.item) {
                          const it = row.item;
                          const reqQ = Number(it.requisition_qty ?? 0);
                          const issQ = Number(it.issue_qty ?? 0);
                          const dosage = (it.type || "").trim() || "—";
                          return (
                            <tr key={`${doc.id}-line-${row.sl}-${it.item_code}`}>
                              <td className="border px-2 py-1 text-center">{row.sl}</td>
                              <td className="border px-2 py-1">{it.item_code || "—"}</td>
                              <td className="border px-2 py-1">{dosage}</td>
                              <td className="border px-2 py-1">{it.item_name || "—"}</td>
                              <td className="border px-2 py-1 text-center">{it.au || "—"}</td>
                              <td className="border px-2 py-1 text-right">{reqQ.toFixed(2)}</td>
                              <td className="border px-2 py-1 text-right">{issQ.toFixed(2)}</td>
                            </tr>
                          );
                        }
                        return null;
                      })
                    )}
                  </tbody>
                </table>
              </section>
            );
          })
        )}
      </div>

      <div className="print-footer hidden print:flex">
        <span>{printedAt}</span>
        <span>PulseFlow Pharmacy - Store Management System</span>
      </div>
    </>
  );
}
