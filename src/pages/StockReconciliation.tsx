import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { apiClient } from "@/lib/api-client";
import { useActiveLocation } from "@/hooks/useActiveLocation";
import { toast } from "sonner";
import {
  Search,
  RotateCcw,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  Package,
  Layers,
  AlertCircle,
} from "lucide-react";

interface ReconItemDraft {
  id: string;
  medicineId: string;
  itemName: string;
  currentStock: number;
  category: string;
  reconType: "Excess" | "Shortage" | "Damage" | "Expiry";
  reconQty: number;
  salesRate: number;
  reason: string;
  isReturn: boolean;
}

export default function StockReconciliation() {
  const queryClient = useQueryClient();
  const { locations, selectedLocationId } = useActiveLocation();

  const [store, setStore] = useState<string>("Medicine Store BGHD");
  const [itemQuery, setItemQuery] = useState<string>("");
  const [selectedMedicine, setSelectedMedicine] = useState<any | null>(null);
  const [reconType, setReconType] = useState<"Excess" | "Shortage" | "Damage" | "Expiry">("Shortage");
  const [reconQty, setReconQty] = useState<number>(1);
  const [salesRate, setSalesRate] = useState<number>(0);
  const [reason, setReason] = useState<string>("");
  const [isReturn, setIsReturn] = useState<boolean>(false);

  const [draftItems, setDraftItems] = useState<ReconItemDraft[]>([]);

  // Search medicines
  const { data: searchResults = [] } = useQuery({
    queryKey: ["medicines-recon-search", itemQuery],
    queryFn: async () => {
      if (!itemQuery || itemQuery.length < 2) return [];
      const res = await apiClient.get<any[]>(`/inventory/medicines?search=${encodeURIComponent(itemQuery)}&limit=10`);
      return res || [];
    },
    enabled: itemQuery.length >= 2 && !selectedMedicine,
  });

  const handleSelectMedicine = (med: any) => {
    setSelectedMedicine(med);
    setItemQuery(med.name);
    setSalesRate(Number(med.mrp || med.unit_price || 0));
  };

  const handleAddItem = () => {
    if (!selectedMedicine) {
      toast.error("Please search and select a medicine first.");
      return;
    }
    if (reconQty <= 0) {
      toast.error("Reconciliation quantity must be greater than zero.");
      return;
    }

    const newItem: ReconItemDraft = {
      id: Math.random().toString(36).substring(2, 9),
      medicineId: selectedMedicine.id,
      itemName: selectedMedicine.name,
      currentStock: Number(selectedMedicine.stock_quantity || selectedMedicine.quantity || 0),
      category: selectedMedicine.category || "MEDICINE",
      reconType,
      reconQty,
      salesRate,
      reason: reason.trim() || `${reconType} adjustment`,
      isReturn,
    };

    setDraftItems((prev) => [...prev, newItem]);

    // Reset item form
    setSelectedMedicine(null);
    setItemQuery("");
    setReconQty(1);
    setSalesRate(0);
    setReason("");
    setIsReturn(false);
    toast.success(`Added ${newItem.itemName} to reconciliation list.`);
  };

  const handleRemoveItem = (id: string) => {
    setDraftItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleResetForm = () => {
    setSelectedMedicine(null);
    setItemQuery("");
    setReconQty(1);
    setSalesRate(0);
    setReason("");
    setIsReturn(false);
  };

  const handleResetAll = () => {
    handleResetForm();
    setDraftItems([]);
    toast.info("Reconciliation draft cleared.");
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (draftItems.length === 0) {
        throw new Error("No items added to reconcile.");
      }

      const activeStoreId = locations.find((l) => l.name === store)?.id || selectedLocationId || locations[0]?.id;
      return apiClient.post<{ message: string; id: string }>("/stock/adjustment", {
        store_id: activeStoreId,
        notes: `eGHealth Reconciliation for ${store}`,
        items: draftItems.map((item) => ({
          medicine_id: item.medicineId,
          adjusted_qty: item.reconQty,
          adjust_type: item.reconType === "Excess" ? "positive" : "negative",
          adjust_reason: item.reason,
          remarks: `${item.reconType} reconciliation`,
        })),
      });
    },
    onSuccess: () => {
      toast.success("Stock reconciliation saved successfully!");
      setDraftItems([]);
      queryClient.invalidateQueries({ queryKey: ["pharmacy-dashboard"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to save stock reconciliation.");
    },
  });

  return (
    <MainLayout
      title="Stock Reconciliation"
      subtitle="Popular Diagnostic Centre Ltd Inventory Audit"
    >
      <div className="space-y-3 pb-8">
        {/* eGHealth Blue Breadcrumb Title Bar */}
        <div className="bg-[#3484bf] text-white px-3.5 py-2 rounded-t-md font-bold text-xs shadow-2xs flex items-center justify-between">
          <span>Pharmacy &gt; Stock Reconciliation</span>
          <span className="text-[11px] font-normal text-blue-100">
            Outlet: {store}
          </span>
        </div>

        {/* eGHealth Criteria & Item Entry Form */}
        <div className="bg-white border border-slate-200 rounded-b-md shadow-2xs p-3.5 space-y-3">
          {/* Row 1: Store */}
          <div className="max-w-md">
            <label className="block text-xs font-bold text-slate-700 mb-0.5">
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

          {/* Row 2: Item Name, Current Stock, Category, Recon. Type, Recon. Qty */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5 items-end">
            {/* Item Name Typeahead */}
            <div className="relative">
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Item Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="Search Item Name"
                value={itemQuery}
                onChange={(e) => {
                  setItemQuery(e.target.value);
                  if (selectedMedicine && e.target.value !== selectedMedicine.name) {
                    setSelectedMedicine(null);
                  }
                }}
                className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded font-medium text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              />

              {/* Autocomplete Dropdown */}
              {searchResults.length > 0 && !selectedMedicine && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded shadow-lg max-h-48 overflow-y-auto z-50 divide-y divide-slate-100">
                  {searchResults.map((med: any) => (
                    <div
                      key={med.id}
                      onClick={() => handleSelectMedicine(med)}
                      className="px-2.5 py-1.5 text-xs hover:bg-[#daf5fc] cursor-pointer text-slate-800 font-medium flex justify-between"
                    >
                      <span className="font-semibold">{med.name}</span>
                      <span className="text-[11px] text-slate-500">
                        Stock: {med.stock_quantity || 0}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Current Stock */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Current Stock
              </label>
              <input
                type="text"
                disabled
                value={selectedMedicine ? selectedMedicine.stock_quantity || 0 : ""}
                placeholder="Current Stock"
                className="w-full h-8 px-2.5 text-xs bg-slate-100 border border-slate-200 rounded font-bold text-slate-700"
              />
            </div>

            {/* Category */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Category
              </label>
              <input
                type="text"
                disabled
                value={selectedMedicine ? selectedMedicine.category || "MEDICINE" : ""}
                placeholder="Category"
                className="w-full h-8 px-2.5 text-xs bg-slate-100 border border-slate-200 rounded font-medium text-slate-700"
              />
            </div>

            {/* Recon. Type */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Recon.Type <span className="text-rose-500">*</span>
              </label>
              <select
                value={reconType}
                onChange={(e) => setReconType(e.target.value as any)}
                className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded font-medium text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              >
                <option value="Shortage">Shortage</option>
                <option value="Excess">Excess</option>
                <option value="Damage">Damage</option>
                <option value="Expiry">Expiry</option>
              </select>
            </div>

            {/* Recon. Qty */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Recon. Qty <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min={1}
                value={reconQty}
                onChange={(e) => setReconQty(Math.max(1, parseInt(e.target.value) || 1))}
                placeholder="Recon. Qty"
                className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded font-bold text-slate-900 focus:outline-hidden focus:border-[#3484bf]"
              />
            </div>
          </div>

          {/* Row 3: Sales Rate, Reason, Is Return, [Add], [Cancel] */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-2.5 items-end pt-1">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Sales Rate
              </label>
              <input
                type="number"
                value={salesRate}
                onChange={(e) => setSalesRate(parseFloat(e.target.value) || 0)}
                className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded font-medium text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              />
            </div>

            <div className="md:col-span-5">
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Reason
              </label>
              <input
                type="text"
                placeholder="Audit finding remarks / reason..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded font-medium text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              />
            </div>

            <div className="md:col-span-2 flex items-center gap-2 h-8">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isReturn}
                  onChange={(e) => setIsReturn(e.target.checked)}
                  className="rounded text-[#3484bf] focus:ring-0 h-4 w-4"
                />
                Is Return
              </label>
            </div>

            <div className="md:col-span-3 flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={handleAddItem}
                className="h-8 px-5 bg-[#3484bf] hover:bg-[#286b9c] text-white font-bold text-xs rounded shadow-2xs transition-colors"
              >
                Add
              </button>

              <button
                type="button"
                onClick={handleResetForm}
                className="h-8 px-4 bg-[#64748b] hover:bg-[#475569] text-white font-bold text-xs rounded shadow-2xs transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>

        {/* eGHealth Reconciliation Draft Grid */}
        <div className="bg-white border border-slate-200 rounded-md shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#daf5fc] text-slate-800 font-bold border-b border-[#bce3f7]">
                <tr>
                  <th className="py-2.5 px-3">SL.</th>
                  <th className="py-2.5 px-3">Item Name</th>
                  <th className="py-2.5 px-3 text-center">Current Stock</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Recon. Type</th>
                  <th className="py-2.5 px-3 text-center">Recon. Qty.</th>
                  <th className="py-2.5 px-3 text-right">Sales Rate</th>
                  <th className="py-2.5 px-3">Recon. Reason</th>
                  <th className="py-2.5 px-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {draftItems.length > 0 ? (
                  draftItems.map((item, idx) => (
                    <tr key={item.id} className="hover:bg-blue-50/30">
                      <td className="py-2.5 px-3 font-semibold text-slate-500">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-900">{item.itemName}</td>
                      <td className="py-2.5 px-3 text-center font-bold text-slate-700">
                        {item.currentStock}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{item.category}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                            item.reconType === "Excess"
                              ? "bg-emerald-100 text-emerald-800"
                              : item.reconType === "Shortage"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {item.reconType}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center font-black text-slate-900 font-mono">
                        {item.reconQty}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-800">
                        ৳{item.salesRate.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{item.reason}</td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="text-rose-600 hover:text-rose-800 p-1"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400 font-medium">
                      No reconciliation items drafted. Search and add items above.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Bottom Action Strip: [Save] and [Reset] */}
          <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={draftItems.length === 0 || saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
              className="h-8 px-6 bg-[#3484bf] hover:bg-[#286b9c] text-white font-bold text-xs rounded shadow-2xs disabled:opacity-50 flex items-center gap-1.5 transition-colors"
            >
              <Save className="h-3.5 w-3.5" />
              {saveMutation.isPending ? "Saving..." : "Save"}
            </button>

            <button
              type="button"
              onClick={handleResetAll}
              className="h-8 px-5 border border-amber-500 text-amber-700 hover:bg-amber-50 font-bold text-xs rounded shadow-2xs transition-colors"
            >
              Reset
            </button>
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
