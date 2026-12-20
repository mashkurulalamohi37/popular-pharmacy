import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ChevronDown,
  ChevronUp,
  Plus,
  Printer,
  Eye,
  User,
  Search,
  X,
  Store,
  Phone,
  CreditCard,
  MapPin,
  AlertCircle,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { useTenantContext } from "@/contexts/TenantContext";
import { parseHospitalSettings } from "@/lib/tenant-settings";

export interface EnterprisePosHeaderProps {
  currentUserRole?: string;
  currentUserName?: string;
  patientType: string;
  onPatientTypeChange: (val: string) => void;
  searchType: string;
  onSearchTypeChange: (val: string) => void;
  patientSearchTerm: string;
  onPatientSearchTermChange: (val: string) => void;
  onOpenPatientPicker: () => void;
  selectedCustomer: {
    id: string;
    name: string;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    age?: number | string | null;
    gender?: string | null;
  } | null;
  onClearCustomer: () => void;
  customerOutstandingDue?: number | null;
  customerAdvanceBalance?: number | null;
  locations: Array<{ id: string; name: string; code?: string }>;
  selectedLocationId: string;
  onLocationChange: (locId: string) => void;
  doctorName: string;
  onDoctorNameChange: (doc: string) => void;
  todaySalesTotal: number;
  todayCollectionsTotal: number;
  lastInvoiceNo: string;
  onLastInvoiceNoChange: (inv: string) => void;
  onShowLastInvoice: () => void;
  onPrintLastInvoice: () => void;
  onOpenQuickCustomerModal: () => void;
}

