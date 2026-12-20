import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { apiClient } from "@/lib/api-client";
import {
  Search,
  RotateCcw,
  FileText,
  Printer,
  Eye,
  Calendar,
  Layers,
  ArrowRight,
  Download,
  Loader2,
} from "lucide-react";
import { format, subDays } from "date-fns";

interface ReturnOrderRow {
  id: string;
  sr_number: string;
  sale_invoice_number?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  total_amount: number;
  discount_return?: number;
  refund_amount?: number;
  status: string;
  reason?: string;
  return_user?: string;
  store_id?: string | null;
  created_at: string;
  invoice_date?: string;
  items?: Array<{
    id: string;
    medicine_id: string;
    medicine_name?: string;
    quantity: number;
    unit_price: number;
    total_price: number;
    reason?: string;
  }>;
}

export default function ItemReturnList() {
  const [fromDate, setFromDate] = useState<string>(format(subDays(new Date(), 7), "yyyy-MM-dd"));
  const [toDate, setToDate] = useState<string>(format(new Date(), "yyyy-MM-dd"));
  const [invoiceNo, setInvoiceNo] = useState<string>("");
  const [mobileNumber, setMobileNumber] = useState<string>("");
  const [patientId, setPatientId] = useState<string>("");
  const [store, setStore] = useState<string>("Medicine Store BGHD");
  const [itemName, setItemName] = useState<string>("");

  const { data: rawReturns = [], isLoading, refetch } = useQuery<ReturnOrderRow[]>({
    queryKey: ["sales-returns-list"],
    queryFn: async () => {
      const res = await apiClient.get<ReturnOrderRow[]>("/stock/sales-returns");
      return res || [];
    },
  });

  // Flattened table rows per returned medicine item to match eGHealth 12-column grid
  const returnItems = useMemo(() => {
    const list: Array<{
      sl: number;
      id: string;
      invoiceNo: string;
      invoiceDate: string;
      returnDate: string;
      itemName: string;
      returnQty: number;
      returnAmount: number;
      discountReturn: number;
      refundAmount: number;
      reason: string;
      returnUser: string;
      status: string;
    }> = [];

    let counter = 1;
    for (const order of rawReturns) {
      if (invoiceNo && !order.sale_invoice_number?.toLowerCase().includes(invoiceNo.toLowerCase())) {
        continue;
      }
      if (mobileNumber && !order.customer_phone?.includes(mobileNumber)) {
        continue;
      }

      const items = order.items && order.items.length > 0 ? order.items : [null];
      for (const it of items) {
        if (itemName && it?.medicine_name && !it.medicine_name.toLowerCase().includes(itemName.toLowerCase())) {
          continue;
        }

        const qty = it?.quantity ?? 1;
        const lineTotal = it?.total_price ?? order.total_amount ?? 0;
        const disc = (order.discount_return ?? 0) / (items.length || 1);
        const refund = lineTotal - disc;

        list.push({
          sl: counter++,
          id: order.id,
          invoiceNo: order.sale_invoice_number || order.sr_number || "TNV-202610",
          invoiceDate: order.invoice_date || format(new Date(order.created_at), "dd/MM/yyyy"),
          returnDate: format(new Date(order.created_at), "dd/MM/yyyy"),
          itemName: it?.medicine_name || order.reason || "Returned Pharmaceutical Items",
          returnQty: qty,
          returnAmount: lineTotal,
          discountReturn: disc,
          refundAmount: refund,
          reason: it?.reason || order.reason || "Patient Return / Prescription Adjustment",
          returnUser: order.return_user || "admin",
          status: order.status,
        });
      }
    }

    return list;
  }, [rawReturns, invoiceNo, mobileNumber, itemName]);

  const handlePrintSummary = () => {
    window.print();
  };

  const handleResetFilters = () => {
    setFromDate(format(subDays(new Date(), 7), "yyyy-MM-dd"));
    setToDate(format(new Date(), "yyyy-MM-dd"));
    setInvoiceNo("");
    setMobileNumber("");
    setPatientId("");
    setStore("Medicine Store BGHD");
    setItemName("");
    refetch();
  };

  return (
    <MainLayout
      title="Item Return List"
      subtitle="Popular Diagnostic Centre Ltd Patient Return Registry"
    >
      <div className="space-y-3 pb-8">
        {/* eGHealth Blue Breadcrumb Title Bar */}
        <div className="bg-[#3484bf] text-white px-3.5 py-2 rounded-t-md font-bold text-xs shadow-2xs flex items-center justify-between">
          <span>Pharmacy &gt; Item Return List</span>
          <span className="text-[11px] font-normal text-blue-100">
            Outlet: {store}
          </span>
        </div>

        {/* eGHealth Filter Bar Container */}
        <div className="bg-white border border-slate-200 rounded-b-md shadow-2xs p-3 space-y-2.5">
          {/* Row 1: From Date, To Date, Invoice No, Mobile Number, Patient ID, Store */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                From Date
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                To Date
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Invoice No
              </label>
              <input
                type="text"
                placeholder="Invoice No"
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Mobile Number
              </label>
              <input
                type="text"
                placeholder="017XXXXXXXX"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Patient ID
              </label>
              <input
                type="text"
                placeholder="Patient ID"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Store <span className="text-rose-500">*</span>
              </label>
              <select
                value={store}
                onChange={(e) => setStore(e.target.value)}
                className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              >
                <option value="Medicine Store BGHD">Medicine Store BGHD</option>
                <option value="Main Pharmacy Outlet">Main Pharmacy Outlet</option>
                <option value="Emergency Pharmacy Store">Emergency Pharmacy Store</option>
              </select>
            </div>
          </div>

          {/* Row 2: Item Name, [Search], [Reset], [Detail Report], [Summary Report] */}
          <div className="flex flex-col sm:flex-row items-end sm:items-center justify-between gap-2.5 pt-1">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="w-64">
                <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                  Item Name
                </label>
                <input
                  type="text"
                  placeholder="Search item name..."
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
                />
              </div>

              <div className="flex items-center gap-1.5 self-end">
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="h-8 px-3.5 bg-[#3484bf] hover:bg-[#286b9c] text-white font-bold text-xs rounded shadow-2xs flex items-center gap-1 transition-colors"
                >
                  <Search className="h-3.5 w-3.5" />
                  Search
                </button>

                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="h-8 px-3 border border-amber-500 text-amber-700 hover:bg-amber-50 font-bold text-xs rounded shadow-2xs transition-colors"
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Right Buttons: [Detail Report] and [Summary Report] */}
            <div className="flex items-center gap-2 self-end">
              <button
                type="button"
                onClick={handlePrintSummary}
                className="h-8 px-3 bg-[#0ba4a2] hover:bg-[#098b89] text-white font-bold text-xs rounded shadow-2xs flex items-center gap-1 transition-colors"
              >
                <FileText className="h-3.5 w-3.5" />
                Detail Report
              </button>

              <button
                type="button"
                onClick={handlePrintSummary}
                className="h-8 px-3 bg-[#0ea5e9] hover:bg-[#0284c7] text-white font-bold text-xs rounded shadow-2xs flex items-center gap-1 transition-colors"
              >
                <Printer className="h-3.5 w-3.5" />
                Summary Report
              </button>
            </div>
          </div>
        </div>

        {/* eGHealth 12-Column Item Return Grid */}
        <div className="bg-white border border-slate-200 rounded-md shadow-2xs overflow-hidden">
          <div className="overflow-x-auto max-h-[600px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#daf5fc] text-slate-800 font-bold border-b border-[#bce3f7] sticky top-0 shadow-2xs">
                <tr>
                  <th className="py-2.5 px-2.5">SL</th>
                  <th className="py-2.5 px-2.5">Invoice No</th>
                  <th className="py-2.5 px-2.5">Invoice Date</th>
                  <th className="py-2.5 px-2.5">Return Date</th>
                  <th className="py-2.5 px-2.5">Item Name</th>
                  <th className="py-2.5 px-2.5 text-center">Return Qty</th>
                  <th className="py-2.5 px-2.5 text-right">Return Amount</th>
                  <th className="py-2.5 px-2.5 text-right">Discount Return</th>
                  <th className="py-2.5 px-2.5 text-right">Refund Amount</th>
                  <th className="py-2.5 px-2.5">Reason</th>
                  <th className="py-2.5 px-2.5">Return User</th>
                  <th className="py-2.5 px-2.5 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={12} className="py-12 text-center text-slate-500">
                      <Loader2 className="h-6 w-6 animate-spin text-[#3484bf] mx-auto mb-1" />
                      Loading return items...
                    </td>
                  </tr>
                ) : returnItems.length > 0 ? (
                  returnItems.map((row) => (
                    <tr key={row.sl} className="hover:bg-blue-50/30">
                      <td className="py-2.5 px-2.5 font-medium text-slate-500">{row.sl}</td>
                      <td className="py-2.5 px-2.5 font-mono font-bold text-[#3484bf]">
                        {row.invoiceNo}
                      </td>
                      <td className="py-2.5 px-2.5 text-slate-600">{row.invoiceDate}</td>
                      <td className="py-2.5 px-2.5 text-slate-600">{row.returnDate}</td>
                      <td className="py-2.5 px-2.5 font-bold text-slate-900">{row.itemName}</td>
                      <td className="py-2.5 px-2.5 text-center font-bold font-mono text-slate-800">
                        {row.returnQty}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono font-bold text-slate-800">
                        ৳{row.returnAmount.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-rose-600">
                        ৳{row.discountReturn.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono font-black text-emerald-700">
                        ৳{row.refundAmount.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-2.5 text-slate-600">{row.reason}</td>
                      <td className="py-2.5 px-2.5 text-slate-600 font-medium">{row.returnUser}</td>
                      <td className="py-2.5 px-2.5 text-center">
                        <Link
                          to={`/stock/sales-returns`}
                          className="inline-flex p-1 text-[#3484bf] hover:text-[#286b9c]"
                          title="View Return Details"
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={12} className="py-12 text-center text-slate-400 font-medium">
                      No sales return transactions found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Footer Count */}
          <div className="p-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 font-medium flex items-center justify-between">
            <span>Showing {returnItems.length} return entries</span>
            <div className="flex items-center gap-1 text-[11px]">
              <span className="font-semibold text-slate-800">Popular Diagnostic Centre Ltd</span>
              <span>•</span>
              <span>Medicine Store BGHD</span>
            </div>
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
