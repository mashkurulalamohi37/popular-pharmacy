import React from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Trash2, ArrowUp, ArrowDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface EnterpriseCartItem {
  id: string;
  name: string;
  generic?: string;
  barcode?: string;
  batchNo: string;
  expiry?: string;
  stock: number;
  cp: number; // Cost Price
  mrp: number; // Maximum Retail Price (selling price)
  quantity: number;
  discountPercent: number;
  discountAmount: number;
  medicineId?: string;
  batchId?: string;
  prescriptionItemId?: string;
  isService?: boolean;
}

export interface EnterpriseCartTableProps {
  items: EnterpriseCartItem[];
  selectedItemIds: string[];
  onToggleSelectItem: (id: string) => void;
  onToggleSelectAll: () => void;
  onUpdateQuantity: (id: string, qty: number) => void;
  onUpdateDiscountPercent: (id: string, percent: number) => void;
  onUpdateDiscountAmount: (id: string, amount: number) => void;
  onUpdateUnitPrice?: (id: string, mrp: number) => void;
  onRemoveItem: (id: string) => void;
  onMoveItemUp?: (index: number) => void;
  onMoveItemDown?: (index: number) => void;
  remarks: string;
  onRemarksChange: (remarks: string) => void;
}

export const EnterpriseCartTable: React.FC<EnterpriseCartTableProps> = ({
  items,
  selectedItemIds,
  onToggleSelectItem,
  onToggleSelectAll,
  onUpdateQuantity,
  onUpdateDiscountPercent,
  onUpdateDiscountAmount,
  onRemoveItem,
  onMoveItemUp,
  onMoveItemDown,
  remarks,
  onRemarksChange,
}) => {
  const allSelected = items.length > 0 && selectedItemIds.length === items.length;
  const someSelected = selectedItemIds.length > 0 && selectedItemIds.length < items.length;

  // Total metrics
  const totalItemCount = items.length;
  const totalQuantityCount = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

  return (
    <div className="bg-white border border-[#bce3f7] rounded shadow-xs overflow-hidden mb-3">
      {/* Scrollable Table Container */}
      <div className="overflow-x-auto min-h-[200px] max-h-[360px] overflow-y-auto">
        <table className="w-full text-xs text-left border-collapse">
          {/* Table Header (Styled to match enterprise hospital system) */}
          <thead className="bg-[#daf5fc] text-[#1e3a5f] font-bold border-b border-[#bce3f7] sticky top-0 z-10 select-none">
            <tr>
              <th className="py-2 px-2 text-center w-10 border-r border-[#bce3f7]">SL</th>
              <th className="py-2 px-2.5 border-r border-[#bce3f7] min-w-[220px]">
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={allSelected ? true : someSelected ? "indeterminate" : false}
                    onCheckedChange={onToggleSelectAll}
                    aria-label="Select all items"
                    className="w-3.5 h-3.5"
                  />
                  <span>Item Name</span>
                </div>
              </th>
              <th className="py-2 px-2 text-center w-20 border-r border-[#bce3f7]">Issue Qty</th>
              <th className="py-2 px-2 text-right w-16 border-r border-[#bce3f7]">CP</th>
              <th className="py-2 px-2 text-right w-16 border-r border-[#bce3f7]">MRP</th>
              {/* Dual discount sub-headers */}
              <th className="py-1 px-1 text-center w-28 border-r border-[#bce3f7]" colSpan={2}>
                <div className="text-[11px] font-semibold text-slate-600 border-b border-[#bce3f7] pb-0.5">
                  Disc
                </div>
                <div className="grid grid-cols-2 text-[10px] pt-0.5">
                  <span className="border-r border-[#bce3f7]">%</span>
                  <span>Amt</span>
                </div>
              </th>
              <th className="py-2 px-2 text-center w-14 border-r border-[#bce3f7]">Stock</th>
              <th className="py-2 px-2 text-right w-20 border-r border-[#bce3f7]">Total Amt (CP)</th>
              <th className="py-2 px-2 text-right w-20 border-r border-[#bce3f7]">Total Amt (MRP)</th>
              <th className="py-2 px-2 text-right w-16 border-r border-[#bce3f7]">Disc</th>
              <th className="py-2 px-2 text-right w-20 border-r border-[#bce3f7] font-bold text-slate-900">
                Pt. Payable
              </th>
              <th className="py-2 px-2 text-center w-16 text-slate-400">Action</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={13} className="py-12 text-center text-slate-400 italic bg-slate-50/50">
                  No medicines added to sale yet. Search or scan an item above and click{" "}
                  <strong className="text-emerald-700">[Add]</strong>.
                </td>
              </tr>
            ) : (
              items.map((item, idx) => {
                const isSelected = selectedItemIds.includes(item.id);
                const qty = Number(item.quantity) || 0;
                const cp = Number(item.cp) || 0;
                const mrp = Number(item.mrp) || 0;
                const totalCp = qty * cp;
                const totalMrp = qty * mrp;
                const discAmt = Number(item.discountAmount) || 0;
                const ptPayable = Math.max(0, totalMrp - discAmt);

                return (
                  <tr
                    key={item.id}
                    className={cn(
                      "hover:bg-[#f0f8fd] transition-colors",
                      isSelected ? "bg-[#e8f6fd]" : idx % 2 === 1 ? "bg-[#fbfdfe]" : "bg-white"
                    )}
                  >
                    {/* SL */}
                    <td className="py-1.5 px-2 text-center text-slate-500 font-medium border-r border-slate-100">
                      {idx + 1}
                    </td>

                    {/* Item Name */}
                    <td className="py-1.5 px-2.5 border-r border-slate-100">
                      <div className="flex items-center gap-2">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => onToggleSelectItem(item.id)}
                          aria-label={`Select ${item.name}`}
                          className="w-3.5 h-3.5 shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800 hover:text-blue-700 block truncate">
                            {item.name}
                          </span>
                          <span className="text-[10px] text-slate-400 block truncate">
                            Batch: <span className="font-mono text-slate-600">{item.batchNo}</span>
                            {item.expiry && ` • Exp: ${item.expiry}`}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Issue Qty */}
                    <td className="py-1.5 px-1 text-center border-r border-slate-100">
                      <Input
                        type="number"
                        min="1"
                        max={item.stock > 0 ? item.stock : undefined}
                        className="h-7 w-16 text-xs text-center font-bold border-slate-300 mx-auto"
                        value={item.quantity}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          if (!isNaN(val) && val >= 1) {
                            onUpdateQuantity(item.id, val);
                          }
                        }}
                      />
                    </td>

                    {/* CP */}
                    <td className="py-1.5 px-2 text-right text-slate-600 font-mono border-r border-slate-100">
                      {cp.toFixed(2)}
                    </td>

                    {/* MRP */}
                    <td className="py-1.5 px-2 text-right text-slate-800 font-mono font-medium border-r border-slate-100">
                      {mrp.toFixed(2)}
                    </td>

                    {/* Disc % */}
                    <td className="py-1.5 px-1 text-center border-r border-slate-100 w-14">
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        className="h-7 w-12 text-xs text-center border-slate-300 mx-auto font-mono"
                        value={item.discountPercent || ""}
                        placeholder="0"
                        onChange={(e) => {
                          const p = parseFloat(e.target.value);
                          onUpdateDiscountPercent(item.id, isNaN(p) ? 0 : p);
                        }}
                      />
                    </td>

                    {/* Disc Amt */}
                    <td className="py-1.5 px-1 text-center border-r border-slate-100 w-14">
                      <Input
                        type="number"
                        min="0"
                        step="0.5"
                        className="h-7 w-12 text-xs text-center border-slate-300 mx-auto font-mono"
                        value={item.discountAmount ? Number(item.discountAmount).toFixed(1) : ""}
                        placeholder="0"
                        onChange={(e) => {
                          const a = parseFloat(e.target.value);
                          onUpdateDiscountAmount(item.id, isNaN(a) ? 0 : a);
                        }}
                      />
                    </td>

                    {/* Stock */}
                    <td
                      className={cn(
                        "py-1.5 px-2 text-center font-bold border-r border-slate-100",
                        item.stock > 0 ? "text-emerald-600" : "text-red-500"
                      )}
                    >
                      {item.stock}
                    </td>

                    {/* Total Amt (CP) */}
                    <td className="py-1.5 px-2 text-right text-slate-600 font-mono border-r border-slate-100">
                      {totalCp.toFixed(2)}
                    </td>

                    {/* Total Amt (MRP) */}
                    <td className="py-1.5 px-2 text-right text-slate-800 font-mono font-medium border-r border-slate-100">
                      {totalMrp.toFixed(2)}
                    </td>

                    {/* Line Disc */}
                    <td className="py-1.5 px-2 text-right text-slate-600 font-mono border-r border-slate-100">
                      {discAmt.toFixed(2)}
                    </td>

                    {/* Pt. Payable */}
                    <td className="py-1.5 px-2 text-right font-bold text-slate-900 font-mono border-r border-slate-100 bg-slate-50/50">
                      ৳{ptPayable.toFixed(2)}
                    </td>

                    {/* Action buttons (Delete & Reorder) */}
                    <td className="py-1.5 px-2 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {onMoveItemUp && idx > 0 && (
                          <button
                            type="button"
                            onClick={() => onMoveItemUp(idx)}
                            className="p-1 text-slate-400 hover:text-slate-600 rounded"
                            title="Move Up"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                        )}
                        {onMoveItemDown && idx < items.length - 1 && (
                          <button
                            type="button"
                            onClick={() => onMoveItemDown(idx)}
                            className="p-1 text-slate-400 hover:text-slate-600 rounded"
                            title="Move Down"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                          title="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Table Footer Bar: Remarks on left, Item: X, Quantity: Y on right */}
      <div className="bg-[#daf5fc]/50 border-t border-[#bce3f7] px-3 py-2 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-700">
        <div className="flex items-center gap-2 w-full sm:w-2/3">
          <span className="font-semibold text-slate-700 whitespace-nowrap">Remarks:</span>
          <Input
            className="h-8 text-xs bg-white border-[#bce3f7] w-full"
            placeholder="Invoice remarks / instructions..."
            value={remarks}
            onChange={(e) => onRemarksChange(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-4 text-xs font-bold text-slate-800 shrink-0 select-none">
          <div className="bg-white px-2.5 py-1 rounded border border-[#bce3f7] shadow-2xs">
            <span>Item: </span>
            <span className="text-[#3484bf] font-mono">{totalItemCount}</span>
          </div>
          <div className="bg-white px-2.5 py-1 rounded border border-[#bce3f7] shadow-2xs">
            <span>Quantity: </span>
            <span className="text-[#3484bf] font-mono">{totalQuantityCount}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

