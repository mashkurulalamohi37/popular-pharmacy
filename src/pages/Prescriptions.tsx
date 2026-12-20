import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PrescriptionCapture } from "@/components/prescriptions/PrescriptionCapture";
import { OCRResultsPanel } from "@/components/prescriptions/OCRResultsPanel";
import { usePrescriptionOCR, ExtractedMedicine } from "@/hooks/usePrescriptionOCR";
import { apiClient } from "@/lib/api-client";
import {
  QrCode,
  FileText,
  Clock,
  CheckCircle,
  AlertCircle,
  User,
  Calendar,
  Pill,
  ArrowRight,
  Sparkles,
  Loader2,
  Plus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { format } from "date-fns";

interface ApiPrescriptionItem {
  id: string;
  medicine_name: string;
  dosage?: string | null;
  frequency?: string | null;
  duration?: string | null;
  prescribed_quantity: number;
  delivered_quantity: number;
  pending_quantity: number;
  status_flags?: string[] | null;
  medicine_id?: string | null;
}

interface ApiPrescription {
  id: string;
  prescription_number?: string;
  external_prescription_id?: string | null;
  source?: string;
  status: string;
  doctor_name?: string | null;
  prescription_date?: string | null;
  created_at?: string;
  patient?: { name?: string; phone?: string } | null;
  items?: ApiPrescriptionItem[];
}

const statusBadges: Record<string, string> = {
  pending: "badge-warning",
  partial: "badge-info",
  dispensed: "badge-success",
  completed: "badge-success",
  cancelled: "badge-danger",
};

function mapStatusLabel(status: string) {
  if (status === "dispensed") return "completed";
  return status;
}

export default function Prescriptions() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showOCRResults, setShowOCRResults] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualPatient, setManualPatient] = useState("");
  const [manualPhone, setManualPhone] = useState("");
  const [manualDoctor, setManualDoctor] = useState("");
  const [manualExternalId, setManualExternalId] = useState("");
  interface ManualLine {
    medicine_name: string;
    dosage: string;
    frequency: string;
    quantity: string;
  }
  const [manualLines, setManualLines] = useState<ManualLine[]>([
    { medicine_name: "", dosage: "", frequency: "", quantity: "1" },
  ]);
  const { processImage, isProcessing, result, reset } = usePrescriptionOCR();

  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });
  const defaultLocationId = locations[0]?.id as string | undefined;

  const { data: list = [], isLoading: listLoading } = useQuery({
    queryKey: ["prescriptions", "recent"],
    queryFn: () =>
      apiClient.getPrescriptions() as Promise<ApiPrescription[]>,
  });

  const { data: selectedRx, isLoading: detailLoading } = useQuery({
    queryKey: ["prescription", selectedId],
    queryFn: () => apiClient.getPrescription(selectedId!) as Promise<ApiPrescription>,
    enabled: !!selectedId,
  });

  const createMutation = useMutation({
    mutationFn: (payload: Parameters<typeof apiClient.createPrescription>[0]) =>
      apiClient.createPrescription(payload),
    onSuccess: (row) => {
      void queryClient.invalidateQueries({ queryKey: ["prescriptions"] });
      setSelectedId(String(row.id));
      setShowOCRResults(false);
      setManualOpen(false);
      reset();
      toast.success(`Prescription ${row.prescription_number || row.id} saved`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleImageCapture = async (imageBase64: string) => {
    const ocrResult = await processImage(imageBase64);
    if (ocrResult.success) setShowOCRResults(true);
  };

  const buildCreatePayload = (
    medicines: ExtractedMedicine[],
    meta: {
      source: "ocr" | "manual";
      patientName?: string;
      patientPhone?: string;
      doctorName?: string;
      externalId?: string;
      ocrRawText?: string;
    }
  ) => {
    if (!defaultLocationId) {
      toast.error("No store location configured. Add a location first.");
      return null;
    }
    return {
      location_id: defaultLocationId,
      source: meta.source,
      external_prescription_id: meta.externalId || undefined,
      patient: meta.patientName
        ? { name: meta.patientName, phone: meta.patientPhone || undefined }
        : undefined,
      doctor_name: meta.doctorName,
      ocr_raw_text: meta.ocrRawText,
      items: medicines.map((m) => ({
        medicine_name: m.name,
        dosage: m.dosage || undefined,
        frequency: m.frequency || undefined,
        duration: m.duration || undefined,
        prescribed_quantity: Math.max(1, m.quantity || 1),
      })),
    };
  };

  const handleOCRConfirm = (medicines: ExtractedMedicine[]) => {
    const payload = buildCreatePayload(medicines, {
      source: "ocr",
      patientName: result?.patientName,
      doctorName: result?.doctorName,
      ocrRawText: result?.rawText,
    });
    if (payload) createMutation.mutate(payload);
  };

  const handleManualSave = () => {
    const medicines: ExtractedMedicine[] = manualLines
      .filter((l) => l.medicine_name.trim())
      .map((l) => ({
        name: l.medicine_name.trim(),
        dosage: l.dosage.trim(),
        frequency: l.frequency.trim(),
        duration: "",
        quantity: parseInt(l.quantity, 10) || 1,
        confidence: 1,
      }));
    if (medicines.length === 0) {
      toast.error("Add at least one medicine line");
      return;
    }
    const payload = buildCreatePayload(medicines, {
      source: "manual",
      patientName: manualPatient || undefined,
      patientPhone: manualPhone || undefined,
      doctorName: manualDoctor || undefined,
      externalId: manualExternalId || undefined,
    });
    if (payload) createMutation.mutate(payload);
  };

  const cancelRxMutation = useMutation({
    mutationFn: (id: string) => apiClient.updatePrescription(id, { status: "cancelled" }),
    onSuccess: () => {
      toast.success("Prescription cancelled");
      void queryClient.invalidateQueries({ queryKey: ["prescriptions"] });
      void queryClient.invalidateQueries({ queryKey: ["prescription"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleOCRCancel = () => {
    setShowOCRResults(false);
    reset();
  };

  const activeRx = selectedRx;
  const items = activeRx?.items ?? [];

  return (
    <MainLayout title="Prescription Management" subtitle="Capture, save, and route to dispensing or POS">
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <div className="card-elevated p-5">
            {showOCRResults && result ? (
              <OCRResultsPanel
                result={result}
                onConfirm={handleOCRConfirm}
                onCancel={handleOCRCancel}
              />
            ) : (
              <>
                <div className="flex items-center gap-2 mb-4">
                  <Sparkles className="h-5 w-5 text-primary" />
                  <span className="text-xs font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                    AI OCR → saves to database
                  </span>
                </div>
                <PrescriptionCapture
                  onImageCapture={handleImageCapture}
                  isProcessing={isProcessing || createMutation.isPending}
                />
                <div className="mt-4 pt-4 border-t border-border">
                  <div className="grid grid-cols-2 gap-3">
                    <Button
                      variant="outline"
                      className="h-16 flex-col gap-2"
                      onClick={() =>
                        toast.info("Scan hospital Rx ID at POS — or enter external ID in Manual Entry")
                      }
                    >
                      <QrCode className="h-5 w-5 text-primary" />
                      <span className="text-xs">Hospital ID</span>
                    </Button>
                    <Button
                      variant="outline"
                      className="h-16 flex-col gap-2"
                      onClick={() => setManualOpen(true)}
                    >
                      <FileText className="h-5 w-5 text-primary" />
                      <span className="text-xs">Manual Entry</span>
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>

          {!showOCRResults && (
            <div className="card-elevated p-5">
              <h3 className="text-base font-semibold text-foreground mb-4">Recent Prescriptions</h3>
              {listLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : list.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">
                  No prescriptions yet. Capture one with OCR or manual entry.
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {list.slice(0, 20).map((rx) => (
                    <button
                      key={rx.id}
                      type="button"
                      onClick={() => setSelectedId(rx.id)}
                      className={cn(
                        "w-full flex items-center gap-3 p-3 rounded-lg transition-colors text-left",
                        selectedId === rx.id ? "bg-primary/10 border border-primary/30" : "hover:bg-muted/50"
                      )}
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">
                          {rx.prescription_number || rx.external_prescription_id || rx.id.slice(0, 8)}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {rx.patient?.name || "Walk-in"} • {(rx.items?.length ?? 0)} items
                        </p>
                      </div>
                      <span className={statusBadges[rx.status] || "badge-default"}>{rx.status}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-2">
          <div className="card-elevated overflow-hidden">
            {!selectedId ? (
              <div className="p-12 text-center text-muted-foreground">
                Select a prescription or create one via OCR / manual entry.
              </div>
            ) : detailLoading ? (
              <div className="p-12 flex justify-center">
                <Loader2 className="h-8 w-8 animate-spin" />
              </div>
            ) : activeRx ? (
              <>
                <div className="p-5 border-b border-border bg-muted/30">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <FileText className="h-5 w-5 text-primary" />
                        <h3 className="text-lg font-semibold">
                          {activeRx.prescription_number || activeRx.id}
                        </h3>
                        {activeRx.external_prescription_id && (
                          <span className="text-xs bg-muted px-2 py-0.5 rounded">
                            Hospital ID: {activeRx.external_prescription_id}
                          </span>
                        )}
                        <span className={statusBadges[activeRx.status] || "badge-default"}>
                          {mapStatusLabel(activeRx.status)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <User className="h-4 w-4" />
                          {activeRx.patient?.name || "Walk-in"}
                        </span>
                        {activeRx.doctor_name && (
                          <span className="flex items-center gap-1">
                            <Pill className="h-4 w-4" />
                            {activeRx.doctor_name}
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <Calendar className="h-4 w-4" />
                          {activeRx.created_at
                            ? format(new Date(activeRx.created_at), "dd MMM yyyy")
                            : "—"}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <Button
                        variant="outline"
                        onClick={() => navigate(`/pos?rx=${encodeURIComponent(activeRx.id)}`)}
                      >
                        Open in POS
                      </Button>
                      {activeRx.status !== "cancelled" && activeRx.status !== "dispensed" && (
                        <Button
                          variant="outline"
                          className="text-destructive border-destructive/30"
                          disabled={cancelRxMutation.isPending}
                          onClick={() => cancelRxMutation.mutate(activeRx.id)}
                        >
                          Cancel Rx
                        </Button>
                      )}
                      <Button
                        className="btn-gradient-primary gap-2"
                        disabled={activeRx.status === "dispensed" || activeRx.status === "cancelled"}
                        onClick={() => navigate(`/dispensing?id=${activeRx.id}`)}
                      >
                        Dispense
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="table-header text-left p-4">Medicine</th>
                        <th className="table-header text-left p-4">Dosage / Freq</th>
                        <th className="table-header text-center p-4">Prescribed</th>
                        <th className="table-header text-center p-4">Delivered</th>
                        <th className="table-header text-center p-4">Pending</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr key={item.id} className="table-row">
                          <td className="p-4 text-sm font-medium">{item.medicine_name}</td>
                          <td className="p-4 text-sm text-muted-foreground">
                            {[item.dosage, item.frequency, item.duration].filter(Boolean).join(" • ")}
                          </td>
                          <td className="p-4 text-center">{item.prescribed_quantity}</td>
                          <td className="p-4 text-center text-success">{item.delivered_quantity}</td>
                          <td className="p-4 text-center text-warning">{item.pending_quantity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>

      <Dialog open={manualOpen} onOpenChange={setManualOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Manual prescription</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Hospital / external Rx ID (optional)</Label>
              <Input
                value={manualExternalId}
                onChange={(e) => setManualExternalId(e.target.value)}
                placeholder="For POS scan & future hospital API"
              />
            </div>
            <div>
              <Label>Patient name</Label>
              <Input value={manualPatient} onChange={(e) => setManualPatient(e.target.value)} />
            </div>
            <div>
              <Label>Phone</Label>
              <Input value={manualPhone} onChange={(e) => setManualPhone(e.target.value)} />
            </div>
            <div>
              <Label>Doctor</Label>
              <Input value={manualDoctor} onChange={(e) => setManualDoctor(e.target.value)} />
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>Medicines</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setManualLines((prev) => [
                      ...prev,
                      { medicine_name: "", dosage: "", frequency: "", quantity: "1" },
                    ])
                  }
                >
                  <Plus className="h-3 w-3 mr-1" />
                  Add line
                </Button>
              </div>
              {manualLines.map((line, idx) => (
                <div key={idx} className="grid gap-2 p-3 border rounded-lg">
                  <Input
                    placeholder="Medicine name"
                    value={line.medicine_name}
                    onChange={(e) => {
                      const next = [...manualLines];
                      next[idx] = { ...next[idx], medicine_name: e.target.value };
                      setManualLines(next);
                    }}
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <Input
                      placeholder="Dosage"
                      value={line.dosage}
                      onChange={(e) => {
                        const next = [...manualLines];
                        next[idx] = { ...next[idx], dosage: e.target.value };
                        setManualLines(next);
                      }}
                    />
                    <Input
                      placeholder="Frequency"
                      value={line.frequency}
                      onChange={(e) => {
                        const next = [...manualLines];
                        next[idx] = { ...next[idx], frequency: e.target.value };
                        setManualLines(next);
                      }}
                    />
                    <Input
                      type="number"
                      min={1}
                      placeholder="Qty"
                      value={line.quantity}
                      onChange={(e) => {
                        const next = [...manualLines];
                        next[idx] = { ...next[idx], quantity: e.target.value };
                        setManualLines(next);
                      }}
                    />
                  </div>
                  {manualLines.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => setManualLines((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      Remove line
                    </Button>
                  )}
                </div>
              ))}
            </div>
            <Button
              className="w-full gap-2"
              onClick={handleManualSave}
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Save prescription
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
