import { useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { Plus, Trash2, Loader2, Pencil } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { runFilterReset } from "@/lib/run-filter-reset";

interface Location {
  id: string;
  name: string;
}

interface Medicine {
  id: string;
  name: string;
  barcode?: string;
  category?: string;
  unit?: string;
}

interface Batch {
  id: string;
  batch_number: string;
  expiry_date: string;
  quantity: number;
  medicine_id: string;
  location_id: string;
}

interface BatchRow {
  id: string;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  currentStock: number;
  adjustType: "positive" | "negative";
  adjustedQty: string;
  adjustReason: string;
  remarks: string;
}

interface ItemDraft {
  medicineId: string;
  medicineName: string;
  barcode?: string;
  category?: string;
  dosageForm?: string; // Renamed from packType
  au?: string;
  batches: BatchRow[];
}

interface AdjustmentApiLine {
  id: string;
  medicine_id: string;
  batch_id: string;
  adjusted_qty: number;
  adjust_type: string;
  adjust_reason?: string | null;
  remarks?: string | null;
  medicine_name: string;
  barcode?: string | null;
  lot_number?: string | null;
  expiry_date?: string | null;
  batch_balance?: number | null;
}

interface AdjustmentEntryDetail {
  id: string;
  store_id: string;
  chalan_no: string | null;
  entry_date: string;
  status: string;
  notes: string | null;
  items: AdjustmentApiLine[];
}

function mapAdjustmentApiItemsToDrafts(rows: AdjustmentApiLine[] | undefined): ItemDraft[] {
  const list = rows || [];
  const byMed = new Map<string, AdjustmentApiLine[]>();
  for (const r of list) {
    const mid = r.medicine_id;
    if (!byMed.has(mid)) byMed.set(mid, []);
    byMed.get(mid)!.push(r);
  }
  const out: ItemDraft[] = [];
  for (const [, lines] of byMed) {
    const first = lines[0];
    const batches: BatchRow[] = lines.map((line) => {
      const exp = line.expiry_date
        ? String(line.expiry_date).split("T")[0].split(" ")[0]
        : "";
      const adj: "positive" | "negative" = line.adjust_type === "positive" ? "positive" : "negative";
      return {
        id: line.id,
        batchId: line.batch_id,
        batchNumber: (line.lot_number && String(line.lot_number)) || "",
        expiryDate: exp,
        currentStock: Number(line.batch_balance ?? 0),
        adjustType: adj,
        adjustedQty: String(line.adjusted_qty ?? ""),
        adjustReason: line.adjust_reason || "",
        remarks: line.remarks || "",
      };
    });
    out.push({
      medicineId: first.medicine_id,
      medicineName: first.medicine_name || "",
      barcode: first.barcode || undefined,
      category: "",
      dosageForm: "Tab",
      au: "",
      batches,
    });
  }
  return out;
}

export default function AdjustmentEntry() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get("edit")?.trim() || null;
  const isEditMode = Boolean(editId);
  const [editHydrated, setEditHydrated] = useState(false);
  const lastHydratedEditIdRef = useRef<string | null>(null);
  const [storeId, setStoreId] = useState("");
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [chalanNumber, setChalanNumber] = useState("");
  const [notes] = useState("");

  const [itemCode, setItemCode] = useState("");
  const [itemName, setItemName] = useState("");
  const [selectedMedicineId, setSelectedMedicineId] = useState<string | null>(null);
  const [currentBatchRow, setCurrentBatchRow] = useState<BatchRow | null>(null);
  const [tempBatches, setTempBatches] = useState<BatchRow[]>([]); // Temporary batches for current item
  const [items, setItems] = useState<ItemDraft[]>([]);
  /** When set, the add strip is editing this batch line (matches `BatchRow.id`). */
  const [editingBatchRowId, setEditingBatchRowId] = useState<string | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [dropdownTrigger, setDropdownTrigger] = useState<"code" | "name" | null>(null);
  const [search, setSearch] = useState("");
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0, width: 0 });
  const itemCodeInputRef = useRef<HTMLInputElement>(null);
  const itemNameInputRef = useRef<HTMLInputElement>(null);

  const { data: locations = [], isLoading: loadingLocations, error: locationsError } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.get<Location[]>("/inventory/locations"),
  });

  const { data: medicines = [], isLoading: loadingMeds, error: medicinesError } = useQuery<Medicine[]>({
    queryKey: ["medicines", "adjustment"],
    queryFn: async () => {
      try {
        // Get all medicines (active and inactive) for adjustment entry
        const data = await apiClient.get<any[]>('/inventory/medicines?active_only=false&approved_only=true');
        return data;
      } catch (error) {
        console.error('[AdjustmentEntry] Error loading medicines:', error);
        throw error;
      }
    },
  });

  // Fetch batches for selected medicine and store
  const { data: batches = [] } = useQuery<Batch[]>({
    queryKey: ["batches", selectedMedicineId, storeId],
    queryFn: async () => {
      if (!selectedMedicineId || !storeId) return [];
      const params = new URLSearchParams();
      params.append("medicine_id", selectedMedicineId);
      params.append("location_id", storeId);
      return apiClient.get<Batch[]>(`/inventory/batches?${params.toString()}`);
    },
    enabled: !!selectedMedicineId && !!storeId,
  });

  const {
    data: existingEntry,
    isError: loadEditError,
  } = useQuery({
    queryKey: ["adjustment-entry", editId],
    queryFn: () => apiClient.get<AdjustmentEntryDetail>(`/stock/adjustment/${editId!}`),
    enabled: Boolean(editId),
  });

  useEffect(() => {
    if (!loadEditError || !editId) return;
    toast.error("Could not load this chalan for editing.");
    navigate("/adjustment/list", { replace: true });
  }, [loadEditError, editId, navigate]);

  useLayoutEffect(() => {
    if (!editId) {
      lastHydratedEditIdRef.current = null;
      return;
    }
    if (!existingEntry) {
      setEditHydrated(false);
      return;
    }
    if (existingEntry.status === "approved") {
      toast.error("This chalan is already approved and cannot be edited.");
      navigate("/adjustment/list", { replace: true });
      return;
    }
    if (lastHydratedEditIdRef.current === editId) return;

    lastHydratedEditIdRef.current = editId;
    setStoreId(existingEntry.store_id);
    const ed = existingEntry.entry_date
      ? String(existingEntry.entry_date).split("T")[0].split(" ")[0]
      : new Date().toISOString().slice(0, 10);
    setEntryDate(ed);
    setChalanNumber(existingEntry.chalan_no || "");
    setItems(mapAdjustmentApiItemsToDrafts(existingEntry.items));
    setItemCode("");
    setItemName("");
    setSelectedMedicineId(null);
    setTempBatches([]);
    setEditingBatchRowId(null);
    setShowDropdown(false);
    setDropdownTrigger(null);
    setEditHydrated(true);
  }, [editId, existingEntry, navigate]);

  useEffect(() => {
    if (!storeId && !loadingLocations) {
      setStoreId((locations[0]?.id) || "");
    }
  }, [storeId, loadingLocations, locations]);

  useEffect(() => {
    if (locationsError) {
      toast.error("Failed to load stores. Please ensure you are signed in and the API is running.");
    }
    if (medicinesError) {
      console.error("Failed to load medicines:", medicinesError);
      toast.error("Failed to load medicines. Please ensure you are signed in and the API is running.");
    }
  }, [locationsError, medicinesError]);




  const selectedMedicine = useMemo(() => {
    return medicines.find((m) => m.id === selectedMedicineId) ||
      medicines.find((m) => (m.barcode || m.item_code) === itemCode) ||
      null;
  }, [selectedMedicineId, itemCode, medicines]);

  const filteredMedicines = useMemo(() => {
    const codeTerm = itemCode.trim().toLowerCase();
    const nameTerm = itemName.trim().toLowerCase();
    const term = dropdownTrigger === "code" ? codeTerm : nameTerm;
    
    if (term.length < 1) return [];
    if (medicines.length === 0) return [];
    
    return medicines
      .filter(
        (m) => {
          const barcode = m.barcode || m.item_code || '';
          const name = m.name || m.item_name || '';
          const matchesBarcode = barcode && barcode.toLowerCase().includes(term);
          const matchesName = name && name.toLowerCase().includes(term);
          return matchesBarcode || matchesName;
        }
      )
      .slice(0, 12);
  }, [itemCode, itemName, medicines, dropdownTrigger]);

  // Update dropdown position when shown
  useEffect(() => {
    if (!showDropdown) return;

    const inputRef = dropdownTrigger === "code" ? itemCodeInputRef.current : itemNameInputRef.current;
    if (!inputRef) return;

    const updatePosition = () => {
      const rect = inputRef.getBoundingClientRect();
      setDropdownPosition({
        top: rect.bottom + 4, // Fixed positioning is relative to viewport, no need for scrollY
        left: rect.left, // Fixed positioning is relative to viewport, no need for scrollX
        width: rect.width,
      });
    };

    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);

    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [showDropdown, dropdownTrigger]);

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!showDropdown) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const inputRef = dropdownTrigger === "code" ? itemCodeInputRef.current : itemNameInputRef.current;
      // Check if click is inside the dropdown
      const isDropdown = target.closest('[data-dropdown-menu]');
      if (inputRef && !inputRef.contains(target) && !isDropdown) {
        setShowDropdown(false);
        setDropdownTrigger(null);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showDropdown, dropdownTrigger]);

  // Initialize batch rows when medicine is selected
  useEffect(() => {
    if (selectedMedicine) {
      setTempBatches((prev) => {
        if (editingBatchRowId !== null && prev.length > 0) return prev;
        if (prev.length === 0) {
          return [{
            id: `batch-${Date.now()}`,
            batchId: "",
            batchNumber: "",
            expiryDate: "",
            currentStock: 0,
            adjustType: "negative",
            adjustedQty: "",
            adjustReason: "",
            remarks: "",
          }];
        }
        return prev;
      });
    } else {
      setTempBatches([]);
      setCurrentBatchRow(null);
    }
  }, [selectedMedicine, editingBatchRowId]);


  const addBatchRow = () => {
    if (!selectedMedicine) {
      toast.error("Select a product first");
      return;
    }
    
    // Add a new empty batch row
    const newBatch: BatchRow = {
      id: `batch-${Date.now()}`,
      batchId: "",
      batchNumber: "",
      expiryDate: "",
      currentStock: 0,
      adjustType: "negative",
      adjustedQty: "",
      adjustReason: "",
      remarks: "",
    };
    
    setTempBatches((prev) => [...prev, newBatch]);
  };

  const removeBatchRow = (batchId: string) => {
    setTempBatches((prev) => prev.filter((b) => b.id !== batchId));
  };

  const updateBatchRow = (batchId: string, field: keyof BatchRow, value: any) => {
    // Check for duplicate batch when batchId is being updated
    if (field === "batchId" && value) {
      const isDuplicate = tempBatches.some(
        (batch) => batch.batchId === value && batch.id !== batchId
      );
      if (isDuplicate) {
        toast.error("This batch has already been added. Same batch cannot be added twice.");
        return;
      }
    }

    setTempBatches((prev) =>
      prev.map((batch) => {
        if (batch.id === batchId) {
          const updated = { ...batch, [field]: value };
          // If batch is selected, update related fields
          if (field === "batchId" && value) {
            const selectedBatch = batches.find((b) => b.id === value);
            if (selectedBatch) {
              updated.batchNumber = selectedBatch.batch_number;
              // Format expiry date to YYYY-MM-DD for date input
              if (selectedBatch.expiry_date) {
                const expiryDate = new Date(selectedBatch.expiry_date);
                updated.expiryDate = expiryDate.toISOString().split('T')[0];
              } else {
                updated.expiryDate = "";
              }
              updated.currentStock = selectedBatch.quantity;
            }
          }
          return updated;
        }
        return batch;
      })
    );
  };

  const addItem = () => {
    if (!selectedMedicine) {
      toast.error("Select a product first");
      return;
    }

    // Validate all batches have required fields
    const validBatches = tempBatches.filter(
      (b) => b.batchId && b.adjustedQty && b.adjustType
    );

    if (validBatches.length === 0) {
      toast.error("Please add at least one batch with batch number, quantity, and adjust type");
      return;
    }

    if (editingBatchRowId !== null) {
      if (validBatches.length !== 1) {
        toast.error("When editing a line, use a single batch row, then Save line.");
        return;
      }
      const exItem = items.find((i) => i.medicineId === selectedMedicine.id);
      if (exItem) {
        const otherBatchIds = exItem.batches
          .filter((b) => b.id !== editingBatchRowId)
          .map((b) => b.batchId);
        if (otherBatchIds.includes(validBatches[0].batchId)) {
          toast.error("That batch is already used on another line for this item.");
          return;
        }
      }
      const updated = { ...validBatches[0], id: editingBatchRowId };
      setItems((prev) =>
        prev.map((it) =>
          it.medicineId === selectedMedicine.id
            ? {
                ...it,
                batches: it.batches.map((b) => (b.id === editingBatchRowId ? updated : b)),
              }
            : it
        )
      );
      setEditingBatchRowId(null);
      setItemCode("");
      setItemName("");
      setSelectedMedicineId(null);
      setCurrentBatchRow(null);
      setTempBatches([]);
      setShowDropdown(false);
      setDropdownTrigger(null);
      toast.success("Line updated");
      return;
    }

    // Check for duplicate batches within the current item
    const batchIds = validBatches.map((b) => b.batchId);
    const uniqueBatchIds = new Set(batchIds);
    if (batchIds.length !== uniqueBatchIds.size) {
      toast.error("Same batch cannot be added twice for the same item. Please remove duplicate batches.");
      return;
    }

    const existingItem = items.find((i) => i.medicineId === selectedMedicine.id);

    // Check for duplicate batches with existing items
    if (existingItem) {
      const existingBatchIds = existingItem.batches.map((b) => b.batchId);
      const duplicates = validBatches.filter((b) => existingBatchIds.includes(b.batchId));
      if (duplicates.length > 0) {
        const duplicateBatch = validBatches.find((b) => existingBatchIds.includes(b.batchId));
        toast.error(`Batch ${duplicateBatch?.batchNumber || duplicateBatch?.batchId} has already been added. Same batch cannot be added twice.`);
        return;
      }
      // Add batches to existing item
      // Add batches to existing item
      setItems((prev) =>
        prev.map((item) =>
          item.medicineId === selectedMedicine.id
            ? { ...item, batches: [...item.batches, ...validBatches] }
            : item
        )
      );
    } else {
      // Add new item with all batches
      setItems((prev) => [
        ...prev,
        {
          medicineId: selectedMedicine.id,
          medicineName: selectedMedicine.name || selectedMedicine.item_name || '',
          barcode: selectedMedicine.barcode || selectedMedicine.item_code || '',
          category: selectedMedicine.category || selectedMedicine.itemCategory || '',
          dosageForm: "Tab",
          au: selectedMedicine.unit || '',
          batches: validBatches,
        },
      ]);
    }

    // Reset selection
    setItemCode("");
    setItemName("");
    setSelectedMedicineId(null);
    setCurrentBatchRow(null);
    setTempBatches([]);
    setShowDropdown(false);
    setDropdownTrigger(null);
    toast.success(`Item added with ${validBatches.length} batch(es)`);
  };

  const removeBatchFromItem = (medicineId: string, batchRowId: string) => {
    setEditingBatchRowId((cur) => (cur === batchRowId ? null : cur));
    setItems((prev) =>
      prev
        .map((item) =>
          item.medicineId === medicineId
            ? { ...item, batches: item.batches.filter((b) => b.id !== batchRowId) }
            : item
        )
        .filter((item) => item.batches.length > 0)
    );
  };

  const removeItem = (medicineId: string) => {
    setEditingBatchRowId((cur) => {
      if (!cur) return cur;
      const victim = items.find((i) => i.medicineId === medicineId);
      return victim?.batches.some((b) => b.id === cur) ? null : cur;
    });
    setItems((prev) => prev.filter((i) => i.medicineId !== medicineId));
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const allItems = items.flatMap((item) =>
        item.batches.map((batchRow) => ({
          medicineId: item.medicineId,
          batchId: batchRow.batchId,
          adjustType: batchRow.adjustType,
          adjustedQty: Number(batchRow.adjustedQty),
          adjustReason: batchRow.adjustReason || null,
          remarks: batchRow.remarks || null,
        })),
      );
      const payload = {
        chalanNo: chalanNumber.trim() || undefined,
        entryDate,
        storeId,
        notes,
        items: allItems,
      };
      if (editId) {
        return apiClient.put<{ entryId: string }>(`/stock/adjustment/${editId}`, payload);
      }
      return apiClient.post<{ entryId: string }>("/stock/adjustment", payload);
    },
    onSuccess: () => {
      toast.success(isEditMode ? "Adjustment updated" : "Adjustment saved");
      queryClient.invalidateQueries({ queryKey: ["adjustment"] });
      if (editId) {
        queryClient.invalidateQueries({ queryKey: ["adjustment-entry", editId] });
      }
      navigate("/adjustment/list");
    },
    onError: (err: any) => {
      toast.error(
        err?.message || (isEditMode ? "Failed to update adjustment" : "Failed to save adjustment"),
      );
    },
  });

  const isSaving = saveMutation.isPending;
  const formLocked = isEditMode && !editHydrated;
  const disableForm = isSaving || formLocked;

  const beginEditBatchLine = (item: ItemDraft, batchRow: BatchRow) => {
    if (disableForm) return;
    setEditingBatchRowId(batchRow.id);
    setTempBatches([{ ...batchRow, id: batchRow.id }]);
    setSelectedMedicineId(item.medicineId);
    setItemCode(item.barcode || "");
    setItemName(item.medicineName);
    setShowDropdown(false);
    setDropdownTrigger(null);
  };

  const resetAdjustmentForm = () => {
    if (disableForm) return;
    setItemCode("");
    setItemName("");
    setSelectedMedicineId(null);
    setCurrentBatchRow(null);
    setTempBatches([]);
    setEditingBatchRowId(null);
    setShowDropdown(false);
    setDropdownTrigger(null);
    setSearch("");

    if (isEditMode && existingEntry && editHydrated) {
      setStoreId(existingEntry.store_id);
      const ed = existingEntry.entry_date
        ? String(existingEntry.entry_date).split("T")[0].split(" ")[0]
        : new Date().toISOString().slice(0, 10);
      setEntryDate(ed);
      setChalanNumber(existingEntry.chalan_no || "");
      setItems(mapAdjustmentApiItemsToDrafts(existingEntry.items));
      toast.success("Restored saved chalan");
      return;
    }

    setEntryDate(new Date().toISOString().slice(0, 10));
    setChalanNumber("");
    setStoreId(locations[0]?.id || "");
    setItems([]);
    toast.success("Form cleared");
  };

  const visibleItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return items;
    return items.filter((item) => {
      const haystack = [
        item.barcode,
        item.medicineName,
        item.category,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [items, search]);

  return (
    <MainLayout
      title={isEditMode ? "Edit adjust stock" : "Adjust Stock Entry"}
      subtitle={
        isEditMode
          ? "Update lines and save. Pending chalans can be submitted again from the list."
          : "Adjust stock quantities"
      }
    >
      <div className="grid gap-6 relative">
        {formLocked && (
          <div className="absolute inset-0 z-40 flex items-center justify-center rounded-lg bg-background/70">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Loading" />
          </div>
        )}
        {/* Header */}
        <div className="os-panel p-4">
          <div className="grid gap-4 md:grid-cols-5 items-end">
            <div className="space-y-1">
              <Label className="os-label">Chalan Date *</Label>
              <Input
                className="os-input"
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                disabled={disableForm}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Chalan number</Label>
              <Input
                className="os-input"
                placeholder="Optional — auto if empty"
                value={chalanNumber}
                onChange={(e) => setChalanNumber(e.target.value)}
                disabled={disableForm}
              />
            </div>
            <div className="space-y-1 md:col-span-2">
              <Label className="os-label">Store *</Label>
              <Select
                value={storeId}
                onValueChange={setStoreId}
                disabled={loadingLocations || disableForm}
              >
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="Select store" />
                </SelectTrigger>
                <SelectContent>
                  {locations.map((loc) => (
                    <SelectItem key={loc.id} value={loc.id}>
                      {loc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-start md:justify-end">
              <Button
                variant="outline"
                className="os-btn-secondary"
                type="button"
                onClick={() => runFilterReset(resetAdjustmentForm)}
                disabled={disableForm}
              >
                Reset
              </Button>
            </div>
          </div>
        </div>

        {/* Item Entry Section */}
        <div className="os-panel p-0">
          <Table>
            <TableHeader>
              <TableRow className="os-table-head">
                <TableHead>SL No.</TableHead>
                <TableHead>Item Code</TableHead>
                <TableHead>A/U</TableHead>
                <TableHead>Item Name</TableHead>
                <TableHead>Category</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow className="os-table-row">
                <TableCell>1</TableCell>
                <TableCell className="relative">
                  <div className="relative">
                    <Input
                      ref={itemCodeInputRef}
                      className="os-input h-8 w-full"
                      placeholder="Item code"
                      value={itemCode}
                      onChange={(e) => {
                        const value = e.target.value;
                        setItemCode(value);
                        setSelectedMedicineId(null);
                        setItemName("");
                        setDropdownTrigger("code");
                        if (value.length >= 1) {
                          setShowDropdown(true);
                        } else {
                          setShowDropdown(false);
                        }
                      }}
                      onFocus={() => {
                        if (itemCode.length >= 1 && filteredMedicines.length > 0) {
                          setShowDropdown(true);
                          setDropdownTrigger("code");
                        }
                      }}
                      disabled={disableForm || (loadingMeds && medicines.length === 0)}
                    />
                    {showDropdown && filteredMedicines.length > 0 && dropdownTrigger === "code" && createPortal(
                      <div 
                        data-dropdown-menu
                        className="fixed z-[9999] max-h-64 overflow-auto border border-slate-200 rounded-md bg-white shadow-lg"
                        style={{ 
                          top: `${dropdownPosition.top}px`,
                          left: `${dropdownPosition.left}px`,
                          width: `${dropdownPosition.width}px`
                        }}
                      >
                        {filteredMedicines.map((m) => {
                          const barcode = m.barcode || m.item_code || '';
                          const name = m.name || m.item_name || '';
                          const category = m.category || m.itemCategory || 'MEDICINE';
                          return (
                            <button
                              key={m.id}
                              type="button"
                              className="w-full text-left px-3 py-2 hover:bg-slate-100 text-sm border-b border-slate-100 last:border-b-0"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setSelectedMedicineId(m.id);
                                setItemCode(barcode);
                                setItemName(name);
                                setShowDropdown(false);
                                setDropdownTrigger(null);
                              }}
                            >
                              <div className="font-medium">{name}</div>
                              <div className="text-xs text-slate-500">
                                {barcode || "—"} • {category}
                              </div>
                            </button>
                          );
                        })}
                      </div>,
                      document.body
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  <Input className="os-input h-8" value={selectedMedicine?.unit ? selectedMedicine.unit.charAt(0).toUpperCase() + selectedMedicine.unit.slice(1).toLowerCase() : ""} disabled />
                </TableCell>
                <TableCell className="relative">
                  <div className="relative">
                    <Input
                      ref={itemNameInputRef}
                      className="os-input h-8 w-full"
                      placeholder="Item name"
                      value={itemName}
                      onChange={(e) => {
                        const value = e.target.value;
                        setItemName(value);
                        setSelectedMedicineId(null);
                        setItemCode("");
                        setDropdownTrigger("name");
                        if (value.length >= 1) {
                          setShowDropdown(true);
                        } else {
                          setShowDropdown(false);
                        }
                      }}
                      onFocus={() => {
                        if (itemName.length >= 1 && filteredMedicines.length > 0) {
                          setShowDropdown(true);
                          setDropdownTrigger("name");
                        }
                      }}
                      disabled={disableForm || (loadingMeds && medicines.length === 0)}
                    />
                    {showDropdown && filteredMedicines.length > 0 && dropdownTrigger === "name" && createPortal(
                      <div 
                        data-dropdown-menu
                        className="fixed z-[9999] max-h-64 overflow-auto border border-slate-200 rounded-md bg-white shadow-lg"
                        style={{ 
                          top: `${dropdownPosition.top}px`,
                          left: `${dropdownPosition.left}px`,
                          width: `${dropdownPosition.width}px`
                        }}
                      >
                        {filteredMedicines.map((m) => {
                          const barcode = m.barcode || m.item_code || '';
                          const name = m.name || m.item_name || '';
                          const category = m.category || m.itemCategory || 'MEDICINE';
                          return (
                            <button
                              key={m.id}
                              type="button"
                              className="w-full text-left px-3 py-2 hover:bg-slate-100 text-sm border-b border-slate-100 last:border-b-0"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setSelectedMedicineId(m.id);
                                setItemCode(barcode);
                                setItemName(name);
                                setShowDropdown(false);
                                setDropdownTrigger(null);
                              }}
                            >
                              <div className="font-medium">{name}</div>
                              <div className="text-xs text-slate-500">
                                {barcode || "—"} • {category}
                              </div>
                            </button>
                          );
                        })}
                      </div>,
                      document.body
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  <Input className="os-input h-8" value={(selectedMedicine?.category || selectedMedicine?.itemCategory) || ""} disabled />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
          {/* Batch table - shown when item is selected */}
          {selectedMedicine && (
            <div className="border-t">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="os-table-head">
                      <TableHead className="w-12">SL</TableHead>
                      <TableHead>Batch No.</TableHead>
                      <TableHead>Expire Date</TableHead>
                      <TableHead>Current Stock</TableHead>
                      <TableHead>Adjust Type</TableHead>
                      <TableHead>Adjusted Qty</TableHead>
                      <TableHead>Adjust Reason</TableHead>
                      <TableHead>Remarks</TableHead>
                      <TableHead className="w-12">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="bg-yellow-500 hover:bg-yellow-600 text-white border-yellow-500 h-8 w-8"
                          onClick={addBatchRow}
                          disabled={disableForm}
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {tempBatches.map((batch, idx) => (
                      <TableRow key={batch.id} className="os-table-row">
                        <TableCell>{idx + 1}</TableCell>
                        <TableCell>
                          <Select
                            value={batch.batchId || ""}
                            onValueChange={(value) => updateBatchRow(batch.id, "batchId", value)}
                            disabled={disableForm}
                          >
                            <SelectTrigger className="os-input h-8">
                              <SelectValue placeholder="Select batch" />
                            </SelectTrigger>
                            <SelectContent>
                              {batches.map((b) => (
                                <SelectItem key={b.id} value={b.id}>
                                  {b.batch_number}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input
                            className="os-input h-8"
                            type="date"
                            value={batch.expiryDate || ""}
                            disabled
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            className="os-input h-8"
                            type="number"
                            value={batch.currentStock || ""}
                            disabled
                          />
                        </TableCell>
                        <TableCell>
                          <Select
                            value={batch.adjustType || "negative"}
                            onValueChange={(value: "positive" | "negative") => updateBatchRow(batch.id, "adjustType", value)}
                            disabled={disableForm}
                          >
                            <SelectTrigger className="os-input h-8">
                              <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="positive">Write on</SelectItem>
                              <SelectItem value="negative">Write off</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input
                            className="os-input h-8"
                            type="number"
                            min="0"
                            value={batch.adjustedQty || ""}
                            onChange={(e) => updateBatchRow(batch.id, "adjustedQty", e.target.value)}
                            disabled={disableForm}
                            placeholder="0"
                          />
                        </TableCell>
                        <TableCell>
                          <Select
                            value={batch.adjustReason || ""}
                            onValueChange={(value) => updateBatchRow(batch.id, "adjustReason", value)}
                            disabled={disableForm}
                          >
                            <SelectTrigger className="os-input h-8">
                              <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="damage">Damage</SelectItem>
                              <SelectItem value="expired">Expired</SelectItem>
                              <SelectItem value="theft">Theft</SelectItem>
                              <SelectItem value="other">Other</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input
                            className="os-input h-8"
                            value={batch.remarks || ""}
                            onChange={(e) => updateBatchRow(batch.id, "remarks", e.target.value)}
                            disabled={disableForm}
                            placeholder="Remarks"
                          />
                        </TableCell>
                        <TableCell>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 bg-red-500 hover:bg-red-600 text-white border-red-500"
                            onClick={() => removeBatchRow(batch.id)}
                            disabled={disableForm}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="p-4 border-t flex justify-end gap-2">
                <Button
                  type="button"
                  className="os-btn-secondary"
                  variant="outline"
                  onClick={() => {
                    setItemCode("");
                    setItemName("");
                    setSelectedMedicineId(null);
                    setCurrentBatchRow(null);
                    setTempBatches([]);
                    setEditingBatchRowId(null);
                    setShowDropdown(false);
                    setDropdownTrigger(null);
                  }}
                  disabled={disableForm}
                >
                  Cancel
                </Button>
                <Button type="button" className="os-btn-primary" onClick={addItem} disabled={disableForm}>
                  {editingBatchRowId !== null ? "Save line" : "Save"}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Added Items List */}
        <div className="os-panel p-0 overflow-hidden">
          <div className="p-4 flex justify-between items-center border-b">
            <h3 className="font-semibold">Adjusted Items</h3>
            <div className="flex items-center gap-2">
              <Input
                className="os-input w-64"
                placeholder="Search records..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow className="os-table-head">
                <TableHead>SL</TableHead>
                <TableHead>Batch No</TableHead>
                <TableHead>Item Code</TableHead>
                <TableHead>A/U</TableHead>
                <TableHead>Item Name</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Adjusted Qty</TableHead>
                <TableHead>Adjust Type</TableHead>
                <TableHead>Expire Date</TableHead>
                <TableHead className="text-center">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleItems.flatMap((item, itemIdx) =>
                item.batches.map((batchRow, batchIdx) => (
                  <TableRow key={`${item.medicineId}-${batchRow.id}`} className="os-table-row">
                    <TableCell>{itemIdx + 1}</TableCell>
                    <TableCell>{batchRow.batchNumber || "-"}</TableCell>
                    <TableCell>{item.barcode || "-"}</TableCell>
                    <TableCell>{item.au || "-"}</TableCell>
                    <TableCell>{item.medicineName}</TableCell>
                    <TableCell>{item.category || "-"}</TableCell>
                    <TableCell>{batchRow.adjustedQty}</TableCell>
                    <TableCell>{batchRow.adjustType === "positive" ? "Write on" : "Write off"}</TableCell>
                    <TableCell>{batchRow.expiryDate ? new Date(batchRow.expiryDate).toLocaleDateString("en-GB") : "-"}</TableCell>
                    <TableCell className="text-center">
                      <div className="flex justify-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          type="button"
                          className="os-icon-button"
                          title="Edit line"
                          onClick={() => beginEditBatchLine(item, batchRow)}
                          disabled={disableForm}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="os-icon-button"
                          onClick={() => removeBatchFromItem(item.medicineId, batchRow.id)}
                          disabled={disableForm}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
              {visibleItems.length === 0 && (
                <TableRow>
                  <TableCell colSpan={11} className="text-center text-sm text-muted-foreground py-4">
                    No items added. Select a product and click "Add" to add items.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {items.length > 0 && (
            <div className="flex justify-end px-4 py-3 border-t">
              <Button
                className="os-btn-primary"
                onClick={() => saveMutation.mutate()}
                disabled={disableForm || !storeId || items.length === 0}
              >
                {isSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {isEditMode ? "Update" : "Final Save"}
              </Button>
            </div>
          )}
        </div>
      </div>
    </MainLayout>
  );
}
