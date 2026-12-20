import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Save,
  FilePlus,
  List,
  RotateCcw,
  Bookmark,
  Archive,
  Search,
  Printer,
  Trash2,
  CheckCircle,
  Clock,
  Percent,
  X,
  Loader2,
  Eye,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { formatCurrencyWithCommas } from "@/lib/currency";

export interface EnterpriseDraftItem {
  id: string;
  name: string;
  quantity: number;
  price: number;
}

export interface EnterpriseDraft {
  id: string;
  label: string;
  createdAt: string;
  customerName?: string;
  customerPhone?: string;
  itemCount: number;
  totalAmount: number;
  data: any; // snapshot of cart, customer, discounts, remarks
}

export interface EnterpriseActionSummaryProps {
  // Financial numbers
  actualAmount: number; // Gross MRP before discounts
  totalDiscount: number; // Total line discounts + gross discount
  totalAmount: number; // Net payable amount
  receivedAmount: number; // Sum of tender payments
  dueAmount: number; // Remaining due balance

  // Gross Discount controls
  grossDiscountType: "percentage" | "fixed";
  grossDiscountValue: string;
  onGrossDiscountTypeChange: (type: "percentage" | "fixed") => void;
  onGrossDiscountValueChange: (val: string) => void;
  onApplyGrossDiscount: () => void;
  onClearGrossDiscount: () => void;

  // Drafts
  drafts: EnterpriseDraft[];
  selectedDraftId: string;
  onSelectDraft: (id: string) => void;
  onSaveAsDraft: () => void;
  onDeleteDraft?: (id: string) => void;

  // Action Button handlers
  onSave: () => void;
  onNew: () => void;
  onReset: () => void;
  onViewInvoice?: (invoiceNumber: string) => void;
  onPrintInvoice?: (invoiceNumber: string) => void;

  // States
  isSaving?: boolean;
  canSave?: boolean;
}

