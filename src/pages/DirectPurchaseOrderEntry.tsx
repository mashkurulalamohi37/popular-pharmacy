import { useState, useMemo, useEffect } from "react";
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
}

type DiscountType = "none" | "fixed" | "percentage";
type VatType = "none" | "fixed" | "percentage";

interface Line {
  medicineId: string;
  medicineName: string;
  quantity: number;
  freeQty: number;
  tradePrice: number;
  sellPrice: string;
  mrp: string;
  discountType: DiscountType;
  discountValue: number;
  vatType: VatType;
  vatValue: number;
  expiryDate: string;
  batchNumber: string;
}

export default function DirectPurchaseOrderEntry() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get("edit");

  const [locationId, setLocationId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [invoiceDueDate, setInvoiceDueDate] = useState("");
  const [grnDate, setGrnDate] = useState("");
  const [invoiceAmount, setInvoiceAmount] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [notes, setNotes] = useState("");

  const [itemName, setItemName] = useState("");
  const [selectedMedicineId, setSelectedMedicineId] = useState<string | null>(null);
  const [qty, setQty] = useState("");
  const [freeQty, setFreeQty] = useState("");
  const [tradePrice, setCostPrice] = useState("");
  const [sellPrice, setSellPrice] = useState("");
  const [mrp, setMrp] = useState("");
  const [discountType, setDiscountType] = useState<DiscountType>("none");
  const [discountValue, setDiscountValue] = useState("");
  const [vatType, setVatType] = useState<VatType>("none");
  const [vatValue, setVatValue] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data: suppliers = [] } = useQuery<Supplier[]>({
    queryKey: ["suppliers"],
    queryFn: () => apiClient.getSuppliers(),
  });

  const { data: medicines = [] } = useQuery<Medicine[]>({
    queryKey: ["medicines-dpo"],
    queryFn: () =>
      apiClient.get<Medicine[]>(
        "/inventory/medicines?active_only=true&approved_only=true"
      ),
  });

  const { data: existingDpo, isLoading: loadingEdit } = useQuery({
    queryKey: ["direct-purchase-order", editId],
    queryFn: () => apiClient.get<any>(`/purchasing/direct-purchase-orders/${editId}`),
    enabled: !!editId,
  });

  useEffect(() => {
    if (!existingDpo || !editId) return;
    if (existingDpo.status !== "draft") {
      toast.error("Only draft direct purchase orders can be edited");
      navigate("/purchasing/direct-purchase-orders");
      return;
    }
    const inv =
      existingDpo.invoice_date ?? existingDpo.document_date
        ? String(existingDpo.invoice_date ?? existingDpo.document_date).slice(0, 10)
        : new Date().toISOString().slice(0, 10);
    setLocationId(existingDpo.location_id || "");
    setSupplierId(existingDpo.supplier_id || "");
    setInvoiceDate(inv);
    setInvoiceDueDate(
      existingDpo.invoice_due_date
        ? String(existingDpo.invoice_due_date).slice(0, 10)
        : ""
    );
    setGrnDate(
      existingDpo.grn_date ? String(existingDpo.grn_date).slice(0, 10) : ""
    );
    setInvoiceAmount(
      existingDpo.invoice_amount != null ? String(existingDpo.invoice_amount) : ""
    );
    setInvoiceNo(existingDpo.invoice_no || "");
    setDeliveryDate(
      existingDpo.delivery_date
        ? String(existingDpo.delivery_date).slice(0, 10)
        : ""
    );
    setNotes(existingDpo.notes || "");
    setLines(
      (existingDpo.items || []).map((it: any) => ({
        medicineId: it.medicine_id,
        medicineName: it.medicine_name || "",
        quantity: Number(it.quantity),
        freeQty: Number(it.free_qty ?? 0),
        tradePrice: Number(it.trade_price ?? it.unit_price ?? 0),
        sellPrice: it.sell_price != null ? String(it.sell_price) : "",
        mrp: it.mrp != null ? String(it.mrp) : "",
        discountType: (() => {
          const dv = Number(it.discount_value ?? it.discount_amount ?? 0);
          if (it.discount_type === "percentage") return "percentage" as const;
          return dv === 0 ? ("none" as const) : ("fixed" as const);
        })(),
        discountValue: Number(it.discount_value ?? it.discount_amount ?? 0),
        vatType:
          it.vat_type === "percentage" || it.vat_type === "fixed" || it.vat_type === "none"
            ? it.vat_type
            : Number(it.vat_amount) > 0
              ? "fixed"
              : "none",
        vatValue: Number(
          it.vat_value != null && it.vat_value !== ""
            ? it.vat_value
            : it.vat_type === "none"
              ? 0
              : it.vat_amount ?? 0
        ),
        expiryDate: it.expiry_date
          ? String(it.expiry_date).slice(0, 10)
          : "",
        batchNumber: it.batch_number || "",
      }))
    );
  }, [existingDpo, editId, navigate]);

  const selectedMedicine = medicines.find((m) => m.id === selectedMedicineId);
  const filteredMedicines = useMemo(() => {
    if (!itemName) return [];
    const t = itemName.toLowerCase();
    return medicines
      .filter(
        (m) =>
          m.name.toLowerCase().includes(t) ||
          (m.barcode && m.barcode.toLowerCase().includes(t))
      )
      .slice(0, 12);
  }, [itemName, medicines]);

  const resetLineForm = () => {
    setItemName("");
    setSelectedMedicineId(null);
    setQty("");
    setFreeQty("");
    setCostPrice("");
    setSellPrice("");
    setMrp("");
    setDiscountType("none");
    setDiscountValue("");
    setVatType("none");
    setVatValue("");
    setExpiryDate("");
    setBatchNumber("");
    setShowDropdown(false);
  };

  const addLine = () => {
    if (!selectedMedicineId || !qty || !tradePrice || !expiryDate) {
      toast.error("Medicine, quantity, trade price, and expiry are required");
      return;
    }
    const q = parseFloat(qty);
    const cp = parseFloat(tradePrice);
    const fq = parseFloat(freeQty || "0") || 0;
    if (!(q > 0) || !(cp >= 0)) {
      toast.error("Invalid quantity or trade price");
      return;
    }
    const dv =
      discountType === "none" ? 0 : parseFloat(discountValue || "0") || 0;
    const vv = vatType === "none" ? 0 : parseFloat(vatValue || "0") || 0;
    setLines([
      ...lines,
      {
        medicineId: selectedMedicineId,
        medicineName: selectedMedicine?.name || "",
        quantity: q,
        freeQty: Math.max(0, fq),
        tradePrice: cp,
        sellPrice,
        mrp,
        discountType,
        discountValue: dv,
        vatType,
        vatValue: vv,
        expiryDate,
        batchNumber: batchNumber.trim(),
      },
    ]);
    resetLineForm();
  };

  const removeLine = (i: number) => setLines(lines.filter((_, idx) => idx !== i));

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!locationId || !supplierId) {
        throw new Error("Location and supplier are required");
      }
      if (lines.length === 0) throw new Error("Add at least one line");
      const payload = {
        supplier_id: supplierId,
        location_id: locationId,
        invoice_date: invoiceDate,
        delivery_date: deliveryDate || null,
        notes: notes || null,
        invoice_due_date: invoiceDueDate || null,
        grn_date: grnDate || null,
        invoice_amount: invoiceAmount.trim() ? parseFloat(invoiceAmount) : null,
        invoice_no: invoiceNo.trim() || null,
        items: lines.map((l) => ({
          medicine_id: l.medicineId,
          quantity: l.quantity,
          free_qty: l.freeQty,
          trade_price: l.tradePrice,
          unit_price: l.tradePrice,
          sell_price: l.sellPrice.trim() ? parseFloat(l.sellPrice) : null,
          mrp: l.mrp.trim() ? parseFloat(l.mrp) : null,
          discount_type: l.discountType === "none" ? "fixed" : l.discountType,
          discount_value: l.discountType === "none" ? 0 : l.discountValue,
          vat_type: l.vatType,
          vat_value: l.vatValue,
          expiry_date: l.expiryDate,
          batch_number: l.batchNumber || null,
        })),
      };
      if (editId) {
        return apiClient.patch(`/purchasing/direct-purchase-orders/${editId}`, payload);
      }
      return apiClient.post("/purchasing/direct-purchase-orders", payload);
    },
    onSuccess: () => {
      toast.success(editId ? "Direct purchase order updated" : "Direct purchase order saved");
      queryClient.invalidateQueries({ queryKey: ["direct-purchase-orders"] });
      navigate("/purchasing/direct-purchase-orders");
    },
    onError: (e: Error) => toast.error(e.message || "Save failed"),
  });

  if (editId && loadingEdit) {
    return (
      <MainLayout title="Direct Purchase Order" subtitle="Loading…">
        <div className="flex justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout
      title="Direct Purchase Order"
      subtitle="Purchase without a formal PO — submit for approval, then stock is received on approve"
    >
      <div className="grid gap-6">
        <div className="os-panel p-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 items-end">
            <div className="space-y-1">
              <Label className="os-label">
                Location <span className="text-destructive">*</span>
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
                Supplier <span className="text-destructive">*</span>
              </Label>
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger className="os-input">
                  <SelectValue placeholder="Select supplier" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.company_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="os-label">Invoice NO</Label>
              <Input
                className="os-input"
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                placeholder="Supplier invoice number"
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Invoice amount</Label>
              <Input
                className="os-input"
                type="number"
                min={0}
                step="0.01"
                value={invoiceAmount}
                onChange={(e) => setInvoiceAmount(e.target.value)}
                placeholder="Total on supplier invoice"
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Invoice date</Label>
              <Input
                type="date"
                className="os-input"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Invoice due date</Label>
              <Input
                type="date"
                className="os-input"
                value={invoiceDueDate}
                onChange={(e) => setInvoiceDueDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">GRN date</Label>
              <Input
                type="date"
                className="os-input"
                value={grnDate}
                onChange={(e) => setGrnDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Delivery date</Label>
              <Input
                type="date"
                className="os-input"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="os-label">Notes</Label>
            <Input
              className="os-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes"
            />
          </div>
        </div>

        <div className="os-panel p-4">
          <h3 className="text-lg font-semibold mb-4">Add lines</h3>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6 items-end">
            <div className="md:col-span-2 relative space-y-1">
              <Label className="os-label">Medicine</Label>
              <Input
                className="os-input"
                value={itemName}
                onChange={(e) => {
                  setItemName(e.target.value);
                  setShowDropdown(true);
                  setSelectedMedicineId(null);
                }}
                onFocus={() => setShowDropdown(true)}
                placeholder="Search medicine…"
              />
              {showDropdown && filteredMedicines.length > 0 && (
                <div className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-md border bg-popover shadow-md">
                  {filteredMedicines.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="block w-full px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => {
                        setSelectedMedicineId(m.id);
                        setItemName(m.name);
                        setShowDropdown(false);
                      }}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-1">
              <Label className="os-label">Batch</Label>
              <Input
                className="os-input"
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                placeholder="Auto if empty"
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Qty</Label>
              <Input
                className="os-input"
                type="number"
                min={0}
                step="any"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Free qty</Label>
              <Input
                className="os-input"
                type="number"
                min={0}
                step="any"
                value={freeQty}
                onChange={(e) => setFreeQty(e.target.value)}
                placeholder="0"
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Trade price</Label>
              <Input
                className="os-input"
                type="number"
                min={0}
                step="0.01"
                value={tradePrice}
                onChange={(e) => setCostPrice(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Sell price</Label>
              <Input
                className="os-input"
                type="number"
                min={0}
                step="0.01"
                value={sellPrice}
                onChange={(e) => setSellPrice(e.target.value)}
                placeholder="Optional"
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">MRP</Label>
              <Input
                className="os-input"
                type="number"
                min={0}
                step="0.01"
                value={mrp}
                onChange={(e) => setMrp(e.target.value)}
                placeholder="Optional"
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">
                Expiry <span className="text-destructive">*</span>
              </Label>
              <Input
                type="date"
                className="os-input"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="os-label">Discount</Label>
              <Select
                value={discountType}
                onValueChange={(v) => {
                  const next = v as DiscountType;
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
                  const next = v as VatType;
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
            <Button type="button" onClick={addLine} className="os-input w-full sm:w-auto">
              <Plus className="h-4 w-4 mr-1" />
              Add
            </Button>
          </div>
        </div>

        <div className="os-panel p-4 overflow-x-auto">
          <h3 className="text-lg font-semibold mb-4">Lines</h3>
          {lines.length === 0 ? (
            <p className="text-muted-foreground text-sm">No lines yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Batch</TableHead>
                  <TableHead>Qty</TableHead>
                  <TableHead>Free</TableHead>
                  <TableHead>Cost</TableHead>
                  <TableHead>Sell</TableHead>
                  <TableHead>MRP</TableHead>
                  <TableHead>Disc.</TableHead>
                  <TableHead>VAT</TableHead>
                  <TableHead>Expiry</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l, i) => (
                  <TableRow key={`${l.medicineId}-${i}`}>
                    <TableCell>{i + 1}</TableCell>
                    <TableCell className="font-medium whitespace-nowrap">{l.medicineName}</TableCell>
                    <TableCell>{l.batchNumber || "—"}</TableCell>
                    <TableCell>{l.quantity}</TableCell>
                    <TableCell>{l.freeQty || "—"}</TableCell>
                    <TableCell>{l.tradePrice}</TableCell>
                    <TableCell>{l.sellPrice || "—"}</TableCell>
                    <TableCell>{l.mrp || "—"}</TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      {l.discountType === "none"
                        ? "—"
                        : l.discountType === "percentage"
                          ? `${l.discountValue}%`
                          : l.discountValue}
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      {l.vatType === "none"
                        ? "—"
                        : l.vatType === "percentage"
                          ? `${l.vatValue}%`
                          : l.vatValue}
                    </TableCell>
                    <TableCell>{l.expiryDate}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeLine(i)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        <div className="flex gap-2">
          <Button
            type="button"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
          >
            {saveMutation.isPending && (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            )}
            {editId ? "Update draft" : "Save as draft"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate("/purchasing/direct-purchase-orders")}
          >
            Cancel
          </Button>
        </div>
      </div>
    </MainLayout>
  );
}
