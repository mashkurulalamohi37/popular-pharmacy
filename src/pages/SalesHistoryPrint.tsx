import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";

interface SaleItem {
  id: string;
  medicine_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  batch_number: string | null;
}

interface SaleRow {
  id: string;
  invoice_number: string;
  customer_name: string | null;
  customer_id?: string | null;
  customer_phone?: string | null;
  subtotal: number;
  discount_amount: number;
  tax_amount?: number;
  grand_total: number;
  payment_method: string;
  payment_status?: string | null;
  created_at: string;
  sale_items?: SaleItem[];
  amount_due?: number;
  amount_received?: number;
  change_amount?: number;
  advance_applied?: number;
  customer_total_due_outstanding?: number | null;
}

function money2(n: unknown): string {
  const x = Number(n ?? 0);
  return Number.isFinite(x) ? x.toFixed(2) : "0.00";
}

function saleTotalQty(sale: { sale_items?: SaleItem[] }): number {
  return (sale.sale_items ?? []).reduce((s, i) => s + Number(i.quantity ?? 0), 0);
}

function saleAvgRate(sale: { subtotal?: number; sale_items?: SaleItem[] }): number {
  const qty = saleTotalQty(sale);
  if (qty <= 0) return 0;
  return Math.round((Number(sale.subtotal ?? 0) / qty) * 100) / 100;
}

function paymentLabel(raw: string | null | undefined): string {
  const m = String(raw ?? "").toLowerCase();
  const map: Record<string, string> = {
    cash: "Cash",
    card: "Card",
    bank_transfer: "Bank",
    bkash: "bKash",
    nagad: "Nagad",
    rocket: "Rocket",
    other_mobile: "Mobile",
    insurance: "Insurance",
  };
  return map[m] || (raw ? String(raw) : "—");
}

function paymentStatusLabel(raw: string | null | undefined): string {
  const m = String(raw ?? "").toLowerCase();
  if (m === "partial") return "Partial";
  if (m === "completed") return "Completed";
  return raw ? String(raw) : "—";
}

function effectiveAmountReceived(sale: SaleRow): number {
  const gt = Number(sale.grand_total ?? 0);
  const due = Number(sale.amount_due ?? 0);
  const stored = sale.amount_received;
  if (stored != null && Number.isFinite(Number(stored))) return Number(stored);
  return Math.max(0, Math.round((gt - due) * 100) / 100);
}

