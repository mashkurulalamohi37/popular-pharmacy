import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { useActiveLocation } from "@/hooks/useActiveLocation";
import { useTenantContext } from "@/contexts/TenantContext";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import {
  Save,
  RotateCcw,
  Search,
  Plus,
  Edit2,
  Trash2,
  Building2,
  Percent,
  Loader2,
} from "lucide-react";

interface DiscountRecord {
  id: string;
  location_id: string;
  supplier_id: string;
  item_id?: string | null;
  branch_name?: string | null;
  supplier_name?: string | null;
  item_name?: string | null;
  med_disc_pct: number;
  med_disc_amt: number;
  non_med_disc_pct: number;
  non_med_disc_amt: number;
  is_active: boolean;
}

export default function StoreSupplierDiscountSetup() {
  const queryClient = useQueryClient();
  const { tenant } = useTenantContext();
  const { locations, activeBranchName, selectedLocationId } = useActiveLocation();

  const [locationId, setLocationId] = useState<string>(selectedLocationId || "");
  const [supplierId, setSupplierId] = useState<string>("");
  const [medDiscPct, setMedDiscPct] = useState<number>(12);
  const [medDiscAmt, setMedDiscAmt] = useState<number>(0);
  const [nonMedDiscPct, setNonMedDiscPct] = useState<number>(5);
  const [nonMedDiscAmt, setNonMedDiscAmt] = useState<number>(0);
  const [active, setActive] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>("");

  // Fetch real discounts from FastAPI
  const { data: discounts = [], isLoading } = useQuery<DiscountRecord[]>({
    queryKey: ["store-supplier-discounts"],
    queryFn: async () => {
      const res = await apiClient.get<DiscountRecord[]>("/settings/supplier-discounts");
      return res || [];
    },
  });

  // Fetch suppliers list
  const { data: suppliers = [] } = useQuery<any[]>({
    queryKey: ["suppliers-discount-setup"],
    queryFn: async () => {
      const res = await apiClient.get<any[]>("/purchasing/suppliers?is_active=true");
      return res || [];
    },
  });

  // Save Mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!locationId || !supplierId) {
        throw new Error("Please select both a Store/Branch and a Supplier.");
      }
      return apiClient.post("/settings/supplier-discounts", {
        location_id: locationId,
        supplier_id: supplierId,
        med_disc_pct: medDiscPct,
        med_disc_amt: medDiscAmt,
        non_med_disc_pct: nonMedDiscPct,
        non_med_disc_amt: nonMedDiscAmt,
        is_active: active,
      });
    },
    onSuccess: () => {
      toast.success("Store-supplier discount rule saved successfully.");
      queryClient.invalidateQueries({ queryKey: ["store-supplier-discounts"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to save discount rule.");
    },
  });

  // Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiClient.delete(`/settings/supplier-discounts/${id}`);
    },
    onSuccess: () => {
      toast.success("Discount record removed.");
      queryClient.invalidateQueries({ queryKey: ["store-supplier-discounts"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to remove discount rule.");
    },
  });

  const handleSave = () => {
    saveMutation.mutate();
  };

  const filteredDiscounts = discounts.filter((d) => {
    const sName = d.supplier_name || "";
    const bName = d.branch_name || "";
    if (
      searchTerm &&
      !sName.toLowerCase().includes(searchTerm.toLowerCase()) &&
      !bName.toLowerCase().includes(searchTerm.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <MainLayout
      title="Store Wise Supplier Discount Setup"
      subtitle={`${tenant?.name || "Popular Diagnostic Centre Ltd"} (${activeBranchName}) Procurement Matrix`}
    >
      <div className="space-y-3 pb-8">
        {/* eGHealth Blue Breadcrumb Title Bar */}
        <div className="bg-[#3484bf] text-white px-3.5 py-2 rounded-t-md font-bold text-xs shadow-2xs flex items-center justify-between">
          <span>Settings &amp; Security &gt; Store Wise Supplier Discount Setup</span>
          <span className="text-[11px] font-normal text-blue-100">
            Live Database Configuration
          </span>
        </div>

        {/* Create Matrix Form */}
        <div className="bg-white border border-slate-200 rounded-b-md shadow-2xs p-3.5 space-y-3">
          <div className="text-xs font-bold text-slate-800 pb-1 border-b border-slate-100 flex items-center gap-1.5">
            <Percent className="w-3.5 h-3.5 text-[#3484bf]" />
            Configure Store Wise Supplier Discount
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs">
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Store / Branch <span className="text-red-500">*</span>
              </label>
              <select
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                className="w-full h-8 px-2 border border-slate-300 rounded focus:outline-none focus:border-[#3484bf]"
              >
                <option value="">-- Select Store --</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Supplier <span className="text-red-500">*</span>
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full h-8 px-2 border border-slate-300 rounded focus:outline-none focus:border-[#3484bf]"
              >
                <option value="">-- Select Supplier --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Medicine Disc (%)
              </label>
              <input
                type="number"
                value={medDiscPct}
                onChange={(e) => setMedDiscPct(Number(e.target.value))}
                className="w-full h-8 px-2 border border-slate-300 rounded focus:outline-none focus:border-[#3484bf]"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Non-Medicine Disc (%)
              </label>
              <input
                type="number"
                value={nonMedDiscPct}
                onChange={(e) => setNonMedDiscPct(Number(e.target.value))}
                className="w-full h-8 px-2 border border-slate-300 rounded focus:outline-none focus:border-[#3484bf]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4"
              />
              Active Matrix Rule
            </label>

            <button
              onClick={handleSave}
              disabled={saveMutation.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-semibold shadow-2xs disabled:opacity-50"
            >
              {saveMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Save Discount Matrix
            </button>
          </div>
        </div>

        {/* Existing Matrix Table */}
        <div className="bg-white border border-slate-200 rounded p-3.5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800">
              Active Store-Wise Supplier Discounts ({filteredDiscounts.length})
            </span>
            <div className="relative w-56">
              <input
                type="text"
                placeholder="Search discount rules..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full h-7 pl-7 pr-2 text-xs border border-slate-300 rounded focus:outline-none focus:border-[#3484bf]"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2" />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-[#e2e8f0] text-gray-700 font-semibold sticky top-0 border-b border-gray-300">
                <tr>
                  <th className="px-2 py-1.5 w-8">SL</th>
                  <th className="px-2.5 py-1.5">Store / Branch</th>
                  <th className="px-2.5 py-1.5">Supplier</th>
                  <th className="px-2.5 py-1.5 text-right">Medicine Disc (%)</th>
                  <th className="px-2.5 py-1.5 text-right">Non-Med Disc (%)</th>
                  <th className="px-2 py-1.5 text-center">Status</th>
                  <th className="px-2 py-1.5 text-center w-16">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="text-center py-6 text-gray-500">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto text-[#3484bf] mb-2" />
                      Loading discounts from database...
                    </td>
                  </tr>
                ) : filteredDiscounts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-6 text-gray-400 italic">
                      No discount rules found.
                    </td>
                  </tr>
                ) : (
                  filteredDiscounts.map((d, idx) => (
                    <tr key={d.id} className="hover:bg-blue-50/40 transition-colors">
                      <td className="px-2 py-1.5 text-gray-500">{idx + 1}</td>
                      <td className="px-2.5 py-1.5 font-medium text-gray-800">
                        {d.branch_name || "General"}
                      </td>
                      <td className="px-2.5 py-1.5 text-gray-700">
                        {d.supplier_name || "All Suppliers"}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-semibold text-emerald-700">
                        {d.med_disc_pct}%
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-semibold text-blue-700">
                        {d.non_med_disc_pct}%
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            d.is_active
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          {d.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <button
                          onClick={() => deleteMutation.mutate(d.id)}
                          title="Delete"
                          className="text-red-500 hover:text-red-700 p-0.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
