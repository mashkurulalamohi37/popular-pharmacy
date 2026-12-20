import { format } from "date-fns";
import { returnOrderStatusLabel } from "@/lib/document-workflow";

export interface PurchaseReturnPrintItem {
  id?: string;
  medicine_name?: string | null;
  batch_number?: string | null;
  grn_number?: string | null;
  quantity?: number | null;
  unit_price?: number | null;
  total_price?: number | null;
  reason?: string | null;
}

export interface PurchaseReturnPrintData {
  pr_number: string;
  status?: string | null;
  grn_number?: string | null;
  supplier_name?: string | null;
  supplier_invoice_no?: string | null;
  store_name?: string | null;
  total_amount?: number | null;
  notes?: string | null;
  created_at?: string | null;
  approved_at?: string | null;
  items?: PurchaseReturnPrintItem[] | null;
}

function formatBdt(value: number | string | null | undefined): string {
  const n = parseFloat(String(value ?? 0)) || 0;
  return `৳${n.toFixed(2)}`;
}

export interface PurchaseReturnPrintDocumentProps {
  order: PurchaseReturnPrintData;
  title?: string;
  printedAt?: Date;
}

/** Single purchase return PDF layout (header + line items). */
export function PurchaseReturnPrintDocument({
  order,
  title = "Purchase Return Report",
  printedAt = new Date(),
}: PurchaseReturnPrintDocumentProps) {
  const items = order.items ?? [];
  const now = format(printedAt, "dd/MM/yy, h:mm a");
  const total = Number(order.total_amount || 0);

  return (
    <div className="p-8 text-sm print:p-4 font-sans">
      <div className="mb-6">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">{title}</h1>
          <div className="text-xs">{now}</div>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-6">
          <div>
            <p className="text-xs text-muted-foreground">PR Number</p>
            <p className="font-semibold">{order.pr_number}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Status</p>
            <p className="font-semibold">{returnOrderStatusLabel(order.status)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">GRN Number</p>
            <p className="font-semibold">{order.grn_number || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Supplier</p>
            <p className="font-semibold">{order.supplier_name || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Supplier Invoice</p>
            <p className="font-semibold">{order.supplier_invoice_no || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Store</p>
            <p className="font-semibold">{order.store_name || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Return Date</p>
            <p className="font-semibold">
              {order.created_at
                ? format(new Date(order.created_at), "dd/MM/yyyy HH:mm")
                : "—"}
            </p>
          </div>
          {order.approved_at && (
            <div>
              <p className="text-xs text-muted-foreground">Approved At</p>
              <p className="font-semibold">
                {format(new Date(order.approved_at), "dd/MM/yyyy HH:mm")}
              </p>
            </div>
          )}
          <div>
            <p className="text-xs text-muted-foreground">Total Amount</p>
            <p className="font-semibold">{formatBdt(total)}</p>
          </div>
        </div>

        {items.length > 0 && (
          <div className="mb-6">
            <h2 className="text-lg font-semibold mb-3">Return Items</h2>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border px-2 py-2 text-left w-10">SL</th>
                  <th className="border px-2 py-2 text-left">Medicine</th>
                  <th className="border px-2 py-2 text-left">Batch</th>
                  <th className="border px-2 py-2 text-left">GRN</th>
                  <th className="border px-2 py-2 text-right">Qty</th>
                  <th className="border px-2 py-2 text-right">Unit Price</th>
                  <th className="border px-2 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, idx) => (
                  <tr key={item.id ?? idx}>
                    <td className="border px-2 py-2 text-center">{idx + 1}</td>
                    <td className="border px-2 py-2">{item.medicine_name || "—"}</td>
                    <td className="border px-2 py-2">{item.batch_number || "—"}</td>
                    <td className="border px-2 py-2">{item.grn_number || "—"}</td>
                    <td className="border px-2 py-2 text-right">{item.quantity ?? 0}</td>
                    <td className="border px-2 py-2 text-right">
                      {formatBdt(item.unit_price)}
                    </td>
                    <td className="border px-2 py-2 text-right">
                      {formatBdt(item.total_price)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-gray-50 font-semibold">
                  <td colSpan={6} className="border px-2 py-2 text-right">
                    Grand Total:
                  </td>
                  <td className="border px-2 py-2 text-right">{formatBdt(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {order.notes?.trim() && (
          <div className="mb-4">
            <p className="text-xs text-muted-foreground">Notes</p>
            <p className="text-sm">{order.notes}</p>
          </div>
        )}

        {order.status === "approved" && (
          <p className="text-xs text-muted-foreground mt-4 border-t pt-3">
            Approved: stock reduced via purchase_return movements.
          </p>
        )}
      </div>
    </div>
  );
}


