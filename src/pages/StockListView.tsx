import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { apiClient } from "@/lib/api-client";
import {
  Search,
  RotateCcw,
  Package,
  Layers,
  Printer,
  Download,
  Loader2,
} from "lucide-react";

type StockTab = "item" | "generic" | "category" | "supplier";

export default function StockListView() {
  const [activeTab, setActiveTab] = useState<StockTab>("item");
  const [store, setStore] = useState<string>("Medicine Store BGHD");
  const [category, setCategory] = useState<string>("All");
  const [itemQuery, setItemQuery] = useState<string>("");

  const { data: rawStock = [], isLoading, refetch } = useQuery<any[]>({
    queryKey: ["pharmacy-stock-list", store, category, itemQuery],
    queryFn: async () => {
      const q = new URLSearchParams();
      if (itemQuery) q.set("item_name", itemQuery);
      if (category !== "All") q.set("category", category);
      const res = await apiClient.get<any[]>(`/inventory/stock-report?${q.toString()}`);
      return res || [];
    },
  });

  // Depending on active tab, aggregate data appropriately
  const displayRows = useMemo(() => {
    if (activeTab === "item") {
      return rawStock.map((item, idx) => ({
        sl: idx + 1,
        code: item.itemCode || `MED-${idx + 1001}`,
        category: item.itemCategory || item.category || "MEDICINE",
        name: item.itemName || item.name || "Medicine",
        stock: item.stockQty !== undefined ? item.stockQty : (item.currentStock ?? 0),
        generic: item.genericName || item.generic || item.dosageForm || "-",
      }));
    }

    if (activeTab === "generic") {
      const grouped: Record<string, { generic: string; category: string; count: number; stock: number }> = {};
      for (const item of rawStock) {
        const gen = item.genericName || item.generic || "General Medicines";
        if (!grouped[gen]) {
          grouped[gen] = { generic: gen, category: item.itemCategory || "MEDICINE", count: 0, stock: 0 };
        }
        grouped[gen].count += 1;
        grouped[gen].stock += (item.stockQty ?? item.currentStock ?? 0);
      }
      return Object.values(grouped).map((g, idx) => ({
        sl: idx + 1,
        code: `GEN-${idx + 101}`,
        category: g.category,
        name: `${g.generic} (${g.count} brands)`,
        stock: g.stock,
        generic: g.generic,
      }));
    }

    if (activeTab === "category") {
      const grouped: Record<string, { category: string; count: number; stock: number }> = {};
      for (const item of rawStock) {
        const cat = item.itemCategory || item.category || "MEDICINE";
        if (!grouped[cat]) {
          grouped[cat] = { category: cat, count: 0, stock: 0 };
        }
        grouped[cat].count += 1;
        grouped[cat].stock += (item.stockQty ?? item.currentStock ?? 0);
      }
      return Object.values(grouped).map((c, idx) => ({
        sl: idx + 1,
        code: `CAT-${idx + 101}`,
        category: c.category,
        name: `${c.category} Total Stock`,
        stock: c.stock,
        generic: `${c.count} Items`,
      }));
    }

    // supplier tab
    return rawStock.map((item, idx) => ({
      sl: idx + 1,
      code: item.itemCode || `SUP-${idx + 101}`,
      category: item.supplierName || "Square Pharmaceuticals",
      name: item.itemName || item.name || "Medicine",
      stock: item.stockQty !== undefined ? item.stockQty : (item.currentStock ?? 0),
      generic: item.genericName || item.generic || "-",
    }));
  }, [rawStock, activeTab]);

  return (
    <MainLayout
      title="Stock List"
      subtitle="Popular Diagnostic Centre Ltd Pharmacy Services"
    >
      <div className="space-y-3 pb-8">
        {/* eGHealth Blue Breadcrumb Title Bar */}
        <div className="bg-[#3484bf] text-white px-3.5 py-2 rounded-t-md font-bold text-xs shadow-2xs flex items-center justify-between">
          <span>Pharmacy &gt; Stock List</span>
          <span className="text-[11px] font-normal text-blue-100">
            Outlet: {store}
          </span>
        </div>

        {/* 4 Navigation Tabs matching frame_022.jpg */}
        <div className="bg-white border-x border-b border-slate-200 px-3 pt-2 flex items-center gap-6 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab("item")}
            className={`pb-2.5 transition-colors ${
              activeTab === "item"
                ? "text-[#3484bf] font-bold border-b-2 border-[#3484bf]"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Item Wise Stock
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("generic")}
            className={`pb-2.5 transition-colors ${
              activeTab === "generic"
                ? "text-[#3484bf] font-bold border-b-2 border-[#3484bf]"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Generic Wise Stock
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("category")}
            className={`pb-2.5 transition-colors ${
              activeTab === "category"
                ? "text-[#3484bf] font-bold border-b-2 border-[#3484bf]"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Category Wise Stock
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("supplier")}
            className={`pb-2.5 transition-colors ${
              activeTab === "supplier"
                ? "text-[#3484bf] font-bold border-b-2 border-[#3484bf]"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Supplier Wise Stock
          </button>
        </div>

        {/* Filter Bar: Store, Category, Item Name, Search (Green), Reset (Slate) */}
        <div className="bg-white border border-slate-200 rounded-md shadow-2xs p-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 items-end">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Store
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

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              >
                <option value="All">Select Category</option>
                <option value="MEDICINE">MEDICINE</option>
                <option value="SURGICAL">SURGICAL</option>
                <option value="INJECTION">INJECTION</option>
                <option value="SYRUP">SYRUP</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Item Name
              </label>
              <input
                type="text"
                placeholder="Search..."
                value={itemQuery}
                onChange={(e) => setItemQuery(e.target.value)}
                className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => refetch()}
                className="h-8 px-4 bg-[#28a745] hover:bg-[#218838] text-white font-bold text-xs rounded shadow-2xs flex items-center gap-1 transition-colors"
              >
                <Search className="h-3.5 w-3.5" />
                Search
              </button>

              <button
                type="button"
                onClick={() => {
                  setStore("Medicine Store BGHD");
                  setCategory("All");
                  setItemQuery("");
                  refetch();
                }}
                className="h-8 px-3.5 bg-[#6c757d] hover:bg-[#5a6268] text-white font-bold text-xs rounded shadow-2xs transition-colors"
              >
                Reset
              </button>
            </div>
          </div>
        </div>

        {/* eGHealth Data Grid matching frame_022.jpg */}
        <div className="bg-white border border-slate-200 rounded-md shadow-2xs overflow-hidden">
          <div className="overflow-x-auto max-h-[600px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#daf5fc] text-slate-800 font-bold border-b border-[#bce3f7] sticky top-0 shadow-2xs">
                <tr>
                  <th className="py-2.5 px-3">SL</th>
                  <th className="py-2.5 px-3">Item Code</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Item Name</th>
                  <th className="py-2.5 px-3 text-center">Current Stock</th>
                  <th className="py-2.5 px-3">Generic</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-500">
                      <Loader2 className="h-6 w-6 animate-spin text-[#3484bf] mx-auto mb-1" />
                      Loading stock list...
                    </td>
                  </tr>
                ) : displayRows.length > 0 ? (
                  displayRows.map((row) => (
                    <tr key={row.sl} className="hover:bg-blue-50/30">
                      <td className="py-2.5 px-3 font-semibold text-slate-500">{row.sl}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-[#3484bf]">
                        {row.code}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{row.category}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-900">{row.name}</td>
                      <td className="py-2.5 px-3 text-center font-mono font-black text-slate-900">
                        {row.stock}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{row.generic}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400 font-medium">
                      No rows to show
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* eGHealth Pagination Footer */}
          <div className="p-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between">
            <span>Showing entries 1 to {displayRows.length} of {displayRows.length}</span>
            <div className="flex items-center gap-1">
              <button disabled className="px-2 py-1 border border-slate-200 rounded text-slate-400 bg-white">
                First
              </button>
              <button disabled className="px-2 py-1 border border-slate-200 rounded text-slate-400 bg-white">
                Previous
              </button>
              <span className="px-2.5 py-1 bg-[#3484bf] text-white font-bold rounded">
                1
              </span>
              <button disabled className="px-2 py-1 border border-slate-200 rounded text-slate-400 bg-white">
                Next
              </button>
              <button disabled className="px-2 py-1 border border-slate-200 rounded text-slate-400 bg-white">
                Last
              </button>
            </div>
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
