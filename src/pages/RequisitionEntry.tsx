import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, useNavigate } from "react-router-dom";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plus, Trash2, Loader2, RotateCcw, FileText } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { runFilterReset } from "@/lib/run-filter-reset";
import {
  REQUISITION_SAME_STORE_ERROR,
  requisitionSameStoreSelected,
  requisitionStoresAreValid,
} from "@/utils/requisition-validation";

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

interface RequisitionItem {
  medicineId?: string;
  itemCode?: string;
  itemName: string;
  dosageForm?: string; // Renamed from packType
  au?: string;
  category?: string;
  currentStock: number;
  requisitionQty: number;
  issueQty: number;
}

/** Calendar YYYY-MM-DD in the user's local timezone (avoid UTC day from `toISOString().slice(0,10)`). */
function todayLocalYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${mo}-${day}`;
}

/** Normalize GET /requisitions/:id line (snake_case DB or camelCase transform). */
function mapApiLineToRequisitionItem(item: Record<string, unknown>): RequisitionItem {
  const med = item.medicine as { id?: string; barcode?: string | null } | undefined;
  const qty = Number(
    item.requisition_qty ?? item.requisitionQty ?? item.quantity ?? 0
  );
  const issue = Number(item.issue_qty ?? item.issueQty ?? qty);
  return {
    medicineId: (item.medicine_id ?? item.medicineId ?? med?.id) as string | undefined,
    itemCode: (item.item_code ?? item.itemCode ?? med?.barcode ?? "") as string,
    itemName: String(item.item_name ?? item.itemName ?? "").trim() || "—",
    dosageForm: (item.dosage_form ?? item.dosageForm) as string | undefined,
    au: (item.au as string | undefined) ?? undefined,
    category: (item.category as string | undefined) ?? undefined,
    currentStock: Number(item.current_stock ?? item.currentStock ?? 0),
    requisitionQty: qty,
    issueQty: issue,
  };
}

/** Use calendar YYYY-MM-DD from API without UTC shifting the day. */
function toDateInputValue(raw: string | Date | null | undefined): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const mo = String(raw.getMonth() + 1).padStart(2, "0");
    const day = String(raw.getDate()).padStart(2, "0");
    return `${y}-${mo}-${day}`;
  }
  if (typeof raw === "string" && raw.trim()) {
    const s = raw.trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      const mo = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${mo}-${day}`;
    }
  }
  return todayLocalYmd();
}

