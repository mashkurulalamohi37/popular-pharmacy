import React, { useState, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Plus, Check } from "lucide-react";
import { type PosProduct } from "./RapidMedicineEntryStrip";

export interface ProductListDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: PosProduct[];
  onSelectProduct: (product: PosProduct, quantity: number) => void;
}

export const ProductListDialog: React.FC<ProductListDialogProps> = ({
  open,
  onOpenChange,
  products,
  onSelectProduct,
}) => {
  const [filterQuery, setFilterQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ["All", ...Array.from(set)];
  }, [products]);

  const filtered = useMemo(() => {
    let list = products;
    if (selectedCategory !== "All") {
      list = list.filter((p) => p.category === selectedCategory);
    }
    if (filterQuery.trim()) {
      const q = filterQuery.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.generic.toLowerCase().includes(q) ||
          p.batchNo.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q))
      );
    }
    return list;
  }, [products, filterQuery, selectedCategory]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col p-4">
        <DialogHeader className="pb-2 border-b border-slate-200">
          <DialogTitle className="text-base font-bold text-slate-800 flex items-center justify-between">
            <span>Inventory Medicine List &amp; Quick Add</span>
            <span className="text-xs font-normal text-slate-500">
              Total Items: <strong>{products.length}</strong>
            </span>
          </DialogTitle>
        </DialogHeader>

        {/* Filter and Category Strip */}
        <div className="flex flex-col sm:flex-row gap-2 py-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              className="pl-9 h-9 text-xs"
              placeholder="Search by medicine name, generic, batch or barcode..."
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              autoFocus
            />
          </div>

          <div className="flex gap-1 overflow-x-auto pb-1 sm:pb-0 items-center">
            {categories.slice(0, 8).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`text-xs px-2.5 py-1 rounded border transition-colors whitespace-nowrap ${
                  selectedCategory === cat
                    ? "bg-[#1f6fb2] text-white border-[#1f6fb2] font-semibold"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Products Table */}
        <div className="flex-1 overflow-y-auto border border-slate-200 rounded-md">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-100 text-slate-700 sticky top-0 font-semibold border-b border-slate-200 z-10">
              <tr>
                <th className="py-2 px-2.5">Medicine Name</th>
                <th className="py-2 px-2">Category</th>
                <th className="py-2 px-2">Batch No</th>
                <th className="py-2 px-2">Expiry</th>
                <th className="py-2 px-2 text-right">CP</th>
                <th className="py-2 px-2 text-right">MRP</th>
                <th className="py-2 px-2 text-center">Stock</th>
                <th className="py-2 px-2 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400 italic">
                    No products found matching your search.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-blue-50/50 transition-colors">
                    <td className="py-2 px-2.5">
                      <div className="font-semibold text-slate-900">{item.name}</div>
                      <div className="text-[11px] text-slate-500">{item.generic}</div>
                    </td>
                    <td className="py-2 px-2 text-slate-600">{item.category || "General"}</td>
                    <td className="py-2 px-2 font-mono text-slate-700">{item.batchNo}</td>
                    <td className="py-2 px-2 text-slate-600">{item.expiry}</td>
                    <td className="py-2 px-2 text-right font-mono text-slate-600">
                      {item.cp.toFixed(2)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono font-bold text-slate-900">
                      ৳{item.mrp.toFixed(2)}
                    </td>
                    <td className="py-2 px-2 text-center">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded font-bold text-[11px] ${
                          item.stock > 0
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-red-50 text-red-600"
                        }`}
                      >
                        {item.stock}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-center">
                      <Button
                        size="sm"
                        disabled={item.stock <= 0}
                        onClick={() => {
                          onSelectProduct(item, 1);
                          onOpenChange(false);
                        }}
                        className="h-7 px-2 text-xs bg-[#27ae60] hover:bg-[#219653] text-white"
                      >
                        <Plus className="w-3 h-3 mr-1" />
                        Add
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
};

