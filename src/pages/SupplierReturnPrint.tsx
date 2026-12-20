import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";
import { workflowStatusLabel } from "@/lib/document-workflow";

interface SupplierReturn {
  id: string;
  return_number: string;
  supplier_name: string;
  location_name: string;
  return_date?: string;
  created_at: string;
  total_amount: number;
  status?: string;
  reason?: string;
  notes?: string;
  items?: any[];
}

export default function SupplierReturnPrint() {
  const [searchParams] = useSearchParams();
  const returnId = searchParams.get("id");
  const statusFilter = searchParams.get("status") || "approved";

  // Fetch single return if ID is provided
  const { data: singleReturn, isLoading: isLoadingSingle } = useQuery<SupplierReturn>({
    queryKey: ["supplier-return-print", returnId],
    queryFn: async () => {
      if (!returnId) return null;
      const result = await apiClient.getSupplierReturn(returnId);
      return result;
    },
    enabled: !!returnId,
  });

  // Fetch all approved returns if no ID
  const { data: allReturns = [], isLoading: isLoadingAll } = useQuery<SupplierReturn[]>({
    queryKey: ["supplier-returns-print", statusFilter],
    queryFn: async () => {
      const result = await apiClient.getSupplierReturns({ status: statusFilter });
      return (result || []).map((r: any) => ({
        ...r,
        supplier_name: r.supplier_name || r.supplier?.name,
        location_name: r.location_name || r.location?.name,
      }));
    },
    enabled: !returnId,
  });

  useEffect(() => {
    if (returnId && !isLoadingSingle && singleReturn) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    } else if (!returnId && !isLoadingAll && allReturns.length > 0) {
      const t = setTimeout(() => window.print(), 300);
      return () => clearTimeout(t);
    }
  }, [isLoadingSingle, isLoadingAll, singleReturn, allReturns, returnId]);

  const now = format(new Date(), "dd/MM/yy, h:mm a");

  // Single return detailed report
  if (returnId && singleReturn) {
    return (
      <div className="p-8 text-sm print:p-4 font-sans">
        <div className="mb-6">
          <div className="flex justify-between items-center mb-4">
            <h1 className="text-2xl font-bold">Supplier Return Report</h1>
            <div className="text-xs">{now}</div>
          </div>
          
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div>
              <p className="text-xs text-muted-foreground">Return Number</p>
              <p className="font-semibold">{singleReturn.return_number}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Status</p>
              <p className="font-semibold">{workflowStatusLabel(singleReturn.status)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Supplier</p>
              <p className="font-semibold">{singleReturn.supplier_name || "N/A"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Store</p>
              <p className="font-semibold">{singleReturn.location_name || "N/A"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Return Date</p>
              <p className="font-semibold">
                {singleReturn.return_date 
                  ? format(new Date(singleReturn.return_date), "dd/MM/yyyy")
                  : format(new Date(singleReturn.created_at), "dd/MM/yyyy")}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Total Amount</p>
              <p className="font-semibold">৳{Number(singleReturn.total_amount || 0).toFixed(2)}</p>
            </div>
          </div>

          {singleReturn.items && singleReturn.items.length > 0 && (
            <div className="mb-6">
              <h2 className="text-lg font-semibold mb-3">Return Items</h2>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-100">
                    <th className="border px-2 py-2 text-left">SL</th>
                    <th className="border px-2 py-2 text-left">Medicine Name</th>
                    <th className="border px-2 py-2 text-left">Batch Number</th>
                    <th className="border px-2 py-2 text-right">Quantity</th>
                    <th className="border px-2 py-2 text-right">Unit Price</th>
                    <th className="border px-2 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {singleReturn.items.map((item: any, idx: number) => (
                    <tr key={item.id}>
                      <td className="border px-2 py-2">{idx + 1}</td>
                      <td className="border px-2 py-2">{item.medicine_name || "N/A"}</td>
                      <td className="border px-2 py-2">{item.batch_number || "N/A"}</td>
                      <td className="border px-2 py-2 text-right">{item.quantity}</td>
                      <td className="border px-2 py-2 text-right">
                        ৳{Number(item.trade_price || 0).toFixed(2)}
                      </td>
                      <td className="border px-2 py-2 text-right">
                        ৳{Number(Number(item.quantity || 0) * Number(item.trade_price || 0) || 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-gray-50 font-semibold">
                    <td colSpan={5} className="border px-2 py-2 text-right">
                      Grand Total:
                    </td>
                    <td className="border px-2 py-2 text-right">
                      ৳{Number(singleReturn.total_amount || 0).toFixed(2)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {singleReturn.notes && (
            <div className="mb-4">
              <p className="text-xs text-muted-foreground">Notes</p>
              <p className="text-sm">{singleReturn.notes}</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // List of approved returns
  if (!returnId && allReturns.length > 0) {
    return (
      <div className="p-8 text-sm print:p-4 font-sans">
        <div className="mb-6">
          <div className="flex justify-between items-center mb-4">
            <h1 className="text-2xl font-bold">
              Supplier Returns — {workflowStatusLabel(statusFilter)} List
            </h1>
            <div className="text-xs">{now}</div>
          </div>

          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100">
                <th className="border px-2 py-2 text-left">SL</th>
                <th className="border px-2 py-2 text-left">Return No</th>
                <th className="border px-2 py-2 text-left">Supplier</th>
                <th className="border px-2 py-2 text-left">Store</th>
                <th className="border px-2 py-2 text-left">Return Date</th>
                <th className="border px-2 py-2 text-right">Total Amount</th>
              </tr>
            </thead>
            <tbody>
              {allReturns.map((ret, idx) => (
                <tr key={ret.id}>
                  <td className="border px-2 py-2">{idx + 1}</td>
                  <td className="border px-2 py-2 font-medium">{ret.return_number}</td>
                  <td className="border px-2 py-2">{ret.supplier_name || "N/A"}</td>
                  <td className="border px-2 py-2">{ret.location_name || "N/A"}</td>
                  <td className="border px-2 py-2">
                    {ret.return_date 
                      ? format(new Date(ret.return_date), "dd/MM/yyyy")
                      : format(new Date(ret.created_at), "dd/MM/yyyy")}
                  </td>
                  <td className="border px-2 py-2 text-right">
                    ৳{Number(ret.total_amount || 0).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-gray-50 font-semibold">
                <td colSpan={5} className="border px-2 py-2 text-right">
                  Grand Total:
                </td>
                <td className="border px-2 py-2 text-right">
                  ৳{Number(allReturns.reduce((sum, ret) => sum + Number(ret.total_amount || 0), 0) || 0).toFixed(2)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="p-8 text-center text-muted-foreground">
      <p>No supplier return data available</p>
    </div>
  );
}
