import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";
import { workflowStatusLabel } from "@/lib/document-workflow";

interface StockReturnReceive {
  id: string;
  receive_number: string;
  supplier_name?: string;
  location_name: string;
  receive_date?: string;
  created_at: string;
  total_amount: number;
  status?: string;
  grn_number?: string;
  supplier_invoice_no?: string;
  supplier_invoice_date?: string;
  notes?: string;
  items?: any[];
}

export default function StockReturnReceivePrint() {
  const [searchParams] = useSearchParams();
  const receiveId = searchParams.get("id");
  const statusFilter = searchParams.get("status") || "approved";

  // Fetch single receive if ID is provided
  const { data: singleReceive, isLoading: isLoadingSingle } = useQuery<StockReturnReceive>({
    queryKey: ["stock-return-receive-print", receiveId],
    queryFn: async () => {
      if (!receiveId) return null;
      const result = await apiClient.getStockReturnReceive(receiveId);
      return result;
    },
    enabled: !!receiveId,
  });

  // Fetch all approved receives if no ID
  const { data: allReceives = [], isLoading: isLoadingAll } = useQuery<StockReturnReceive[]>({
    queryKey: ["stock-return-receives-print", statusFilter],
    queryFn: async () => {
      return apiClient.getStockReturnReceives({ status: statusFilter });
    },
    enabled: !receiveId,
  });

  useEffect(() => {
    if (receiveId && !isLoadingSingle && singleReceive) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    } else if (!receiveId && !isLoadingAll && allReceives.length > 0) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
  }, [isLoadingSingle, isLoadingAll, singleReceive, allReceives, receiveId]);

  const now = format(new Date(), "dd/MM/yy, h:mm a");

  // Single receive detailed report
  if (receiveId && singleReceive) {
    return (
      <div className="p-8 text-sm print:p-4 font-sans">
        <div className="mb-6">
          <div className="flex justify-between items-center mb-4">
            <h1 className="text-2xl font-bold">Stock Return Receive Report</h1>
            <div className="text-xs">{now}</div>
          </div>
          
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div>
              <p className="text-xs text-muted-foreground">Receive Number</p>
              <p className="font-semibold">{singleReceive.receive_number}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Status</p>
              <p className="font-semibold">{workflowStatusLabel(singleReceive.status)}</p>
            </div>
            {singleReceive.grn_number && (
              <div>
                <p className="text-xs text-muted-foreground">GRN Number</p>
                <p className="font-semibold">{singleReceive.grn_number}</p>
              </div>
            )}
            {singleReceive.supplier_name && (
              <div>
                <p className="text-xs text-muted-foreground">Supplier</p>
                <p className="font-semibold">{singleReceive.supplier_name}</p>
              </div>
            )}
            <div>
              <p className="text-xs text-muted-foreground">Location</p>
              <p className="font-semibold">{singleReceive.location_name || "N/A"}</p>
            </div>
            {singleReceive.supplier_invoice_no && (
              <div>
                <p className="text-xs text-muted-foreground">Supplier Invoice No</p>
                <p className="font-semibold">{singleReceive.supplier_invoice_no}</p>
              </div>
            )}
            {singleReceive.supplier_invoice_date && (
              <div>
                <p className="text-xs text-muted-foreground">Supplier Invoice Date</p>
                <p className="font-semibold">
                  {format(new Date(singleReceive.supplier_invoice_date), "dd/MM/yyyy")}
                </p>
              </div>
            )}
            <div>
              <p className="text-xs text-muted-foreground">Receive Date</p>
              <p className="font-semibold">
                {singleReceive.receive_date 
                  ? format(new Date(singleReceive.receive_date), "dd/MM/yyyy")
                  : format(new Date(singleReceive.created_at), "dd/MM/yyyy")}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Total Amount</p>
              <p className="font-semibold">৳{Number(singleReceive.total_amount || 0).toFixed(2)}</p>
            </div>
          </div>

          {singleReceive.items && singleReceive.items.length > 0 && (
            <div className="mb-6">
              <h2 className="text-lg font-semibold mb-3">Items</h2>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-100">
                    <th className="border px-2 py-2 text-left">SL</th>
                    <th className="border px-2 py-2 text-left">Item Name</th>
                    <th className="border px-2 py-2 text-left">Batch No</th>
                    <th className="border px-2 py-2 text-left">UOM</th>
                    <th className="border px-2 py-2 text-right">Qty</th>
                    <th className="border px-2 py-2 text-right">Rate</th>
                    <th className="border px-2 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {singleReceive.items.map((item: any, idx: number) => (
                    <tr key={item.id || idx}>
                      <td className="border px-2 py-2">{idx + 1}</td>
                      <td className="border px-2 py-2">{item.item_name || "N/A"}</td>
                      <td className="border px-2 py-2">{item.batch_number || "N/A"}</td>
                      <td className="border px-2 py-2">{item.uom || "N/A"}</td>
                      <td className="border px-2 py-2 text-right">{item.receive_qty || 0}</td>
                      <td className="border px-2 py-2 text-right">৳{Number(item.rate || 0).toFixed(2)}</td>
                      <td className="border px-2 py-2 text-right">৳{Number(item.total_amount || 0).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-gray-50 font-semibold">
                    <td colSpan={6} className="border px-2 py-2 text-right">
                      Grand Total:
                    </td>
                    <td className="border px-2 py-2 text-right">
                      ৳{Number(singleReceive.total_amount || 0).toFixed(2)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {singleReceive.notes && (
            <div className="mb-4">
              <p className="text-xs text-muted-foreground">Notes</p>
              <p className="text-sm">{singleReceive.notes}</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Loading state
  if ((receiveId && isLoadingSingle) || (!receiveId && isLoadingAll)) {
    return (
      <div className="p-8 text-center">
        <p>Loading report...</p>
      </div>
    );
  }

  // No data state
  if (!receiveId && allReceives.length === 0) {
    return (
      <div className="p-8 text-center">
        <p>No approved stock return receives found.</p>
      </div>
    );
  }

  // List of approved receives
  if (!receiveId && allReceives.length > 0) {
    return (
      <div className="p-8 text-sm print:p-4 font-sans">
        <div className="mb-6">
          <div className="flex justify-between items-center mb-4">
            <h1 className="text-2xl font-bold">Approved Stock Return Receives Report</h1>
            <div className="text-xs">{now}</div>
          </div>

          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100">
                <th className="border px-2 py-2 text-left">SL</th>
                <th className="border px-2 py-2 text-left">Receive No</th>
                <th className="border px-2 py-2 text-left">Location</th>
                <th className="border px-2 py-2 text-left">Receive Date</th>
                <th className="border px-2 py-2 text-right">Total Amount</th>
              </tr>
            </thead>
            <tbody>
              {allReceives.map((receive, idx) => (
                <tr key={receive.id}>
                  <td className="border px-2 py-2">{idx + 1}</td>
                  <td className="border px-2 py-2 font-medium">{receive.receive_number}</td>
                  <td className="border px-2 py-2">{receive.location_name || "N/A"}</td>
                  <td className="border px-2 py-2">
                    {receive.receive_date 
                      ? format(new Date(receive.receive_date), "dd/MM/yyyy")
                      : format(new Date(receive.created_at), "dd/MM/yyyy")}
                  </td>
                  <td className="border px-2 py-2 text-right">
                    ৳{Number(receive.total_amount || 0).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-gray-50 font-semibold">
                <td colSpan={4} className="border px-2 py-2 text-right">
                  Grand Total:
                </td>
                <td className="border px-2 py-2 text-right">
                  ৳{Number(allReceives.reduce((sum, receive) => sum + Number(receive.total_amount || 0), 0) || 0).toFixed(2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    );
  }

  return null;
}
