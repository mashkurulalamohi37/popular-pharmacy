import { useState } from "react";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  ClipboardCheck,
  Search,
  Plus,
  Package,
  Truck,
  Building2,
  Calendar,
  FileText,
  Trash2,
  Eye,
  Receipt,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { format } from "date-fns";
import { apiClient } from "@/lib/api-client";

interface BatchItem {
  medicineId: string;
  medicineName: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  tradePrice: number;
  mrp: number;
}

export default function GoodsReceipt() {
  const [searchQuery, setSearchQuery] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isViewOpen, setIsViewOpen] = useState(false);
  const [selectedGRN, setSelectedGRN] = useState<string | null>(null);

  // Form state
  const [supplierId, setSupplierId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [purchaseOrderId, setPurchaseOrderId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [notes, setNotes] = useState("");
  const [batchItems, setBatchItems] = useState<BatchItem[]>([]);

  // Batch form
  const [selectedMedicine, setSelectedMedicine] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [quantity, setQuantity] = useState("");
  const [tradePrice, setCostPrice] = useState("");
  const [mrp, setMrp] = useState("");

  const queryClient = useQueryClient();

  // Fetch suppliers
  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("suppliers")
        .select("*")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  // Fetch locations
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("locations")
        .select("*")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  // Fetch medicines
  const { data: medicines = [] } = useQuery({
    queryKey: ["medicines"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("medicines")
        .select("*")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  // Fetch pending purchase orders for selected supplier/location
  const { data: pendingPOs = [] } = useQuery({
    queryKey: ["pending-pos", supplierId, locationId],
    queryFn: async () => {
      if (!supplierId || !locationId) return [];
      const { data, error } = await supabase
        .from("purchase_orders")
        .select(`
          *,
          items:purchase_order_items(*, medicine:medicines(*))
        `)
        .eq("supplier_id", supplierId)
        .eq("location_id", locationId)
        .in("status", ["draft", "sent", "partial"]);
      if (error) throw error;
      return data;
    },
    enabled: !!supplierId && !!locationId,
  });

  // Fetch GRNs
  const { data: grns = [], isLoading } = useQuery({
    queryKey: ["goods-receipt-notes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("goods_receipt_notes")
        .select(`
          *,
          supplier:suppliers(name),
          location:locations(name),
          purchase_order:purchase_orders(po_number)
        `)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  // Fetch batches for a GRN
  // Note: Since GRN tracking uses grn_number which may not be in EDI tables yet,
  // we query batches directly but the data syncs to EDI via triggers
  const { data: grnBatches = [] } = useQuery({
    queryKey: ["grn-batches", selectedGRN],
    queryFn: async () => {
      if (!selectedGRN) return [];
      const grn = grns.find((g) => g.id === selectedGRN);
      if (!grn) return [];

      // Query batches with grn_number - these sync to EDI tables via triggers
      const { data, error } = await supabase
        .from("batches")
        .select(`
          *,
          medicine:medicines(name, barcode)
        `)
        .eq("grn_number", grn.grn_number);
      if (error) throw error;
      return data;
    },
    enabled: !!selectedGRN,
  });

  // Create GRN mutation
  const createGRNMutation = useMutation({
    mutationFn: async () => {
      if (!supplierId || !locationId || batchItems.length === 0) {
        throw new Error("Please fill all required fields and add at least one batch");
      }

      // Generate GRN number
      const { data: grnNumber } = await supabase.rpc("generate_grn_number");

      const totalAmount = batchItems.reduce(
        (sum, item) => sum + (Number(item.quantity || 0) * Number(item.tradePrice || 0)),
        0
      );

      // Create GRN record
      const { data: grn, error: grnError } = await supabase
        .from("goods_receipt_notes")
        .insert({
          grn_number: grnNumber,
          supplier_id: supplierId,
          location_id: locationId,
          purchase_order_id: purchaseOrderId || null,
          invoice_number: invoiceNumber || null,
          invoice_date: invoiceDate || null,
          total_amount: totalAmount,
          notes,
        })
        .select()
        .single();

      if (grnError) throw grnError;

      // Create batches and stock movements
      // Batches will sync to EDI tables via database triggers
      for (const item of batchItems) {
        // Create batch
        const { data: batch, error: batchError } = await supabase
          .from("batches")
          .insert({
            medicine_id: item.medicineId,
            batch_number: item.batchNumber,
            expiry_date: item.expiryDate,
            quantity: item.quantity,
            trade_price: item.tradePrice,
            mrp: item.mrp,
            location_id: locationId,
            supplier_id: supplierId,
            grn_number: grnNumber,
          })
          .select()
          .single();

        if (batchError) throw batchError;

        // Record stock movement
        await supabase.from("stock_movements").insert({
          batch_id: batch.id,
          location_id: locationId,
          movement_type: "purchase_in",
          quantity: item.quantity,
          reference_number: grnNumber,
          notes: `Received via GRN ${grnNumber}`,
        });
      }

      // Update PO status if linked
      if (purchaseOrderId) {
        await supabase
          .from("purchase_orders")
          .update({ status: "received" })
          .eq("id", purchaseOrderId);
      }

      return grn;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["goods-receipt-notes"] });
      queryClient.invalidateQueries({ queryKey: ["batches"] });
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      toast.success("GRN created successfully - Stock received");
      resetForm();
      setIsCreateOpen(false);
    },
    onError: (error) => {
      toast.error("Failed to create GRN: " + error.message);
    },
  });

  const addBatchItem = () => {
    if (!selectedMedicine || !batchNumber || !expiryDate || !quantity || !tradePrice || !mrp) {
      toast.error("Please fill all batch details");
      return;
    }

    const medicine = medicines.find((m) => m.id === selectedMedicine);
    if (!medicine) return;

    setBatchItems([
      ...batchItems,
      {
        medicineId: selectedMedicine,
        medicineName: medicine.name,
        batchNumber,
        expiryDate,
        quantity: parseInt(quantity),
        tradePrice: parseFloat(tradePrice),
        mrp: parseFloat(mrp),
      },
    ]);

    // Reset batch form
    setSelectedMedicine("");
    setBatchNumber("");
    setExpiryDate("");
    setQuantity("");
    setCostPrice("");
    setMrp("");
  };

  const removeBatchItem = (index: number) => {
    setBatchItems(batchItems.filter((_, i) => i !== index));
  };

  const loadPOItems = (poId: string) => {
    const po = pendingPOs.find((p) => p.id === poId);
    if (!po) return;

    setPurchaseOrderId(poId);

    // Pre-fill batch items from PO items (user still needs to add batch details)
    const items: BatchItem[] = po.items?.map((item: any) => ({
      medicineId: item.medicine_id,
      medicineName: item.medicine?.name || "Unknown",
      batchNumber: "",
      expiryDate: "",
      quantity: item.quantity_ordered,
      tradePrice: item.unit_price || 0,
      mrp: 0,
    })) || [];

    setBatchItems(items);
  };

  const resetForm = () => {
    setSupplierId("");
    setLocationId("");
    setPurchaseOrderId("");
    setInvoiceNumber("");
    setInvoiceDate("");
    setNotes("");
    setBatchItems([]);
    setSelectedMedicine("");
    setBatchNumber("");
    setExpiryDate("");
    setQuantity("");
    setCostPrice("");
    setMrp("");
  };

  const filteredGRNs = grns.filter((grn) => {
    if (!searchQuery) return true;
    const search = searchQuery.toLowerCase();
    return (
      grn.grn_number?.toLowerCase().includes(search) ||
      grn.invoice_number?.toLowerCase().includes(search) ||
      (grn.supplier as any)?.name?.toLowerCase().includes(search)
    );
  });

  const totalAmount = batchItems.reduce(
    (sum, item) => sum + (Number(item.quantity || 0) * Number(item.tradePrice || 0)),
    0
  );

  return (
    <MainLayout title="Goods Receipt Notes" subtitle="Receive stock from suppliers with batch tracking">
      {/* Top Actions */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by GRN number, invoice or supplier..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>

        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2">
              <Plus className="h-4 w-4" />
              New GRN
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-hidden flex flex-col p-0">
            <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30 flex-shrink-0">
              <DialogTitle className="text-xl font-semibold">Create Goods Receipt Note</DialogTitle>
              <DialogDescription className="text-base">
                Receive stock from suppliers with batch and expiry tracking
              </DialogDescription>
            </DialogHeader>

            <div className="px-6 py-6 overflow-y-auto flex-1 min-h-0 space-y-6">
              {/* Supplier & Location */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Supplier *</Label>
                  <Select value={supplierId} onValueChange={(v) => {
                    setSupplierId(v);
                    setPurchaseOrderId("");
                    setBatchItems([]);
                  }}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select supplier" />
                    </SelectTrigger>
                    <SelectContent>
                      {suppliers.map((s) => (
                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-base">Receiving Location *</Label>
                  <Select value={locationId} onValueChange={(v) => {
                    setLocationId(v);
                    setPurchaseOrderId("");
                    setBatchItems([]);
                  }}>
                    <SelectTrigger className="h-12">
                      <SelectValue placeholder="Select location" />
                    </SelectTrigger>
                    <SelectContent>
                      {locations.map((l) => (
                        <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Link to PO (optional) */}
              {supplierId && locationId && pendingPOs.length > 0 && (
                <div className="space-y-2">
                  <Label>Link to Purchase Order (Optional)</Label>
                  <Select
                    value={purchaseOrderId || "none"}
                    onValueChange={(val) => loadPOItems(val === "none" ? "" : val)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select PO to receive" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">-- No PO --</SelectItem>
                      {pendingPOs.map((po) => (
                        <SelectItem key={po.id} value={po.id}>
                          {po.po_number} - {po.items?.length} items - ৳{Number(po.total_amount || 0).toFixed(2)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Invoice Details */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="text-base">Invoice Number</Label>
                  <Input
                    placeholder="Supplier invoice #"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className="h-12 text-lg"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-base">Invoice Date</Label>
                  <Input
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="h-12 text-lg"
                  />
                </div>
              </div>

              {/* Batch Items Section */}
              <div className="border-t pt-4 space-y-4">
                <div className="flex items-center justify-between">
                  <Label className="text-base font-semibold">Batch Items *</Label>
                  <Badge variant="outline">{batchItems.length} items</Badge>
                </div>

                {/* Add Batch Form */}
                <div className="grid grid-cols-6 gap-2 p-3 bg-muted/30 rounded-lg">
                  <div className="col-span-2">
                    <Select value={selectedMedicine} onValueChange={setSelectedMedicine}>
                      <SelectTrigger>
                        <SelectValue placeholder="Medicine" />
                      </SelectTrigger>
                      <SelectContent>
                        {medicines.map((m) => (
                          <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Input
                    placeholder="Batch #"
                    value={batchNumber}
                    onChange={(e) => setBatchNumber(e.target.value)}
                  />
                  <Input
                    type="date"
                    placeholder="Expiry"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                  />
                  <Input
                    type="number"
                    placeholder="Qty"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    min={1}
                  />
                  <div className="flex gap-1">
                    <Input
                      type="number"
                      placeholder="Cost"
                      value={tradePrice}
                      onChange={(e) => setCostPrice(e.target.value)}
                      className="w-16"
                    />
                    <Input
                      type="number"
                      placeholder="MRP"
                      value={mrp}
                      onChange={(e) => setMrp(e.target.value)}
                      className="w-16"
                    />
                    <Button type="button" size="icon" onClick={addBatchItem}>
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Batch Items List */}
                {batchItems.length > 0 && (
                  <div className="border rounded-lg divide-y max-h-60 overflow-y-auto">
                    {batchItems.map((item, index) => (
                      <div key={index} className="flex items-center justify-between p-3">
                        <div className="flex-1">
                          <p className="font-medium text-sm">{item.medicineName}</p>
                          <p className="text-xs text-muted-foreground">
                            Batch: {item.batchNumber || "TBD"} | Exp: {item.expiryDate ? format(new Date(item.expiryDate), "MMM yyyy") : "TBD"}
                          </p>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <p className="text-sm font-medium">{item.quantity} units</p>
                            <p className="text-xs text-muted-foreground">
                              ৳{item.tradePrice} / MRP ৳{item.mrp}
                            </p>
                          </div>
                          <p className="text-sm font-semibold w-20 text-right">
                            ৳{Number(Number(item.quantity || 0) * Number(item.tradePrice || 0) || 0).toFixed(2)}
                          </p>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => removeBatchItem(index)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </div>
                    ))}
                    <div className="p-3 bg-muted/30 flex justify-between">
                      <span className="font-semibold">Total Amount</span>
                      <span className="font-bold text-lg">৳{Number(totalAmount || 0).toFixed(2)}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Notes */}
              <div className="space-y-2">
                <Label>Notes (Optional)</Label>
                <Textarea
                  placeholder="Additional notes about this receipt..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20 flex-shrink-0 flex gap-3">
              <Button variant="outline" onClick={() => setIsCreateOpen(false)} className="h-11 text-base">
                Cancel
              </Button>
              <Button
                onClick={() => createGRNMutation.mutate()}
                disabled={!supplierId || !locationId || batchItems.length === 0 || batchItems.some(b => !b.batchNumber || !b.expiryDate) || createGRNMutation.isPending}
                className="h-11 text-base"
              >
                {createGRNMutation.isPending ? "Creating..." : "Create GRN & Receive Stock"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* GRN Table */}
      <div className="card-elevated overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="text-left p-4 text-sm font-medium text-foreground">GRN #</th>
                <th className="text-left p-4 text-sm font-medium text-foreground">Supplier</th>
                <th className="text-left p-4 text-sm font-medium text-foreground">Location</th>
                <th className="text-left p-4 text-sm font-medium text-foreground">Invoice</th>
                <th className="text-left p-4 text-sm font-medium text-foreground">PO</th>
                <th className="text-right p-4 text-sm font-medium text-foreground">Amount</th>
                <th className="text-left p-4 text-sm font-medium text-foreground">Date</th>
                <th className="text-center p-4 text-sm font-medium text-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-foreground">
                    Loading...
                  </td>
                </tr>
              ) : filteredGRNs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-foreground">
                    No goods receipt notes found
                  </td>
                </tr>
              ) : (
                filteredGRNs.map((grn) => (
                  <tr key={grn.id} className="border-b border-border hover:bg-muted/20 transition-colors">
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <ClipboardCheck className="h-4 w-4 text-primary" />
                        <span className="font-mono text-sm font-medium">{grn.grn_number}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Truck className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm">{(grn.supplier as any)?.name}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm">{(grn.location as any)?.name}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      {grn.invoice_number ? (
                        <div>
                          <p className="text-sm font-medium">{grn.invoice_number}</p>
                          {grn.invoice_date && (
                            <p className="text-xs text-muted-foreground">
                              {format(new Date(grn.invoice_date), "dd MMM yyyy")}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className="p-4">
                      {(grn.purchase_order as any)?.po_number ? (
                        <Badge variant="outline" className="gap-1">
                          <FileText className="h-3 w-3" />
                          {(grn.purchase_order as any).po_number}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground text-sm">Direct</span>
                      )}
                    </td>
                    <td className="p-4 text-right">
                      <span className="font-semibold">৳{Number(grn.total_amount || 0).toFixed(2)}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-1 text-sm text-muted-foreground">
                        <Calendar className="h-3 w-3" />
                        {format(new Date(grn.created_at), "dd MMM yyyy")}
                      </div>
                    </td>
                    <td className="p-4 text-center">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSelectedGRN(grn.id);
                          setIsViewOpen(true);
                        }}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View GRN Details Dialog */}
      <Dialog open={isViewOpen} onOpenChange={setIsViewOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col p-0">
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30 flex-shrink-0">
            <DialogTitle className="text-xl font-semibold flex items-center gap-2">
              <Receipt className="h-5 w-5" />
              GRN Details
            </DialogTitle>
          </DialogHeader>
          <div className="px-6 py-4 overflow-y-auto flex-1 space-y-4">
            {grnBatches.length === 0 ? (
              <p className="text-muted-foreground text-center py-4">Loading batches...</p>
            ) : (
              <div className="border rounded-lg divide-y">
                {grnBatches.map((batch: any) => (
                  <div key={batch.id} className="flex items-center justify-between p-3">
                    <div>
                      <p className="font-medium text-sm">{batch.medicine?.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Batch: {batch.batch_number} | Exp: {format(new Date(batch.expiry_date), "MMM yyyy")}
                      </p>
                    </div>
                    <div className="text-right">
                      <Badge>{batch.quantity} units</Badge>
                      <p className="text-xs text-muted-foreground mt-1">
                        Cost: ৳{Number(batch.trade_price || 0).toFixed(2)} | MRP: ৳{Number(batch.mrp || 0).toFixed(2)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20 flex-shrink-0">
            <Button variant="outline" onClick={() => setIsViewOpen(false)} className="h-11 text-base">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
