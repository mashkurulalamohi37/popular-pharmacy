import { useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";
import { dateFromPoRecord, parsePoNotes } from "@/utils/po-notes";

interface PurchaseOrderItem {
  medicine_name?: string;
  quantity_ordered?: number;
  quantity_received?: number;
  unit_price?: number;
  line_total?: number;
}

interface PurchaseOrder {
  id: string;
  po_number: string;
  status: string;
  created_at: string;
  supplier_id: string;
  location_id: string;
  supplier_name?: string;
  location_name?: string;
  total_amount?: number;
  amount_paid?: number;
  amount_due?: number;
  items?: PurchaseOrderItem[];
  expected_date?: string;
  notes?: string;
}

function formatBdt(value: number | string | null | undefined): string {
  const n = parseFloat(String(value ?? 0)) || 0;
  return `৳${n.toFixed(2)}`;
}

function formatPaymentMethod(method: string | null | undefined): string {
  if (!method || !String(method).trim()) return "-";
  return String(method)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function poDisplayDate(po: PurchaseOrder): string {
  const { meta } = parsePoNotes(po.notes);
  const raw = dateFromPoRecord(meta.po_date, po.created_at);
  if (!raw) return "-";
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? raw : format(d, "dd/MM/yyyy");
}

function poFinancials(po: PurchaseOrder) {
  const total = parseFloat(String(po.total_amount ?? 0)) || 0;
  const paid = parseFloat(String(po.amount_paid ?? 0)) || 0;
  const due =
    po.amount_due != null
      ? parseFloat(String(po.amount_due)) || 0
      : Math.max(0, total - paid);
  return { total, paid, due };
}

export default function PurchaseOrderApprovePrint() {
  const [searchParams] = useSearchParams();
  const poId = searchParams.get("id");
  const statusFilter = searchParams.get("status") || "approved";

  const { data: singlePO, isLoading: isLoadingSingle } = useQuery<PurchaseOrder | null>({
    queryKey: ["po-approve-print", poId],
    queryFn: async () => {
      if (!poId) return null;
      return apiClient.getPurchaseOrder(poId);
    },
    enabled: !!poId,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const { data: allPOs = [], isLoading: isLoadingAll } = useQuery<PurchaseOrder[]>({
    queryKey: ["pos-approve-print", statusFilter],
    queryFn: async () => {
      return apiClient.getPurchaseOrders({ status: statusFilter });
    },
    enabled: !poId,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const singleParsed = useMemo(() => {
    if (!singlePO) return null;
    const { userNotes, meta } = parsePoNotes(singlePO.notes);
    return { userNotes, meta };
  }, [singlePO]);

  useEffect(() => {
    if (poId && !isLoadingSingle && singlePO) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
    if (!poId && !isLoadingAll && allPOs.length > 0) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
  }, [isLoadingSingle, isLoadingAll, singlePO, allPOs, poId]);

  const now = format(new Date(), "dd/MM/yy, h:mm a");

  if (poId && singlePO && singleParsed) {
    const { total, paid, due } = poFinancials(singlePO);
    const paymentMethod =
      singleParsed.meta.payment_method ||
      (paid >= total && total > 0 ? "cash" : paid > 0 ? "partial" : "credit");

    return (
      <div className="p-8 text-sm print:p-4 font-sans">
        <div className="mb-6">
          <div className="flex justify-between items-center mb-4">
            <h1 className="text-2xl font-bold">Purchase Order Report</h1>
            <div className="text-xs">{now}</div>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-6">
            <div>
              <p className="text-xs text-muted-foreground">PO Number</p>
              <p className="font-semibold">{singlePO.po_number}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Status</p>
              <p className="font-semibold">{singlePO.status || "Draft"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Supplier</p>
              <p className="font-semibold">{singlePO.supplier_name || "-"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Location</p>
              <p className="font-semibold">{singlePO.location_name || "-"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">PO Date</p>
              <p className="font-semibold">{poDisplayDate(singlePO)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Expected Date</p>
              <p className="font-semibold">
                {singlePO.expected_date
                  ? format(new Date(singlePO.expected_date), "dd/MM/yyyy")
                  : singleParsed.meta.delivery_date
                    ? format(new Date(singleParsed.meta.delivery_date), "dd/MM/yyyy")
                    : "-"}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Payment Method</p>
              <p className="font-semibold">{formatPaymentMethod(paymentMethod)}</p>
            </div>
            {singleParsed.meta.purchase_type ? (
              <div>
                <p className="text-xs text-muted-foreground">Purchase Type</p>
                <p className="font-semibold">{singleParsed.meta.purchase_type}</p>
              </div>
            ) : null}
          </div>

          <div className="mb-6 rounded border bg-gray-50 p-4 grid grid-cols-3 gap-4">
            <div>
              <p className="text-xs text-muted-foreground">Total Amount</p>
              <p className="text-lg font-semibold">{formatBdt(total)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Amount Paid</p>
              <p className="text-lg font-semibold text-green-700">{formatBdt(paid)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Amount Due</p>
              <p className="text-lg font-semibold text-amber-700">{formatBdt(due)}</p>
            </div>
          </div>

          {singlePO.items && singlePO.items.length > 0 ? (
            <div className="mb-6">
              <h2 className="text-lg font-semibold mb-3">Items</h2>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-100">
                    <th className="border px-2 py-2 text-left">SL</th>
                    <th className="border px-2 py-2 text-left">Medicine Name</th>
                    <th className="border px-2 py-2 text-right">Qty Ordered</th>
                    <th className="border px-2 py-2 text-right">Qty Received</th>
                    <th className="border px-2 py-2 text-right">Unit Price</th>
                    <th className="border px-2 py-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {singlePO.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="border px-2 py-2">{idx + 1}</td>
                      <td className="border px-2 py-2">{item.medicine_name || "N/A"}</td>
                      <td className="border px-2 py-2 text-right">
                        {item.quantity_ordered || 0}
                      </td>
                      <td className="border px-2 py-2 text-right">
                        {item.quantity_received || 0}
                      </td>
                      <td className="border px-2 py-2 text-right">
                        {formatBdt(item.unit_price)}
                      </td>
                      <td className="border px-2 py-2 text-right">
                        {formatBdt(item.line_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-gray-50 font-semibold">
                    <td colSpan={5} className="border px-2 py-2 text-right">
                      Total Amount:
                    </td>
                    <td className="border px-2 py-2 text-right">{formatBdt(total)}</td>
                  </tr>
                  <tr className="bg-gray-50">
                    <td colSpan={5} className="border px-2 py-2 text-right">
                      Amount Paid:
                    </td>
                    <td className="border px-2 py-2 text-right">{formatBdt(paid)}</td>
                  </tr>
                  <tr className="bg-gray-50 font-semibold">
                    <td colSpan={5} className="border px-2 py-2 text-right">
                      Amount Due:
                    </td>
                    <td className="border px-2 py-2 text-right">{formatBdt(due)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : null}

          {singleParsed.userNotes.trim() ? (
            <div className="mb-4">
              <p className="text-xs text-muted-foreground">Notes</p>
              <p className="text-sm whitespace-pre-wrap">{singleParsed.userNotes.trim()}</p>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  if (!poId && allPOs.length > 0) {
    const totals = allPOs.reduce(
      (acc, po) => {
        const f = poFinancials(po);
        acc.total += f.total;
        acc.paid += f.paid;
        acc.due += f.due;
        return acc;
      },
      { total: 0, paid: 0, due: 0 }
    );

    return (
      <div className="p-8 text-sm print:p-4 font-sans">
        <div className="mb-6">
          <div className="flex justify-between items-center mb-4">
            <h1 className="text-2xl font-bold">Approved Purchase Orders Report</h1>
            <div className="text-xs">{now}</div>
          </div>

          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100">
                <th className="border px-2 py-2 text-left">SL</th>
                <th className="border px-2 py-2 text-left">PO Number</th>
                <th className="border px-2 py-2 text-left">Supplier</th>
                <th className="border px-2 py-2 text-left">Status</th>
                <th className="border px-2 py-2 text-left">PO Date</th>
                <th className="border px-2 py-2 text-right">Total</th>
                <th className="border px-2 py-2 text-right">Paid</th>
                <th className="border px-2 py-2 text-right">Due</th>
              </tr>
            </thead>
            <tbody>
              {allPOs.map((po, idx) => {
                const f = poFinancials(po);
                return (
                  <tr key={po.id}>
                    <td className="border px-2 py-2">{idx + 1}</td>
                    <td className="border px-2 py-2 font-medium">{po.po_number}</td>
                    <td className="border px-2 py-2">{po.supplier_name || "-"}</td>
                    <td className="border px-2 py-2">{po.status || "Draft"}</td>
                    <td className="border px-2 py-2">{poDisplayDate(po)}</td>
                    <td className="border px-2 py-2 text-right">{formatBdt(f.total)}</td>
                    <td className="border px-2 py-2 text-right">{formatBdt(f.paid)}</td>
                    <td className="border px-2 py-2 text-right">{formatBdt(f.due)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-gray-50 font-semibold">
                <td colSpan={5} className="border px-2 py-2 text-right">
                  Grand Total:
                </td>
                <td className="border px-2 py-2 text-right">{formatBdt(totals.total)}</td>
                <td className="border px-2 py-2 text-right">{formatBdt(totals.paid)}</td>
                <td className="border px-2 py-2 text-right">{formatBdt(totals.due)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    );
  }

  if (isLoadingSingle || isLoadingAll) {
    return <div className="p-8 text-center text-sm">Loading...</div>;
  }

  return <div className="p-8 text-center text-sm">No data found</div>;
}