export default function RequisitionEntry() {
  const queryClient = useQueryClient();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isEditMode = !!id;
  /** Avoid overwriting the form when TanStack refetches the same requisition while editing. */
  const didHydrateEdit = useRef(false);
  const [date, setDate] = useState(() => todayLocalYmd());
  const [reqFrom, setReqFrom] = useState("");
  const [reqTo, setReqTo] = useState("");
  const [notes, setNotes] = useState("");
  const [templateName, setTemplateName] = useState("");

  const [itemCode, setItemCode] = useState("");
  const [itemName, setItemName] = useState("");
  const [selectedMedicineId, setSelectedMedicineId] = useState<string | null>(null);
  const [requisitionQty, setRequisitionQty] = useState("");
  const [items, setItems] = useState<RequisitionItem[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [dropdownTrigger, setDropdownTrigger] = useState<"code" | "name" | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [currentStock, setCurrentStock] = useState<number | null>(null);
  const [loadingCurrentStock, setLoadingCurrentStock] = useState(false);
  const [isTemplateDialogOpen, setIsTemplateDialogOpen] = useState(false);
  const [isSaveTemplateDialogOpen, setIsSaveTemplateDialogOpen] = useState(false);

  const { data: locations = [], isLoading: loadingLocations } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.get<Location[]>("/inventory/locations?active_only=true"),
  });

  const { data: medicines = [], isLoading: loadingMeds } = useQuery<Medicine[]>({
    queryKey: ["medicines"],
    queryFn: () => apiClient.get<Medicine[]>("/inventory/medicines?approved_only=true"),
  });

  // Fetch templates list
  const { data: templates = [], isLoading: loadingTemplates, refetch: refetchTemplates } = useQuery<any[]>({
    queryKey: ["requisition-templates"],
    queryFn: () => apiClient.get<any[]>("/requisitions/templates/list"),
    enabled: isTemplateDialogOpen, // Only fetch when dialog is open
  });

  // Fetch requisition data if in edit mode
  const { data: requisitionData, isLoading: loadingRequisition } = useQuery<any>({
    queryKey: ["requisition", id],
    queryFn: () => apiClient.get<any>(`/requisitions/${id}`),
    enabled: isEditMode && !!id,
  });

  useEffect(() => {
    didHydrateEdit.current = false;
  }, [id]);

  // Load requisition data into form once per edit session (GET uses camelCase items).
  useEffect(() => {
    if (!isEditMode || !requisitionData || loadingRequisition || didHydrateEdit.current) return;
    didHydrateEdit.current = true;

    setDate(toDateInputValue(requisitionData.requisition_date));
    setReqFrom(requisitionData.requisition_from || "");
    setReqTo(requisitionData.requisition_to || "");
    setNotes(requisitionData.notes || "");

    if (requisitionData.items && Array.isArray(requisitionData.items)) {
      setItems(
        (requisitionData.items as Record<string, unknown>[]).map(mapApiLineToRequisitionItem)
      );
    } else {
      setItems([]);
    }
  }, [isEditMode, requisitionData, loadingRequisition]);

  // Edit mode: replace snapshot current_stock (often 0 after save) with live qty at requesting store.
  useEffect(() => {
    if (!isEditMode || !id || !reqFrom?.trim() || items.length === 0) return;
    let cancelled = false;
    const locationId = reqFrom.trim();
    (async () => {
      try {
        const report = await apiClient.get<Array<Record<string, unknown>>>(
          `/inventory/stock-report?location_id=${encodeURIComponent(locationId)}`
        );
        if (cancelled) return;
        const qtyByCode = new Map<string, number>();
        for (const row of report) {
          const code = String(row.itemCode ?? "").trim();
          if (code) qtyByCode.set(code, Number(row.stockQty) || 0);
        }
        setItems((prev) =>
          prev.map((it) => {
            const code = String(it.itemCode ?? "").trim();
            if (!code || !qtyByCode.has(code)) return it;
            return { ...it, currentStock: qtyByCode.get(code) ?? it.currentStock };
          })
        );
      } catch {
        /* keep hydrated values */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isEditMode, id, reqFrom, items.length]);

  // Fetch current stock for a location
  const getCurrentStock = async (medicineId: string, locationId: string): Promise<number> => {
    try {
      const result = await apiClient.get<any[]>(`/inventory/stock-report?location_id=${locationId}`);
      const medicine = medicines.find(m => m.id === medicineId);
      if (!medicine || !medicine.barcode) return 0;
      const item = result.find((r: any) => r.itemCode === medicine.barcode);
      return item?.stockQty || 0;
    } catch {
      return 0;
    }
  };

  useEffect(() => {
    if (!reqFrom && !loadingLocations && locations.length > 0) {
      setReqFrom(locations[0]?.id || "");
    }
  }, [reqFrom, loadingLocations, locations]);

  // Fetch current stock when medicine is selected
  useEffect(() => {
    const fetchCurrentStock = async () => {
      if (!selectedMedicineId || !reqFrom) {
        setCurrentStock(null);
        return;
      }

      setLoadingCurrentStock(true);
      try {
        const stock = await getCurrentStock(selectedMedicineId, reqFrom);
        setCurrentStock(stock);
      } catch (error) {
        setCurrentStock(0);
      } finally {
        setLoadingCurrentStock(false);
      }
    };

    fetchCurrentStock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMedicineId, reqFrom]);

  const selectedMedicine = useMemo(() => {
    if (!selectedMedicineId) return null;
    return medicines.find((m) => m.id === selectedMedicineId) || null;
  }, [selectedMedicineId, medicines]);

  const filteredMedicines = useMemo(() => {
    if (!dropdownTrigger) return [];
    const search = dropdownTrigger === "code" ? itemCode : itemName;
    if (search.length < 1) return [];
    
    return medicines.filter((m) => {
      const codeMatch = m.barcode?.toLowerCase().includes(search.toLowerCase());
      const nameMatch = m.name.toLowerCase().includes(search.toLowerCase());
      return codeMatch || nameMatch;
    }).slice(0, 10);
  }, [itemCode, itemName, medicines, dropdownTrigger]);

  const addItem = async () => {
    const med = selectedMedicine || medicines.find((m) => m.barcode === itemCode);

    if (!med) {
      toast.error("Please select a medicine");
      return;
    }
    if (!requisitionQty || parseFloat(requisitionQty) <= 0) {
      toast.error("Please enter requisition quantity");
      return;
    }
    if (!reqFrom) {
      toast.error("Please select Req From location");
      return;
    }

    // Check if item already exists
    const existingIndex = items.findIndex((item) => item.medicineId === med.id);
    if (existingIndex >= 0) {
      toast.error("This item is already in the list");
      return;
    }

    const currentStock = await getCurrentStock(med.id, reqFrom);
    const qty = parseFloat(requisitionQty);

    const newItem: RequisitionItem = {
      medicineId: med.id,
      itemCode: med.barcode || "",
      itemName: med.name,
      dosageForm: med.unit || "Tab",
      au: med.unit || "Nos",
      category: med.category || "MEDICINE",
      currentStock,
      requisitionQty: qty,
      issueQty: qty,
    };

    setItems([...items, newItem]);
    setItemCode("");
    setItemName("");
    setSelectedMedicineId(null);
    setRequisitionQty("");
    setCurrentStock(null);
    setShowDropdown(false);
  };

  const removeItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index));
  };

  const clearAll = () => {
    setItems([]);
    setSearchTerm("");
  };

  const updateLineQty = (index: number, value: string) => {
    const q = parseFloat(value);
    const qty = Number.isFinite(q) && q >= 0 ? q : 0;
    const newItems = [...items];
    newItems[index].issueQty = qty;
    newItems[index].requisitionQty = qty;
    setItems(newItems);
  };

  const sameStoreSelected = requisitionSameStoreSelected(reqFrom, reqTo);

  const filteredItems = useMemo(() => {
    if (!searchTerm) return items;
    const term = searchTerm.toLowerCase();
    return items.filter((item) =>
      item.itemName.toLowerCase().includes(term) ||
      item.itemCode?.toLowerCase().includes(term)
    );
  }, [items, searchTerm]);

  const saveMutation = useMutation({
    mutationFn: async (saveAsTemplate: boolean) => {
      // Validate required fields with specific messages
      if (!date) {
        throw new Error("Please select a date");
      }
      if (!reqFrom) {
        throw new Error("Please select 'Req From' location");
      }
      if (!reqTo) {
        throw new Error("Please select 'Req To' location");
      }
      if (!requisitionStoresAreValid(reqFrom, reqTo)) {
        throw new Error(REQUISITION_SAME_STORE_ERROR);
      }
      if (items.length === 0) {
        throw new Error("Please add at least one item");
      }
      if (saveAsTemplate && !templateName?.trim()) {
        throw new Error("Please enter a template name");
      }

      if (isEditMode && id && requisitionData?.status && requisitionData.status !== "draft") {
        throw new Error(
          "This requisition is no longer a draft and cannot be updated. Open it from the list for view-only, or use Print / Receive as applicable."
        );
      }

      if (isEditMode && id) {
        const payloadItems = items.map((row) => ({
          ...row,
          requisitionQty: row.requisitionQty ?? row.issueQty ?? 0,
          issueQty: row.issueQty ?? row.requisitionQty ?? 0,
        }));
        const result = await apiClient.put(`/requisitions/${id}`, {
          date,
          reqFrom,
          reqTo,
          items: payloadItems,
          notes,
        });
        return result;
      } else {
        // Create new requisition
        const result = await apiClient.post("/requisitions", {
        date,
        reqFrom,
        reqTo,
        items,
        notes,
        templateName: saveAsTemplate ? templateName || undefined : undefined,
      });
        return result;
      }
    },
    onSuccess: (data, saveAsTemplate) => {
      if (isEditMode) {
        toast.success("Requisition updated successfully");
        queryClient.invalidateQueries({ queryKey: ["requisitions"] });
        queryClient.invalidateQueries({ queryKey: ["requisition", id] });
        navigate("/requisition-list");
      } else {
      toast.success(saveAsTemplate ? "Saved as template successfully" : "Requisition saved successfully");
      if (!saveAsTemplate) {
        // Reset form
        setItems([]);
        setNotes("");
        setTemplateName("");
        queryClient.invalidateQueries({ queryKey: ["requisitions"] });
        } else {
          // Refresh templates list after saving as template
          queryClient.invalidateQueries({ queryKey: ["requisition-templates"] });
          setIsSaveTemplateDialogOpen(false);
          setTemplateName(""); // Clear template name field
        }
      }
    },
    onError: (error: any) => {
      console.error("Save mutation error:", error);
      // Extract error message from various possible error formats
      let errorMessage = "Failed to save requisition";
      if (error?.message) {
        errorMessage = error.message;
      } else if (error?.error) {
        errorMessage = error.error;
      } else if (typeof error === 'string') {
        errorMessage = error;
      }
      toast.error(errorMessage);
    },
  });

  const handleReset = () => {
    setItems([]);
    setItemCode("");
    setItemName("");
    setSelectedMedicineId(null);
    setRequisitionQty("");
    setCurrentStock(null);
    setNotes("");
    setTemplateName("");
    setSearchTerm("");
  };

  // Fetch and load template by ID or name
  const fetchAndLoadTemplate = async (templateId: string, templateName: string) => {
    try {
      // Try fetching by ID first, fallback to name
      let templateData;
      try {
        templateData = await apiClient.get<any>(`/requisitions/templates/id/${templateId}`);
      } catch {
        // Fallback to name if ID fails
        templateData = await apiClient.get<any>(`/requisitions/templates/${encodeURIComponent(templateName)}`);
      }
      
      // Populate form with template data
      if (templateData.requisition_from) {
        setReqFrom(templateData.requisition_from);
      }
      if (templateData.requisition_to) {
        setReqTo(templateData.requisition_to);
      }
      
      // Parse and set items
      const templateItems = Array.isArray(templateData.items) 
        ? templateData.items 
        : (typeof templateData.items === 'string' ? JSON.parse(templateData.items) : []);
      
      // Fetch current stock for each item if we have reqFrom
      if (templateData.requisition_from && templateItems.length > 0) {
        const itemsWithStock = await Promise.all(
          templateItems.map(async (item: RequisitionItem) => {
            if (item.medicineId) {
              try {
                const stock = await getCurrentStock(item.medicineId, templateData.requisition_from);
                return { ...item, currentStock: stock };
              } catch {
                return { ...item, currentStock: 0 };
              }
            }
            return item;
          })
        );
        setItems(itemsWithStock);
      } else {
        setItems(templateItems);
      }
      
      setIsTemplateDialogOpen(false);
      toast.success(`Template "${templateData.name}" loaded successfully`);
    } catch (error: any) {
      console.error("Error loading template:", error);
      toast.error(error?.message || "Failed to load template");
    }
  };

  const isSaving = saveMutation.isPending;

  const isReadOnlyEdit = useMemo(
    () => Boolean(isEditMode && requisitionData?.status && requisitionData.status !== "draft"),
    [isEditMode, requisitionData?.status]
  );
  const formLocked = isSaving || isReadOnlyEdit;

  if (isEditMode && loadingRequisition) {
    return (
      <MainLayout title="Edit Requisition">
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout
      title={isEditMode ? (isReadOnlyEdit ? "View requisition" : "Edit Requisition") : "Departmental Requisition Entry"}
      subtitle={
        isReadOnlyEdit && requisitionData?.requisition_number
          ? `${requisitionData.requisition_number} · ${String(requisitionData.status)}`
          : undefined
      }
    >
      <div className="space-y-4">
        {isReadOnlyEdit && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-950">
            <p className="font-medium">View only</p>
            <p className="mt-1 text-amber-900/90">
              Only draft requisitions can be edited. This one is already {String(requisitionData?.status)}. Use{" "}
              <span className="font-medium">Print</span> from the worklist, or{" "}
              <span className="font-medium">Receive</span> when it is issued and you are the requesting store.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => navigate("/requisition-list")}>
                Back to worklist
              </Button>
              {requisitionData?.status === "issued" && id && (
                <Button type="button" size="sm" className="os-btn-primary" onClick={() => navigate(`/requisitions/${id}/receive`)}>
                  Open receive
                </Button>
              )}
            </div>
          </div>
        )}
        {/* Header section */}
        <Card>
          <CardHeader>
            <CardTitle>Requisition Details</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-4 items-end">
              <div className="space-y-2">
                <Label>Date *</Label>
                <Input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  disabled={formLocked}
                />
              </div>
              <div className="space-y-2">
                <Label>Req from * (requesting store - needs stock)</Label>
                <Select value={reqFrom} onValueChange={setReqFrom} disabled={formLocked || loadingLocations}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select location" />
                  </SelectTrigger>
                  <SelectContent>
                    {locations
                      .filter((loc) => loc.id !== reqTo)
                      .map((loc) => (
                        <SelectItem key={loc.id} value={loc.id}>
                          {loc.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Req to * (fulfilling store - will issue)</Label>
                <Select value={reqTo} onValueChange={setReqTo} disabled={formLocked || loadingLocations}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select location" />
                  </SelectTrigger>
                  <SelectContent>
                    {locations
                      .filter((loc) => loc.id !== reqFrom)
                      .map((loc) => (
                        <SelectItem key={loc.id} value={loc.id}>
                          {loc.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => runFilterReset(handleReset)}
                  disabled={formLocked}
                >
                  <RotateCcw className="h-4 w-4 mr-2" />
                  Reset
                </Button>
              </div>
            </div>
            {sameStoreSelected ? (
              <p className="mt-3 text-sm text-destructive" role="alert">
                {REQUISITION_SAME_STORE_ERROR}
              </p>
            ) : null}
          </CardContent>
        </Card>

        {/* Item entry section */}
        <Card>
          <CardHeader>
            <div className="flex justify-between items-center">
              <CardTitle>Add Items</CardTitle>
              <Button 
                variant="outline" 
                size="sm" 
                disabled={formLocked}
                onClick={() => {
                  setIsTemplateDialogOpen(true);
                  refetchTemplates();
                }}
              >
                <FileText className="h-4 w-4 mr-2" />
                Template
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-6 items-end">
              <div className="space-y-2 relative">
                <Label>Item Code</Label>
                <Input
                  placeholder="Enter item code"
                  value={itemCode}
                  onChange={(e) => {
                    setItemCode(e.target.value);
                    setSelectedMedicineId(null);
                    setItemName("");
                    setCurrentStock(null);
                    setDropdownTrigger("code");
                    setShowDropdown(e.target.value.length >= 1);
                  }}
                  onFocus={() => {
                    if (itemCode.length >= 1) setShowDropdown(true);
                  }}
                  disabled={formLocked || loadingMeds}
                />
                {showDropdown && dropdownTrigger === "code" && filteredMedicines.length > 0 && (
                  <div className="absolute z-50 mt-1 w-full max-h-48 overflow-auto border rounded-md bg-white shadow-lg">
                    {filteredMedicines.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className="w-full text-left px-3 py-2 hover:bg-slate-100 text-sm"
                        onClick={() => {
                          setSelectedMedicineId(m.id);
                          setItemCode(m.barcode || "");
                          setItemName(m.name);
                          setShowDropdown(false);
                          setCurrentStock(null); // Reset to trigger fetch
                        }}
                      >
                        <div className="font-medium">{m.name}</div>
                        <div className="text-xs text-slate-500">{m.barcode || "—"}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label>Item Name</Label>
                <Input
                  value={itemName}
                  disabled
                  className="bg-slate-50"
                />
              </div>
              <div className="space-y-2">
                <Label>Current Stock</Label>
                <Input 
                  value={loadingCurrentStock ? "Loading..." : (currentStock !== null ? currentStock.toString() : "")} 
                  disabled 
                  className="bg-slate-50" 
                />
              </div>
              <div className="space-y-2">
                <Label>Requisition Qty</Label>
                <Input
                  type="number"
                  min="0"
                  placeholder="Qty"
                  value={requisitionQty}
                  onChange={(e) => setRequisitionQty(e.target.value)}
                  disabled={formLocked || !selectedMedicine}
                />
              </div>
              <div className="space-y-2">
                <Label>A/U</Label>
                <Input value={selectedMedicine?.unit || ""} disabled className="bg-slate-50" />
              </div>
              <div>
                <Button onClick={addItem} disabled={formLocked || !selectedMedicine} className="w-full">
                  <Plus className="h-4 w-4 mr-2" />
                  Add
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Items list */}
        <Card>
          <CardHeader>
            <div className="flex justify-between items-center">
              <CardTitle>Requisition Items</CardTitle>
              <div className="flex gap-2">
                <Input
                  placeholder="Search by item name..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-64"
                />
                <Button variant="outline" onClick={clearAll} disabled={items.length === 0 || formLocked}>
                  Clear All
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {items.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No items added yet</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Sl.</TableHead>
                    <TableHead>Item Code</TableHead>
                    <TableHead>Dosage Form</TableHead>
                    <TableHead>Item Name</TableHead>
                    <TableHead>A/U</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Current Stock</TableHead>
                    <TableHead>Req. qty</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.map((item) => {
                    const rowIndex = items.indexOf(item);
                    const sl = rowIndex >= 0 ? rowIndex + 1 : 0;
                    return (
                    <TableRow key={`${item.medicineId ?? "nomed"}-${item.itemCode ?? ""}-${rowIndex}`}>
                      <TableCell>{sl}</TableCell>
                      <TableCell>{item.itemCode || "—"}</TableCell>
                      <TableCell>{item.dosageForm || "—"}</TableCell>
                      <TableCell>{item.itemName}</TableCell>
                      <TableCell>{item.au || "—"}</TableCell>
                      <TableCell>{item.category || "—"}</TableCell>
                      <TableCell>{item.currentStock}</TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min="0"
                          value={item.requisitionQty}
                          onChange={(e) => updateLineQty(rowIndex, e.target.value)}
                          className="w-20"
                          disabled={formLocked || rowIndex < 0}
                        />
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => rowIndex >= 0 && removeItem(rowIndex)}
                          disabled={formLocked || rowIndex < 0}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Action buttons */}
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
              onClick={() => {
                if (items.length === 0) {
                  toast.error("Please add at least one item before saving as template");
                  return;
                }
                setIsSaveTemplateDialogOpen(true);
              }}
              disabled={formLocked || items.length === 0 || isEditMode}
              title={isEditMode ? "Cannot save as template in edit mode" : ""}
            >
              <FileText className="h-4 w-4 mr-2" />
            Save as Template
          </Button>
          <Button
            type="button"
            onClick={() => {
              // Validate before attempting to save
              if (!reqTo) {
                toast.error("Please select 'Req To' location before saving");
                return;
              }
              if (items.length === 0) {
                toast.error("Please add at least one item before saving");
                return;
              }
              if (!reqFrom) {
                toast.error("Please select 'Req From' location");
                return;
              }
              if (!date) {
                toast.error("Please select a date");
                return;
              }
              if (!requisitionStoresAreValid(reqFrom, reqTo)) {
                toast.error(REQUISITION_SAME_STORE_ERROR);
                return;
              }
              saveMutation.mutate(false);
            }}
            disabled={formLocked || sameStoreSelected}
          >
            {isSaving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
            {isEditMode ? (isReadOnlyEdit ? "View only" : "Update") : "Save"}
          </Button>
        </div>

        {/* Template Selection Dialog */}
        <Dialog open={isTemplateDialogOpen} onOpenChange={setIsTemplateDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col p-0">
            <DialogHeader>
              <DialogTitle>Select Template</DialogTitle>
              <DialogDescription>
                Choose a template to load into the requisition form
              </DialogDescription>
            </DialogHeader>
            <div className="px-6 py-4 overflow-y-auto flex-1">
            <div>
              {loadingTemplates ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : templates.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  No templates found. Save a requisition as a template to use this feature.
                </div>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {templates.map((template) => {
                    const fromLocation = locations.find(l => l.id === template.requisition_from);
                    const toLocation = locations.find(l => l.id === template.requisition_to);
                    return (
                      <button
                        key={template.id}
                        type="button"
                        onClick={() => fetchAndLoadTemplate(template.id, template.name)}
                        className="w-full text-left p-4 border rounded-lg hover:bg-accent hover:border-primary transition-colors"
                      >
                        <div className="flex justify-between items-start">
                          <div className="flex-1">
                            <h4 className="font-semibold text-base">{template.name}</h4>
                            <div className="text-sm text-muted-foreground mt-1">
                              <div>From: {fromLocation?.name || "N/A"}</div>
                              <div>To: {toLocation?.name || "N/A"}</div>
                              {template.created_at && (
                                <div className="mt-1 text-xs">
                                  Created: {new Date(template.created_at).toLocaleDateString()}
                                </div>
                              )}
                            </div>
                          </div>
                          <FileText className="h-5 w-5 text-muted-foreground flex-shrink-0 ml-4" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Save Template Dialog */}
        <Dialog open={isSaveTemplateDialogOpen} onOpenChange={setIsSaveTemplateDialogOpen}>
          <DialogContent className="max-h-[85vh] overflow-hidden flex flex-col p-0">
            <DialogHeader>
              <DialogTitle>Save as Template</DialogTitle>
              <DialogDescription>
                Enter a name for this template. You can use it later to quickly create similar requisitions.
              </DialogDescription>
            </DialogHeader>
            <div className="px-6 py-4 overflow-y-auto flex-1">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="template-name">
                  Template Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="template-name"
                  placeholder="e.g., Daily Pharmacy Requisition"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && templateName.trim()) {
                      // Validate required fields before saving as template
                      if (!date) {
                        toast.error("Please select a date before saving as template");
                        return;
                      }
                      if (!reqFrom) {
                        toast.error("Please select 'Req From' location before saving as template");
                        return;
                      }
                      if (!reqTo) {
                        toast.error("Please select 'Req To' location before saving as template");
                        return;
                      }
                      if (items.length === 0) {
                        toast.error("Please add at least one item before saving as template");
                        return;
                      }
                      if (!requisitionStoresAreValid(reqFrom, reqTo)) {
                        toast.error(REQUISITION_SAME_STORE_ERROR);
                        return;
                      }
                      saveMutation.mutate(true);
                    }
                  }}
                />
              </div>
            </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsSaveTemplateDialogOpen(false);
                  setTemplateName("");
                }}
                disabled={isSaving}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => {
                  if (!templateName.trim()) {
                    toast.error("Please enter a template name");
                    return;
                  }
                  // Validate required fields before saving as template
                  if (!date) {
                    toast.error("Please select a date before saving as template");
                    return;
                  }
                  if (!reqFrom) {
                    toast.error("Please select 'Req From' location before saving as template");
                    return;
                  }
                  if (!reqTo) {
                    toast.error("Please select 'Req To' location before saving as template");
                    return;
                  }
                  if (items.length === 0) {
                    toast.error("Please add at least one item before saving as template");
                    return;
                  }
                  if (!requisitionStoresAreValid(reqFrom, reqTo)) {
                    toast.error(REQUISITION_SAME_STORE_ERROR);
                    return;
                  }
                  saveMutation.mutate(true);
                }}
                disabled={isSaving || !templateName.trim() || sameStoreSelected}
              >
                {isSaving ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save Template"
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}

