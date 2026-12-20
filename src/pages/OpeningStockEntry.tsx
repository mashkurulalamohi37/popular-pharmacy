import { useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
import { BatchNoScanPopover } from "@/components/stock/BatchNoScanPopover";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Plus, Trash2, Loader2, Download, Upload, FileSpreadsheet, Pencil } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { runFilterReset } from "@/lib/run-filter-reset";
import * as XLSX from "xlsx";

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
  expirable_ind?: number;
  expirable?: boolean;
}

interface ItemDraft {
  medicineId: string;
  medicineName: string;
  barcode?: string;
  category?: string;
  au?: string;
  currentStock: number;
  quantity: number;
  batchNumber?: string;
  expiryDate?: string;
  packQuantity?: number;
  packSize?: string;
  tradePrice?: number;
  supplierId?: string;
  supplierName?: string;
}

interface OpeningStockEntryDetail {
  id: string;
  store_id: string;
  chalan_no: string | null;
  entry_date: string;
  status: string;
  notes: string | null;
  items: Array<{
    medicine_id: string;
    medicine_name: string;
    barcode?: string;
    category?: string;
    au?: string;
    mrp?: number;
    trade_price?: number;
    current_stock?: number;
    quantity: number;
    batch_number?: string;
    expiry_date?: string;
    pack_quantity?: number;
    pack_size?: string;
    supplier_id?: string;
    supplier_name?: string;
  }>;
}

function mapOpeningItemsToDrafts(items: OpeningStockEntryDetail["items"]): ItemDraft[] {
  return (items || []).map((i) => {
    const exp = i.expiry_date
      ? String(i.expiry_date).split("T")[0].split(" ")[0]
      : undefined;
    return {
      medicineId: i.medicine_id,
      medicineName: i.medicine_name || "",
      barcode: i.barcode,
      category: i.category,
      au: i.au,
      currentStock: Number(i.current_stock ?? 0),
      quantity: Number(i.quantity ?? 0),
      batchNumber: (i.batch_number && String(i.batch_number).trim()) || "",
      expiryDate: exp,
      packQuantity:
        i.pack_quantity != null && !Number.isNaN(Number(i.pack_quantity))
          ? Number(i.pack_quantity)
          : undefined,
      packSize: i.pack_size || undefined,
      tradePrice:
        i.trade_price != null && !Number.isNaN(Number(i.trade_price))
          ? Number(i.trade_price)
          : undefined,
      supplierId: i.supplier_id || undefined,
      supplierName: i.supplier_name || undefined,
    };
  });
}

