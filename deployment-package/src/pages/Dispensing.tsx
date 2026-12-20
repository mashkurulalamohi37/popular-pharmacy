import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { Checkbox } from "@/components/ui/checkbox";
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
} from "@/components/ui/dialog";
import {
  Pill,
  Search,
  User,
  Calendar,
  Clock,
  CheckCircle,
  AlertCircle,
  Package,
  FileText,
  Plus,
  Minus,
  Check,
  Building2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { format } from "date-fns";
import { DrugInteractionChecker } from "@/components/dispensing/DrugInteractionChecker";

interface PrescriptionItem {
  id: string;
  medicine_name: string;
  dosage: string | null;
  frequency: string | null;
  duration: string | null;
  prescribed_quantity: number;
  delivered_quantity: number;
  pending_quantity: number;
  status_flags: string[] | null;
  medicine_id: string | null;
}

interface DispenseSelection {
  itemId: string;
  batchId: string;
  quantity: number;
}

export default function Dispensing() {
  const [searchParams] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("pending");
  const [locationFilter, setLocationFilter] = useState<string>("all");
  const [selectedPrescription, setSelectedPrescription] = useState<any>(null);
  const [dispenseSelections, setDispenseSelections] = useState<DispenseSelection[]>([]);

  const queryClient = useQueryClient();

  // Fetch locations
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  useEffect(() => {
    const id = searchParams.get("id");
    if (!id) return;
    void apiClient
      .getPrescription(id)
      .then((rx) => {
        setSelectedPrescription(rx);
        setDispenseSelections([]);
      })
      .catch(() => toast.error("Could not load prescription"));
  }, [searchParams]);

  const { data: prescriptions = [], isLoading } = useQuery({
    queryKey: ["prescriptions", statusFilter, locationFilter],
    queryFn: () =>
      apiClient.getPrescriptions({
        status: statusFilter,
        location_id: locationFilter,
      }) as Promise<Record<string, unknown>[]>,
  });

  // Fetch batches for dispensing using EDI stock endpoints
  const { data: batches = [] } = useQuery({
    queryKey: ["batches-for-dispensing", locationFilter],
    queryFn: async () => {
      // Use the prescriptions/batches endpoint which uses edi_itemstock_dtl
      const params = new URLSearchParams();
      if (locationFilter !== "all") {
        params.append("location_id", locationFilter);
      }
      return apiClient.get<any[]>(`/prescriptions/batches?${params.toString()}`);
    },
  });

  const dispenseMutation = useMutation({
    mutationFn: async () => {
      if (!selectedPrescription || dispenseSelections.length === 0) {
        throw new Error("No items selected for dispensing");
      }

      return apiClient.dispensePrescription(String(selectedPrescription.id), {
        lines: dispenseSelections.map((s) => ({
          prescription_item_id: s.itemId,
          batch_id: s.batchId,
          quantity: s.quantity,
        })),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["prescriptions"] });
      queryClient.invalidateQueries({ queryKey: ["batches-for-dispensing"] });
      queryClient.invalidateQueries({ queryKey: ["stock-movements"] });
      toast.success("Medicines dispensed successfully");
      setSelectedPrescription(null);
      setDispenseSelections([]);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const updateDispenseQuantity = (itemId: string, batchId: string, quantity: number) => {
    setDispenseSelections((prev) => {
      const existing = prev.find((s) => s.itemId === itemId);
      if (existing) {
        if (quantity <= 0) {
          return prev.filter((s) => s.itemId !== itemId);
        }
        return prev.map((s) => (s.itemId === itemId ? { ...s, batchId, quantity } : s));
      }
      if (quantity > 0) {
        return [...prev, { itemId, batchId, quantity }];
      }
      return prev;
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending":
        return <span className="badge-warning">Pending</span>;
      case "partial":
        return <span className="badge-info">Partial</span>;
      case "dispensed":
        return <span className="badge-success">Dispensed</span>;
      case "cancelled":
        return <span className="badge-danger">Cancelled</span>;
      default:
        return <span className="badge-default">{status}</span>;
    }
  };

  const filteredPrescriptions = prescriptions.filter((p) => {
    if (!searchQuery) return true;
    const patientName = p.patient?.name?.toLowerCase() || "";
    const rxNumber = p.prescription_number?.toLowerCase() || "";
    return patientName.includes(searchQuery.toLowerCase()) || rxNumber.includes(searchQuery.toLowerCase());
  });

  return (
    <MainLayout title="Dispensing" subtitle="Dispense medicines from prescriptions">
      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by patient or Rx number..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 input-search"
          />
        </div>

        <div className="flex gap-3">
          <Select value={locationFilter} onValueChange={setLocationFilter}>
            <SelectTrigger className="w-44">
              <Building2 className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Location" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Locations</SelectItem>
              {locations.map((loc) => (
                <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="partial">Partial</SelectItem>
              <SelectItem value="dispensed">Dispensed</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Prescriptions Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {isLoading ? (
          <div className="col-span-full text-center py-12 text-muted-foreground">Loading...</div>
        ) : filteredPrescriptions.length === 0 ? (
          <div className="col-span-full text-center py-12 text-muted-foreground">
            No prescriptions found
          </div>
        ) : (
          filteredPrescriptions.map((prescription) => (
            <div
              key={prescription.id}
              className="card-elevated p-4 cursor-pointer hover:border-primary/50 transition-colors"
              onClick={() => {
                setSelectedPrescription(prescription);
                setDispenseSelections([]);
              }}
            >
              <div className="flex items-start justify-between mb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-primary" />
                    <span className="text-sm font-semibold text-foreground">
                      {prescription.prescription_number || "No Rx#"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {format(new Date(prescription.created_at), "dd MMM yyyy")}
                  </p>
                </div>
                {getStatusBadge(prescription.status)}
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2 text-sm">
                  <User className="h-4 w-4 text-muted-foreground" />
                  <span className="text-foreground">{prescription.patient?.name || "Walk-in"}</span>
                </div>
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Pill className="h-4 w-4" />
                  <span>{prescription.items?.length || 0} medicines</span>
                </div>
                {prescription.doctor_name && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>Dr. {prescription.doctor_name}</span>
                  </div>
                )}
              </div>

              {/* Progress bar for partial */}
              {prescription.items && prescription.items.length > 0 && (
                <div className="mt-3">
                  <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full transition-all"
                      style={{
                        width: `${(prescription.items.reduce((acc: number, i: PrescriptionItem) => acc + i.delivered_quantity, 0) /
                          prescription.items.reduce((acc: number, i: PrescriptionItem) => acc + i.prescribed_quantity, 0)) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Dispensing Dialog */}
      <Dialog open={!!selectedPrescription} onOpenChange={() => setSelectedPrescription(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-hidden flex flex-col p-0">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pill className="h-5 w-5 text-primary" />
              Dispense Prescription - {selectedPrescription?.prescription_number}
            </DialogTitle>
          </DialogHeader>
          <div className="px-6 py-4 overflow-y-auto flex-1">
          {selectedPrescription && (
            <div className="space-y-4">
              {/* Patient Info */}
              <div className="flex items-center gap-4 p-3 bg-muted/30 rounded-lg">
                <User className="h-5 w-5 text-muted-foreground" />
                <div>
                  <p className="font-medium text-foreground">
                    {selectedPrescription.patient?.name || "Walk-in Customer"}
                  </p>
                  {selectedPrescription.patient?.phone && (
                    <p className="text-sm text-muted-foreground">{selectedPrescription.patient.phone}</p>
                  )}
                </div>
                {selectedPrescription.patient?.allergies?.length > 0 && (
                  <div className="ml-auto">
                    <span className="badge-danger">
                      Allergies: {selectedPrescription.patient.allergies.join(", ")}
                    </span>
                  </div>
                )}
              </div>

              {/* Drug Interaction Checker */}
              {selectedPrescription.items && selectedPrescription.items.length > 0 && (
                <DrugInteractionChecker
                  medicines={selectedPrescription.items.map((item: PrescriptionItem) => ({
                    name: item.medicine_name,
                    id: item.medicine_id || undefined,
                  }))}
                  patientAllergies={selectedPrescription.patient?.allergies || []}
                  patientConditions={selectedPrescription.patient?.medical_conditions || []}
                />
              )}

              {/* Prescription Items */}
              <div className="space-y-3">
                {selectedPrescription.items?.map((item: PrescriptionItem) => {
                  const selection = dispenseSelections.find((s) => s.itemId === item.id);
                  const availableBatches = batches.filter((b) => {
                    if (item.medicine_id && b.medicine_id) {
                      return b.medicine_id === item.medicine_id;
                    }
                    const name = item.medicine_name.toLowerCase();
                    return (
                      b.medicine?.name?.toLowerCase().includes(name) ||
                      b.medicine?.generic_name?.toLowerCase().includes(name)
                    );
                  });

                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "p-4 rounded-lg border transition-colors",
                        selection ? "border-primary bg-primary/5" : "border-border"
                      )}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <div>
                          <p className="font-medium text-foreground">{item.medicine_name}</p>
                          <p className="text-sm text-muted-foreground">
                            {item.dosage} • {item.frequency} • {item.duration}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm">
                            <span className="text-muted-foreground">Prescribed:</span>{" "}
                            <span className="font-semibold">{item.prescribed_quantity}</span>
                          </p>
                          <p className="text-sm">
                            <span className="text-muted-foreground">Delivered:</span>{" "}
                            <span className="font-semibold text-success">{item.delivered_quantity}</span>
                          </p>
                          {item.pending_quantity > 0 && (
                            <p className="text-sm">
                              <span className="text-muted-foreground">Pending:</span>{" "}
                              <span className="font-semibold text-warning">{item.pending_quantity}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Status flags */}
                      {item.status_flags && item.status_flags.length > 0 && (
                        <div className="flex gap-1 mb-3">
                          {item.status_flags.map((flag, i) => (
                            <span key={i} className="badge-info text-xs">{flag}</span>
                          ))}
                        </div>
                      )}

                      {/* Batch selection for dispensing */}
                      {item.pending_quantity > 0 && (
                        <div className="mt-3 space-y-2">
                          <p className="text-xs text-muted-foreground font-medium">Select batch to dispense:</p>
                          {availableBatches.length === 0 ? (
                            <p className="text-xs text-destructive">No matching batches available</p>
                          ) : (
                            <div className="space-y-2">
                              {availableBatches.slice(0, 3).map((batch) => (
                                <div
                                  key={batch.id}
                                  className={cn(
                                    "flex items-center gap-3 p-2 rounded border cursor-pointer transition-colors",
                                    selection?.batchId === batch.id
                                      ? "border-primary bg-primary/10"
                                      : "border-border hover:bg-muted/50"
                                  )}
                                  onClick={() => {
                                    if (!selection || selection.batchId !== batch.id) {
                                      updateDispenseQuantity(item.id, batch.id, Math.min(item.pending_quantity, batch.quantity));
                                    }
                                  }}
                                >
                                  <Checkbox checked={selection?.batchId === batch.id} />
                                  <div className="flex-1">
                                    <p className="text-sm font-medium">{batch.batch_number}</p>
                                    <p className="text-xs text-muted-foreground">
                                      Exp: {format(new Date(batch.expiry_date), "MMM yyyy")} • Stock: {batch.quantity} • ৳{batch.mrp}
                                    </p>
                                  </div>
                                  {selection?.batchId === batch.id && (
                                    <div className="flex items-center gap-2">
                                      <Button
                                        variant="outline"
                                        size="icon"
                                        className="h-7 w-7"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          updateDispenseQuantity(item.id, batch.id, Math.max(0, (selection?.quantity || 0) - 1));
                                        }}
                                      >
                                        <Minus className="h-3 w-3" />
                                      </Button>
                                      <span className="w-8 text-center text-sm font-semibold">
                                        {selection?.quantity || 0}
                                      </span>
                                      <Button
                                        variant="outline"
                                        size="icon"
                                        className="h-7 w-7"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          const maxQty = Math.min(item.pending_quantity, batch.quantity);
                                          updateDispenseQuantity(item.id, batch.id, Math.min(maxQty, (selection?.quantity || 0) + 1));
                                        }}
                                      >
                                        <Plus className="h-3 w-3" />
                                      </Button>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {item.pending_quantity === 0 && (
                        <div className="flex items-center gap-2 text-success text-sm">
                          <CheckCircle className="h-4 w-4" />
                          Fully dispensed
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-4 border-t border-border">
                <Button variant="outline" onClick={() => setSelectedPrescription(null)}>
                  Cancel
                </Button>
                <Button
                  className="btn-gradient-primary gap-2"
                  onClick={() => dispenseMutation.mutate()}
                  disabled={dispenseSelections.length === 0 || dispenseMutation.isPending}
                >
                  <Check className="h-4 w-4" />
                  {dispenseMutation.isPending ? "Dispensing..." : `Dispense ${dispenseSelections.length} Item(s)`}
                </Button>
              </div>
            </div>
          )}
          </div>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
