import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { useActiveLocation } from "@/hooks/useActiveLocation";
import { useTenantContext } from "@/contexts/TenantContext";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import {
  Search,
  RotateCcw,
  Save,
  Edit2,
  Trash2,
  CheckCircle,
  CreditCard,
  Building2,
  Loader2,
} from "lucide-react";

interface CashPointItem {
  id: string;
  name: string;
  short_name: string;
  location_id?: string | null;
  branch_name?: string | null;
  type: string;
  is_enabled: boolean;
}

export default function CashPointSetup() {
  const queryClient = useQueryClient();
  const { tenant } = useTenantContext();
  const { locations, activeBranchName, selectedLocationId } = useActiveLocation();

  const [name, setName] = useState<string>("");
  const [shortName, setShortName] = useState<string>("");
  const [locationId, setLocationId] = useState<string>(selectedLocationId || "");
  const [type, setType] = useState<string>("CASHPOINT_POS");
  const [enabled, setEnabled] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [editingId, setEditingId] = useState<string | null>(null);

  // Fetch real Cash Points from PostgreSQL via FastAPI
  const { data: cashPoints = [], isLoading } = useQuery<CashPointItem[]>({
    queryKey: ["cash-points-list"],
    queryFn: async () => {
      const res = await apiClient.get<CashPointItem[]>("/settings/cash-points");
      return res || [];
    },
  });

  // Save / Update Mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: name.trim(),
        short_name: shortName.trim(),
        location_id: locationId || undefined,
        type,
        is_enabled: enabled,
      };

      if (editingId) {
        return apiClient.put(`/settings/cash-points/${editingId}`, payload);
      } else {
        return apiClient.post("/settings/cash-points", payload);
      }
    },
    onSuccess: () => {
      toast.success(editingId ? "Cash point updated successfully." : "Cash point created successfully.");
      queryClient.invalidateQueries({ queryKey: ["cash-points-list"] });
      setName("");
      setShortName("");
      setEditingId(null);
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to save cash point.");
    },
  });

  // Delete Mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiClient.delete(`/settings/cash-points/${id}`);
    },
    onSuccess: () => {
      toast.success("Cash point deleted.");
      queryClient.invalidateQueries({ queryKey: ["cash-points-list"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to delete cash point.");
    },
  });

  const handleSave = () => {
    if (!name.trim() || !shortName.trim()) {
      toast.error("Please enter Cash Point Name and Short Name.");
      return;
    }
    saveMutation.mutate();
  };

  const handleEdit = (cp: CashPointItem) => {
    setEditingId(cp.id);
    setName(cp.name);
    setShortName(cp.short_name);
    setLocationId(cp.location_id || "");
    setType(cp.type);
    setEnabled(cp.is_enabled);
  };

  const handleDelete = (id: string) => {
    deleteMutation.mutate(id);
  };

  const handleReset = () => {
    setEditingId(null);
    setName("");
    setShortName("");
    setEnabled(true);
  };

  const filteredPoints = cashPoints.filter(
    (cp) =>
      cp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      cp.short_name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <MainLayout
      title="Cash Point Setup"
      subtitle={`${tenant?.name || "Popular Diagnostic Centre Ltd"} (${activeBranchName}) Pharmacy Terminal Setup`}
    >
      <div className="space-y-3 pb-8">
        {/* eGHealth Blue Breadcrumb Title Bar */}
        <div className="bg-[#3484bf] text-white px-3.5 py-2 rounded-t-md font-bold text-xs shadow-2xs flex items-center justify-between">
          <span>Pharmacy &gt; Pharmacy Setup &gt; Cash Point Setup</span>
          <span className="text-[11px] font-normal text-blue-100">
            Terminal Configuration (Live Database)
          </span>
        </div>

        {/* Action Buttons Toolbar */}
        <div className="bg-[#edf2f7] border border-[#d2d6dc] px-3 py-1.5 rounded flex items-center justify-end gap-2 text-xs">
          <button
            onClick={handleSave}
            disabled={saveMutation.isPending}
            className="flex items-center gap-1.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-medium shadow-2xs disabled:opacity-50"
          >
            {saveMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {editingId ? "Update" : "Save"}
          </button>
          <button
            onClick={handleReset}
            className="flex items-center gap-1.5 px-3 py-1 bg-[#6c757d] hover:bg-[#5a6268] text-white rounded font-medium shadow-2xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>

        {/* Main Grid: Form Left, Table Right */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Setup Form Panel */}
          <div className="lg:col-span-5 bg-white border border-[#d2d6dc] rounded p-3.5 shadow-2xs space-y-3">
            <div className="text-xs font-bold text-[#1f2937] border-b border-gray-200 pb-1.5 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-[#3484bf]" />
              {editingId ? "Edit Cash Point" : "Add New Cash Point"}
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block text-gray-700 font-medium mb-1">
                  Branch / Location
                </label>
                <select
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                  className="w-full h-8 px-2.5 border border-gray-300 rounded bg-gray-50 focus:bg-white focus:outline-none focus:border-[#3484bf]"
                >
                  <option value="">-- Select Branch --</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-gray-700 font-medium mb-1">
                  Cash Point Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. PMC-1 (Barishal)"
                  className="w-full h-8 px-2.5 border border-gray-300 rounded focus:outline-none focus:border-[#3484bf]"
                />
              </div>

              <div>
                <label className="block text-gray-700 font-medium mb-1">
                  Short Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={shortName}
                  onChange={(e) => setShortName(e.target.value)}
                  placeholder="e.g. PMC-BSL1"
                  className="w-full h-8 px-2.5 border border-gray-300 rounded focus:outline-none focus:border-[#3484bf]"
                />
              </div>

              <div>
                <label className="block text-gray-700 font-medium mb-1">
                  Terminal Type
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  className="w-full h-8 px-2.5 border border-gray-300 rounded focus:outline-none focus:border-[#3484bf]"
                >
                  <option value="CASHPOINT_POS">POS Billing Terminal</option>
                  <option value="CASHPOINT_REG">Registration Counter</option>
                  <option value="CASHPOINT_OPD">OPD Pharmacy Terminal</option>
                  <option value="CASHPOINT_EMERGENCY">Emergency 24/7 Desk</option>
                </select>
              </div>

              <div className="pt-1 flex items-center gap-2">
                <input
                  type="checkbox"
                  id="enabledCheck"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                />
                <label
                  htmlFor="enabledCheck"
                  className="text-gray-700 font-medium cursor-pointer"
                >
                  Enable for POS Transactions
                </label>
              </div>
            </div>
          </div>

          {/* List Table Panel */}
          <div className="lg:col-span-7 bg-white border border-[#d2d6dc] rounded p-3.5 shadow-2xs flex flex-col">
            <div className="flex items-center justify-between pb-2 border-b border-gray-200 mb-2">
              <span className="text-xs font-bold text-[#1f2937]">
                Existing Cash Points ({filteredPoints.length})
              </span>
              <div className="relative w-48">
                <input
                  type="text"
                  placeholder="Search cash points..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full h-7 pl-7 pr-2 text-xs border border-gray-300 rounded focus:outline-none focus:border-[#3484bf]"
                />
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2 top-2" />
              </div>
            </div>

            <div className="overflow-x-auto flex-1 max-h-[460px]">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-[#e2e8f0] text-gray-700 font-semibold sticky top-0 border-b border-gray-300">
                  <tr>
                    <th className="px-2 py-1.5 w-8">SL</th>
                    <th className="px-2.5 py-1.5">Name</th>
                    <th className="px-2.5 py-1.5">Short Name</th>
                    <th className="px-2.5 py-1.5">Branch</th>
                    <th className="px-2 py-1.5 text-center">Status</th>
                    <th className="px-2 py-1.5 text-center w-16">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {isLoading ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-gray-500">
                        <Loader2 className="w-5 h-5 animate-spin mx-auto text-[#3484bf] mb-2" />
                        Loading cash points from database...
                      </td>
                    </tr>
                  ) : filteredPoints.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="text-center py-6 text-gray-400 italic"
                      >
                        No cash points found.
                      </td>
                    </tr>
                  ) : (
                    filteredPoints.map((cp, idx) => (
                      <tr
                        key={cp.id}
                        className={`hover:bg-blue-50/40 transition-colors ${
                          editingId === cp.id ? "bg-amber-50" : ""
                        }`}
                      >
                        <td className="px-2 py-1.5 text-gray-500">{idx + 1}</td>
                        <td className="px-2.5 py-1.5 font-medium text-gray-800">
                          {cp.name}
                        </td>
                        <td className="px-2.5 py-1.5 text-gray-600 font-mono text-[11px]">
                          {cp.short_name}
                        </td>
                        <td className="px-2.5 py-1.5 text-gray-600">
                          {cp.branch_name || "All Branches"}
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              cp.is_enabled
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-gray-100 text-gray-600"
                            }`}
                          >
                            {cp.is_enabled ? "Active" : "Disabled"}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => handleEdit(cp)}
                              title="Edit"
                              className="text-blue-600 hover:text-blue-800 p-0.5"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete(cp.id)}
                              title="Delete"
                              className="text-red-500 hover:text-red-700 p-0.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