export default function SalesHistoryPrint() {
  const [sp] = useSearchParams();
  const from = sp.get("from") || "";
  const to = sp.get("to") || "";
  const pm = sp.get("pm") || "all";

  const { data = [], isLoading } = useQuery({
    queryKey: ["sales-history-print", from, to, pm],
    queryFn: async () => {
      const rows = await apiClient.getSales({
        from_date: from || undefined,
        to_date: to || undefined,
        payment_method: pm !== "all" ? pm : undefined,
        limit: 500,
      });
      const list = Array.isArray(rows) ? rows : [];
      return list.map((sale: SaleRow) => ({
        ...sale,
        sale_items: sale.sale_items || [],
      }));
    },
  });

  useEffect(() => {
    if (isLoading) return;
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, [isLoading, data.length]);

  const now = format(new Date(), "dd/MM/yyyy, h:mm a");
  const filterLine = [
    from ? `From ${from}` : null,
    to ? `To ${to}` : null,
    pm !== "all" ? `Method: ${paymentLabel(pm)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="sales-history-print-root p-4 text-[10px] font-sans print:p-3">
      <style>{`
        @media print {
          @page { size: landscape; margin: 8mm; }
          .sales-history-print-root { padding: 0 !important; }
        }
      `}</style>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b border-black/20 pb-2">
        <div>
          <h1 className="text-base font-bold">Sales history report</h1>
          <p className="text-[10px] text-gray-600">{filterLine || "All dates · All methods"}</p>
        </div>
        <div className="text-[10px] text-gray-600">Printed {now}</div>
      </div>

      {isLoading ? (
        <p className="py-8 text-center text-gray-500">Loading…</p>
      ) : (
        <table className="w-full border-collapse border border-black/40">
          <thead>
            <tr className="bg-gray-100">
              <th className="border border-black/30 px-1 py-1 text-left font-semibold">Sale #</th>
              <th className="border border-black/30 px-1 py-1 text-left font-semibold">Customer</th>
              <th className="border border-black/30 px-1 py-1 text-left font-semibold">Phone</th>
              <th className="border border-black/30 px-1 py-1 text-right font-semibold">Qty</th>
              <th className="border border-black/30 px-1 py-1 text-right font-semibold">Rate</th>
              <th className="border border-black/30 px-1 py-1 text-left font-semibold">Pay</th>
              <th className="border border-black/30 px-1 py-1 text-left font-semibold">Status</th>
              <th className="border border-black/30 px-1 py-1 text-right font-semibold">Gross</th>
              <th className="border border-black/30 px-1 py-1 text-right font-semibold">Disc.</th>
              <th className="border border-black/30 px-1 py-1 text-right font-semibold">Tax</th>
              <th className="border border-black/30 px-1 py-1 text-right font-semibold">Net</th>
              <th className="border border-black/30 px-1 py-1 text-right font-semibold">Paid</th>
              <th className="border border-black/30 px-1 py-1 text-right font-semibold">Change</th>
              <th className="border border-black/30 px-1 py-1 text-right font-semibold">Adv.</th>
              <th className="border border-black/30 px-1 py-1 text-right font-semibold">Due</th>
              <th className="border border-black/30 px-1 py-1 text-right font-semibold">Total due</th>
              <th className="border border-black/30 px-1 py-1 text-left font-semibold">Date</th>
            </tr>
          </thead>
          <tbody>
            {(data as SaleRow[]).map((sale) => {
              const qty = saleTotalQty(sale);
              const rate = saleAvgRate(sale);
              const gross = Number(sale.subtotal ?? 0);
              const disc = Number(sale.discount_amount ?? 0);
              const tax = Number(sale.tax_amount ?? 0);
              const net = Number(sale.grand_total ?? 0);
              const paid = effectiveAmountReceived(sale);
              const chg = Number(sale.change_amount ?? 0);
              const adv = Number(sale.advance_applied ?? 0);
              const due = Number(sale.amount_due ?? 0);
              const totalDue =
                sale.customer_id != null ? Number(sale.customer_total_due_outstanding ?? 0) : null;
              return (
                <tr key={sale.id}>
                  <td className="border border-black/20 px-1 py-0.5 font-medium">{sale.invoice_number}</td>
                  <td className="border border-black/20 px-1 py-0.5">{sale.customer_name || "Walk-in"}</td>
                  <td className="border border-black/20 px-1 py-0.5 tabular-nums">{sale.customer_phone || "—"}</td>
                  <td className="border border-black/20 px-1 py-0.5 text-right tabular-nums">{qty}</td>
                  <td className="border border-black/20 px-1 py-0.5 text-right tabular-nums">
                    {qty > 0 ? `৳${money2(rate)}` : "—"}
                  </td>
                  <td className="border border-black/20 px-1 py-0.5">{paymentLabel(sale.payment_method)}</td>
                  <td className="border border-black/20 px-1 py-0.5">{paymentStatusLabel(sale.payment_status)}</td>
                  <td className="border border-black/20 px-1 py-0.5 text-right tabular-nums">৳{money2(gross)}</td>
                  <td className="border border-black/20 px-1 py-0.5 text-right tabular-nums">৳{money2(disc)}</td>
                  <td className="border border-black/20 px-1 py-0.5 text-right tabular-nums">৳{money2(tax)}</td>
                  <td className="border border-black/20 px-1 py-0.5 text-right font-semibold tabular-nums">
                    ৳{money2(net)}
                  </td>
                  <td className="border border-black/20 px-1 py-0.5 text-right tabular-nums">৳{money2(paid)}</td>
                  <td className="border border-black/20 px-1 py-0.5 text-right tabular-nums">
                    {chg > 0.005 ? `৳${money2(chg)}` : "—"}
                  </td>
                  <td className="border border-black/20 px-1 py-0.5 text-right tabular-nums">
                    {adv > 0.005 ? `৳${money2(adv)}` : "—"}
                  </td>
                  <td className="border border-black/20 px-1 py-0.5 text-right tabular-nums">
                    {due > 0.005 ? `৳${money2(due)}` : "—"}
                  </td>
                  <td className="border border-black/20 px-1 py-0.5 text-right tabular-nums">
                    {totalDue != null && totalDue > 0.005 ? `৳${money2(totalDue)}` : "—"}
                  </td>
                  <td className="border border-black/20 px-1 py-0.5 whitespace-nowrap">
                    {format(new Date(sale.created_at), "dd/MM/yy HH:mm")}
                  </td>
                </tr>
              );
            })}
            {data.length === 0 && !isLoading && (
              <tr>
                <td colSpan={17} className="border border-black/20 px-2 py-4 text-center text-gray-500">
                  No sales in this range.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
