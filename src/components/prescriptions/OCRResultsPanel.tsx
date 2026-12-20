import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Check,
  AlertTriangle,
  Pill,
  User,
  Calendar,
  Stethoscope,
  Plus,
  Trash2,
  Package,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { OCRResult, ExtractedMedicine } from "@/hooks/usePrescriptionOCR";
import { useState } from "react";
import { useInventoryMatching, type MatchedMedicine, type InventoryItem } from "@/hooks/useInventoryMatching";

interface OCRResultsPanelProps {
  result: OCRResult;
  onConfirm: (medicines: ExtractedMedicine[]) => void;
  onCancel: () => void;
}

export function OCRResultsPanel({ result, onConfirm, onCancel }: OCRResultsPanelProps) {
  const [medicines, setMedicines] = useState<ExtractedMedicine[]>(result.medicines);
  const [selectedMedicines, setSelectedMedicines] = useState<Set<number>>(
    new Set(result.medicines.map((_, i) => i))
  );
  const [substituteSelections, setSubstituteSelections] = useState<Record<number, InventoryItem | null>>({});

  // Get inventory matching for all medicines
  const matchedMedicines = useInventoryMatching(medicines);

  const toggleMedicine = (index: number) => {
    const newSelected = new Set(selectedMedicines);
    if (newSelected.has(index)) {
      newSelected.delete(index);
    } else {
      newSelected.add(index);
    }
    setSelectedMedicines(newSelected);
  };

  const updateMedicine = (index: number, field: keyof ExtractedMedicine, value: string | number) => {
    setMedicines((prev) =>
      prev.map((m, i) => (i === index ? { ...m, [field]: value } : m))
    );
  };

  const selectSubstitute = (index: number, substitute: InventoryItem) => {
    setSubstituteSelections((prev) => ({ ...prev, [index]: substitute }));
    // Update the medicine name to the substitute
    setMedicines((prev) =>
      prev.map((m, i) =>
        i === index
          ? { ...m, name: substitute.name, dosage: "" }
          : m
      )
    );
  };

  const removeMedicine = (index: number) => {
    setMedicines((prev) => prev.filter((_, i) => i !== index));
    const newSelected = new Set(selectedMedicines);
    newSelected.delete(index);
    // Reindex remaining selections
    const reindexed = new Set<number>();
    newSelected.forEach((i) => {
      if (i > index) {
        reindexed.add(i - 1);
      } else {
        reindexed.add(i);
      }
    });
    setSelectedMedicines(reindexed);
    // Clean up substitute selections
    const newSubstitutes: Record<number, InventoryItem | null> = {};
    Object.entries(substituteSelections).forEach(([key, val]) => {
      const keyNum = parseInt(key);
      if (keyNum < index) {
        newSubstitutes[keyNum] = val;
      } else if (keyNum > index) {
        newSubstitutes[keyNum - 1] = val;
      }
    });
    setSubstituteSelections(newSubstitutes);
  };

  const addMedicine = () => {
    const newMedicine: ExtractedMedicine = {
      name: "",
      dosage: "",
      frequency: "1-0-1",
      duration: "7 days",
      quantity: 0,
      confidence: 1.0,
    };
    setMedicines((prev) => [...prev, newMedicine]);
    setSelectedMedicines((prev) => new Set([...prev, medicines.length]));
  };

  const handleConfirm = () => {
    const selectedList = medicines.filter((_, i) => selectedMedicines.has(i));
    onConfirm(selectedList);
  };

  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 0.8) return "text-success";
    if (confidence >= 0.5) return "text-warning";
    return "text-destructive";
  };

  const getConfidenceLabel = (confidence: number) => {
    if (confidence >= 0.8) return "High";
    if (confidence >= 0.5) return "Medium";
    return "Low";
  };

  const getStockStatusConfig = (matched: MatchedMedicine) => {
    switch (matched.stockStatus) {
      case "in-stock":
        return {
          icon: CheckCircle,
          color: "text-success",
          bg: "bg-success/10",
          label: `In Stock (${matched.availableQuantity} available)`,
        };
      case "low-stock":
        return {
          icon: AlertCircle,
          color: "text-warning",
          bg: "bg-warning/10",
          label: `Low Stock (${matched.availableQuantity} available, need ${matched.quantity})`,
        };
      case "out-of-stock":
        return {
          icon: XCircle,
          color: "text-destructive",
          bg: "bg-destructive/10",
          label: "Out of Stock",
        };
      case "not-found":
        return {
          icon: AlertTriangle,
          color: "text-muted-foreground",
          bg: "bg-muted",
          label: "Not found in inventory",
        };
    }
  };

  if (!result.success) {
    return (
      <div className="card-elevated p-6 text-center">
        <AlertTriangle className="h-12 w-12 text-warning mx-auto mb-3" />
        <h3 className="text-lg font-semibold text-foreground mb-2">Could Not Process Prescription</h3>
        <p className="text-sm text-muted-foreground mb-4">{result.error}</p>
        <Button variant="outline" onClick={onCancel}>
          Try Again
        </Button>
      </div>
    );
  }

  return (
    <div className="card-elevated overflow-hidden">
      {/* Header with prescription info */}
      <div className="p-5 border-b border-border bg-muted/30">
        <div className="flex items-center gap-2 mb-3">
          <Check className="h-5 w-5 text-success" />
          <h3 className="text-lg font-semibold text-foreground">Prescription Analyzed</h3>
        </div>
        <div className="grid grid-cols-3 gap-4 text-sm">
          {result.patientName && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <User className="h-4 w-4" />
              <span>{result.patientName}</span>
            </div>
          )}
          {result.doctorName && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Stethoscope className="h-4 w-4" />
              <span>{result.doctorName}</span>
            </div>
          )}
          {result.date && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Calendar className="h-4 w-4" />
              <span>{result.date}</span>
            </div>
          )}
        </div>
      </div>

      {/* Medicines list */}
      <div className="p-5">
        <div className="flex items-center justify-between mb-4">
          <h4 className="text-sm font-medium text-foreground">
            Extracted Medicines ({medicines.length})
          </h4>
          <Button variant="outline" size="sm" className="gap-1" onClick={addMedicine}>
            <Plus className="h-4 w-4" />
            Add
          </Button>
        </div>

        {medicines.length === 0 ? (
          <div className="text-center py-8">
            <Pill className="h-10 w-10 text-muted-foreground/50 mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">No medicines detected</p>
            <Button variant="outline" size="sm" className="mt-3 gap-1" onClick={addMedicine}>
              <Plus className="h-4 w-4" />
              Add Medicine Manually
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {matchedMedicines.map((matched, index) => {
              const statusConfig = getStockStatusConfig(matched);
              const StatusIcon = statusConfig.icon;
              const hasSubstitutes = matched.substitutes.length > 0;
              const needsSubstitute = matched.stockStatus === "out-of-stock" || matched.stockStatus === "not-found";

              return (
                <div
                  key={index}
                  className={cn(
                    "p-4 rounded-lg border transition-colors",
                    selectedMedicines.has(index)
                      ? "border-primary bg-primary/5"
                      : "border-border bg-muted/30"
                  )}
                >
                  <div className="flex items-start gap-3">
                    <Checkbox
                      checked={selectedMedicines.has(index)}
                      onCheckedChange={() => toggleMedicine(index)}
                      className="mt-1"
                    />
                    <div className="flex-1 space-y-3">
                      {/* Medicine name and stock status */}
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <Input
                            value={matched.name}
                            onChange={(e) => updateMedicine(index, "name", e.target.value)}
                            placeholder="Medicine name"
                            className="font-medium max-w-xs"
                          />
                          {/* Stock status indicator */}
                          <div className={cn("flex items-center gap-2 mt-2 px-2 py-1.5 rounded-md w-fit", statusConfig.bg)}>
                            <StatusIcon className={cn("h-4 w-4", statusConfig.color)} />
                            <span className={cn("text-xs font-medium", statusConfig.color)}>
                              {statusConfig.label}
                            </span>
                          </div>
                          {/* Matched inventory item info */}
                          {matched.inventoryMatch && (
                            <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                              <Package className="h-3 w-3" />
                              <span>
                                Matched: {matched.inventoryMatch.name} | Batch: {matched.inventoryMatch.batchNo} | ৳{matched.inventoryMatch.mrp}
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "text-xs font-medium",
                              getConfidenceColor(matched.confidence)
                            )}
                          >
                            {getConfidenceLabel(matched.confidence)} confidence
                          </span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            onClick={() => removeMedicine(index)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>

                      {/* Substitute suggestions */}
                      {needsSubstitute && hasSubstitutes && (
                        <div className="p-3 rounded-lg bg-warning/5 border border-warning/20">
                          <div className="flex items-center gap-2 mb-2">
                            <RefreshCw className="h-4 w-4 text-warning" />
                            <span className="text-sm font-medium text-foreground">
                              Suggested Substitutes
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {matched.substitutes.map((sub) => (
                              <Button
                                key={sub.id}
                                variant="outline"
                                size="sm"
                                className={cn(
                                  "text-xs h-auto py-1.5 px-3",
                                  substituteSelections[index]?.id === sub.id && "border-primary bg-primary/10"
                                )}
                                onClick={() => selectSubstitute(index, sub)}
                              >
                                <div className="text-left">
                                  <div className="font-medium">{sub.name}</div>
                                  <div className="text-muted-foreground">
                                    Stock: {sub.stock} | ৳{sub.mrp}
                                  </div>
                                </div>
                              </Button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Low stock warning with substitutes */}
                      {matched.stockStatus === "low-stock" && hasSubstitutes && (
                        <div className="p-3 rounded-lg bg-muted/50 border border-border">
                          <div className="flex items-center gap-2 mb-2">
                            <RefreshCw className="h-4 w-4 text-muted-foreground" />
                            <span className="text-xs text-muted-foreground">
                              Alternative options available:
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {matched.substitutes.map((sub) => (
                              <Button
                                key={sub.id}
                                variant="ghost"
                                size="sm"
                                className="text-xs h-auto py-1 px-2"
                                onClick={() => selectSubstitute(index, sub)}
                              >
                                {sub.name} ({sub.stock})
                              </Button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Dosage/Frequency/Duration/Quantity fields */}
                      <div className="grid grid-cols-4 gap-3">
                        <div>
                          <label className="text-xs text-muted-foreground mb-1 block">Dosage</label>
                          <Input
                            value={matched.dosage}
                            onChange={(e) => updateMedicine(index, "dosage", e.target.value)}
                            placeholder="e.g., 500mg"
                            className="h-9"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-muted-foreground mb-1 block">Frequency</label>
                          <Input
                            value={matched.frequency}
                            onChange={(e) => updateMedicine(index, "frequency", e.target.value)}
                            placeholder="e.g., 1-0-1"
                            className="h-9"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-muted-foreground mb-1 block">Duration</label>
                          <Input
                            value={matched.duration}
                            onChange={(e) => updateMedicine(index, "duration", e.target.value)}
                            placeholder="e.g., 7 days"
                            className="h-9"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-muted-foreground mb-1 block">Quantity</label>
                          <Input
                            type="number"
                            value={matched.quantity}
                            onChange={(e) => updateMedicine(index, "quantity", parseInt(e.target.value) || 0)}
                            placeholder="Qty"
                            className="h-9"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="p-5 border-t border-border bg-muted/20 flex justify-between">
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          className="btn-gradient-primary gap-2"
          onClick={handleConfirm}
          disabled={selectedMedicines.size === 0}
        >
          <Check className="h-4 w-4" />
          Move to Cart ({selectedMedicines.size} items)
        </Button>
      </div>
    </div>
  );
}