export default function OpeningStockEntry() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get("edit")?.trim() || null;
  const isEditMode = Boolean(editId);
  const [editHydrated, setEditHydrated] = useState(false);
  const lastHydratedEditIdRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [storeId, setStoreId] = useState("");
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [chalanNumber, setChalanNumber] = useState("");
  const [notes] = useState("");
  const [uploadMode, setUploadMode] = useState<"manual" | "bulk">("manual");
  const [bulkItems, setBulkItems] = useState<ItemDraft[]>([]);
  const [parsingErrors, setParsingErrors] = useState<string[]>([]);
  const [showErrorsDialog, setShowErrorsDialog] = useState(false);

  const [itemCode, setItemCode] = useState("");
  const [itemName, setItemName] = useState("");
  const [selectedMedicineId, setSelectedMedicineId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [packQuantity, setPackQuantity] = useState("");
  const [packSize, setPackSize] = useState("");
  const [tradePrice, setTradePrice] = useState("");
  const batchInputRef = useRef<HTMLInputElement>(null);
  const [supplierId, setSupplierId] = useState("");
  const [items, setItems] = useState<ItemDraft[]>([]);
  const [editingLineIndex, setEditingLineIndex] = useState<number | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [dropdownTrigger, setDropdownTrigger] = useState<"code" | "name" | null>(null);
  
  // Get today's date in YYYY-MM-DD format for minimum expiry date
  const todayDate = new Date().toISOString().split('T')[0];

  const { data: locations = [], isLoading: loadingLocations, error: locationsError } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data: medicines = [], isLoading: loadingMeds, error: medicinesError } = useQuery<Medicine[]>({
    queryKey: ["medicines"],
    queryFn: () => apiClient.getProducts(),
  });

  const { data: suppliers = [], isLoading: loadingSuppliers } = useQuery<any[]>({
    queryKey: ["suppliers"],
    queryFn: () => apiClient.get("/purchasing/suppliers?is_active=true"),
  });

  const {
    data: existingEntry,
    isError: loadEditError,
  } = useQuery({
    queryKey: ["opening-stock-entry", editId],
    queryFn: () => apiClient.get<OpeningStockEntryDetail>(`/stock/opening/${editId!}`),
    enabled: Boolean(editId),
  });

  // Calculate pack size multiplier from pack size string (e.g., "Box (4X6)" -> 4*6 = 24)
  const calculatePackSizeMultiplier = (packSizeStr: string): number => {
    if (!packSizeStr || packSizeStr.trim() === "") return 1;
    
    // Extract numbers from patterns like "Box (4X6)", "4X6", etc.
    const match = packSizeStr.match(/(\d+)\s*[xX*]\s*(\d+)/);
    if (match) {
      const num1 = parseInt(match[1], 10);
      const num2 = parseInt(match[2], 10);
      return num1 * num2;
    }
    
    // If no multiplication pattern found, default to 1
    return 1;
  };

  // Auto-calculate opening quantity based on pack size and pack quantity
  useEffect(() => {
    if (packSize && packQuantity && packQuantity.trim() !== "") {
      const packMultiplier = calculatePackSizeMultiplier(packSize);
      const packQty = Number(packQuantity);
      if (!isNaN(packQty) && packQty > 0 && !isNaN(packMultiplier)) {
        const calculatedQty = packMultiplier * packQty;
        setQuantity(String(calculatedQty));
      }
    }
  }, [packSize, packQuantity]);

  // Optional: fill batch using the same sequence logic as before (user must still confirm / edit).
  const suggestSystemBatchNumber = async () => {
    if (!expiryDate?.trim()) {
      toast.error("Set expiry date first, then use Suggest if you want a system-style batch number.");
      return;
    }
    try {
      const expDate = expiryDate;
      const dateObj = new Date(expDate + "T00:00:00");
      const month = String(dateObj.getMonth() + 1).padStart(2, "0");
      const year = String(dateObj.getFullYear()).slice(-2);
      const expirySuffix = month + year;

      const batches = await apiClient.get<any[]>("/inventory/batches");

      const batchPattern = new RegExp(`^B(\\d{8})(\\d{4})$`);
      const allBatchSequences = batches
        .map((b) => b.batch_number)
        .filter((bn) => bn && typeof bn === "string" && batchPattern.test(bn))
        .map((bn) => {
          const match = bn.match(batchPattern);
          return match ? parseInt(match[1], 10) : 0;
        });

      const maxSequence = allBatchSequences.length > 0 ? Math.max(...allBatchSequences) : 0;
      const nextSequence = maxSequence + 1;

      const sequenceStr = String(nextSequence).padStart(8, "0");
      const newBatchNumber = `B${sequenceStr}${expirySuffix}`;

      setBatchNumber(newBatchNumber);
    } catch (error) {
      console.error("Error suggesting batch number:", error);
      try {
        const dateObj = new Date(expiryDate + "T00:00:00");
        const month = String(dateObj.getMonth() + 1).padStart(2, "0");
        const year = String(dateObj.getFullYear()).slice(-2);
        setBatchNumber(`B00000001${month}${year}`);
        toast.success("Used offline-style batch suggestion");
      } catch {
        toast.error("Could not suggest a batch number");
      }
    }
  };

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
      toast.error("Failed to load medicines. Please ensure you are signed in and the API is running.");
    }
  }, [locationsError, medicinesError]);

  useEffect(() => {
    if (!loadEditError || !editId) return;
    toast.error("Could not load this chalan for editing.");
    navigate("/opening-stock/list", { replace: true });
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
      navigate("/opening-stock/list", { replace: true });
      return;
    }
    if (lastHydratedEditIdRef.current === editId) return;

    lastHydratedEditIdRef.current = editId;
    setUploadMode("manual");
    setStoreId(existingEntry.store_id);
    const ed = existingEntry.entry_date
      ? String(existingEntry.entry_date).split("T")[0].split(" ")[0]
      : new Date().toISOString().slice(0, 10);
    setEntryDate(ed);
    setChalanNumber(existingEntry.chalan_no || "");
    setItems(mapOpeningItemsToDrafts(existingEntry.items));
    setBulkItems([]);
    setEditingLineIndex(null);
    setEditHydrated(true);
  }, [editId, existingEntry, navigate]);

  // Generate chalan number when first item is added
  useEffect(() => {
    if (isEditMode && !editHydrated) return;
    if (items.length > 0 && (!chalanNumber || chalanNumber.trim() === "")) {
      const timestamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
      setChalanNumber(`OS${timestamp}`);
    }
  }, [items.length, isEditMode, editHydrated, chalanNumber]);

  const addItem = () => {
    const med =
      medicines.find((m) => m.id === selectedMedicineId) ??
      medicines.find((m) => m.barcode && m.barcode === itemCode);

    if (!med) {
      toast.error("Select a product");
      return;
    }
    if (!quantity) {
      toast.error("Enter opening quantity");
      return;
    }
    if (!batchNumber?.trim()) {
      toast.error("Batch number is required");
      return;
    }

    // Check if medicine is expirable (expirable_ind = 1 or expirable = true)
    const isExpirable = med.expirable_ind === 1 || med.expirable === true;

    if (isExpirable) {
      if (!expiryDate) {
        toast.error(`${med.name} is expirable. Expiry date is required`);
        return;
      }
    }
    if (!tradePrice) {
      toast.error("Enter purchase rate");
      return;
    }
    if (!supplierId) {
      toast.error("Select supplier");
      return;
    }

    const selectedSupplier = suppliers.find((s) => s.id === supplierId);

    const newRow: ItemDraft = {
      medicineId: med.id,
      medicineName: med.name,
      barcode: med.barcode,
      category: med.category,
      au: med.unit,
      currentStock: 0,
      quantity: Number(quantity),
      batchNumber: batchNumber.trim(),
      expiryDate: expiryDate || undefined,
      packQuantity: packQuantity ? Number(packQuantity) : undefined,
      packSize: packSize || undefined,
      tradePrice: tradePrice ? Number(tradePrice) : undefined,
      supplierId: supplierId || undefined,
      supplierName: selectedSupplier?.company_name || undefined,
    };

    if (editingLineIndex !== null) {
      setItems((prev) =>
        prev.map((row, i) => (i === editingLineIndex ? newRow : row))
      );
      setEditingLineIndex(null);
    } else {
      setItems((prev) => [...prev, newRow]);
    }

    setSelectedMedicineId(null);
    setItemCode("");
    setItemName("");
    setQuantity("");
    setBatchNumber("");
    setExpiryDate("");
    setPackQuantity("");
    setPackSize("");
    setTradePrice("");
    setSupplierId("");
    setShowDropdown(false);
    setDropdownTrigger(null);
  };

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
    setEditingLineIndex((cur) => {
      if (cur === null) return cur;
      if (cur === idx) return null;
      if (idx < cur) return cur - 1;
      return cur;
    });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const itemsToSave = uploadMode === "bulk" ? bulkItems : items;
      const payload = {
        chalanNo: chalanNumber || undefined,
        entryDate,
        storeId,
        notes,
        items: itemsToSave,
      };
      if (editId) {
        return apiClient.put<{ entryId: string }>(`/stock/opening/${editId}`, payload);
      }
      return apiClient.post<{ entryId: string }>("/stock/opening", payload);
    },
    onSuccess: () => {
      toast.success(isEditMode ? "Opening stock updated" : "Opening stock saved");
      if (!isEditMode) {
        setItems([]);
        setBulkItems([]);
        setChalanNumber("");
        setItemCode("");
        setItemName("");
        setQuantity("");
        setBatchNumber("");
        setExpiryDate("");
        setPackQuantity("");
        setPackSize("");
        setTradePrice("");
        setSupplierId("");
        setSelectedMedicineId(null);
        setShowDropdown(false);
        setDropdownTrigger(null);
      }
      queryClient.invalidateQueries({ queryKey: ["opening-stock"] });
      if (editId) {
        queryClient.invalidateQueries({ queryKey: ["opening-stock-entry", editId] });
      }
      navigate("/opening-stock/list");
    },
    onError: (err: any) => {
      toast.error(err?.message || (isEditMode ? "Failed to update opening stock" : "Failed to save opening stock"));
    },
  });

  const submitOpeningStock = () => {
    const list = uploadMode === "bulk" ? bulkItems : items;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it.batchNumber?.trim()) {
        toast.error(
          `Batch number is required on line ${i + 1}${it.medicineName ? ` (${it.medicineName})` : ""}.`
        );
        return;
      }
    }
    saveMutation.mutate();
  };

  const isSaving = saveMutation.isPending;
  const formLocked = isEditMode && !editHydrated;
  const disableForm = isSaving || formLocked;
  const selectedMedicine =
    medicines.find((m) => m.id === selectedMedicineId) ||
    medicines.find((m) => m.barcode && m.barcode === itemCode) ||
    null;

  const beginEditLine = (idx: number) => {
    if (disableForm) return;
    const item = items[idx];
    if (!item) return;
    setEditingLineIndex(idx);
    setSelectedMedicineId(item.medicineId);
    setItemCode(item.barcode || "");
    setItemName(item.medicineName);
    setQuantity(String(item.quantity));
    setBatchNumber(item.batchNumber || "");
    setExpiryDate(item.expiryDate || "");
    setPackQuantity(item.packQuantity != null ? String(item.packQuantity) : "");
    setPackSize(item.packSize || "");
    setTradePrice(item.tradePrice != null ? String(item.tradePrice) : "");
    setSupplierId(item.supplierId || "");
    setShowDropdown(false);
    setDropdownTrigger(null);
  };

  const resetOpeningStockForm = () => {
    if (disableForm) return;

    setSelectedMedicineId(null);
    setItemCode("");
    setItemName("");
    setQuantity("");
    setBatchNumber("");
    setExpiryDate("");
    setPackQuantity("");
    setPackSize("");
    setTradePrice("");
    setSupplierId("");
    setEditingLineIndex(null);
    setShowDropdown(false);
    setDropdownTrigger(null);
    setParsingErrors([]);
    setShowErrorsDialog(false);
    if (fileInputRef.current) fileInputRef.current.value = "";

    if (isEditMode && existingEntry && editHydrated) {
      setUploadMode("manual");
      setStoreId(existingEntry.store_id);
      const ed = existingEntry.entry_date
        ? String(existingEntry.entry_date).split("T")[0].split(" ")[0]
        : new Date().toISOString().slice(0, 10);
      setEntryDate(ed);
      setChalanNumber(existingEntry.chalan_no || "");
      setItems(mapOpeningItemsToDrafts(existingEntry.items));
      setBulkItems([]);
      toast.success("Restored saved chalan");
      return;
    }

    setEntryDate(new Date().toISOString().slice(0, 10));
    setChalanNumber("");
    setStoreId(locations[0]?.id || "");
    setItems([]);
    setBulkItems([]);
    toast.success("Form cleared");
  };

  const filteredMedicines = useMemo(() => {
    const codeTerm = itemCode.trim().toLowerCase();
    const nameTerm = itemName.trim().toLowerCase();
    const term = dropdownTrigger === "code" ? codeTerm : nameTerm;
    if (term.length < 1) return [];
    return medicines
      .filter(
        (m) =>
          (m.barcode && m.barcode.toLowerCase().includes(term)) ||
          m.name.toLowerCase().includes(term)
      )
      .slice(0, 12);
  }, [itemCode, itemName, medicines, dropdownTrigger]);

  // Generate Excel template for bulk upload
  const downloadTemplate = () => {
    const templateData = [
      {
        "Item Code": "",
        "Item Name": "",
        "Batch No": "",
        "Expiry Date (DD-MM-YYYY)": "",
        "Pack Size": "",
        "Pack Quantity": "",
        "Opening Qty": "",
        "Purchase Rate": "",
        "Supplier Name": "",
      },
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Opening Stock");

    // Set column widths
    ws["!cols"] = [
      { wch: 15 }, // Item Code
      { wch: 40 }, // Item Name
      { wch: 15 }, // Batch No
      { wch: 20 }, // Expiry Date
      { wch: 15 }, // Pack Size
      { wch: 15 }, // Pack Quantity
      { wch: 15 }, // Opening Qty
      { wch: 15 }, // Purchase Rate
      { wch: 30 }, // Supplier Name
    ];

    XLSX.writeFile(wb, "opening_stock_template.xlsx");
    toast.success("Template downloaded successfully");
  };

  // Parse uploaded Excel file
  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.name.endsWith(".xlsx") && !file.name.endsWith(".xls")) {
      toast.error("Please upload an Excel file (.xlsx or .xls)");
      return;
    }

    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: "array" });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];

      if (jsonData.length < 2) {
        toast.error("Excel file is empty or missing data");
        return;
      }

      // Skip header row (first row)
      const rows = jsonData.slice(1);
      const parsedItems: ItemDraft[] = [];
      const errors: string[] = [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const rowNum = i + 2; // +2 because we skipped header and Excel is 1-indexed

        // Skip empty rows
        if (!row[0] && !row[1]) continue;

        const itemCode = String(row[0] || "").trim();
        const itemName = String(row[1] || "").trim();
        const batchNo = String(row[2] || "").trim();
        const expiryDateStr = String(row[3] || "").trim();
        const packSize = String(row[4] || "").trim();
        const packQty = String(row[5] || "").trim();
        const openingQty = String(row[6] || "").trim();
        const purchaseRate = String(row[7] || "").trim();
        const supplierName = String(row[8] || "").trim();

        // Validation
        if (!itemCode && !itemName) {
          errors.push(`Row ${rowNum}: Item Code or Item Name is required`);
          continue;
        }

        // Find medicine by code or name
        const medicine = medicines.find(
          (m) =>
            (itemCode && m.barcode && m.barcode.toLowerCase() === itemCode.toLowerCase()) ||
            (itemName && m.name.toLowerCase() === itemName.toLowerCase())
        );

        if (!medicine) {
          errors.push(`Row ${rowNum}: Medicine not found for "${itemCode || itemName}"`);
          continue;
        }

        if (!batchNo) {
          errors.push(`Row ${rowNum}: Batch No is required`);
          continue;
        }

        // Check if medicine is expirable (expirable_ind = 1 or expirable = true)
        const isExpirable = medicine.expirable_ind === 1 || medicine.expirable === true;

        if (isExpirable) {
          if (!expiryDateStr) {
            errors.push(`Row ${rowNum}: ${medicine.name} is expirable. Expiry Date is required`);
            continue;
          }
        }

        // Parse expiry date (DD-MM-YYYY format or Excel serial date)
        let expiryDate = "";
        try {
          // Check if it's an Excel serial date (numeric)
          const excelDateNum = Number(expiryDateStr);
          if (!isNaN(excelDateNum) && excelDateNum > 0) {
            // Excel serial date: days since 1900-01-01
            const excelEpoch = new Date(1900, 0, 1);
            excelEpoch.setDate(excelEpoch.getDate() + excelDateNum - 2); // -2 because Excel counts from 1900-01-01 as day 1
            const year = excelEpoch.getFullYear();
            const month = String(excelEpoch.getMonth() + 1).padStart(2, "0");
            const day = String(excelEpoch.getDate()).padStart(2, "0");
            expiryDate = `${year}-${month}-${day}`;
          } else {
            // Try DD-MM-YYYY format
            const dateParts = expiryDateStr.split(/[-/]/); // Support both - and / separators
            if (dateParts.length === 3) {
              const day = dateParts[0].padStart(2, "0");
              const month = dateParts[1].padStart(2, "0");
              let year = dateParts[2].trim();
              // Handle 2-digit years
              if (year.length === 2) {
                const currentYear = new Date().getFullYear();
                const century = Math.floor(currentYear / 100) * 100;
                const yearNum = parseInt(year, 10);
                year = String(century + yearNum);
              }
              expiryDate = `${year}-${month}-${day}`;
              // Validate date
              const dateObj = new Date(expiryDate);
              if (isNaN(dateObj.getTime())) {
                errors.push(`Row ${rowNum}: Invalid date format. Use DD-MM-YYYY or enter a valid date`);
                continue;
              }
            } else {
              errors.push(`Row ${rowNum}: Invalid date format. Use DD-MM-YYYY`);
              continue;
            }
          }
        } catch (e) {
          errors.push(`Row ${rowNum}: Invalid date format. Use DD-MM-YYYY`);
          continue;
        }

        if (!openingQty || isNaN(Number(openingQty)) || Number(openingQty) <= 0) {
          errors.push(`Row ${rowNum}: Valid Opening Qty is required`);
          continue;
        }

        if (!purchaseRate || isNaN(Number(purchaseRate)) || Number(purchaseRate) < 0) {
          errors.push(`Row ${rowNum}: Valid Purchase Rate is required`);
          continue;
        }

        // Find supplier
        let supplierId = "";
        let supplierNameDisplay = "";
        if (supplierName) {
          const supplier = suppliers.find(
            (s) =>
              s.company_name?.toLowerCase() === supplierName.toLowerCase() ||
              s.name?.toLowerCase() === supplierName.toLowerCase()
          );
          if (supplier) {
            supplierId = supplier.id;
            supplierNameDisplay = supplier.company_name || supplier.name;
          } else {
            errors.push(`Row ${rowNum}: Supplier "${supplierName}" not found`);
            continue;
          }
        } else {
          errors.push(`Row ${rowNum}: Supplier is required`);
          continue;
        }

        parsedItems.push({
          medicineId: medicine.id,
          medicineName: medicine.name,
          barcode: medicine.barcode,
          category: medicine.category,
          au: medicine.unit,
          currentStock: 0,
          quantity: Number(openingQty),
          batchNumber: batchNo.trim(),
          expiryDate: expiryDate,
          packQuantity: packQty ? Number(packQty) : undefined,
          packSize: packSize || undefined,
          tradePrice: Number(purchaseRate),
          supplierId: supplierId,
          supplierName: supplierNameDisplay,
        });
      }

      if (errors.length > 0) {
        setParsingErrors(errors);
        setShowErrorsDialog(true);
        console.error("Excel parsing errors:", errors);
      } else {
        setParsingErrors([]);
        setShowErrorsDialog(false);
      }

      if (parsedItems.length > 0) {
        setBulkItems(parsedItems);
        // Generate chalan number
        const timestamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
        setChalanNumber(`OS${timestamp}`);
        toast.success(`Successfully imported ${parsedItems.length} item(s)`);
      } else {
        toast.error("No valid items found in the Excel file");
      }

      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } catch (error) {
      console.error("Error parsing Excel file:", error);
      toast.error("Failed to parse Excel file. Please check the format.");
    }
  };

  // Generate chalan number when bulk items are loaded
  useEffect(() => {
    if (uploadMode === "bulk" && bulkItems.length > 0 && (!chalanNumber || chalanNumber.trim() === "")) {
      const timestamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
      setChalanNumber(`OS${timestamp}`);
    }
  }, [bulkItems.length, uploadMode]);

  return (
    <MainLayout
      title={isEditMode ? "Edit opening stock" : "Opening Stock Entry"}
      subtitle={
        isEditMode
          ? "Update lines and save. Pending chalans can be submitted again from the list; submitted ones stay in the approval queue until approved."
          : "Capture initial stock quantities"
      }
    >
      <div className="grid gap-6 relative">
        {formLocked && (
          <div className="absolute inset-0 z-40 flex items-center justify-center rounded-lg bg-background/70">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Loading" />
          </div>
        )}
        <div className="os-panel p-4">
          <Tabs value={uploadMode} onValueChange={(v) => setUploadMode(v as "manual" | "bulk")}>
            <div className="flex items-center justify-between mb-4">
              <TabsList>
                <TabsTrigger value="manual">Manual Entry</TabsTrigger>
                <TabsTrigger value="bulk" disabled={isEditMode}>
                  Bulk Upload
                </TabsTrigger>
              </TabsList>
              {uploadMode === "bulk" && (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={downloadTemplate}
                    className="flex items-center gap-2"
                  >
                    <Download className="h-4 w-4" />
                    Download Template
                  </Button>
                  <div className="relative">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx,.xls"
                      onChange={handleFileUpload}
                      className="hidden"
                      id="file-upload"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-2"
                    >
                      <Upload className="h-4 w-4" />
                      Upload Excel
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <TabsContent value="manual" className="mt-4">
              <div className="grid gap-6">
          <div className="grid gap-4 md:grid-cols-4 items-end">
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
              <Label className="os-label">Chalan Number</Label>
              <Input
                className="os-input"
                placeholder="Auto-generated when adding items"
                value={chalanNumber}
                onChange={(e) => setChalanNumber(e.target.value)}
                disabled={disableForm}
              />
            </div>
            <div className="space-y-1 md:col-span-1">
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
              {!loadingLocations && locations.length === 0 && (
                <p className="text-xs text-destructive mt-1">No stores found. Please add a store first.</p>
              )}
            </div>
            <div className="flex justify-start md:justify-end">
              <Button
                variant="outline"
                className="os-btn-secondary"
                type="button"
                onClick={() => runFilterReset(resetOpeningStockForm)}
                disabled={disableForm}
              >
                Reset
              </Button>
          </div>
        </div>

        <div className="os-panel p-4 space-y-4">
          {/* First row: matches header layout (Item Code, Item Name, Category, A/U) */}
          <div className="grid gap-3 md:grid-cols-4 items-end">
            <div className="space-y-1 relative">
              <Label className="os-label">Item Code</Label>
              <Input
                className="os-input"
                placeholder="Item code"
                value={itemCode}
                onChange={(e) => {
                  setItemCode(e.target.value);
                  setSelectedMedicineId(null);
                  setItemName("");
                  setDropdownTrigger("code");
                  if (e.target.value.length >= 1) {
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
              {showDropdown && filteredMedicines.length > 0 && dropdownTrigger === "code" && (
                <div className="absolute z-[100] mt-1 w-full max-h-64 overflow-auto border border-slate-200 rounded-md bg-white shadow-lg">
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
                        setDropdownTrigger(null);
                      }}
                    >
                      <div className="font-medium">{m.name}</div>
                      <div className="text-xs text-slate-500">
                        {m.barcode || "—"} • {m.category || "MEDICINE"}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-1 relative">
              <Label className="os-label">Item Name</Label>
              <Input
                className="os-input"
                placeholder="Item name"
                value={itemName}
                onChange={(e) => {
                  setItemName(e.target.value);
                  setSelectedMedicineId(null);
                  setItemCode("");
                  setDropdownTrigger("name");
                  if (e.target.value.length >= 1) {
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
              {showDropdown && filteredMedicines.length > 0 && dropdownTrigger === "name" && (
                <div className="absolute z-[100] mt-1 w-full max-h-64 overflow-auto border border-slate-200 rounded-md bg-white shadow-lg">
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
                        setDropdownTrigger(null);
                      }}
                    >
                      <div className="font-medium">{m.name}</div>
                      <div className="text-xs text-slate-500">
                        {m.barcode || "—"} • {m.category || "MEDICINE"}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-1">
              <Label className="os-label">Category</Label>
              <Input className="os-input" value={selectedMedicine?.category || ""} disabled />
            </div>
            <div className="space-y-1">
              <Label className="os-label">A/U</Label>
              <Input
                className="os-input"
                value={selectedMedicine?.unit ? selectedMedicine.unit.charAt(0).toUpperCase() + selectedMedicine.unit.slice(1).toLowerCase() : ""} 
                disabled 
              />
            </div>
          </div>

          {/* Second row: Expire Date, Batch No, Pack Quantity */}
          {selectedMedicine && (() => {
            const isExpirable = selectedMedicine.expirable_ind === 1 || selectedMedicine.expirable === true;
            return (
              <>
                <div className="grid gap-3 md:grid-cols-3 items-end">
                  <div className="space-y-1">
                    <Label className="os-label">
                      Expire Date {isExpirable && <span className="text-destructive">*</span>}
                    </Label>
                    <Input
                      className="os-input"
                      type="date"
                      min={todayDate}
                      value={expiryDate}
                      onChange={(e) => setExpiryDate(e.target.value)}
                      disabled={disableForm}
                    />
                  </div>
                  <div className="space-y-1 md:col-span-1">
                    <Label className="os-label">
                      Batch No <span className="text-destructive">*</span>
                    </Label>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                      <Input
                        ref={batchInputRef}
                        className="os-input sm:flex-1 min-w-0"
                        placeholder="Enter batch number (required)"
                        value={batchNumber}
                        onChange={(e) => setBatchNumber(e.target.value)}
                        disabled={disableForm}
                        required
                        autoComplete="off"
                      />
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <BatchNoScanPopover
                          batchInputRef={batchInputRef}
                          disabled={disableForm}
                          onApply={(raw) => setBatchNumber(raw.trim())}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          className="shrink-0 self-stretch min-h-9 sm:min-h-10"
                          disabled={disableForm || !expiryDate?.trim()}
                          onClick={() => void suggestSystemBatchNumber()}
                        >
                          Suggest
                        </Button>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="os-label">Pack Quantity</Label>
                    <Input
                      className="os-input"
                      type="number"
                      min="0"
                      placeholder="Pack quantity"
                      value={packQuantity}
                      onChange={(e) => setPackQuantity(e.target.value)}
                      disabled={disableForm}
                    />
                  </div>
                </div>

                {/* Third row: Pack Size, Opening Qty., Purchase Rate, Supplier */}
                <div className="grid gap-3 md:grid-cols-4 items-end">
                  <div className="space-y-1">
                    <Label className="os-label">Pack Size</Label>
                    <Select
                      value={packSize}
                      onValueChange={setPackSize}
                      disabled={disableForm}
                    >
                      <SelectTrigger className="os-input">
                        <SelectValue placeholder="Select pack size" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Box (4X6)">Box (4X6)</SelectItem>
                        <SelectItem value="Box (6X8)">Box (6X8)</SelectItem>
                        <SelectItem value="Box (8X10)">Box (8X10)</SelectItem>
                        <SelectItem value="Bottle">Bottle</SelectItem>
                        <SelectItem value="Strip">Strip</SelectItem>
                        <SelectItem value="Vial">Vial</SelectItem>
                        <SelectItem value="Ampoule">Ampoule</SelectItem>
                        <SelectItem value="Tube">Tube</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="os-label">Opening Qty. *</Label>
                    <Input
                      className="os-input"
                      type="number"
                      min="0"
                      placeholder="Auto-calculated (Pack Size × Pack Quantity)"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      disabled={disableForm}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="os-label">Purchase Rate *</Label>
                    <Input
                      className="os-input"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Purchase rate"
                      value={tradePrice}
                      onChange={(e) => setTradePrice(e.target.value)}
                      disabled={disableForm}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="os-label">Supplier *</Label>
                    <Select
                      value={supplierId}
                      onValueChange={setSupplierId}
                      disabled={disableForm || loadingSuppliers}
                    >
                      <SelectTrigger className="os-input">
                        <SelectValue placeholder="Select supplier" />
                      </SelectTrigger>
                      <SelectContent>
                        {suppliers.map((supplier) => (
                          <SelectItem key={supplier.id} value={supplier.id}>
                            {supplier.company_name || supplier.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    className="os-btn-secondary"
                    variant="outline"
                    onClick={() => {
                      setItemCode("");
                      setItemName("");
                      setSelectedMedicineId(null);
                      setQuantity("");
                      setBatchNumber("");
                      setExpiryDate("");
                      setPackQuantity("");
                      setPackSize("");
                      setTradePrice("");
                      setSupplierId("");
                      setEditingLineIndex(null);
                    }}
                    disabled={disableForm}
                  >
                    Cancel
                  </Button>
                  <Button type="button" className="os-btn-primary" onClick={addItem} disabled={disableForm}>
                    {editingLineIndex !== null ? "Save line" : "Add"}
                  </Button>
                </div>
              </>
            );
          })()}
        </div>

        <div className="os-panel p-0 overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="os-table-head">
                <TableHead>SL</TableHead>
                <TableHead>Item Code</TableHead>
                <TableHead>Item Name</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-center">A/U</TableHead>
                <TableHead className="text-center">Total Qty</TableHead>
                <TableHead>Batch No</TableHead>
                <TableHead>Expiry</TableHead>
                <TableHead className="text-center">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item, idx) => (
                <TableRow key={`${item.medicineId}-${idx}`} className="os-table-row">
                  <TableCell>{idx + 1}</TableCell>
                  <TableCell>{item.barcode || "-"}</TableCell>
                  <TableCell>{item.medicineName}</TableCell>
                  <TableCell>{item.category || "-"}</TableCell>
                  <TableCell className="text-center">{item.au || ""}</TableCell>
                  <TableCell className="text-center">{item.quantity}</TableCell>
                  <TableCell className="font-mono text-sm">{item.batchNumber || "—"}</TableCell>
                  <TableCell className="text-sm">
                    {item.expiryDate ? new Date(item.expiryDate).toLocaleDateString("en-GB") : "—"}
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="flex justify-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        type="button"
                        className="os-icon-button"
                        title="Edit line"
                        onClick={() => beginEditLine(idx)}
                        disabled={disableForm}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="os-icon-button"
                        onClick={() => removeItem(idx)}
                        disabled={disableForm}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="text-center text-sm text-muted-foreground py-6">
                    No items added
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          <div className="flex justify-end px-4 py-3">
            <Button
              className="os-btn-primary"
              onClick={submitOpeningStock}
              disabled={disableForm || !storeId || items.length === 0}
            >
              {isSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {isEditMode ? "Update" : "Save"}
            </Button>
          </div>
        </div>
              </div>
            </TabsContent>

            <TabsContent value="bulk" className="mt-4">
              <div className="grid gap-6">
                <div className="grid gap-4 md:grid-cols-4 items-end">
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
                    <Label className="os-label">Chalan Number</Label>
                    <Input
                      className="os-input"
                      placeholder="Auto-generated when uploading file"
                      value={chalanNumber}
                      onChange={(e) => setChalanNumber(e.target.value)}
                      disabled={disableForm}
                    />
                  </div>
                  <div className="space-y-1 md:col-span-1">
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
                    {!loadingLocations && locations.length === 0 && (
                      <p className="text-xs text-destructive mt-1">No stores found. Please add a store first.</p>
                    )}
                  </div>
                  <div className="flex justify-start md:justify-end">
                    <Button
                      variant="outline"
                      className="os-btn-secondary"
                      type="button"
                      onClick={() => runFilterReset(resetOpeningStockForm)}
                      disabled={disableForm}
                    >
                      Reset
                    </Button>
                  </div>
                </div>
              </div>

              {bulkItems.length > 0 && (
                <div className="os-panel p-0 overflow-hidden mt-4">
                  <div className="p-4 border-b flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="h-5 w-5 text-primary" />
                      <h3 className="font-semibold">Imported Items ({bulkItems.length})</h3>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setBulkItems([])}
                      disabled={disableForm}
                    >
                      Clear All
                    </Button>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow className="os-table-head">
                        <TableHead>SL</TableHead>
                        <TableHead>Item Code</TableHead>
                        <TableHead>Item Name</TableHead>
                        <TableHead>Batch No</TableHead>
                        <TableHead>Expiry Date</TableHead>
                        <TableHead>Pack Size</TableHead>
                        <TableHead className="text-center">Opening Qty</TableHead>
                        <TableHead className="text-right">Purchase Rate</TableHead>
                        <TableHead>Supplier</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {bulkItems.map((item, idx) => (
                        <TableRow key={`${item.medicineId}-${item.batchNumber}-${idx}`} className="os-table-row">
                          <TableCell>{idx + 1}</TableCell>
                          <TableCell>{item.barcode || "-"}</TableCell>
                          <TableCell>{item.medicineName}</TableCell>
                          <TableCell>{item.batchNumber || "-"}</TableCell>
                          <TableCell>
                            {item.expiryDate ? new Date(item.expiryDate).toLocaleDateString("en-GB") : "-"}
                          </TableCell>
                          <TableCell>{item.packSize || "-"}</TableCell>
                          <TableCell className="text-center">{item.quantity}</TableCell>
                          <TableCell className="text-right">{item.tradePrice ? Number(item.tradePrice || 0).toFixed(2) : "-"}</TableCell>
                          <TableCell>{item.supplierName || "-"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <div className="flex justify-end px-4 py-3 border-t">
                    <Button
                      className="os-btn-primary"
                      onClick={submitOpeningStock}
                      disabled={disableForm || !storeId || bulkItems.length === 0}
                    >
                      {isSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                      {isEditMode ? "Update" : "Save All Items"}
                    </Button>
                  </div>
                </div>
              )}

              {bulkItems.length === 0 && (
                <div className="os-panel p-12 text-center">
                  <FileSpreadsheet className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
                  <h3 className="text-lg font-semibold mb-2">No items uploaded</h3>
                  <p className="text-muted-foreground mb-4">
                    Download the template, fill in your items, and upload the file to get started.
                  </p>
                  <div className="flex gap-2 justify-center">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={downloadTemplate}
                      className="flex items-center gap-2"
                    >
                      <Download className="h-4 w-4" />
                      Download Template
                    </Button>
                    <Button
                      type="button"
                      variant="default"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-2"
                    >
                      <Upload className="h-4 w-4" />
                      Upload Excel File
                    </Button>
                  </div>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>

        {/* Error Dialog for Excel Parsing Errors */}
        <AlertDialog open={showErrorsDialog} onOpenChange={setShowErrorsDialog}>
          <AlertDialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col p-0">
            <AlertDialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30 flex-shrink-0">
              <AlertDialogTitle className="text-xl font-semibold">Excel Parsing Errors</AlertDialogTitle>
              <AlertDialogDescription className="text-base">
                Found {parsingErrors.length} error(s) while parsing the Excel file. Please fix these issues and try again.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="px-6 py-4 overflow-y-auto flex-1">
              <div className="space-y-2">
                {parsingErrors.map((error, idx) => (
                  <div key={idx} className="text-sm text-destructive bg-destructive/10 p-2 rounded border border-destructive/20">
                    {error}
                  </div>
                ))}
              </div>
            </div>
            <AlertDialogFooter>
              <AlertDialogAction onClick={() => setShowErrorsDialog(false)}>Close</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </MainLayout>
  );
}

