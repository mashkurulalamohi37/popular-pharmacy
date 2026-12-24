import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";

interface OpeningStockItem {
  id: string;
  medicine_name: string;
  quantity: number;
  batch_number: string | null;
  au: string | null;
  category: string | null;
  barcode?: string | null;
  trade_price?: number | null;
  supplier_name?: string | null;
  expiry_date?: string | null;
}

interface OpeningStockEntry {
  id: string;
  chalan_no: string | null;
  entry_date: string;
  store_name: string;
  created_by_email: string;
  status?: string;
  items: OpeningStockItem[];
}

function openingStockStatusLabel(raw: string | undefined): string {
  const s = (raw || "").toLowerCase();
  if (s === "draft") return "Pending";
  if (s === "submitted") return "Submitted";
  if (s === "approved") return "Approved";
  return raw ? String(raw) : "—";
}

export default function OpeningStockPrint() {
  const { id } = useParams();

  const { data, isLoading } = useQuery<OpeningStockEntry | null>({
    queryKey: ["opening-stock-print", id],
    enabled: !!id,
    queryFn: async () => {
      if (!id) return null;
      return apiClient.get<OpeningStockEntry>(`/stock/opening/${id}`);
    },
  });

  useEffect(() => {
    if (!isLoading && data) {
      // allow layout to render before print
      const t = setTimeout(() => {
        window.print();
      }, 300);
      return () => clearTimeout(t);
    }
  }, [isLoading, data]);

  // Strip the browser tab title for the duration of the print so Chrome's
  // top-right "title" header doesn't leak in -- combined with @page margin:0
  // (in <style> below) this fully suppresses the URL/date that the browser
  // would otherwise inject into the printed page.
  useEffect(() => {
    const prev = document.title;
    document.title = "";
    return () => {
      document.title = prev;
    };
  }, []);

  if (!id) {
    return <div className="p-8 text-center text-sm">Invalid chalan id.</div>;
  }

  if (isLoading || !data) {
    return <div className="p-8 text-center text-sm">Loading...</div>;
  }

  const chalanDate = format(new Date(data.entry_date), "dd/MM/yyyy");
  const printedAt = format(new Date(), "M/d/yy, h:mm a");
  const statusLabel = openingStockStatusLabel(data.status);

  return (
    <>
      {/*
        Print-only styling.
          - @page margin:0 leaves Chrome no room to inject its automatic
            URL footer + date/title header (those are NOT in our HTML, they
            are added by the browser's print engine).
          - The custom .print-footer below replaces them with our own
            footer rendered at the bottom of every printed page.
      */}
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
      <h1 className="text-center text-xl font-semibold mb-4">
        Opening Stock Chalan Report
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
        <span className="font-semibold">Chalan status :</span>{" "}
        <span>{statusLabel}</span>
      </div>

      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className="border px-2 py-1 text-left w-12">Sl</th>
            <th className="border px-2 py-1 text-left">Batch No.</th>
            <th className="border px-2 py-1 text-left">Item Code</th>
            <th className="border px-2 py-1 text-left">Item Name</th>
            <th className="border px-2 py-1 text-left w-16">A/U</th>
            <th className="border px-2 py-1 text-left">Expiry Date</th>
            <th className="border px-2 py-1 text-right w-20">Purchase Rate</th>
            <th className="border px-2 py-1 text-right w-16">Quantity</th>
            <th className="border px-2 py-1 text-left">Supplier</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border px-2 py-1 font-semibold" colSpan={9}>
              MEDICINE
            </td>
          </tr>
          {data.items.map((item, idx) => (
            <tr key={item.id}>
              <td className="border px-2 py-1 text-center">{idx + 1}</td>
              <td className="border px-2 py-1">
                {item.batch_number || "-"}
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
              <td className="border px-2 py-1">
                {item.expiry_date ? format(new Date(item.expiry_date), "dd/MM/yyyy") : "-"}
              </td>
              <td className="border px-2 py-1 text-right">
                {item.trade_price ? Number(item.trade_price || 0).toFixed(2) : "-"}
              </td>
              <td className="border px-2 py-1 text-right">
                {item.quantity}
              </td>
              <td className="border px-2 py-1">
                {item.supplier_name || "-"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>

      {/*
        Our own footer -- this is what the user wanted at the BOTTOM of
        the PDF (it used to live in the top header that Chrome injected).
        Rendered on every printed page via position: fixed + bottom in the
        @media print rules above; hidden on the on-screen preview.
      */}
      <div className="print-footer hidden print:flex">
        <span>{printedAt}</span>
        <span>PulseFlow Pharmacy - Store Management System</span>
      </div>
    </>
  );
}

