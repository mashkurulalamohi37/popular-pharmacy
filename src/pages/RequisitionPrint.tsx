import { useEffect, useMemo } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";
import { formatDbDateForDisplay } from "@/utils/formatDbDateForDisplay";

/** API may return snake_case (legacy) or camelCase (transformed GET). */
interface RequisitionItemRaw {
  id: string;
  item_code?: string | null;
  itemCode?: string | null;
  item_name?: string;
  itemName?: string;
  dosage_form?: string | null;
  dosageForm?: string | null;
  au?: string | null;
  category?: string | null;
  requisition_qty?: number;
  requisitionQty?: number;
  medicine?: {
    id: string;
    name: string;
    barcode: string | null;
  };
}

interface Requisition {
  id: string;
  requisition_number: string;
  requisition_date: string;
  requisition_from: string;
  requisition_to: string;
  status: string;
  notes: string | null;
  issue_number?: string | null;
  issue_date?: string | null;
  requisition_from_location?: { name: string };
  requisition_to_location?: { name: string };
  items: RequisitionItemRaw[];
}

function normalizeItem(item: RequisitionItemRaw) {
  return {
    id: item.id,
    item_code: item.item_code ?? item.itemCode ?? null,
    item_name: item.item_name ?? item.itemName ?? "",
    dosage_form: item.dosage_form ?? item.dosageForm ?? null,
    au: item.au ?? null,
    category: item.category ?? null,
    requisition_qty: Number(item.requisition_qty ?? item.requisitionQty ?? 0),
    medicine: item.medicine,
  };
}

function statusLabel(raw: string | undefined): string {
  const s = (raw || "").toLowerCase();
  if (s === "draft") return "Draft";
  if (s === "submitted") return "Submitted";
  if (s === "issued") return "Issued (awaiting receive)";
  if (s === "received") return "Received";
  return raw ? String(raw) : "—";
}

export default function RequisitionPrint() {
  const { id } = useParams();

  const { data, isLoading } = useQuery<Requisition | null>({
    queryKey: ["requisition-print", id],
    enabled: !!id,
    queryFn: async () => {
      if (!id) return null;
      return apiClient.get<Requisition>(`/requisitions/${id}`);
    },
  });

  useEffect(() => {
    if (!isLoading && data) {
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

  const itemsByCategory = useMemo(() => {
    if (!data?.items?.length) return {} as Record<string, ReturnType<typeof normalizeItem>[]>;
    const acc: Record<string, ReturnType<typeof normalizeItem>[]> = {};
    for (const raw of data.items) {
      const row = normalizeItem(raw);
      const cat = row.category || "MEDICINE";
      if (!acc[cat]) acc[cat] = [];
      acc[cat].push(row);
    }
    return acc;
  }, [data?.items]);

  if (!id) {
    return <div className="p-8 text-center text-sm">Invalid requisition ID.</div>;
  }

  if (isLoading || !data) {
    return <div className="p-8 text-center text-sm">Loading...</div>;
  }

  const requisitionDate = data.requisition_date ? formatDbDateForDisplay(data.requisition_date) : "—";

  const issueDate =
    data.issue_date && String(data.issue_date).trim() ? formatDbDateForDisplay(String(data.issue_date)) : null;

  const printedAt = format(new Date(), "dd/MM/yy, h:mm a");
  const statusLabelText = statusLabel(data.status);

  let serialNumber = 1;
  const tableRows: { type: "category" | "item"; category?: string; item?: ReturnType<typeof normalizeItem>; sl?: number }[] =
    [];
  Object.entries(itemsByCategory).forEach(([category, items]) => {
    tableRows.push({ type: "category", category });
    items.forEach((item) => {
      tableRows.push({ type: "item", item, sl: serialNumber++ });
    });
  });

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
        <h1 className="text-center text-xl font-semibold mb-4">Requisition Detail Report</h1>

        <div className="mb-4 grid grid-cols-2 gap-y-1 text-sm">
          <div>
            <div>
              <span className="font-semibold">Requisition No :</span> {data.requisition_number}
            </div>
            <div>
              <span className="font-semibold">Requisition Date :</span> {requisitionDate}
            </div>
            <div>
              <span className="font-semibold">Requesting store :</span>{" "}
              {data.requisition_from_location?.name || "—"}
            </div>
          </div>
          <div className="text-right">
            <div>
              <span className="font-semibold">Fulfilling store :</span> {data.requisition_to_location?.name || "—"}
            </div>
            {data.issue_number && (
              <div>
                <span className="font-semibold">Issue No :</span> {data.issue_number}
              </div>
            )}
            {issueDate && (
              <div>
                <span className="font-semibold">Issue Date :</span> {issueDate}
              </div>
            )}
          </div>
        </div>

        <div className="mb-4 rounded border border-slate-400 bg-slate-50 px-3 py-2 text-sm print:border-slate-800 print:bg-white">
          <span className="font-semibold">Status :</span> {statusLabelText}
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
            </tr>
          </thead>
          <tbody>
            {tableRows.map((row, idx) => {
              if (row.type === "category") {
                return (
                  <tr key={`cat-${row.category}-${idx}`}>
                    <td className="border px-2 py-1 font-semibold bg-slate-50 print:bg-white" colSpan={6}>
                      {row.category}
                    </td>
                  </tr>
                );
              }
              if (row.type === "item" && row.item) {
                const it = row.item;
                return (
                  <tr key={it.id}>
                    <td className="border px-2 py-1 text-center">{row.sl}</td>
                    <td className="border px-2 py-1">{it.item_code || it.medicine?.barcode || "—"}</td>
                    <td className="border px-2 py-1">{it.dosage_form || "—"}</td>
                    <td className="border px-2 py-1">{it.item_name}</td>
                    <td className="border px-2 py-1 text-center">{it.au || "—"}</td>
                    <td className="border px-2 py-1 text-right">{it.requisition_qty.toFixed(2)}</td>
                  </tr>
                );
              }
              return null;
            })}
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
