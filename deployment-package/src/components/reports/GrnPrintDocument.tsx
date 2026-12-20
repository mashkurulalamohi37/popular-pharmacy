import { format } from "date-fns";
import { workflowStatusLabel } from "@/lib/document-workflow";

export interface GrnPrintBatch {
  medicine_name?: string | null;
  batch_number?: string | null;
  expiry_date?: string | null;
  quantity?: number | null;
  receive_qty?: number | null;
  grn_received_qty?: number | null;
  trade_price?: number | null;
  rate?: number | null;
  mrp?: number | null;
}

export interface GrnPrintData {
  grn_number: string;
  status?: string | null;
  supplier_name?: string | null;
  location_name?: string | null;
  po_number?: string | null;
  challan_no?: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  grn_type?: string | null;
  total_amount?: number | null;
  created_at: string;
  notes?: string | null;
  batches?: GrnPrintBatch[] | null;
}

function formatBdt(value: number | string | null | undefined): string {
  const n = parseFloat(String(value ?? 0)) || 0;
  return `৳${n.toFixed(2)}`;
}

function batchQty(batch: GrnPrintBatch): number {
  return (
    Number(batch.grn_received_qty ?? batch.quantity ?? batch.receive_qty ?? 0) || 0
  );
}

function batchRate(batch: GrnPrintBatch): number {
  return Number(batch.trade_price ?? batch.rate ?? 0) || 0;
}

export interface GrnPrintDocumentProps {
  grn: GrnPrintData;
  title?: string;
  printedAt?: Date;
}

/**
 * Single GRN print layout — aligned with Purchase Order report template.
 */
export function GrnPrintDocument({
  grn,
  title = "Goods Receipt Note (GRN) Report",
  printedAt = new Date(),
}: GrnPrintDocumentProps) {
  const batches = grn.batches ?? [];
  const now = format(printedAt, "dd/MM/yy, h:mm a");
  const totalAmount = Number(grn.total_amount || 0);

  return (
    <div className="p-8 text-sm print:p-4 font-sans">
      <div className="mb-6">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">{title}</h1>
          <div className="text-xs">{now}</div>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-6">
          <div>
            <p className="text-xs text-muted-foreground">GRN Number</p>
            <p className="font-semibold">{grn.grn_number}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Status</p>
            <p className="font-semibold">{workflowStatusLabel(grn.status)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Supplier</p>
            <p className="font-semibold">{grn.supplier_name || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Location</p>
            <p className="font-semibold">{grn.location_name || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">PO Number</p>
            <p className="font-semibold">{grn.po_number?.trim() || "Direct"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Challan No.</p>
            <p className="font-semibold">{grn.challan_no?.trim() || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Invoice Number</p>
            <p className="font-semibold">{grn.invoice_number?.trim() || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Invoice Date</p>
            <p className="font-semibold">
              {grn.invoice_date
                ? format(new Date(grn.invoice_date), "dd/MM/yyyy")
                : "—"}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">GRN Type</p>
            <p className="font-semibold">{grn.grn_type || "General Purchase"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Receive Date</p>
            <p className="font-semibold">
              {format(new Date(grn.created_at), "dd/MM/yyyy")}
            </p>
          </div>
        </div>

        <div className="mb-6 rounded border bg-gray-50 p-4">
          <p className="text-xs text-muted-foreground">Total Amount</p>
          <p className="text-lg font-semibold">{formatBdt(totalAmount)}</p>
        </div>

        {batches.length > 0 ? (
          <div className="mb-6">
            <h2 className="text-lg font-semibold mb-3">Received Items (Batches)</h2>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border px-2 py-2 text-left">SL</th>
                  <th className="border px-2 py-2 text-left">Medicine Name</th>
                  <th className="border px-2 py-2 text-left">Batch Number</th>
                  <th className="border px-2 py-2 text-left">Expiry Date</th>
                  <th className="border px-2 py-2 text-right">Quantity</th>
                  <th className="border px-2 py-2 text-right">Trade Price</th>
                  <th className="border px-2 py-2 text-right">MRP</th>
                  <th className="border px-2 py-2 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((batch, idx) => {
                  const qty = batchQty(batch);
                  const rate = batchRate(batch);
                  const lineTotal = qty * rate;
                  return (
                    <tr key={idx}>
                      <td className="border px-2 py-2">{idx + 1}</td>
                      <td className="border px-2 py-2">
                        {batch.medicine_name || "—"}
                      </td>
                      <td className="border px-2 py-2">
                        {batch.batch_number || "—"}
                      </td>
                      <td className="border px-2 py-2">
                        {batch.expiry_date
                          ? format(new Date(batch.expiry_date), "dd/MM/yyyy")
                          : "—"}
                      </td>
                      <td className="border px-2 py-2 text-right">{qty}</td>
                      <td className="border px-2 py-2 text-right">
                        {formatBdt(rate)}
                      </td>
                      <td className="border px-2 py-2 text-right">
                        {formatBdt(batch.mrp)}
                      </td>
                      <td className="border px-2 py-2 text-right">
                        {formatBdt(lineTotal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-gray-50 font-semibold">
                  <td colSpan={7} className="border px-2 py-2 text-right">
                    Total Amount:
                  </td>
                  <td className="border px-2 py-2 text-right">
                    {formatBdt(totalAmount)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground mb-4">
            No line items found for this GRN.
          </p>
        )}

        {grn.notes?.trim() ? (
          <div className="mb-4">
            <p className="text-xs text-muted-foreground font-semibold">Receive Note</p>
            <p className="text-sm">{grn.notes}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}