export const EnterpriseActionSummary: React.FC<EnterpriseActionSummaryProps> = ({
  actualAmount,
  totalDiscount,
  totalAmount,
  receivedAmount,
  dueAmount,
  grossDiscountType,
  grossDiscountValue,
  onGrossDiscountTypeChange,
  onGrossDiscountValueChange,
  onApplyGrossDiscount,
  onClearGrossDiscount,
  drafts,
  selectedDraftId,
  onSelectDraft,
  onSaveAsDraft,
  onDeleteDraft,
  onSave,
  onNew,
  onReset,
  onViewInvoice,
  onPrintInvoice,
  isSaving = false,
  canSave = true,
}) => {
  // Modals state
  const [showSalesListModal, setShowSalesListModal] = useState<boolean>(false);
  const [showReservedModal, setShowReservedModal] = useState<boolean>(false);

  // Sales list data
  const [salesList, setSalesList] = useState<any[]>([]);
  const [loadingSales, setLoadingSales] = useState<boolean>(false);
  const [salesSearchQuery, setSalesSearchQuery] = useState<string>("");

  const fetchRecentSales = async (q?: string) => {
    try {
      setLoadingSales(true);
      const res = await apiClient.getSales({ q: q || undefined, limit: 30 });
      setSalesList(res || []);
    } catch (e: any) {
      console.error("Failed to load recent sales:", e);
      toast.error("Could not fetch sales invoices");
    } finally {
      setLoadingSales(false);
    }
  };

  const handleOpenSalesList = () => {
    setShowSalesListModal(true);
    fetchRecentSales();
  };

  const handleSearchSalesSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchRecentSales(salesSearchQuery.trim());
  };

  return (
    <div className="flex flex-col h-full bg-[#f8fbfe] border border-[#bce3f7] rounded shadow-sm text-xs select-none">
      {/* 1. Header Line: Gross Disc. & Draft Selector */}
      <div className="px-3 py-1.5 border-b border-[#bce3f7] bg-[#daf5fc] flex flex-wrap items-center justify-between gap-2">
        {/* Gross Disc Input */}
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-[#1e3a5f] whitespace-nowrap text-[11px]">
            Gross Disc.
          </span>
          <div className="flex items-center">
            <Input
              type="number"
              min="0"
              step="any"
              placeholder="0"
              value={grossDiscountValue}
              onChange={(e) => onGrossDiscountValueChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onApplyGrossDiscount();
                }
              }}
              className="h-6 w-16 text-xs text-right px-1.5 py-0 bg-white border border-[#90bfe5] rounded-l focus-visible:ring-1 focus-visible:ring-[#3484bf]"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                onGrossDiscountTypeChange(grossDiscountType === "percentage" ? "fixed" : "percentage")
              }
              title={`Toggle ${grossDiscountType === "percentage" ? "Fixed Amount (৳)" : "Percentage (%)"}`}
              className="h-6 px-1.5 text-[10px] font-bold border-l-0 border-[#90bfe5] rounded-r rounded-l-none bg-[#e2eef8] hover:bg-[#d0e5f5] text-[#1e3a5f]"
            >
              {grossDiscountType === "percentage" ? "%" : "৳"}
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={onApplyGrossDiscount}
            className="h-6 px-2 text-[10px] bg-[#3484bf] hover:bg-[#276e9f] text-white rounded font-semibold"
          >
            Apply
          </Button>
          {Number(grossDiscountValue) > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onClearGrossDiscount}
              className="h-6 px-1 text-[10px] text-red-600 hover:text-red-700 hover:bg-red-50"
              title="Clear gross discount"
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>

        {/* Draft Selector */}
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-[#1e3a5f] whitespace-nowrap text-[11px]">
            Draft
          </span>
          <Select
            value={selectedDraftId || "none"}
            onValueChange={(val) => {
              if (val !== "none") {
                onSelectDraft(val);
              }
            }}
          >
            <SelectTrigger className="h-6 w-36 text-xs bg-white border border-[#90bfe5] px-2 py-0 focus:ring-1 focus:ring-[#3484bf]">
              <SelectValue placeholder="Select Draft" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">-- Select Draft --</SelectItem>
              {drafts.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.label} ({d.itemCount} items)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* 2. Main Content Body: Side-by-Side Horizontal Split (Matching 5_right_panel.jpg) */}
      <div className="p-2.5 flex-1 flex flex-col justify-center">
        <div className="grid grid-cols-12 gap-2.5 items-stretch h-full">
          {/* Left Column (approx 46%): The 5 Financial ERP Rows */}
          <div className="col-span-12 sm:col-span-5 flex flex-col justify-between gap-1.5">
            {/* Actual Amount */}
            <div className="flex items-stretch h-7 text-xs">
              <span className="w-[52%] bg-[#daf5fc] border border-[#bce3f7] rounded-l px-2 flex items-center font-semibold text-[#1e3a5f] text-[11px]">
                Actual Amount:
              </span>
              <span className="w-[48%] bg-white border border-l-0 border-[#bce3f7] rounded-r px-2 flex items-center justify-end font-mono font-bold text-slate-900 text-xs tabular-nums">
                ৳ {formatCurrencyWithCommas(actualAmount || 0)}
              </span>
            </div>

            {/* Total Discount */}
            <div className="flex items-stretch h-7 text-xs">
              <span className="w-[52%] bg-[#daf5fc] border border-[#bce3f7] rounded-l px-2 flex items-center font-semibold text-[#1e3a5f] text-[11px]">
                Total Discount:
              </span>
              <span className="w-[48%] bg-white border border-l-0 border-[#bce3f7] rounded-r px-2 flex items-center justify-end font-mono font-semibold text-emerald-700 text-xs tabular-nums">
                {totalDiscount > 0 ? `- ৳ ${formatCurrencyWithCommas(totalDiscount)}` : "৳ 0.00"}
              </span>
            </div>

            {/* Total Amount (Bold Accent) */}
            <div className="flex items-stretch h-7 text-xs">
              <span className="w-[52%] bg-[#daf5fc] border border-[#bce3f7] rounded-l px-2 flex items-center font-bold text-[#1e3a5f] text-[11px]">
                Total Amount:
              </span>
              <span className="w-[48%] bg-white border border-l-0 border-[#bce3f7] rounded-r px-2 flex items-center justify-end font-mono font-extrabold text-[#3484bf] text-sm tabular-nums">
                ৳ {formatCurrencyWithCommas(totalAmount || 0)}
              </span>
            </div>

            {/* Rec. Amount */}
            <div className="flex items-stretch h-7 text-xs">
              <span className="w-[52%] bg-[#daf5fc] border border-[#bce3f7] rounded-l px-2 flex items-center font-semibold text-[#1e3a5f] text-[11px]">
                Rec. Amount:
              </span>
              <span className="w-[48%] bg-white border border-l-0 border-[#bce3f7] rounded-r px-2 flex items-center justify-end font-mono font-semibold text-slate-800 text-xs tabular-nums">
                ৳ {formatCurrencyWithCommas(receivedAmount || 0)}
              </span>
            </div>

            {/* Due Amount (Signature Coral-Red in hospital ERP) */}
            <div className="flex items-stretch h-7 text-xs">
              <span className="w-[52%] bg-[#daf5fc] border border-[#bce3f7] rounded-l px-2 flex items-center font-bold text-[#d32f2f] text-[11px]">
                Due Amount:
              </span>
              <span
                className={`w-[48%] bg-white border border-l-0 border-[#bce3f7] rounded-r px-2 flex items-center justify-end font-mono font-extrabold text-xs tabular-nums ${
                  dueAmount > 0.01 ? "text-[#d32f2f]" : "text-emerald-700"
                }`}
              >
                ৳ {formatCurrencyWithCommas(dueAmount || 0)}
              </span>
            </div>
          </div>

          {/* Right Column (approx 54%): 2x3 Grid of Colored Buttons (Exact Sampled Hexes) */}
          <div className="col-span-12 sm:col-span-7 grid grid-cols-2 gap-2 content-between">
            {/* Row 1 */}
            {/* Save: #3d9a3f */}
            <Button
              type="button"
              disabled={!canSave || isSaving}
              onClick={onSave}
              title="Complete and Save Sale (F10 or Ctrl+Enter)"
              style={{ backgroundColor: "#3d9a3f", backgroundImage: "none" }} className="h-11 text-xs font-bold text-white !bg-[#3d9a3f] hover:bg-[#348536] shadow-sm rounded flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>Save (F10)</span>
            </Button>

            {/* New: #6bab3d */}
            <Button
              type="button"
              onClick={onNew}
              title="New Sale (F9)"
              style={{ backgroundColor: "#6bab3d", backgroundImage: "none" }} className="h-11 text-xs font-bold text-white !bg-[#6bab3d] hover:bg-[#5d9535] shadow-sm rounded flex items-center justify-center gap-1.5 transition-colors"
            >
              <FilePlus className="w-4 h-4" />
              <span>New (F9)</span>
            </Button>

            {/* Row 2 */}
            {/* List: #0ba4a2 */}
            <Button
              type="button"
              onClick={handleOpenSalesList}
              title="Recent Sales Invoices List"
              style={{ backgroundColor: "#0ba4a2", backgroundImage: "none" }} className="h-11 text-xs font-bold text-white !bg-[#0ba4a2] hover:bg-[#098e8c] shadow-sm rounded flex items-center justify-center gap-1.5 transition-colors"
            >
              <List className="w-4 h-4" />
              <span>List</span>
            </Button>

            {/* Reset: #73758a */}
            <Button
              type="button"
              onClick={onReset}
              title="Reset Sale (Alt+R)"
              style={{ backgroundColor: "#73758a", backgroundImage: "none" }} className="h-11 text-xs font-bold text-white !bg-[#73758a] hover:bg-[#626477] shadow-sm rounded flex items-center justify-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset</span>
            </Button>

            {/* Row 3 */}
            {/* Save as Draft: #f7be57 */}
            <Button
              type="button"
              onClick={onSaveAsDraft}
              title="Save as Draft (F8)"
              style={{ backgroundColor: "#f7be57", backgroundImage: "none" }} className="h-11 text-xs font-bold text-white !bg-[#f7be57] hover:bg-[#e6af4c] shadow-sm rounded flex items-center justify-center gap-1.5 transition-colors"
            >
              <Bookmark className="w-4 h-4" />
              <span>Save as Draft</span>
            </Button>

            {/* Reserved Item(s): #3484bf */}
            <Button
              type="button"
              onClick={() => setShowReservedModal(true)}
              title="View Reserved Items & Drafts"
              style={{ backgroundColor: "#3484bf", backgroundImage: "none" }} className="h-11 text-xs font-bold text-white !bg-[#3484bf] hover:bg-[#276e9f] shadow-sm rounded flex items-center justify-center gap-1.5 transition-colors"
            >
              <Archive className="w-4 h-4" />
              <span>Reserved Item(s)</span>
            </Button>
          </div>
        </div>
      </div>

      {/* ======================= MODALS ======================= */}

      {/* 1. Recent Sales / Invoices List Modal */}
      <Dialog open={showSalesListModal} onOpenChange={setShowSalesListModal}>
        <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-3 bg-[#3484bf] text-white">
            <DialogTitle className="text-sm font-semibold flex items-center gap-2">
              <List className="w-4 h-4" />
              Recent Pharmacy Sales Invoices
            </DialogTitle>
          </DialogHeader>

          {/* Search bar inside modal */}
          <form
            onSubmit={handleSearchSalesSubmit}
            className="p-3 bg-slate-50 border-b flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-slate-400" />
              <Input
                placeholder="Search invoice number, customer name or phone..."
                value={salesSearchQuery}
                onChange={(e) => setSalesSearchQuery(e.target.value)}
                className="pl-8 h-9 text-xs bg-white"
              />
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-9 text-xs bg-[#3484bf] hover:bg-[#276e9f] text-white"
            >
              Search
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSalesSearchQuery("");
                fetchRecentSales("");
              }}
              className="h-9 text-xs"
            >
              Reset
            </Button>
          </form>

          {/* Table */}
          <div className="flex-1 overflow-auto p-2">
            {loadingSales ? (
              <div className="py-12 flex flex-col items-center justify-center text-slate-500 gap-2">
                <Loader2 className="w-6 h-6 animate-spin text-[#3484bf]" />
                <span className="text-xs">Loading sales invoices...</span>
              </div>
            ) : salesList.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No recent sales invoices found.
              </div>
            ) : (
              <div className="border border-slate-200 rounded overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#daf5fc] text-[#1e3a5f] font-semibold border-b border-slate-200">
                    <tr>
                      <th className="p-2">Invoice No</th>
                      <th className="p-2">Date / Time</th>
                      <th className="p-2">Customer</th>
                      <th className="p-2 text-right">Items</th>
                      <th className="p-2 text-right">Total (৳)</th>
                      <th className="p-2 text-right">Paid (৳)</th>
                      <th className="p-2 text-right">Due (৳)</th>
                      <th className="p-2 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {salesList.map((sale) => (
                      <tr key={sale.id} className="hover:bg-blue-50/50">
                        <td className="p-2 font-mono font-bold text-[#3484bf]">
                          {sale.invoice_number}
                        </td>
                        <td className="p-2 text-slate-600">
                          {new Date(sale.created_at).toLocaleString([], {
                            dateStyle: "short",
                            timeStyle: "short",
                          })}
                        </td>
                        <td className="p-2">
                          <span className="font-medium text-slate-800">
                            {sale.customer_name || "Walk-in Patient"}
                          </span>
                          {sale.customer_phone && (
                            <div className="text-[10px] text-slate-500">{sale.customer_phone}</div>
                          )}
                        </td>
                        <td className="p-2 text-right tabular-nums">
                          {sale.item_count || sale.sale_items?.length || "-"}
                        </td>
                        <td className="p-2 text-right font-semibold tabular-nums text-slate-800">
                          ৳ {formatCurrencyWithCommas(sale.grand_total || 0)}
                        </td>
                        <td className="p-2 text-right tabular-nums text-emerald-700 font-medium">
                          ৳ {formatCurrencyWithCommas(sale.amount_received || 0)}
                        </td>
                        <td
                          className={`p-2 text-right tabular-nums font-bold ${
                            Number(sale.amount_due) > 0 ? "text-red-600" : "text-slate-500"
                          }`}
                        >
                          ৳ {formatCurrencyWithCommas(sale.amount_due || 0)}
                        </td>
                        <td className="p-2 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                onViewInvoice?.(sale.invoice_number);
                                setShowSalesListModal(false);
                              }}
                              className="h-6 px-2 text-[10px] gap-1 border-blue-300 text-blue-700 hover:bg-blue-50"
                              title="View Invoice Receipt"
                            >
                              <Eye className="w-3 h-3" />
                              View
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                onPrintInvoice?.(sale.invoice_number);
                              }}
                              className="h-6 px-2 text-[10px] gap-1 border-slate-300 text-slate-700 hover:bg-slate-100"
                              title="Print Invoice"
                            >
                              <Printer className="w-3 h-3" />
                              Print
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <DialogFooter className="p-2.5 bg-slate-50 border-t flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowSalesListModal(false)}
              className="text-xs"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 2. Reserved Items / Drafts Modal */}
      <Dialog open={showReservedModal} onOpenChange={setShowReservedModal}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-3 bg-[#3484bf] text-white">
            <DialogTitle className="text-sm font-semibold flex items-center gap-2">
              <Archive className="w-4 h-4" />
              Reserved Item(s) & Saved Drafts
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 overflow-auto p-3">
            {drafts.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                <Clock className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                No reserved items or drafts saved yet.
                <p className="text-[11px] text-slate-400 mt-1">
                  Click "Save as Draft" in the POS to hold the current cart and patient session.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {drafts.map((d) => (
                  <div
                    key={d.id}
                    className="border border-slate-200 rounded p-2.5 bg-white hover:bg-blue-50/40 transition-colors flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-800 text-xs">
                          {d.label}
                        </span>
                        <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          {d.itemCount} items
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Patient:{" "}
                        <strong className="text-slate-700">
                          {d.customerName || "Walk-in"}
                        </strong>
                        {d.customerPhone ? ` (${d.customerPhone})` : ""} · Saved:{" "}
                        {d.createdAt}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="text-[10px] text-slate-500">Estimated Total</div>
                        <div className="font-bold text-xs text-[#3484bf]">
                          ৳ {formatCurrencyWithCommas(d.totalAmount || 0)}
                        </div>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          onSelectDraft(d.id);
                          setShowReservedModal(false);
                          toast.success(`Loaded draft "${d.label}"`);
                        }}
                        className="h-7 px-2.5 text-xs bg-[#3484bf] hover:bg-[#276e9f] text-white"
                      >
                        Restore
                      </Button>

                      {onDeleteDraft && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => onDeleteDraft(d.id)}
                          className="h-7 w-7 p-0 text-red-600 hover:text-red-700 hover:bg-red-50"
                          title="Delete draft"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className="p-2.5 bg-slate-50 border-t flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowReservedModal(false)}
              className="text-xs"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

