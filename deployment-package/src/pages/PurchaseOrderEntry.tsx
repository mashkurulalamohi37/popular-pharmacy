import { useState, useMemo, useLayoutEffect, useRef, useEffect } from "react";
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
import { Plus, Trash2, Loader2 } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { dateFromPoRecord, parsePoNotes } from "@/utils/po-notes";
import {
  PurchasePaymentSection,
  type PurchasePaymentState,
} from "@/components/purchasing/PurchasePaymentSection";

interface Location {
  id: string;
  name: string;
}

interface Supplier {
  id: string;
  company_name: string;
}

interface Medicine {
  id: string;
  name: string;
  barcode?: string;
  category?: string;
  unit?: string;
  manufacturer?: string;
}

type PoDiscountType = "none" | "fixed" | "percentage";
type PoVatType = "none" | "fixed" | "percentage";

/** Same rules as direct purchase: discount on gross, VAT on amount after discount. */
function computePoLineFinancials(input: {
  quantity: number;
  tradePrice: number;
  discountType: PoDiscountType;
  discountValue: number;
  vatType: PoVatType;
  vatValue: number;
}): { discount_amount: number; vat_amount: number; line_total: number } {
  const q = Math.max(0, Number(input.quantity) || 0);
  const cp = Math.max(0, Number(input.tradePrice) || 0);
  const base = Number((q * cp).toFixed(4));
  let disc = 0;
  if (input.discountType === "percentage") {
    const pct = Math.max(0, Number(input.discountValue) || 0);
    disc = Number(((base * pct) / 100).toFixed(4));
  } else if (input.discountType === "fixed") {
    disc = Math.max(0, Number(input.discountValue) || 0);
    if (disc > base) disc = base;
  }
  const afterDisc = Number(Math.max(0, base - disc).toFixed(4));
  let vat = 0;
  if (input.vatType === "percentage") {
    const pct = Math.max(0, Number(input.vatValue) || 0);
    vat = Number(((afterDisc * pct) / 100).toFixed(4));
  } else if (input.vatType === "fixed") {
    vat = Math.max(0, Number(input.vatValue) || 0);
  }
  const line_total = Number((afterDisc + vat).toFixed(4));
  return { discount_amount: disc, vat_amount: vat, line_total };
}

interface POItem {
  medicineId: string;
  medicineName: string;
  uom: string;
  packSize: string;
  stockQty: number;
  orderQty: number;
  freeQty: number;
  tradePrice: number;
  mrp: number;
  amount: number;
  vat: number;
  discount: number;
  totalAmount: number;
  discountType: PoDiscountType;
  discountInput: number;
  vatType: PoVatType;
  vatInput: number;
  supplierId: string;
  supplierName: string;
}

function mapApiItemsToPoDrafts(apiItems: any[], headerSupplierId: string): POItem[] {
  return (apiItems || []).map((it) => {
    const qty = Number(it.quantity_ordered) || 0;
    const cp = Number(it.unit_price) || 0;
    const amount = Number((qty * cp).toFixed(4));
    const vat = Number(it.vat_amount) || 0;
    const discount = Number(it.discount_amount) || 0;
    const totalAmount =
      it.line_total != null ? Number(it.line_total) : Number((amount + vat - discount).toFixed(4));
    return {
      medicineId: String(it.medicine_id),
      medicineName: String(it.medicine_name || ""),
      uom: "",
      packSize: "",
      stockQty: 0,
      orderQty: qty,
      freeQty: Number(it.free_qty) || 0,
      tradePrice: cp,
      mrp: it.mrp != null ? Number(it.mrp) : 0,
      amount,
      vat,
      discount,
      totalAmount,
      discountType: discount > 0 ? "fixed" : "none",
      discountInput: discount,
      vatType: vat > 0 ? "fixed" : "none",
      vatInput: vat,
      supplierId: headerSupplierId,
      supplierName: "",
    };
  });
}

