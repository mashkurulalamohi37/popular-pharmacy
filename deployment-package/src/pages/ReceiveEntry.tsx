import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Plus, Trash2, Wand2 } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { BatchNoScanPopover } from "@/components/stock/BatchNoScanPopover";
import { Combobox } from "@/components/ui/combobox";
import { DatePickerInput, normalizeDateInputValue } from "@/components/ui/date-picker";
import { format } from "date-fns";
import { runFilterReset } from "@/lib/run-filter-reset";

interface BatchEntry {
  batch_no: string;
  receive_qty: string;
  expire_date: string;
  rate: string;
  bonus_qty: string;
  mrp?: string;
}

interface GRNItem {
  id?: string;
  medicine_id: string;
  medicine_name: string;
  unit: string;
  supplier_name: string;
  po_qty?: number;
  remaining_qty?: number;
  /** Unit cost (from PO unit_price) */
  trade_price: number;
  mrp: number;
  sell_price: number;
  discount: number;
  vat: number;
  receive_qty: string;
  free_qty: string;
  batch_no: string;
  batches: BatchEntry[];
  po_item_id?: string;
}

export default function ReceiveEntry() {
  const navigate = useNavigate();
  const [withPO, setWithPO] = useState(true);
  const [grnType, setGrnType] = useState("General Purchase");
  const [selectedPoId, setSelectedPoId] = useState("");
  const [challanNo, setChallanNo] = useState("");
  const [receiveBy, setReceiveBy] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [invoiceAmount, setInvoiceAmount] = useState("");
  const [invoiceDueDate, setInvoiceDueDate] = useState("");
  const [receiveNote, setReceiveNote] = useState("");
  const [items, setItems] = useState<GRNItem[]>([]);
  const [selectedItemIndex, setSelectedItemIndex] = useState<number | null>(null);
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [selectedMedicineId, setSelectedMedicineId] = useState("");
  const [itemCategory, setItemCategory] = useState("");
  const [availableBatches, setAvailableBatches] = useState<any[]>([]);
  
  // Batch modal state
  const [batchNo, setBatchNo] = useState("");
  const [receiveQty, setReceiveQty] = useState("");
  const [expireDate, setExpireDate] = useState("");
  const [rate, setRate] = useState("");
  const [batchMrp, setBatchMrp] = useState("");
  const [bonusQty, setBonusQty] = useState("");
  const batchInputRef = useRef<HTMLInputElement>(null);

  const queryClient = useQueryClient();

  // Fetch suppliers
  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => {
      const result = await apiClient.get("/purchasing/suppliers?is_active=true");
      return result;
    },
  });

  // Fetch locations
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: async () => {
      const result = await apiClient.get("/inventory/locations?active_only=true");
      return result;
    },
  });

  // Fetch medicines
  const { data: medicines = [] } = useQuery({
    queryKey: ["medicines"],
    queryFn: async () => {
      const result = await apiClient.get("/inventory/medicines?active_only=true&approved_only=true");
      return result;
    },
  });

  const { data: dosageForms = [] } = useQuery<
    Array<{ id: string; name: string; code: string | null }>
  >({
    queryKey: ["dosage-forms", "active"],
    queryFn: () => apiClient.get("/inventory/dosage-forms?active_only=true"),
  });

  // All purchase orders available for GRN (no supplier/location required first)
  const { data: receivablePOs = [], isLoading: loadingReceivablePOs } = useQuery({
    queryKey: ["grn-receivable-purchase-orders"],
    queryFn: () => apiClient.getGrnPurchaseOrders(),
    enabled: withPO,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const poComboboxOptions = useMemo(() => {
    const excluded = new Set(["cancelled", "rejected", "closed"]);
    return receivablePOs
      .filter((po: { status?: string }) => !excluded.has(String(po.status ?? "").toLowerCase()))
      .filter((po: { items?: { remaining_qty?: number }[] }) => {
        const items = po.items;
        if (!items || !Array.isArray(items) || items.length === 0) return true;
        return items.some((item) => Number(item.remaining_qty ?? 0) > 0);
      })
      .map((po: {
        id: string;
        po_number?: string;
        supplier_name?: string;
        location_name?: string;
        status?: string;
        total_amount?: number;
      }) => {
        const number = po.po_number || po.id.slice(0, 8);
        const statusLabel = po.status ? String(po.status) : "draft";
        const amount =
          po.total_amount != null ? ` · ৳${Number(po.total_amount).toFixed(2)}` : "";
        return {
          value: po.id,
          label: `${number} — ${po.supplier_name || "Supplier"} @ ${po.location_name || "Location"} (${statusLabel})${amount}`,
        };
      });
  }, [receivablePOs]);

  const handlePoSelect = useCallback(
    (poId: string) => {
      setSelectedPoId(poId);
      setItems([]);
      if (!poId) return;
      const po = receivablePOs.find((p: { id: string }) => p.id === poId);
      if (po) {
        if (po.location_id) setReceiveBy(String(po.location_id));
        if (po.supplier_id) setSupplierId(String(po.supplier_id));
      }
    },
    [receivablePOs]
  );

  const { data: selectedPO } = useQuery({
    queryKey: ["grn-purchase-order", selectedPoId],
    queryFn: () => apiClient.getGrnPurchaseOrder(selectedPoId),
    enabled: !!selectedPoId && withPO,
  });

  // Load PO items when PO is selected
  useEffect(() => {
    if (selectedPO && selectedPO.items) {
      const supplier = suppliers.find((s: any) => s.id === selectedPO.supplier_id);
      const poItems: GRNItem[] = selectedPO.items
        .map((item: any) => {
          // Calculate remaining quantity (ordered - received)
          const remainingQty = (item.quantity_ordered || 0) - (item.quantity_received || 0);
          
          return {
            medicine_id: item.medicine_id || "",
            medicine_name: item.medicine_name || "",
            unit: item.medicine_unit || "Piece",
            supplier_name: supplier?.company_name || "",
            po_qty: item.quantity_ordered || 0,
            remaining_qty: Math.max(0, remainingQty), // Ensure non-negative
            trade_price: Number(item.unit_price) || 0,
            mrp: Number(item.mrp) || 0,
            sell_price: Number(item.sell_price) || 0,
            discount: Number(item.discount_amount ?? item.discount ?? 0) || 0,
            vat: Number(item.vat_amount ?? item.vat ?? 0) || 0,
            receive_qty: "0", // User will enter this
            free_qty: "0",
            batch_no: "",
            batches: [],
            po_item_id: item.id,
          };
        })
        .filter((item: GRNItem) => item.remaining_qty > 0); // Only show items with remaining quantity
      
      // Update unit from medicine data if available
      poItems.forEach((item) => {
        const medicine = medicines.find((m: any) => m.id === item.medicine_id);
        if (medicine && medicine.unit) {
          item.unit = medicine.unit;
        }
      });
      
      setItems(poItems);
      toast.success(`Loaded ${poItems.length} item(s) from PO ${selectedPO.po_number}`);
    } else if (selectedPoId && !selectedPO) {
      setItems([]);
    }
  }, [selectedPO, selectedPoId, suppliers, medicines]);

  // Add item (for Without PO)
  const addItem = (medicine?: any) => {
    if (!supplierId) {
      toast.error("Please select a supplier first");
      return;
    }
    const supplier = suppliers.find((s: any) => s.id === supplierId);
    const newItem: GRNItem = {
      medicine_id: medicine?.id || "",
      medicine_name: medicine?.name || "",
      unit: medicine?.unit || "Piece",
      supplier_name: supplier?.company_name || "",
      trade_price: 0,
      mrp: 0,
      sell_price: 0,
      discount: 0,
      vat: 0,
      receive_qty: "0",
      free_qty: "0",
      batch_no: "",
      batches: [],
    };
    setItems([...items, newItem]);
  };

  // Remove item
  const removeItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index));
  };

  // Fetch available batches for a medicine (FIFO - by expiry date)
  const fetchAvailableBatches = async (medicineId: string, locationId: string) => {
    try {
      if (!medicineId || !locationId) return [];
      const batches = await apiClient.get(
        `/inventory/batches?medicine_id=${medicineId}&location_id=${locationId}&quantity_gt=0&order=expiry_date`
      );
      // Sort by expiry date ascending (FIFO - earliest expiry first)
      return (batches || []).sort((a: any, b: any) => {
        const dateA = a.expiry_date ? new Date(a.expiry_date).getTime() : 0;
        const dateB = b.expiry_date ? new Date(b.expiry_date).getTime() : 0;
        return dateA - dateB;
      });
    } catch (error) {
      console.error("Error fetching batches:", error);
      return [];
    }
  };

  // Open batch modal
  const openBatchModal = async (index: number) => {
    setSelectedItemIndex(index);
    const item = items[index];
    setBatchNo(item.batch_no || "");
    // Set default receive qty to remaining qty if from PO, otherwise 0
    const defaultReceiveQty = withPO && item.remaining_qty ? item.remaining_qty.toString() : (item.receive_qty || "0");
    setReceiveQty(defaultReceiveQty);
    setExpireDate(normalizeDateInputValue(item.expire_date));
    setRate(item.trade_price != null ? String(item.trade_price) : "");
    setBatchMrp(item.mrp != null && item.mrp > 0 ? String(item.mrp) : "");
    setBonusQty(item.free_qty || "0");
    
    // Fetch available batches in FIFO order
    if (item.medicine_id && receiveBy) {
      const batches = await fetchAvailableBatches(item.medicine_id, receiveBy);
      setAvailableBatches(batches);
    } else {
      setAvailableBatches([]);
    }
    
    setBatchModalOpen(true);
  };

  // Generate batch number from expiry date
  const generateBatchNumberFromExpiry = async (expiryDate: string): Promise<string> => {
    try {
      const response = await apiClient.post("/stock/generate-batch-number", { expiry_date: expiryDate });
      return response.batch_number || "";
    } catch (error) {
      console.error("Error generating batch number:", error);
      // Fallback: simple format based on date
      const date = new Date(expiryDate);
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const year = String(date.getFullYear()).slice(-2);
      return `B${Date.now().toString().slice(-8)}${month}${year}`;
    }
  };

  const suggestBatchFromExpiry = async () => {
    if (!expireDate?.trim()) {
      toast.error("Set expiry date first, then use Suggest if you want a system-style batch number.");
      return;
    }
    const generated = await generateBatchNumberFromExpiry(expireDate);
    if (generated) setBatchNo(generated);
  };

  // Remove batch auto-generation on expiry change — user enters batch; Suggest is optional.
  // Remove batch from item
  const removeBatch = (itemIndex: number, batchIndex: number) => {
    const updatedItems = [...items];
    if (updatedItems[itemIndex].batches) {
      updatedItems[itemIndex].batches = updatedItems[itemIndex].batches.filter(
        (_: BatchEntry, idx: number) => idx !== batchIndex
      );
      setItems(updatedItems);
      toast.success("Batch removed");
    }
  };

  /** Returns true when a batch row was added to the line item. */
  const addBatch = (): boolean => {
    if (selectedItemIndex === null) return false;
    const index = selectedItemIndex;
    if (!batchNo?.trim() || !expireDate || !receiveQty || !rate) {
      toast.error("Please fill all required batch fields (batch cannot be empty)");
      return false;
    }

    const newBatch: BatchEntry = {
      batch_no: batchNo.trim(),
      receive_qty: receiveQty,
      expire_date: expireDate,
      rate: rate,
      bonus_qty: bonusQty,
      mrp: batchMrp.trim() || rate,
    };

    const updatedItems = [...items];
    updatedItems[index] = {
      ...updatedItems[index],
      batches: [...(updatedItems[index].batches || []), newBatch],
    };

    setItems(updatedItems);
    setBatchNo("");
    setReceiveQty("0");
    setExpireDate("");
    setRate("");
    setBatchMrp("");
    setBonusQty("0");
    toast.success("Batch added successfully");
    return true;
  };

  const isBatchEntryFormEmpty = () =>
    !batchNo?.trim() &&
    !expireDate?.trim() &&
    (!receiveQty?.trim() || receiveQty === "0") &&
    !rate?.trim();

  const isBatchEntryFormComplete = () =>
    Boolean(batchNo?.trim() && expireDate && receiveQty && rate);

  /** Save any pending row, then close — does not require the empty form if batches exist. */
  const addAllBatches = () => {
    if (selectedItemIndex === null) {
      setBatchModalOpen(false);
      return;
    }

    const existingCount = items[selectedItemIndex]?.batches?.length ?? 0;

    if (isBatchEntryFormComplete()) {
      if (!addBatch()) return;
    } else if (!isBatchEntryFormEmpty()) {
      toast.error("Please fill all required batch fields (batch cannot be empty)");
      return;
    } else if (existingCount === 0) {
      toast.error("Add at least one batch using + before continuing.");
      return;
    }

    setBatchModalOpen(false);
    resetBatchModal();
  };

  // Reset batch modal
  const resetBatchModal = () => {
    setBatchNo("");
    setReceiveQty("0");
    setExpireDate("");
    setRate("");
    setBatchMrp("");
    setBonusQty("0");
    // Don't reset selectedItemIndex here - keep it so table stays visible
  };

  // Update item field
  const updateItemField = (index: number, field: keyof GRNItem, value: any) => {
    const updatedItems = [...items];
    updatedItems[index] = { ...updatedItems[index], [field]: value };
    setItems(updatedItems);
  };

  // Create GRN mutation
  const createGRNMutation = useMutation({
    mutationFn: async () => {
      if (!supplierId || !receiveBy) {
        throw new Error("Supplier and Receive By are required");
      }
      if (withPO && !selectedPoId) {
        throw new Error("PO No is required when receiving with PO");
      }
      if (!withPO && !receiveNote) {
        throw new Error("Receive Note is required when receiving without PO");
      }
      if (items.length === 0) {
        throw new Error("Please add at least one item");
      }

      // Validate all items have batches
      for (const item of items) {
        if (!item.batches || item.batches.length === 0) {
          throw new Error(`Please add batch details for ${item.medicine_name || "item"}`);
        }
      }

      const locationId = receiveBy; // Assuming receiveBy is location ID
      const poId = withPO && selectedPO ? selectedPO.id : null;

      const payload = {
        grn_type: grnType,
        purchase_order_id: poId,
        challan_no: challanNo,
        receive_by: receiveBy,
        location_id: locationId,
        supplier_id: supplierId,
        supplier_invoice_no: supplierInvoiceNo,
        invoice_date: invoiceDate,
        invoice_amount: (() => {
          if (!withPO || !invoiceAmount.trim()) return null;
          const n = parseFloat(invoiceAmount);
          return Number.isFinite(n) ? n : null;
        })(),
        invoice_due_date: withPO && invoiceDueDate ? invoiceDueDate : null,
        receive_note: receiveNote,
        items: items.map((item) => ({
          medicine_id: item.medicine_id,
          po_item_id: item.po_item_id,
          trade_price: item.trade_price,
          mrp: item.mrp,
          sell_price: item.sell_price,
          discount: item.discount,
          vat: item.vat,
          batches: item.batches.map((batch) => ({
            batch_no: batch.batch_no,
            receive_qty: batch.receive_qty,
            expire_date: batch.expire_date,
            rate: batch.rate,
            mrp: batch.mrp || batch.rate,
            bonus_qty: batch.bonus_qty,
            free_qty: batch.bonus_qty,
          })),
        })),
      };

      const result = await apiClient.post("/stock/grn", payload);
      return result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["grns"] });
      queryClient.invalidateQueries({ queryKey: ["grn"] });
      queryClient.invalidateQueries({ queryKey: ["inventory-batches"] });
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      queryClient.invalidateQueries({ queryKey: ["grn-receivable-purchase-orders"] });
      toast.success("GRN created successfully");
      resetForm();
      // Navigate to receive list after successful creation
      setTimeout(() => {
        navigate("/receive-list");
      }, 1000);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to create GRN");
    },
  });

  // Reset form
  const resetForm = () => {
    setWithPO(true);
    setGrnType("General Purchase");
    setSelectedPoId("");
    setChallanNo("");
    setReceiveBy("");
    setSupplierId("");
    setSupplierInvoiceNo("");
    setInvoiceDate("");
    setInvoiceAmount("");
    setInvoiceDueDate("");
    setReceiveNote("");
    setItems([]);
    resetBatchModal();
  };

  // Get selected item for batch modal
  const selectedItem = selectedItemIndex !== null ? items[selectedItemIndex] : null;

  return (
    <MainLayout title="Receive Entry" subtitle="Goods Receipt Note (GRN)">
      <div className="space-y-6">
        {/* GRN Details Form */}
        <div className="card-elevated p-6 space-y-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
            <div className="space-y-2 min-w-[200px]">
              <Label className="text-sm font-medium">PO selection *</Label>
              <RadioGroup
                value={withPO ? "with" : "without"}
                onValueChange={(v) => {
                  const nextWithPo = v === "with";
                  setWithPO(nextWithPo);
                  if (!nextWithPo) {
                    setSelectedPoId("");
                    setItems([]);
                  }
                }}
                className="flex flex-wrap gap-4"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="with" id="with-po" />
                  <Label htmlFor="with-po" className="font-normal cursor-pointer">
                    With PO
                  </Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="without" id="without-po" />
                  <Label htmlFor="without-po" className="font-normal cursor-pointer">
                    Without PO
                  </Label>
                </div>
              </RadioGroup>
            </div>
            <div className="space-y-2 w-full sm:w-56">
              <Label className="text-sm font-medium">GRN type *</Label>
              <Select value={grnType} onValueChange={setGrnType}>
                <SelectTrigger className="h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="General Purchase">General Purchase</SelectItem>
                  <SelectItem value="Emergency">Emergency</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {withPO && (
              <div className="space-y-2 min-w-0">
                <Label className="text-sm font-medium">PO no *</Label>
                <Combobox
                  options={poComboboxOptions}
                  value={selectedPoId}
                  onValueChange={handlePoSelect}
                  placeholder={
                    loadingReceivablePOs ? "Loading purchase orders…" : "Select PO number"
                  }
                  searchPlaceholder="Search by PO no, supplier, or location…"
                  emptyText={
                    loadingReceivablePOs
                      ? "Loading…"
                      : "No open purchase orders. Create and submit a PO first."
                  }
                  disabled={loadingReceivablePOs}
                  displayValue={(id) => {
                    const po = receivablePOs.find((p: { id: string }) => p.id === id);
                    return po?.po_number || id.slice(0, 8);
                  }}
                  onOpenChange={(open) => {
                    if (open) {
                      void queryClient.invalidateQueries({
                        queryKey: ["grn-receivable-purchase-orders"],
                      });
                    }
                  }}
                />
              </div>
            )}

            <div className="space-y-2 min-w-0">
              <Label className="text-sm font-medium">Receive by *</Label>
              <Select value={receiveBy} onValueChange={setReceiveBy}>
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="Select store / location" />
                </SelectTrigger>
                <SelectContent>
                  {locations.map((loc: any) => (
                    <SelectItem key={loc.id} value={loc.id}>
                      {loc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 min-w-0">
              <Label className="text-sm font-medium">Supplier *</Label>
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="Select supplier" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((supplier: any) => (
                    <SelectItem key={supplier.id} value={supplier.id}>
                      {supplier.company_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-medium">Challan no *</Label>
              <Input
                className="h-10"
                value={challanNo}
                onChange={(e) => setChallanNo(e.target.value)}
                placeholder="Challan number"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-medium">Supplier invoice no</Label>
              <Input
                className="h-10"
                value={supplierInvoiceNo}
                onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                placeholder="Invoice number"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-medium">Invoice date</Label>
              <DatePickerInput
                value={invoiceDate}
                onChange={setInvoiceDate}
                placeholder="Select invoice date"
                className="h-10"
              />
            </div>

            {withPO && (
              <>
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Invoice amount</Label>
                  <Input
                    className="h-10"
                    type="number"
                    min={0}
                    step="0.01"
                    value={invoiceAmount}
                    onChange={(e) => setInvoiceAmount(e.target.value)}
                    placeholder="Total on supplier invoice"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Invoice due date</Label>
                  <DatePickerInput
                    value={invoiceDueDate}
                    onChange={setInvoiceDueDate}
                    placeholder="Select due date"
                    className="h-10"
                  />
                </div>
              </>
            )}

            {!withPO && (
              <div className="space-y-2 sm:col-span-2 lg:col-span-3 xl:col-span-4">
                <Label className="text-sm font-medium">Receive note (without PO) *</Label>
                <Input
                  className="h-10"
                  value={receiveNote}
                  onChange={(e) => setReceiveNote(e.target.value)}
                  placeholder="Receive note"
                />
              </div>
            )}
          </div>
        </div>

        {/* Item Addition (for Without PO) */}
        {!withPO && (
          <div className="card-elevated p-4">
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label>Dosage Form</Label>
                <Select value={itemCategory} onValueChange={setItemCategory}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select dosage form" />
                  </SelectTrigger>
                  <SelectContent>
                    {dosageForms
                      .filter((form: any) => form.is_active !== false)
                      .map((form: any) => (
                        <SelectItem key={form.id} value={form.name}>
                          {form.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Item Name *</Label>
                <Select 
                  value={selectedMedicineId}
                  onValueChange={(value) => {
                    setSelectedMedicineId(value);
                    const medicine = medicines.find((m: any) => m.id === value);
                    if (medicine) {
                      addItem(medicine);
                      setSelectedMedicineId(""); // Reset dropdown after selection
                      setItemCategory(""); // Reset category after selection
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select item" />
                  </SelectTrigger>
                  <SelectContent>
                    {medicines.map((medicine: any) => (
                      <SelectItem key={medicine.id} value={medicine.id}>
                        {medicine.name} {medicine.barcode ? `(${medicine.barcode})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-end">
                <Button 
                  onClick={() => {
                    if (selectedMedicineId) {
                      const medicine = medicines.find((m: any) => m.id === selectedMedicineId);
                      if (medicine) {
                        addItem(medicine);
                        setSelectedMedicineId(""); // Reset dropdown
                        setItemCategory(""); // Reset category
                      }
                    } else {
                      toast.error("Please select an item first");
                    }
                  }} 
                  className="w-full"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Items Table */}
        <div className="card-elevated overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/20">
            <h3 className="text-sm font-semibold">Products to receive</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Set costing from PO or adjust; batch entry uses trade price and MRP when adding lines.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1280px] table-auto text-sm">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="text-left px-2 py-2.5 text-xs font-semibold text-foreground whitespace-nowrap w-10">
                    SL
                  </th>
                  <th className="text-left px-2 py-2.5 text-xs font-semibold text-foreground w-0">
                    Item
                  </th>
                  <th className="text-left px-2 py-2.5 text-xs font-semibold text-foreground w-px whitespace-nowrap">
                    UoM
                  </th>
                  <th className="text-left px-2 py-2.5 text-xs font-semibold text-foreground w-0 max-w-[12rem]">
                    Supplier
                  </th>
                  {withPO && (
                    <>
                      <th className="text-right px-2 py-2.5 text-xs font-semibold text-foreground whitespace-nowrap">
                        PO qty
                      </th>
                      <th className="text-right px-2 py-2.5 text-xs font-semibold text-foreground whitespace-nowrap">
                        Remaining
                      </th>
                    </>
                  )}
                  <th className="text-right px-2 py-2.5 text-xs font-semibold text-foreground whitespace-nowrap">
                    Trade price
                  </th>
                  <th className="text-right px-2 py-2.5 text-xs font-semibold text-foreground whitespace-nowrap">
                    MRP
                  </th>
                  <th className="text-right px-2 py-2.5 text-xs font-semibold text-foreground whitespace-nowrap">
                    Sell price
                  </th>
                  <th className="text-right px-2 py-2.5 text-xs font-semibold text-foreground whitespace-nowrap">
                    Discount
                  </th>
                  <th className="text-right px-2 py-2.5 text-xs font-semibold text-foreground whitespace-nowrap">
                    VAT
                  </th>
                  <th className="text-right px-2 py-2.5 text-xs font-semibold text-foreground whitespace-nowrap">
                    Recv qty
                  </th>
                  <th className="text-right px-2 py-2.5 text-xs font-semibold text-foreground whitespace-nowrap">
                    Free
                  </th>
                  <th className="text-left px-2 py-2.5 text-xs font-semibold text-foreground min-w-[100px]">
                    Batch
                  </th>
                  <th className="text-center px-2 py-2.5 text-xs font-semibold text-foreground whitespace-nowrap w-[88px]">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={withPO ? 15 : 13}
                      className="p-10 text-center text-muted-foreground text-sm"
                    >
                      {withPO ? "Select a PO to load items" : "Add items to receive"}
                    </td>
                  </tr>
                ) : (
                  items.map((item, index) => (
                    <tr key={index} className="border-b border-border/60 hover:bg-muted/15 align-middle">
                      <td className="px-2 py-2 text-sm text-muted-foreground tabular-nums">
                        {index + 1}
                      </td>
                      <td className="px-2 py-2 w-0 max-w-[min(280px,32vw)] text-sm font-medium leading-tight">
                        <span className="block truncate" title={item.medicine_name}>
                          {item.medicine_name}
                        </span>
                      </td>
                      <td className="px-2 py-2 w-px whitespace-nowrap text-sm text-foreground">
                        {item.unit}
                      </td>
                      <td className="px-2 py-2 w-0 max-w-[12rem] text-sm text-foreground leading-tight">
                        <span className="block truncate" title={item.supplier_name}>
                          {item.supplier_name}
                        </span>
                      </td>
                      {withPO && (
                        <>
                          <td className="px-2 py-2 text-right tabular-nums">{item.po_qty ?? 0}</td>
                          <td className="px-2 py-2 text-right tabular-nums font-medium">
                            {item.remaining_qty ?? 0}
                          </td>
                        </>
                      )}
                      <td className="px-2 py-2">
                        <Input
                          type="number"
                          value={item.trade_price ?? ""}
                          onChange={(e) =>
                            updateItemField(index, "trade_price", parseFloat(e.target.value) || 0)
                          }
                          className="h-8 text-right tabular-nums min-w-[4.5rem] text-xs"
                          step="0.01"
                          min={0}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          type="number"
                          value={item.mrp || ""}
                          onChange={(e) =>
                            updateItemField(index, "mrp", parseFloat(e.target.value) || 0)
                          }
                          className="h-8 text-right tabular-nums min-w-[4.5rem] text-xs"
                          step="0.01"
                          min={0}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          type="number"
                          value={item.sell_price || ""}
                          onChange={(e) =>
                            updateItemField(index, "sell_price", parseFloat(e.target.value) || 0)
                          }
                          className="h-8 text-right tabular-nums min-w-[4.5rem] text-xs"
                          step="0.01"
                          min={0}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          type="number"
                          value={item.discount || ""}
                          onChange={(e) =>
                            updateItemField(index, "discount", parseFloat(e.target.value) || 0)
                          }
                          className="h-8 text-right tabular-nums min-w-[4rem] text-xs"
                          step="0.01"
                          min={0}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          type="number"
                          value={item.vat || ""}
                          onChange={(e) =>
                            updateItemField(index, "vat", parseFloat(e.target.value) || 0)
                          }
                          className="h-8 text-right tabular-nums min-w-[4rem] text-xs"
                          step="0.01"
                          min={0}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          type="number"
                          value={
                            item.batches?.reduce(
                              (sum: number, b: BatchEntry) =>
                                sum + parseFloat(b.receive_qty || "0"),
                              0
                            ) || item.receive_qty || "0"
                          }
                          disabled
                          className="h-8 text-right tabular-nums min-w-[4rem] text-xs bg-muted/50"
                          title="From batches"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          type="number"
                          value={
                            item.batches?.reduce(
                              (sum: number, b: BatchEntry) =>
                                sum + parseFloat(b.bonus_qty || "0"),
                              0
                            ) || item.free_qty || "0"
                          }
                          disabled
                          className="h-8 text-right tabular-nums min-w-[4rem] text-xs bg-muted/50"
                          title="From batches"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Input
                          value={
                            item.batches
                              ?.map((b: BatchEntry) => b.batch_no)
                              .filter(Boolean)
                              .join(", ") ||
                            item.batch_no ||
                            ""
                          }
                          disabled
                          className="h-8 text-xs bg-muted/50"
                          placeholder="—"
                        />
                      </td>
                      <td className="px-2 py-2 text-center">
                        <div className="flex items-center justify-center gap-0.5">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => openBatchModal(index)}
                            title="Add batch"
                          >
                            <Plus className="h-4 w-4 text-green-600" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => removeItem(index)}
                            title="Remove line"
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex justify-end gap-4">
          <Button type="button" variant="outline" onClick={() => runFilterReset(resetForm)}>
            Reset
          </Button>
          <Button
            onClick={() => createGRNMutation.mutate()}
            disabled={createGRNMutation.isPending}
          >
            {createGRNMutation.isPending ? "Saving..." : "Save"}
          </Button>
        </div>
      </div>

      {/* Batch Entry Modal */}
      <Dialog open={batchModalOpen} onOpenChange={setBatchModalOpen}>
        <DialogContent className="max-w-6xl max-h-[90vh] overflow-hidden flex flex-col p-0">
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30 flex-shrink-0">
            <DialogTitle className="text-xl font-semibold">
              {selectedItem
                ? `${selectedItem.medicine_name} :: (Receive Qty: ${selectedItem.batches?.reduce((sum: number, b: BatchEntry) => sum + parseFloat(b.receive_qty || "0"), 0) || selectedItem.receive_qty || 0})`
                : "Add Batch"}
            </DialogTitle>
            <DialogDescription className="text-base">Enter batch details for this item</DialogDescription>
          </DialogHeader>

          <div className="px-6 py-6 overflow-y-auto flex-1 min-h-0">
          <div className="space-y-4">
            {/* Available Batches Section (FIFO) */}
            {availableBatches.length > 0 && (
              <div className="space-y-2">
                <Label className="text-sm font-semibold">Available Batches (FIFO - Earliest Expiry First)</Label>
                <div className="border rounded-lg divide-y max-h-48 overflow-y-auto bg-muted/20">
                  {availableBatches.map((batch: any, idx: number) => (
                    <div
                      key={batch.id || idx}
                      className="flex items-center justify-between p-3 hover:bg-muted/50 cursor-pointer transition-colors"
                      onClick={() => {
                        setBatchNo(batch.batch_number || "");
                        setExpireDate(normalizeDateInputValue(batch.expiry_date));
                        setRate(batch.trade_price?.toString() || batch.mrp?.toString() || "");
                        setBatchMrp(batch.mrp != null ? String(batch.mrp) : "");
                        if (batch.quantity) {
                          setReceiveQty(batch.quantity.toString());
                        }
                      }}
                    >
                      <div className="flex-1">
                        <p className="font-medium text-sm">Batch: {batch.batch_number || "N/A"}</p>
                        <p className="text-xs text-muted-foreground">
                          Available Qty: {batch.quantity || 0} | Expiry: {batch.expiry_date ? format(new Date(batch.expiry_date), "dd/MM/yyyy") : "N/A"} | Rate: ৳{Number(batch.trade_price || batch.mrp || 0).toFixed(2)}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          setBatchNo(batch.batch_number || "");
                          setExpireDate(normalizeDateInputValue(batch.expiry_date));
                          setRate(batch.trade_price?.toString() || batch.mrp?.toString() || "");
                          setBatchMrp(batch.mrp != null ? String(batch.mrp) : "");
                          if (batch.quantity) {
                            setReceiveQty(batch.quantity.toString());
                          }
                        }}
                      >
                        Select
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            
            {availableBatches.length === 0 && selectedItem && (
              <div className="text-sm text-muted-foreground p-3 bg-muted/20 rounded-lg">
                No available batches found. You can create a new batch manually below.
              </div>
            )}

            {/* Manual batch entry — single row; SL shown in table after add */}
            <div className="overflow-x-auto pb-1">
              <div className="flex flex-wrap items-start gap-3">
                <div className="w-[9rem] shrink-0 space-y-1.5">
                  <Label className="text-xs font-medium">Batch *</Label>
                  <Input
                    ref={batchInputRef}
                    className="h-10 text-sm"
                    value={batchNo}
                    onChange={(e) => setBatchNo(e.target.value)}
                    placeholder="Batch no."
                    required
                    autoComplete="off"
                  />
                  <div className="flex items-center justify-start gap-1 pt-0.5">
                    <BatchNoScanPopover
                      batchInputRef={batchInputRef}
                      onApply={(raw) => setBatchNo(raw.trim())}
                      iconOnly
                      triggerClassName="h-8 w-8"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      disabled={!expireDate?.trim()}
                      title="Suggest batch from expiry"
                      onClick={() => void suggestBatchFromExpiry()}
                    >
                      <Wand2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="w-[5.5rem] shrink-0 space-y-1.5">
                  <Label className="text-xs font-medium whitespace-nowrap">Receive qty *</Label>
                  <Input
                    className="h-10"
                    type="number"
                    value={receiveQty}
                    onChange={(e) => setReceiveQty(e.target.value)}
                    placeholder="0"
                    min={0}
                  />
                </div>

                <div className="w-[9.5rem] shrink-0 space-y-1.5">
                  <Label className="text-xs font-medium whitespace-nowrap">Expiry *</Label>
                  <DatePickerInput
                    value={expireDate}
                    onChange={setExpireDate}
                    placeholder="dd/mm/yyyy"
                    className="h-10 w-full"
                  />
                </div>

                <div className="w-[5.25rem] shrink-0 space-y-1.5">
                  <Label className="text-xs font-medium whitespace-nowrap">Trade price *</Label>
                  <Input
                    className="h-10 px-2 text-sm"
                    type="number"
                    value={rate}
                    onChange={(e) => setRate(e.target.value)}
                    placeholder="0"
                    step="0.01"
                    min={0}
                  />
                </div>

                <div className="w-[5.25rem] shrink-0 space-y-1.5">
                  <Label className="text-xs font-medium">MRP</Label>
                  <Input
                    className="h-10 px-2 text-sm"
                    type="number"
                    value={batchMrp}
                    onChange={(e) => setBatchMrp(e.target.value)}
                    placeholder="0"
                    step="0.01"
                    min={0}
                  />
                </div>

                <div className="w-[5.5rem] shrink-0 space-y-1.5">
                  <Label className="text-xs font-medium whitespace-nowrap">Free / bonus</Label>
                  <Input
                    className="h-10 px-2"
                    type="number"
                    value={bonusQty}
                    onChange={(e) => setBonusQty(e.target.value)}
                    placeholder="0"
                    min={0}
                  />
                </div>

                <Button
                  onClick={addBatch}
                  className="mt-[26px] h-10 w-10 shrink-0"
                  type="button"
                  size="icon"
                  title="Add batch line"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>

          {/* Batch List Table */}
          {selectedItem && selectedItem.batches && selectedItem.batches.length > 0 && (
            <div className="border rounded-lg overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/30">
                    <th className="text-left p-3 text-sm font-medium">Sl</th>
                    <th className="text-left p-3 text-sm font-medium">Batch</th>
                    <th className="text-left p-3 text-sm font-medium">Receive Qty.</th>
                    <th className="text-left p-3 text-sm font-medium">Expire Date</th>
                    <th className="text-left p-3 text-sm font-medium">Trade price</th>
                    <th className="text-left p-3 text-sm font-medium">MRP</th>
                    <th className="text-left p-3 text-sm font-medium">Bonus/Free Qty.</th>
                    <th className="text-center p-3 text-sm font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedItem.batches.map((batch, idx) => (
                    <tr key={idx} className="border-b hover:bg-muted/20">
                      <td className="p-3">{idx + 1}</td>
                      <td className="p-3">{batch.batch_no}</td>
                      <td className="p-3">{batch.receive_qty}</td>
                      <td className="p-3">{format(new Date(batch.expire_date), "yyyy-MM-dd")}</td>
                      <td className="p-3">{batch.rate}</td>
                      <td className="p-3">{batch.mrp ?? "—"}</td>
                      <td className="p-3">{batch.bonus_qty || "0"}</td>
                      <td className="p-3 text-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            if (selectedItemIndex !== null) {
                              removeBatch(selectedItemIndex, idx);
                            }
                          }}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </div>
          </div>

          <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20 flex-shrink-0 flex gap-3">
            <Button variant="outline" onClick={() => setBatchModalOpen(false)} className="h-11 text-base">
              Close
            </Button>
            <Button onClick={addAllBatches} className="h-11 text-base">
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}