export const EnterprisePosHeader: React.FC<EnterprisePosHeaderProps> = ({
  currentUserRole = "ICT Manager",
  currentUserName,
  patientType,
  onPatientTypeChange,
  searchType,
  onSearchTypeChange,
  patientSearchTerm,
  onPatientSearchTermChange,
  onOpenPatientPicker,
  selectedCustomer,
  onClearCustomer,
  customerOutstandingDue,
  customerAdvanceBalance,
  locations,
  selectedLocationId,
  onLocationChange,
  doctorName,
  onDoctorNameChange,
  todaySalesTotal,
  todayCollectionsTotal,
  lastInvoiceNo,
  onLastInvoiceNoChange,
  onShowLastInvoice,
  onPrintLastInvoice,
  onOpenQuickCustomerModal,
}) => {
  const { tenant } = useTenantContext();
  const isHospitalMode = parseHospitalSettings(tenant?.feature_flags).hospitalModeEnabled;
  const [patientInfoExpanded, setPatientInfoExpanded] = useState(false);
  const [addDoctorOpen, setAddDoctorOpen] = useState(false);
  const [newDoctorName, setNewDoctorName] = useState("");
  const [newDoctorPhone, setNewDoctorPhone] = useState("");
  const [newDoctorSpecialty, setNewDoctorSpecialty] = useState("");
  const [summaryDialogOpen, setSummaryDialogOpen] = useState(false);
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      toast.success("Branch network connection restored");
    };
    const handleOffline = () => {
      setIsOnline(false);
      toast.warning("Branch offline: POS running in local resilient mode");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const handleSaveDoctor = () => {
    if (!newDoctorName.trim()) {
      toast.error("Please enter doctor name");
      return;
    }
    onDoctorNameChange(newDoctorName.trim());
    toast.success(`Doctor ${newDoctorName.trim()} selected`);
    setAddDoctorOpen(false);
    setNewDoctorName("");
    setNewDoctorPhone("");
    setNewDoctorSpecialty("");
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-[#bce3f7] overflow-hidden mb-3">
      {/* 1. Breadcrumb / Header Bar (Matching Video's deep blue banner) */}
      <div className="bg-[#3484bf] text-white px-4 py-2 flex items-center justify-between shadow-inner">
        <div className="flex items-center gap-2 text-sm font-semibold tracking-wide">
          <span>Pharmacy</span>
          <span className="text-blue-200">&gt;</span>
          <span className="font-bold">Pharmacy POS</span>
        </div>
        <div className="flex items-center gap-2.5 text-xs">
          {isOnline ? (
            <span className="bg-emerald-600/90 text-white px-2 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1.5 shadow-xs border border-emerald-400/40">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-200 animate-pulse" />
              Online
            </span>
          ) : (
            <span className="bg-amber-600 text-white px-2 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1.5 shadow-xs border border-amber-400/40 animate-pulse">
              <span className="w-1.5 h-1.5 rounded-full bg-white" />
              Offline Mode
            </span>
          )}
          <span className="bg-[#276e9f] px-2.5 py-1 rounded text-white font-medium border border-blue-400/30">
            {currentUserName ? `${currentUserName} (${currentUserRole})` : currentUserRole}
          </span>
        </div>
      </div>

      {/* 2. Top Controls - Row 1: Patient Type, Search Patient, Store, Quick Buttons */}
      <div className="p-3 pb-2 bg-slate-50/70 border-b border-slate-200/80">
        {/* Row 1: Customer (or Hospital Patient), Store, Quick Actions */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
          {/* Patient Type — Hospital Mode only */}
          {isHospitalMode && (
            <div className="md:col-span-2 flex items-center gap-1.5">
              <Label className="text-xs font-medium text-slate-700 whitespace-nowrap min-w-[72px]">
                Patient Type
              </Label>
              <Select value={patientType} onValueChange={onPatientTypeChange}>
                <SelectTrigger className="h-8 text-xs bg-white border-slate-300">
                  <SelectValue placeholder="Patient Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="External">External</SelectItem>
                  <SelectItem value="OPD">OPD</SelectItem>
                  <SelectItem value="IPD">IPD</SelectItem>
                  <SelectItem value="Emergency">Emergency</SelectItem>
                  <SelectItem value="Corporate">Corporate</SelectItem>
                  <SelectItem value="Employee">Employee</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Customer / Patient Search */}
          <div className={isHospitalMode ? "md:col-span-4 flex items-center gap-1.5" : "md:col-span-5 flex items-center gap-2"}>
            <Label className="text-xs font-medium text-slate-700 whitespace-nowrap">
              {isHospitalMode ? "Search Patient" : "Customer (Optional)"}
            </Label>
            <div className="flex items-center w-full gap-1.5">
              {isHospitalMode && (
                <Select value={searchType} onValueChange={onSearchTypeChange}>
                  <SelectTrigger className="h-8 w-28 text-xs bg-white border-slate-300 px-2 shrink-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Registration">Registration</SelectItem>
                    <SelectItem value="Patient ID">Patient ID</SelectItem>
                    <SelectItem value="Mobile">Mobile No</SelectItem>
                    <SelectItem value="Name">Name</SelectItem>
                  </SelectContent>
                </Select>
              )}

              <div className="relative flex-1 min-w-0">
                <Input
                  className="h-8 text-xs bg-white border-slate-300 pr-7"
                  placeholder={
                    selectedCustomer
                      ? `${selectedCustomer.name}${selectedCustomer.phone ? ` (${selectedCustomer.phone})` : ""}`
                      : isHospitalMode
                        ? `Search by ${searchType}...`
                        : "Walk-in Customer (or search Mobile / Name)..."
                  }
                  value={patientSearchTerm}
                  onChange={(e) => onPatientSearchTermChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      onOpenPatientPicker();
                    }
                  }}
                />
                {selectedCustomer && (
                  <button
                    type="button"
                    onClick={onClearCustomer}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    title="Clear selected customer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onOpenPatientPicker}
                className="h-8 px-2.5 text-xs bg-white hover:bg-slate-100 border-slate-300 shrink-0 text-slate-700 flex items-center gap-1"
                title={isHospitalMode ? "Search Patient" : "Search Customer"}
              >
                <Search className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden sm:inline">Find</span>
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={onOpenQuickCustomerModal}
                className="h-8 w-8 p-0 bg-primary hover:bg-primary/90 text-primary-foreground shrink-0 shadow-xs"
                title="Quick add new customer"
              >
                <Plus className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* Store / Outlet */}
          <div className={isHospitalMode ? "md:col-span-3 flex items-center gap-1.5" : "md:col-span-4 flex items-center gap-2"}>
            <Label className="text-xs font-medium text-slate-700 whitespace-nowrap">
              Store
            </Label>
            <Select value={selectedLocationId} onValueChange={onLocationChange}>
              <SelectTrigger className="h-8 text-xs bg-white border-slate-300">
                <SelectValue placeholder="Select Store..." />
              </SelectTrigger>
              <SelectContent>
                {locations.length > 0 ? (
                  locations.map((loc) => (
                    <SelectItem key={loc.id} value={loc.id}>
                      {loc.name} {loc.code ? `(${loc.code})` : ""}
                    </SelectItem>
                  ))
                ) : (
                  <SelectItem value="default" disabled>
                    No Store Found
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>

          {/* Top-Right Action Buttons */}
          <div className="md:col-span-3 flex items-center justify-end gap-1.5">
            <Button
              type="button"
              size="sm"
              onClick={onOpenQuickCustomerModal}
              className="h-8 px-2.5 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-medium shadow-xs transition-colors"
            >
              <User className="w-3.5 h-3.5 mr-1" />
              {isHospitalMode ? "User Info" : "New Customer"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSummaryDialogOpen(true)}
              className="h-8 px-2.5 text-xs border-slate-300 text-slate-700 hover:bg-slate-100 font-medium"
            >
              Summary
            </Button>
            {isHospitalMode && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setDetailsDialogOpen(true)}
                className="h-8 px-2.5 text-xs border-slate-300 text-slate-700 hover:bg-slate-100 font-medium"
              >
                Details
              </Button>
            )}
          </div>
        </div>

        {/* Row 2: Ref. Doctor (Hospital Mode only), Today Sales & Collection KPI, Last Invoice & Reprint */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center mt-2.5 pt-2 border-t border-slate-200/60">
          {/* Ref. Doctor — Hospital Mode only */}
          {isHospitalMode && (
            <div className="md:col-span-4 flex items-center gap-1.5">
              <Label className="text-xs font-medium text-slate-700 whitespace-nowrap min-w-[72px]">
                Ref. Doctor
              </Label>
              <div className="flex items-center w-full gap-1">
                <Input
                  className="h-8 text-xs bg-white border-slate-300"
                  placeholder="Doctor Name (optional)"
                  value={doctorName}
                  onChange={(e) => onDoctorNameChange(e.target.value)}
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setAddDoctorOpen(true)}
                  className="h-8 w-8 p-0 bg-primary hover:bg-primary/90 text-primary-foreground shrink-0"
                  title="Add New Doctor"
                >
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}

          {/* Today Sales & Collection Counters */}
          <div className={`${isHospitalMode ? "md:col-span-4" : "md:col-span-6"} flex items-center justify-center md:justify-start gap-4 text-xs font-semibold text-primary bg-secondary/60 py-1.5 px-3 rounded border border-border`}>
            <span>
              Today Sales: ৳{Number(todaySalesTotal || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
            </span>
            <span className="text-slate-300">|</span>
            <span>
              Collected: ৳{Number(todayCollectionsTotal || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
            </span>
            {!isHospitalMode && selectedCustomer && (
              <>
                <span className="text-slate-300">|</span>
                <span className="text-slate-700 truncate">
                  Customer: <strong>{selectedCustomer.name}</strong>
                  {customerOutstandingDue != null && customerOutstandingDue > 0 && (
                    <span className="ml-1 text-destructive">(Due: ৳{customerOutstandingDue.toFixed(2)})</span>
                  )}
                </span>
              </>
            )}
          </div>

          {/* Last Invoice Lookup & Quick Print */}
          <div className={`${isHospitalMode ? "md:col-span-4" : "md:col-span-6"} flex items-center justify-end gap-1.5`}>
            <Label className="text-xs font-medium text-slate-700 whitespace-nowrap">
              Last Invoice
            </Label>
            <Input
              className="h-8 w-36 text-xs bg-white border-slate-300 font-mono"
              placeholder="INV-..."
              value={lastInvoiceNo}
              onChange={(e) => onLastInvoiceNoChange(e.target.value)}
            />
            <Button
              type="button"
              size="sm"
              onClick={onShowLastInvoice}
              disabled={!lastInvoiceNo.trim()}
              className="h-8 px-2.5 text-xs bg-primary hover:bg-primary/90 text-primary-foreground"
              title="Show Last Invoice"
            >
              <Eye className="w-3.5 h-3.5 mr-1" />
              Show
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onPrintLastInvoice}
              disabled={!lastInvoiceNo.trim()}
              className="h-8 px-2.5 text-xs border-primary/40 text-primary hover:bg-secondary/60"
              title="Print Last Invoice"
            >
              <Printer className="w-3.5 h-3.5 mr-1" />
              Print
            </Button>
          </div>
        </div>
      </div>

      {/* 3. Collapsible Patient Info Banner — Hospital Mode only */}
      {isHospitalMode && (
      <>
      <div className="bg-[#daf5fc] border-t border-b border-[#bce3f7] px-3 py-1.5 flex items-center justify-between text-xs text-[#1e3a5f] select-none">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-[#1f6fb2]" />
            Patient Info
          </span>
          {selectedCustomer ? (
            <span className="text-slate-600 font-medium">
              : <strong className="text-slate-900">{selectedCustomer.name}</strong>
              {selectedCustomer.phone && ` (${selectedCustomer.phone})`}
              {selectedCustomer.age && ` • Age: ${selectedCustomer.age}`}
              {selectedCustomer.gender && ` • ${selectedCustomer.gender}`}
              {customerOutstandingDue != null && customerOutstandingDue > 0 && (
                <span className="ml-2 text-red-600 font-bold">
                  (Due: ৳{customerOutstandingDue.toFixed(2)})
                </span>
              )}
              {customerAdvanceBalance != null && customerAdvanceBalance > 0 && (
                <span className="ml-2 text-emerald-600 font-bold">
                  (Advance: ৳{customerAdvanceBalance.toFixed(2)})
                </span>
              )}
            </span>
          ) : (
            <span className="text-slate-500 italic">: External / Walk-in Customer</span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setPatientInfoExpanded(!patientInfoExpanded)}
          className="w-5 h-5 rounded-full bg-[#3484bf] text-white flex items-center justify-center hover:bg-[#185b92] transition-transform"
          title={patientInfoExpanded ? "Collapse Patient Info" : "Expand Patient Info"}
        >
          {patientInfoExpanded ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Expanded Patient Info Card */}
      {patientInfoExpanded && (
        <div className="p-3 bg-blue-50/40 border-b border-[#bce3f7] text-xs text-slate-700 grid grid-cols-2 md:grid-cols-4 gap-3 animate-in fade-in-50 duration-150">
          <div>
            <span className="text-slate-500 block text-[11px]">Patient Name</span>
            <span className="font-semibold text-slate-800">{selectedCustomer?.name || "Walk-in Customer"}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[11px]">Mobile Number</span>
            <span className="font-semibold text-slate-800">{selectedCustomer?.phone || "—"}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[11px]">Address / Location</span>
            <span className="font-semibold text-slate-800">{selectedCustomer?.address || "Walk-in Customer"}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-[11px]">Financial Status</span>
            <div className="flex gap-2 items-center">
              <span className="text-red-600 font-bold">
                Due: ৳{Number(customerOutstandingDue || 0).toFixed(2)}
              </span>
              <span className="text-emerald-600 font-bold">
                Adv: ৳{Number(customerAdvanceBalance || 0).toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      )}
      </>
      )}

      {/* Quick Add Doctor Modal */}
      <Dialog open={addDoctorOpen} onOpenChange={setAddDoctorOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-800 flex items-center gap-2">
              <Plus className="w-4 h-4 text-primary" /> Add Referring Doctor
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs font-medium">Doctor Name *</Label>
              <Input
                className="h-9 mt-1"
                placeholder="Dr. Full Name"
                value={newDoctorName}
                onChange={(e) => setNewDoctorName(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs font-medium">Phone Number</Label>
              <Input
                className="h-9 mt-1"
                placeholder="Doctor contact number"
                value={newDoctorPhone}
                onChange={(e) => setNewDoctorPhone(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs font-medium">Specialty / Department</Label>
              <Input
                className="h-9 mt-1"
                placeholder="e.g. Medicine, Cardiology, Surgery"
                value={newDoctorSpecialty}
                onChange={(e) => setNewDoctorSpecialty(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setAddDoctorOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" className="bg-[#3484bf] hover:bg-[#276e9f] text-white" onClick={handleSaveDoctor}>
              Save &amp; Select
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Shift Summary Dialog */}
      <Dialog open={summaryDialogOpen} onOpenChange={setSummaryDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-800">
              Shift Sales &amp; Collection Summary
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-3 text-xs">
            <div className="flex justify-between p-2 bg-slate-50 rounded border">
              <span className="text-slate-600">Register / Cashpoint:</span>
              <span className="font-semibold">{currentUserRole}</span>
            </div>
            <div className="flex justify-between p-2 bg-slate-50 rounded border">
              <span className="text-slate-600">Store / Outlet:</span>
              <span className="font-semibold">
                {locations.find((l) => l.id === selectedLocationId)?.name || "Active Store"}
              </span>
            </div>
            <div className="flex justify-between p-2 bg-emerald-50 text-emerald-800 rounded border border-emerald-200">
              <span>Today Gross Sales:</span>
              <span className="font-bold">৳{Number(todaySalesTotal || 0).toFixed(2)}</span>
            </div>
            <div className="flex justify-between p-2 bg-blue-50 text-blue-800 rounded border border-blue-200">
              <span>Today Cash / Card Collections:</span>
              <span className="font-bold">৳{Number(todayCollectionsTotal || 0).toFixed(2)}</span>
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" onClick={() => setSummaryDialogOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Details Dialog */}
      <Dialog open={detailsDialogOpen} onOpenChange={setDetailsDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-800">
              Workstation &amp; Cashier Session Details
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-3 text-xs">
            <p className="text-slate-600">
              Logged in as: <strong className="text-slate-800">{currentUserName || currentUserRole}</strong>
            </p>
            <p className="text-slate-600">
              Role: <strong className="text-slate-800">{currentUserRole}</strong>
            </p>
            <p className="text-slate-600">
              Patient Type: <strong className="text-slate-800">{patientType}</strong>
            </p>
            <p className="text-slate-600">
              Active Store:{" "}
              <strong className="text-slate-800">
                {locations.find((l) => l.id === selectedLocationId)?.name || "Default Store"}
              </strong>
            </p>
          </div>
          <DialogFooter>
            <Button size="sm" onClick={() => setDetailsDialogOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