function buildOrderPayload(
  locationId: string,
  supplierId: string,
  poDate: string,
  deliveryDate: string,
  poExpireDate: string,
  purchaseType: string,
  poComments: string,
  payment: PurchasePaymentState,
  items: POItem[]
) {
  const amountPaid = Math.max(0, parseFloat(String(payment.amountPaid).replace(/,/g, "")) || 0);
  return {
    supplier_id: supplierId,
    location_id: locationId,
    po_date: poDate,
    delivery_date: deliveryDate,
    po_expire_date: poExpireDate,
    purchase_type: purchaseType || null,
    payment_method: payment.paymentMethod || "cash",
    amount_paid: amountPaid,
    notes: poComments || null,
    items: items.map((item) => ({
      medicine_id: item.medicineId,
      medicine_name: item.medicineName,
      quantity_ordered: item.orderQty,
      free_qty: item.freeQty,
      unit_price: item.tradePrice,
      mrp: item.mrp > 0 ? item.mrp : null,
      vat: item.vat,
      vat_amount: item.vat,
      vat_type: item.vatType,
      vat_value: item.vatType === "none" ? 0 : item.vatInput,
      discount: item.discount,
      discount_amount: item.discount,
      discount_type: item.discountType === "none" ? "fixed" : item.discountType,
      discount_value: item.discountType === "none" ? 0 : item.discountInput,
      pack_size: item.packSize ? parseInt(item.packSize, 10) : null,
      supplier_id: item.supplierId || null,
    })),
  };
}

