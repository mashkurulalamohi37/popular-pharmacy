import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import {
  Calendar,
  Save,
  RotateCcw,
  Search,
  CheckCircle2,
  Clock,
  Layers,
  Pill,
} from "lucide-react";

export default function BatchExpireUpdate() {
  const [activeTab, setActiveTab] = useState<"update" | "view">("update");
  const [store, setStore] = useState<string>("Medicine Store BGHD");
  const [category, setCategory] = useState<string>("All");
  const [searchItem, setSearchItem] = useState<string>("");
  const [selectedMedicine, setSelectedMedicine] = useState<any | null>(null);

  const [batchNo, setBatchNo] = useState<string>("B-2026-X9");
  const [newExpiry, setNewExpiry] = useState<string>("2027-10-31");

  // Search medicines
  const { data: searchResults = [] } = useQuery({
    queryKey: ["batch-update-med-search", searchItem],
    queryFn: async () => {
      if (!searchItem || searchItem.length < 2) return [];
      const res = await apiClient.get<any[]>(`/inventory/medicines?search=${encodeURIComponent(searchItem)}&limit=8`);
      return res || [];
    },
    enabled: searchItem.length >= 2 && !selectedMedicine,
  });

  const handleSelectMed = (med: any) => {
    setSelectedMedicine(med);
    setSearchItem(med.name);
    setBatchNo(med.batch_number || `BAT-${Date.now().toString().slice(-4)}`);
  };

  const handleSaveBatch = async () => {
    if (!selectedMedicine) {
      toast.error("Please search and select a medicine first.");
      return;
    }
    try {
      await apiClient.post("/inventory/batch-expire-update", {
        medicine_id: selectedMedicine.id,
        batch_number: batchNo,
        expiry_date: newExpiry,
      });
      toast.success(`Batch ${batchNo} expiration updated to ${newExpiry} for ${selectedMedicine.name}.`);
    } catch (err: any) {
      toast.error(err.message || "Failed to update batch expiry in database.");
    }
  };

  const handleReset = () => {
    setSelectedMedicine(null);
    setSearchItem("");
    setBatchNo("B-2026-X9");
    setNewExpiry("2027-10-31");
  };

  return (
    <MainLayout
      title="Update Batch & Expire Date"
      subtitle="Popular Diagnostic Centre Ltd Clinical Expiry Management"
    >
      <div className="space-y-3 pb-8">
        {/* eGHealth Blue Breadcrumb Title Bar */}
        <div className="bg-[#3484bf] text-white px-3.5 py-2 rounded-t-md font-bold text-xs shadow-2xs flex items-center justify-between">
          <span>Pharmacy &gt; Update Batch &amp; Expire Date</span>
          <span className="text-[11px] font-normal text-blue-100">
            Outlet: {store}
          </span>
        </div>

        {/* Tabs: Update vs View */}
        <div className="bg-white border-x border-b border-slate-200 px-3 pt-2 flex items-center gap-6 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab("update")}
            className={`pb-2.5 transition-colors ${
              activeTab === "update"
                ? "text-[#3484bf] font-bold border-b-2 border-[#3484bf]"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Update
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("view")}
            className={`pb-2.5 transition-colors ${
              activeTab === "view"
                ? "text-[#3484bf] font-bold border-b-2 border-[#3484bf]"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            View
          </button>
        </div>

        {/* Search & Metadata Panel */}
        <div className="bg-white border border-slate-200 rounded-md shadow-2xs p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              >
                <option value="All">Select...</option>
                <option value="MEDICINE">MEDICINE</option>
                <option value="SURGICAL">SURGICAL</option>
                <option value="INJECTION">INJECTION</option>
                <option value="SYRUP">SYRUP</option>
              </select>
            </div>

            <div className="relative">
              <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                Medicine Name
              </label>
              <input
                type="text"
                placeholder="Search item name..."
                value={searchItem}
                onChange={(e) => {
                  setSearchItem(e.target.value);
                  if (selectedMedicine && e.target.value !== selectedMedicine.name) {
                    setSelectedMedicine(null);
                  }
                }}
                className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
              />

              {searchResults.length > 0 && !selectedMedicine && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded shadow-lg max-h-48 overflow-y-auto z-50 divide-y divide-slate-100">
                  {searchResults.map((med: any) => (
                    <div
                      key={med.id}
                      onClick={() => handleSelectMed(med)}
                      className="px-2.5 py-1.5 text-xs hover:bg-[#daf5fc] cursor-pointer text-slate-800 font-medium flex justify-between"
                    >
                      <span className="font-semibold">{med.name}</span>
                      <span className="text-[11px] text-slate-500">{med.generic_name || med.generic || "-"}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* eGHealth Item Metadata Display Card */}
          <div className="bg-[#f8fafc] border border-slate-200 rounded-md p-3 text-xs space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-700 w-32">Medicine Name :</span>
              <span className="font-semibold text-slate-900">{selectedMedicine?.name || "Select a medicine above"}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-700 w-32">Generic name :</span>
              <span className="text-slate-600">{selectedMedicine?.generic_name || selectedMedicine?.generic || "-"}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-700 w-32">Category :</span>
              <span className="text-slate-600">{selectedMedicine?.category || "MEDICINE"}</span>
            </div>
          </div>

          {/* Batch Editor Row */}
          {selectedMedicine && (
            <div className="p-3 bg-white border border-slate-200 rounded-md space-y-3">
              <div className="text-xs font-bold text-slate-800">Batch Expiry Configuration</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                    Batch No
                  </label>
                  <input
                    type="text"
                    value={batchNo}
                    onChange={(e) => setBatchNo(e.target.value)}
                    className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded font-mono font-bold text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                    New Expiration Date
                  </label>
                  <input
                    type="date"
                    value={newExpiry}
                    onChange={(e) => setNewExpiry(e.target.value)}
                    className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded text-slate-800"
                  />
                </div>

                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    onClick={handleSaveBatch}
                    className="h-8 px-4 bg-[#3484bf] hover:bg-[#286b9c] text-white font-bold text-xs rounded shadow-2xs flex items-center gap-1"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Batch Update
                  </button>

                  <button
                    type="button"
                    onClick={handleReset}
                    className="h-8 px-3 border border-amber-500 text-amber-700 hover:bg-amber-50 font-bold text-xs rounded"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </MainLayout>
  );
}
