import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { useActiveLocation } from "@/hooks/useActiveLocation";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import {
  FileText,
  RotateCcw,
  CheckCircle2,
  Lock,
  ArrowRightLeft,
  List,
  AlertCircle,
  Clock,
  Layers,
  Plus,
  Loader2,
} from "lucide-react";

type AuditTab = "entry" | "list" | "transfer-old" | "transfer-reverse" | "close";

interface AuditRecord {
  id: string;
  audit_no: string;
  location_id: string;
  location_name?: string | null;
  start_date: string;
  close_date?: string | null;
  status: "OPEN" | "CLOSED" | "IN_PROGRESS";
  total_items: number;
  discrepancies: number;
  notes?: string | null;
}

export default function InventoryAuditPage() {
  const queryClient = useQueryClient();
  const { locations, activeBranchName, selectedLocationId } = useActiveLocation();

  const [activeTab, setActiveTab] = useState<AuditTab>("close");
  const [locationId, setLocationId] = useState<string>(selectedLocationId || "");

  // Fetch real audits from FastAPI
  const { data: audits = [], isLoading } = useQuery<AuditRecord[]>({
    queryKey: ["inventory-audits-list"],
    queryFn: async () => {
      const res = await apiClient.get<AuditRecord[]>("/inventory/audits");
      return res || [];
    },
  });

  // Start new audit mutation
  const startAuditMutation = useMutation({
    mutationFn: async () => {
      if (!locationId) {
        throw new Error("Please select a store to audit.");
      }
      return apiClient.post("/inventory/audits", {
        location_id: locationId,
        notes: `Clinical stock snapshot for ${activeBranchName}`,
      });
    },
    onSuccess: (data: any) => {
      toast.success(`Inventory audit ${data?.audit_no || "initiated"} successfully.`);
      queryClient.invalidateQueries({ queryKey: ["inventory-audits-list"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to start inventory audit.");
    },
  });

  // Close audit mutation
  const closeAuditMutation = useMutation({
    mutationFn: async (auditId: string) => {
      return apiClient.post(`/inventory/audits/${auditId}/close`, {});
    },
    onSuccess: () => {
      toast.success("Inventory audit locked and closed successfully.");
      queryClient.invalidateQueries({ queryKey: ["inventory-audits-list"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to close audit.");
    },
  });

  const handleStartAudit = () => {
    startAuditMutation.mutate();
  };

  const handleCloseLatestAudit = () => {
    const openAudit = audits.find((a) => a.status === "OPEN" && (!locationId || a.location_id === locationId));
    if (!openAudit) {
      toast.info("No open audit found for the selected store to close.");
      return;
    }
    closeAuditMutation.mutate(openAudit.id);
  };

  const handleReset = () => {
    queryClient.invalidateQueries({ queryKey: ["inventory-audits-list"] });
    toast.info("Refreshed inventory audit data.");
  };

  return (
    <MainLayout
      title="Inventory Audit"
      subtitle="Popular Diagnostic Centre Ltd Clinical Audit Management (Live Database)"
    >
      <div className="space-y-3 pb-8">
        {/* eGHealth Blue Breadcrumb Title Bar */}
        <div className="bg-[#3484bf] text-white px-3.5 py-2 rounded-t-md font-bold text-xs shadow-2xs flex items-center justify-between">
          <span>Pharmacy &gt; Inventory Audit</span>
          <span className="text-[11px] font-normal text-blue-100">
            Outlet: {activeBranchName}
          </span>
        </div>

        {/* 5 Horizontal Navigation Tabs matching eGHealth screen */}
        <div className="bg-white border-x border-b border-slate-200 px-3 pt-2 flex flex-wrap items-center gap-6 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab("entry")}
            className={`pb-2.5 transition-colors ${
              activeTab === "entry"
                ? "text-[#3484bf] font-bold border-b-2 border-[#3484bf]"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Audit Entry
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("list")}
            className={`pb-2.5 transition-colors ${
              activeTab === "list"
                ? "text-[#3484bf] font-bold border-b-2 border-[#3484bf]"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            List
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("transfer-old")}
            className={`pb-2.5 transition-colors ${
              activeTab === "transfer-old"
                ? "text-[#3484bf] font-bold border-b-2 border-[#3484bf]"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Transfer Current To Old
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("transfer-reverse")}
            className={`pb-2.5 transition-colors ${
              activeTab === "transfer-reverse"
                ? "text-[#3484bf] font-bold border-b-2 border-[#3484bf]"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Transfer Current To Old Reverse
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("close")}
            className={`pb-2.5 transition-colors ${
              activeTab === "close"
                ? "text-[#3484bf] font-bold border-b-2 border-[#3484bf]"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Audit Close
          </button>
        </div>

        {/* Tab Content */}
        <div className="bg-white border border-slate-200 rounded-md shadow-2xs p-4">
          <div className="space-y-4">
            <div className="max-w-3xl flex items-end gap-3">
              <div className="flex-1">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Store / Branch <span className="text-rose-500">*</span>
                </label>
                <select
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                  className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded text-slate-800 focus:outline-hidden focus:border-[#3484bf]"
                >
                  <option value="">-- All Stores --</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleStartAudit}
                disabled={startAuditMutation.isPending || !locationId}
                className="h-8 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded shadow-2xs transition-colors flex items-center gap-1.5 disabled:opacity-50"
              >
                {startAuditMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                New Audit
              </button>

              <button
                type="button"
                onClick={handleCloseLatestAudit}
                disabled={closeAuditMutation.isPending}
                className="h-8 px-4 bg-[#0ba4a2] hover:bg-[#098b89] text-white font-bold text-xs rounded shadow-2xs transition-colors flex items-center gap-1.5 disabled:opacity-50"
              >
                {closeAuditMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                Close Active Audit
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="h-8 px-3.5 bg-[#6c757d] hover:bg-[#5a6268] text-white font-bold text-xs rounded shadow-2xs transition-colors flex items-center gap-1"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>

            {/* Audit Records Table */}
            <div className="pt-3 border-t border-slate-100">
              <div className="text-xs font-bold text-slate-800 mb-2">
                Audit Registry Status (Live Database)
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#daf5fc] text-slate-800 font-bold border-b border-[#bce3f7]">
                    <tr>
                      <th className="py-2.5 px-3">SL</th>
                      <th className="py-2.5 px-3">Audit No</th>
                      <th className="py-2.5 px-3">Store</th>
                      <th className="py-2.5 px-3">Initiated Date</th>
                      <th className="py-2.5 px-3 text-center">Items Audited</th>
                      <th className="py-2.5 px-3 text-center">Discrepancies</th>
                      <th className="py-2.5 px-3 text-center">Audit Status</th>
                      <th className="py-2.5 px-3 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {isLoading ? (
                      <tr>
                        <td colSpan={8} className="text-center py-8 text-gray-500">
                          <Loader2 className="w-5 h-5 animate-spin mx-auto text-[#3484bf] mb-2" />
                          Loading audits from PostgreSQL...
                        </td>
                      </tr>
                    ) : audits.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="text-center py-6 text-gray-400 italic">
                          No audit records found. Click &quot;New Audit&quot; to initiate a clinical stock audit.
                        </td>
                      </tr>
                    ) : (
                      audits.map((a, idx) => (
                        <tr key={a.id} className="hover:bg-blue-50/30">
                          <td className="py-2 px-3 text-slate-500 font-medium">{idx + 1}</td>
                          <td className="py-2 px-3 font-mono font-bold text-[#3484bf]">
                            {a.audit_no}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-800">
                            {a.location_name || "Main Branch"}
                          </td>
                          <td className="py-2 px-3 text-slate-600">{a.start_date}</td>
                          <td className="py-2 px-3 text-center font-bold font-mono">
                            {a.total_items}
                          </td>
                          <td className="py-2 px-3 text-center font-bold font-mono text-amber-600">
                            {a.discrepancies}
                          </td>
                          <td className="py-2 px-3 text-center">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                                a.status === "CLOSED"
                                  ? "bg-slate-100 text-slate-700"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {a.status}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-center">
                            {a.status === "OPEN" && (
                              <button
                                onClick={() => closeAuditMutation.mutate(a.id)}
                                disabled={closeAuditMutation.isPending}
                                className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded text-[10px] font-semibold"
                              >
                                Lock
                              </button>
                            )}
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
      </div>
    </MainLayout>
  );
}