export default function PurchaseOrderEntry() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get("edit")?.trim() || null;
  const isEditMode = Boolean(editId);
  const [editHydrated, setEditHydrated] = useState(false);
  const lastHydratedEditIdRef = useRef<string | null>(null);
  const [poNumber, setPoNumber] = useState("");
  
  // Form state
  const [locationId, setLocationId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [poDate, setPoDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [deliveryDate, setDeliveryDate] = useState("");
  const [purchaseType, setPurchaseType] = useState("cash");
  const [poComments, setPoComments] = useState("");
  const [poExpireDate, setPoExpireDate] = useState("");
  const [payment, setPayment] = useState<PurchasePaymentState>({
    paymentMethod: "cash",
    amountPaid: "",
  });

  // Item form state
  const [itemName, setItemName] = useState("");
  const [selectedMedicineId, setSelectedMedicineId] = useState<string | null>(null);
  const [uom, setUom] = useState("");
  const [currentStock, setCurrentStock] = useState("");
  const [purchaseQty, setPurchaseQty] = useState("");
  const [freeQtyInput, setFreeQtyInput] = useState("");
  const [discountType, setDiscountType] = useState<PoDiscountType>("none");
  const [discountValue, setDiscountValue] = useState("");
  const [vatType, setVatType] = useState<PoVatType>("none");
  const [vatValue, setVatValue] = useState("");
  const [tradePrice, setCostPrice] = useState("");
  const [mrp, setMrp] = useState("");
  const [itemSupplierId, setItemSupplierId] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [items, setItems] = useState<POItem[]>([]);

  // Fetch data
  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data: suppliers = [] } = useQuery<Supplier[]>({
    queryKey: ["suppliers"],
    queryFn: () => apiClient.getSuppliers(),
  });

  const { data: medicines = [] } = useQuery<Medicine[]>({
    queryKey: ["medicines", "approved"],
    queryFn: async () => {
      const data = await apiClient.get<any[]>("/inventory/medicines?active_only=true&approved_only=true");
      return data;
    },
  });

  const {
    data: existingPo,
    isLoading: loadingEdit,
    isError: loadEditError,
  } = useQuery({
    queryKey: ["purchase-order", editId],
    queryFn: () => apiClient.getPurchaseOrder(editId!),
    enabled: !!editId,
  });

  // Get current stock for selected medicine
  const { data: batches = [] } = useQuery({
    queryKey: ["batches", selectedMedicineId],
    queryFn: async () => {
      if (!selectedMedicineId) return [];
      const data = await apiClient.get<any[]>("/inventory/batches?approved_only=true");
      return data.filter((b: any) => b.medicine_id === selectedMedicineId);
    },
    enabled: !!selectedMedicineId,
  });

  const selectedMedicine = medicines.find(m => m.id === selectedMedicineId);
  const currentStockValue = useMemo(() => {
    if (!selectedMedicineId || batches.length === 0) return 0;
    return batches.reduce((sum: number, b: any) => sum + (b.quantity || 0), 0);
  }, [batches, selectedMedicineId]);

  // Filter medicines for dropdown
  useLayoutEffect(() => {
    if (!editId) {
      lastHydratedEditIdRef.current = null;
      setEditHydrated(false);
      return;
    }
    if (!existingPo) {
      setEditHydrated(false);
      return;
    }
    if (String(existingPo.status).toLowerCase() !== "draft") {
      toast.error("Only draft purchase orders can be edited");
      navigate("/purchasing/purchase-orders", { replace: true });
      return;
    }
    if (lastHydratedEditIdRef.current === editId) return;

    const { userNotes, meta } = parsePoNotes(existingPo.notes);
    const supplier = String(existingPo.supplier_id || "");
    lastHydratedEditIdRef.current = editId;
    setPoNumber(existingPo.po_number || "");
    setLocationId(String(existingPo.location_id || ""));
    setSupplierId(supplier);
    setPoDate(
      dateFromPoRecord(meta.po_date, existingPo.created_at) ||
        new Date().toISOString().slice(0, 10)
    );
    setDeliveryDate(
      dateFromPoRecord(meta.delivery_date, existingPo.expected_date)
    );
    setPoExpireDate(dateFromPoRecord(meta.po_expire_date, null));
    setPurchaseType(meta.purchase_type ? String(meta.purchase_type) : "cash");
    setPayment({
      paymentMethod: meta.payment_method ? String(meta.payment_method) : "cash",
      amountPaid: String(existingPo.amount_paid ?? 0),
    });
    setPoComments(userNotes);
    setItems(mapApiItemsToPoDrafts(existingPo.items, supplier));
    setEditHydrated(true);
  }, [editId, existingPo, navigate]);

  useEffect(() => {
    if (!loadEditError || !editId) return;
    toast.error("Could not load this purchase order for editing.");
    navigate("/purchasing/purchase-orders", { replace: true });
  }, [loadEditError, editId, navigate]);

  useEffect(() => {
    if (!supplierId || suppliers.length === 0 || items.length === 0) return;
    const headerName = suppliers.find((s) => s.id === supplierId)?.company_name || "";
    setItems((prev) =>
      prev.map((row) => ({
        ...row,
        supplierId: row.supplierId || supplierId,
        supplierName:
          row.supplierName ||
          suppliers.find((s) => s.id === (row.supplierId || supplierId))?.company_name ||
          headerName,
      }))
    );
  }, [supplierId, suppliers, editHydrated]);

  const filteredMedicines = useMemo(() => {
    if (!itemName) return [];
    const searchTerm = itemName.toLowerCase();
    return medicines.filter(m => 
      m.name.toLowerCase().includes(searchTerm) ||
      (m.barcode && m.barcode.toLowerCase().includes(searchTerm))
    ).slice(0, 10);
  }, [itemName, medicines]);

  // Calculate totals
  const totals = useMemo(() => {
    const totalAmount = items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const totalVat = items.reduce((sum, item) => sum + Number(item.vat || 0), 0);
    const totalDiscount = items.reduce((sum, item) => sum + Number(item.discount || 0), 0);
    const totalNet = Number(totalAmount || 0) + Number(totalVat || 0) - Number(totalDiscount || 0);
    return { totalAmount, totalVat, totalDiscount, totalNet };
  }, [items]);

  const { data: supplierOutstanding } = useQuery({
    queryKey: ["supplier-outstanding", supplierId],
    queryFn: () => apiClient.getSupplierOutstandingDue(supplierId),
    enabled: Boolean(supplierId),
  });

  // Add item
  const addItem = () => {
    if (!selectedMedicineId || !purchaseQty || !tradePrice) {
      toast.error("Please fill all required fields");
      return;
    }

    const qty = parseFloat(purchaseQty);
    const cp = parseFloat(tradePrice);
    const fq = Math.max(0, parseFloat(freeQtyInput || "0") || 0);
    const dVal =
      discountType === "none" ? 0 : parseFloat(discountValue || "0") || 0;
    const vVal = vatType === "none" ? 0 : parseFloat(vatValue || "0") || 0;
    const mrpVal = parseFloat(mrp || "0") || 0;

    if (isNaN(qty) || isNaN(cp) || qty <= 0 || cp < 0) {
      toast.error("Please enter valid quantity and trade price");
      return;
    }

    const amount = Number(qty || 0) * Number(cp || 0);
    const fin = computePoLineFinancials({
      quantity: qty,
      tradePrice: cp,
      discountType,
      discountValue: dVal,
      vatType,
      vatValue: vVal,
    });

    const supplier = suppliers.find(s => s.id === itemSupplierId);

    const newItem: POItem = {
      medicineId: selectedMedicineId,
      medicineName: selectedMedicine?.name || "",
      uom: selectedMedicine?.unit || "",
      packSize: "",
      stockQty: currentStockValue,
      orderQty: qty,
      freeQty: fq,
      tradePrice: cp,
      mrp: mrpVal,
      amount: amount,
      vat: fin.vat_amount,
      discount: fin.discount_amount,
      totalAmount: fin.line_total,
      discountType,
      discountInput: dVal,
      vatType,
      vatInput: vVal,
      supplierId: itemSupplierId || supplierId,
      supplierName: supplier?.company_name || suppliers.find(s => s.id === supplierId)?.company_name || "",
    };

    setItems([...items, newItem]);
    
    // Reset form
    setItemName("");
    setSelectedMedicineId(null);
    setUom("");
    setCurrentStock("");
    setPurchaseQty("");
    setFreeQtyInput("");
    setDiscountType("none");
    setDiscountValue("");
    setVatType("none");
    setVatValue("");
    setCostPrice("");
    setMrp("");
    setItemSupplierId("");
    setShowDropdown(false);
  };

  // Remove item
  const removeItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index));
  };

  // Update item
  const updateItem = (index: number, field: keyof POItem, value: any) => {
    const updatedItems = [...items];
    const item = updatedItems[index];
    
    if (field === "orderQty" || field === "tradePrice") {
      const qty = field === "orderQty" ? parseFloat(value) || 0 : item.orderQty;
      const cp = field === "tradePrice" ? parseFloat(value) || 0 : item.tradePrice;
      const amount = Number(qty || 0) * Number(cp || 0);
      const fin = computePoLineFinancials({
        quantity: qty,
        tradePrice: cp,
        discountType: item.discountType,
        discountValue: item.discountInput,
        vatType: item.vatType,
        vatValue: item.vatInput,
      });
      updatedItems[index] = {
        ...item,
        orderQty: qty,
        tradePrice: cp,
        amount,
        vat: fin.vat_amount,
        discount: fin.discount_amount,
        totalAmount: fin.line_total,
      };
    } else if (field === "vat" || field === "discount") {
      const qty = item.orderQty;
      const cp = item.tradePrice;
      const amount = Number(qty || 0) * Number(cp || 0);
      const vatVal = field === "vat" ? parseFloat(value) || 0 : item.vat;
      const discountVal = field === "discount" ? parseFloat(value) || 0 : item.discount;
      const totalAmount = Number(amount || 0) + Number(vatVal || 0) - Number(discountVal || 0);
      updatedItems[index] = {
        ...item,
        vat: vatVal,
        discount: discountVal,
        vatType: field === "vat" ? "fixed" : item.vatType,
        vatInput: field === "vat" ? vatVal : item.vatInput,
        discountType: field === "discount" ? "fixed" : item.discountType,
        discountInput: field === "discount" ? discountVal : item.discountInput,
        totalAmount,
      };
    } else if (field === "freeQty" || field === "mrp") {
      const num = parseFloat(value) || 0;
      updatedItems[index] = { ...item, [field]: field === "freeQty" ? Math.max(0, num) : Math.max(0, num) };
    } else {
      updatedItems[index] = { ...item, [field]: value };
    }
    
    setItems(updatedItems);
  };

  // Save PO
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!locationId || !supplierId || !poDate || !deliveryDate || !poExpireDate) {
        throw new Error("Please fill all required fields");
      }
      if (items.length === 0) {
        throw new Error("Please add at least one item");
      }

      const paid = Math.max(0, parseFloat(String(payment.amountPaid).replace(/,/g, "")) || 0);
      if (paid > totals.totalNet + 0.0001) {
        throw new Error("Amount paid cannot exceed total net amount");
      }

      const orderData = buildOrderPayload(
        locationId,
        supplierId,
        poDate,
        deliveryDate,
        poExpireDate,
        purchaseType,
        poComments,
        payment,
        items
      );

      if (editId) {
        return apiClient.updatePurchaseOrder(editId, orderData);
      }
      return apiClient.createPurchaseOrder(orderData);
    },
    onSuccess: () => {
      toast.success(
        editId ? "Purchase order updated successfully!" : "Purchase order created successfully!"
      );
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      queryClient.invalidateQueries({ queryKey: ["grn-receivable-purchase-orders"] });
      if (editId) {
        queryClient.invalidateQueries({ queryKey: ["purchase-order", editId] });
      }
      navigate("/purchasing/purchase-orders");
    },
    onError: (error: any) => {
      toast.error(
        error.message ||
          (editId ? "Failed to update purchase order" : "Failed to create purchase order")
      );
    },
  });

  if (editId && (loadingEdit || !editHydrated)) {
    return (
      <MainLayout title="Purchase Order Entry" subtitle="Loading purchase order…">
        <div className="flex items-center justify-center py-24" role="status" aria-label="Loading">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout
      title={isEditMode ? "Edit Purchase Order" : "Purchase Order Entry"}
      subtitle={
        isEditMode
          ? poNumber
            ? `Editing ${poNumber}`
            : "Update draft purchase order"
          : "Create new purchase orders"
      }
    >
      <div className="grid gap-6">
        {/* Main Form */}
        <div className="os-panel p-4">
          <div className="grid gap-4 md:grid-cols-3 items-end mb-4">
            <div className="space-y-1">
              <Label className="os-label">
                PO Generated From <span className="text-destructive">*</span>
              </Label>
              <Select value={locationId} onValueChange={setLocationId}>
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="Select location" />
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
            <div className="space-y-1">
              <Label className="os-label">
                Supplier Name <span className="text-destructive">*</span>
              </Label>
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="Select Supplier" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((supplier) => (
                    <SelectItem key={supplier.id} value={supplier.id}>
                      {supplier.company_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="os-label">
                PO Date <span className="text-destructive">*</span>
              </Label>
              <Input
                className="os-input"
                type="date"
                value={poDate}
                onChange={(e) => setPoDate(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-4 items-end">
            <div className="space-y-1">
              <Label className="os-label">
                Delivery Date <span className="text-destructive">*</span>
              </Label>
              <Input
                className="os-input"
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Purchase Type</Label>
              <Select value={purchaseType} onValueChange={setPurchaseType}>
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="Select Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="credit">Credit</SelectItem>
                  <SelectItem value="partial">Partial</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="os-label">PO Comments</Label>
              <Input
                className="os-input"
                placeholder="Enter comments"
                value={poComments}
                onChange={(e) => setPoComments(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">
                PO Expire Date <span className="text-destructive">*</span>
              </Label>
              <Input
                className="os-input"
                type="date"
                value={poExpireDate}
                onChange={(e) => setPoExpireDate(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Item Addition Form */}
        <div className="os-panel p-4">
          <h3 className="text-lg font-semibold mb-4">Add Item</h3>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 items-end">
            <div className="space-y-1 relative md:col-span-2">
              <Label className="os-label">
                Item Name <span className="text-destructive">*</span>
              </Label>
              <Input
                className="os-input"
                placeholder="Search by code or name"
                value={itemName}
                onChange={(e) => {
                  setItemName(e.target.value);
                  setSelectedMedicineId(null);
                  if (e.target.value.length >= 1) {
                    setShowDropdown(true);
                  } else {
                    setShowDropdown(false);
                  }
                }}
                onFocus={() => {
                  if (itemName.length >= 1 && filteredMedicines.length > 0) {
                    setShowDropdown(true);
                  }
                }}
              />
              {showDropdown && filteredMedicines.length > 0 && (
                <div className="absolute z-[100] mt-1 w-full max-h-64 overflow-auto border border-slate-200 rounded-md bg-white shadow-lg">
                  {filteredMedicines.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="w-full text-left px-3 py-2 hover:bg-slate-100 text-sm"
                      onClick={() => {
                        setSelectedMedicineId(m.id);
                        setItemName(m.name);
                        setUom(m.unit || "");
                        setCurrentStock(currentStockValue.toString());
                        setShowDropdown(false);
                      }}
                    >
                      <div className="font-medium">{m.name}</div>
                      <div className="text-xs text-slate-500">
                        {m.barcode || "—"}{m.unit ? ` • ${m.unit}` : ""}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-1">
              <Label className="os-label">UOM</Label>
              <Input className="os-input" value={uom} disabled />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Current Stock</Label>
              <Input className="os-input" value={currentStockValue.toString()} disabled />
            </div>
            <div className="space-y-1">
              <Label className="os-label">
                Purchase Qty. <span className="text-destructive">*</span>
              </Label>
              <Input
                className="os-input"
                type="number"
                min="0"
                placeholder="0"
                value={purchaseQty}
                onChange={(e) => setPurchaseQty(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Free qty</Label>
              <Input
                className="os-input"
                type="number"
                min="0"
                step="any"
                placeholder="0"
                value={freeQtyInput}
                onChange={(e) => setFreeQtyInput(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">
                Trade price <span className="text-destructive">*</span>
              </Label>
              <Input
                className="os-input"
                type="number"
                min="0"
                step="0.01"
                placeholder="0"
                value={tradePrice}
                onChange={(e) => setCostPrice(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">MRP</Label>
              <Input
                className="os-input"
                type="number"
                min="0"
                step="0.01"
                placeholder="Optional"
                value={mrp}
                onChange={(e) => setMrp(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Discount</Label>
              <Select
                value={discountType}
                onValueChange={(v) => {
                  const next = v as PoDiscountType;
                  setDiscountType(next);
                  if (next === "none") setDiscountValue("");
                }}
              >
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  <SelectItem value="fixed">Fixed</SelectItem>
                  <SelectItem value="percentage">Percentage</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {discountType !== "none" && (
              <div className="space-y-1">
                <Label className="os-label">
                  Discount {discountType === "percentage" ? "(%)" : "(amount)"}
                </Label>
                <Input
                  className="os-input"
                  type="number"
                  min={0}
                  step="0.01"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                />
              </div>
            )}
            <div className="space-y-1">
              <Label className="os-label">VAT</Label>
              <Select
                value={vatType}
                onValueChange={(v) => {
                  const next = v as PoVatType;
                  setVatType(next);
                  if (next === "none") setVatValue("");
                }}
              >
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  <SelectItem value="fixed">Fixed amount</SelectItem>
                  <SelectItem value="percentage">Percentage</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {vatType !== "none" && (
              <div className="space-y-1">
                <Label className="os-label">
                  VAT {vatType === "percentage" ? "(%)" : "(amount)"}
                </Label>
                <Input
                  className="os-input"
                  type="number"
                  min={0}
                  step="0.01"
                  value={vatValue}
                  onChange={(e) => setVatValue(e.target.value)}
                />
              </div>
            )}
          </div>
          <div className="flex justify-end mt-4">
            <Button className="os-btn-primary" onClick={addItem}>
              <Plus className="h-4 w-4 mr-2" />
              Add
            </Button>
          </div>
        </div>

        {/* Items Table */}
        {items.length > 0 && (
          <div className="os-panel p-0 overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="os-table-head">
                  <TableHead>SL</TableHead>
                  <TableHead>Item Name</TableHead>
                  <TableHead>UoM</TableHead>
                  <TableHead>Pack Size</TableHead>
                  <TableHead>Stock Qty</TableHead>
                  <TableHead>Order Qty</TableHead>
                  <TableHead>Free qty</TableHead>
                  <TableHead>Trade price</TableHead>
                  <TableHead>MRP</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>VAT amount</TableHead>
                  <TableHead>Discount amount</TableHead>
                  <TableHead>Total Amount</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item, idx) => (
                  <TableRow key={idx} className="os-table-row">
                    <TableCell>{idx + 1}</TableCell>
                    <TableCell className="font-medium">{item.medicineName}</TableCell>
                    <TableCell>{item.uom}</TableCell>
                    <TableCell>
                      <Input
                        className="os-input w-20"
                        value={item.packSize}
                        onChange={(e) => updateItem(idx, "packSize", e.target.value)}
                      />
                    </TableCell>
                    <TableCell>{item.stockQty}</TableCell>
                    <TableCell>
                      <Input
                        className="os-input w-20"
                        type="number"
                        min="0"
                        value={item.orderQty}
                        onChange={(e) => updateItem(idx, "orderQty", e.target.value)}
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        className="os-input w-20"
                        type="number"
                        min="0"
                        step="any"
                        value={item.freeQty}
                        onChange={(e) => updateItem(idx, "freeQty", e.target.value)}
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        className="os-input w-20"
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.tradePrice}
                        onChange={(e) => updateItem(idx, "tradePrice", e.target.value)}
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        className="os-input w-20"
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.mrp || ""}
                        placeholder="—"
                        onChange={(e) => updateItem(idx, "mrp", e.target.value)}
                      />
                    </TableCell>
                    <TableCell>{Number(item.amount || 0).toFixed(2)}</TableCell>
                    <TableCell>
                      <Input
                        className="os-input w-20"
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.vat}
                        onChange={(e) => updateItem(idx, "vat", e.target.value)}
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        className="os-input w-20"
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.discount}
                        onChange={(e) => updateItem(idx, "discount", e.target.value)}
                      />
                    </TableCell>
                    <TableCell className="font-semibold">{Number(item.totalAmount || 0).toFixed(2)}</TableCell>
                    <TableCell>
                      <Select
                        value={item.supplierId}
                        onValueChange={(v) => {
                          const supplier = suppliers.find(s => s.id === v);
                          updateItem(idx, "supplierId", v);
                          updateItem(idx, "supplierName", supplier?.company_name || "");
                        }}
                      >
                        <SelectTrigger className="os-input w-40">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {suppliers.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              {s.company_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="os-icon-button"
                        onClick={() => removeItem(idx)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {/* Summary */}
            <div className="p-4 border-t bg-slate-50">
              <div className="flex justify-end gap-8">
                <div className="text-right">
                  <p className="text-sm font-semibold">Total Amount:</p>
                  <p className="text-lg font-bold">{Number(totals.totalAmount || 0).toFixed(2)}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold">Total VAT amount:</p>
                  <p className="text-lg font-bold">{Number(totals.totalVat || 0).toFixed(2)}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold">Total discount amount:</p>
                  <p className="text-lg font-bold">{Number(totals.totalDiscount || 0).toFixed(2)}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold">Total Net Amount:</p>
                  <p className="text-lg font-bold">{Number(totals.totalNet || 0).toFixed(2)}</p>
                </div>
              </div>
            </div>

            <div className="px-4 pb-4">
              <PurchasePaymentSection
                totalAmount={totals.totalNet}
                payment={payment}
                onChange={setPayment}
                supplierOverallDue={supplierOutstanding?.total_due ?? null}
              />
            </div>

            {/* Save Button */}
            <div className="flex justify-end px-4 py-3">
              <Button
                className="os-btn-primary"
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending}
              >
                {saveMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {editId ? "Update Purchase Order" : "Save Purchase Order"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </MainLayout>
  );
}
