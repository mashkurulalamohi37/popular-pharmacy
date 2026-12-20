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
  Undo2,
  Search,
  Plus,
  Package,
  Truck,
  Building2,
  Calendar,
  Trash2,
  Eye,
  AlertTriangle,
  Clock,
  Check,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { format } from "date-fns";
import { apiClient } from "@/lib/api-client";

interface ReturnItem {
  batchId: string;
  batchNumber: string;
  medicineName: string;
  quantity: number;
  availableQty: number;
  expiryDate: string;
  tradePrice: number;
  reason: string;
}

const RETURN_REASONS = [
  "Expired",
  "Damaged",
  "Near Expiry",
  "Wrong Item Received",
  "Quality Issue",
  "Recall",
  "Overstock",
  "Other",
];

export default function SupplierReturns() {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isViewOpen, setIsViewOpen] = useState(false);
  const [selectedReturn, setSelectedReturn] = useState<string | null>(null);

  // Form state
  const [supplierId, setSupplierId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [mainReason, setMainReason] = useState("");
  const [notes, setNotes] = useState("");
  const [returnItems, setReturnItems] = useState<ReturnItem[]>([]);

  // Item form
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [returnQty, setReturnQty] = useState("");
  const [itemReason, setItemReason] = useState("");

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

  // Fetch batches for selected supplier/location using EDI stock endpoints
  const { data: availableBatches = [] } = useQuery({
    queryKey: ["returnable-batches", supplierId, locationId],
    queryFn: async () => {
      if (!supplierId || !locationId) return [];
      // Fetch batches from EDI stock endpoint
      const batches = await apiClient.get<any[]>(`/inventory/batches?locationId=${locationId}&quantity_gt=0`);
      
      // Filter by supplier_id if available in the response
      // Note: EDI stock tables may not have supplier_id directly, so we might need to join with stock_movements
      // For now, return all batches for the location - supplier filtering can be added later
      return batches.map(batch => ({
        ...batch,
        id: batch.stockdtl_pk_no,
        batch_number: batch.batch_no,
        quantity: batch.balance_qty,
        medicine: { name: batch.item_name }
      }));
    },
    enabled: !!supplierId && !!locationId,
  });

  // Fetch returns
  const { data: returns = [], isLoading } = useQuery({
    queryKey: ["supplier-returns", statusFilter],
    queryFn: async () => {
      let query = supabase
        .from("supplier_returns")
        .select(`
          *,
          supplier:suppliers(name),
          location:locations(name)
        `)
        .order("created_at", { ascending: false });

      if (statusFilter !== "all") {
        query = query.eq("status", statusFilter);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });

  // Fetch return items for viewing
  const { data: returnDetails = [] } = useQuery({
    queryKey: ["return-items", selectedReturn],
    queryFn: async () => {
      if (!selectedReturn) return [];
      const { data, error } = await supabase
        .from("supplier_return_items")
        .select(`
          *,
          batch:batches(
            batch_number,
            expiry_date,
            trade_price,
            medicine:medicines(name)
          )
        `)
        .eq("return_id", selectedReturn);
      if (error) throw error;
      return data;
    },
    enabled: !!selectedReturn,
  });

  // Create return mutation
  const createReturnMutation = useMutation({
    mutationFn: async () => {
      if (!supplierId || !locationId || !mainReason || returnItems.length === 0) {
        throw new Error("Please fill all required fields");
      }

      // Generate return number
      const { data: returnNumber } = await supabase.rpc("generate_return_number");

      const totalAmount = returnItems.reduce(
        (sum, item) => sum + (Number(item.quantity || 0) * Number(item.tradePrice || 0)),
        0
      );

      // Create return record
      const { data: returnRecord, error: returnError } = await supabase
        .from("supplier_returns")
        .insert({
          return_number: returnNumber,
          supplier_id: supplierId,
          location_id: locationId,
          reason: mainReason,
          notes,
          total_amount: totalAmount,
          status: "pending",
        })
        .select()
        .single();

      if (returnError) throw returnError;

      // Create return items and adjust stock
      for (const item of returnItems) {
        // Create return item
        await supabase.from("supplier_return_items").insert({
          return_id: returnRecord.id,
          batch_id: item.batchId,
          quantity: item.quantity,
          reason: item.reason || mainReason,
        });

        // Decrement stock via /stock/adjustment. Endpoint expects camelCase
        // and 'positive' / 'negative' for adjustType (qty is always positive;
        // direction is conveyed by adjustType).
        await apiClient.post("/stock/adjustment", {
          storeId: locationId,
          chalanNo: returnNumber,
          notes: `Return to ${suppliers.find((s) => s.id === supplierId)?.name}: ${item.reason || mainReason}`,
          items: [{
            batchId: item.batchId,
            adjustedQty: item.quantity,
            adjustType: "negative",
            adjustReason: item.reason || mainReason,
          }],
        });
      }

      return returnRecord;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["supplier-returns"] });
      queryClient.invalidateQueries({ queryKey: ["batches"] });
      queryClient.invalidateQueries({ queryKey: ["returnable-batches"] });
      toast.success("Return created - Stock adjusted");
      resetForm();
      setIsCreateOpen(false);
    },
    onError: (error) => {
      toast.error("Failed to create return: " + error.message);
    },
  });

  // Mark return as completed
  const completeReturnMutation = useMutation({
    mutationFn: async (returnId: string) => {
      await supabase
        .from("supplier_returns")
        .update({ status: "completed" })
        .eq("id", returnId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["supplier-returns"] });
      toast.success("Return marked as completed");
    },
  });

  // Cancel return (restore stock)
  const cancelReturnMutation = useMutation({
    mutationFn: async (returnId: string) => {
      // Get return items
      const { data: items } = await supabase
        .from("supplier_return_items")
        .select("*")
        .eq("return_id", returnId);

      if (items) {
        for (const item of items) {
          // Restore the qty back via /stock/adjustment (positive).
          const restoreStoreId = selectedReturn
            ? (returns.find((r: any) => r.id === selectedReturn)?.location_id || "")
            : "";
          await apiClient.post("/stock/adjustment", {
            storeId: restoreStoreId,
            chalanNo: `CANCEL-${returnId}`,
            notes: `Restore from cancelled return ${returnId}`,
            items: [{
              batchId: item.batch_id,
              adjustedQty: item.quantity,
              adjustType: "positive",
              adjustReason: `Restore from cancelled return ${returnId}`,
            }],
          });
        }
      }

      // Update return status
      await supabase
        .from("supplier_returns")
        .update({ status: "cancelled" })
        .eq("id", returnId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["supplier-returns"] });
      queryClient.invalidateQueries({ queryKey: ["batches"] });
      toast.success("Return cancelled - Stock restored");
    },
  });

  const addReturnItem = () => {
    if (!selectedBatchId || !returnQty) {
      toast.error("Select a batch and quantity");
      return;
    }

    const batch = availableBatches.find((b) => b.id === selectedBatchId || b.stockdtl_pk_no === selectedBatchId);
    if (!batch) return;

    const qty = parseInt(returnQty);
    const availableQty = batch.quantity || batch.balance_qty || 0;
    if (qty <= 0 || qty > availableQty) {
      toast.error("Invalid quantity");
      return;
    }

    if (returnItems.some((i) => i.batchId === selectedBatchId)) {
      toast.error("Batch already added");
      return;
    }

    setReturnItems([
      ...returnItems,
      {
        batchId: batch.id || batch.stockdtl_pk_no,
        batchNumber: batch.batch_number || batch.batch_no,
        medicineName: batch.medicine?.name || batch.item_name || "Unknown",
        quantity: qty,
        availableQty: batch.quantity || batch.balance_qty || 0,
        expiryDate: batch.expiry_date,
        tradePrice: batch.trade_price || batch.item_rate || 0,
        reason: itemReason,
      },
    ]);

    setSelectedBatchId("");
    setReturnQty("");
    setItemReason("");
  };

  const removeReturnItem = (batchId: string) => {
    setReturnItems(returnItems.filter((i) => i.batchId !== batchId));
  };

  const resetForm = () => {
    setSupplierId("");
    setLocationId("");
    setMainReason("");
    setNotes("");
    setReturnItems([]);
    setSelectedBatchId("");
    setReturnQty("");
    setItemReason("");
  };

  const filteredReturns = (returns as any[]).filter((r) => {
    if (!searchQuery) return true;
    const search = searchQuery.toLowerCase();
    return (
      r.return_number?.toLowerCase().includes(search) ||
      r.supplier?.name?.toLowerCase().includes(search)
    );
  });

  const getStatusBadge = (status: string) => {
    const variants: Record<string, { className: string; icon: React.ReactNode }> = {
      pending: { className: "bg-warning/10 text-warning border-warning/20", icon: <Clock className="h-3 w-3" /> },
      completed: { className: "bg-success/10 text-success border-success/20", icon: <Check className="h-3 w-3" /> },
      cancelled: { className: "bg-destructive/10 text-destructive border-destructive/20", icon: <X className="h-3 w-3" /> },
    };
    const variant = variants[status] || variants.pending;
    return (
      <Badge variant="outline" className={cn("gap-1", variant.className)}>
        {variant.icon}
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </Badge>
    );
  };

  const totalValue = returnItems.reduce(
    (sum, item) => sum + (Number(item.quantity || 0) * Number(item.tradePrice || 0)),
    0
  );

  return (
    <MainLayout title="Return to Supplier" subtitle="Manage product returns to vendors">
      {/* Top Actions */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by return number or supplier..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>

        <div className="flex gap-3">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>

          <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <Plus className="h-4 w-4" />
                New Return
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-hidden flex flex-col p-0">
              <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30 flex-shrink-0">
                <DialogTitle className="text-xl font-semibold flex items-center gap-2">
                  <Undo2 className="h-5 w-5" />
                  Return to Supplier
                </DialogTitle>
                <DialogDescription className="text-base">
                  Create a return for damaged, expired, or incorrect stock
                </DialogDescription>
              </DialogHeader>

              <div className="px-6 py-6 overflow-y-auto flex-1 min-h-0 space-y-6">
                {/* Supplier & Location */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Supplier *</Label>
                    <Select value={supplierId} onValueChange={(v) => {
                      setSupplierId(v);
                      setReturnItems([]);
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
                    <Label>Location *</Label>
                    <Select value={locationId} onValueChange={(v) => {
                      setLocationId(v);
                      setReturnItems([]);
                    }}>
                      <SelectTrigger>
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

                {/* Main Reason */}
                <div className="space-y-2">
                  <Label>Return Reason *</Label>
                  <Select value={mainReason} onValueChange={setMainReason}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select primary reason" />
                    </SelectTrigger>
                    <SelectContent>
                      {RETURN_REASONS.map((reason) => (
                        <SelectItem key={reason} value={reason}>{reason}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Return Items */}
                {supplierId && locationId && (
                  <div className="border-t pt-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <Label className="text-base font-semibold">Items to Return *</Label>
                      <Badge variant="outline">{returnItems.length} items</Badge>
                    </div>

                    {/* Add Item Form */}
                    <div className="grid grid-cols-4 gap-2 p-3 bg-muted/30 rounded-lg">
                      <Select value={selectedBatchId} onValueChange={setSelectedBatchId}>
                        <SelectTrigger className="col-span-2">
                          <SelectValue placeholder="Select batch" />
                        </SelectTrigger>
                        <SelectContent>
                          {availableBatches.map((batch) => (
                            <SelectItem key={batch.id || batch.stockdtl_pk_no} value={batch.id || batch.stockdtl_pk_no}>
                              {batch.medicine?.name || batch.item_name} - {batch.batch_number || batch.batch_no} (Qty: {batch.quantity || batch.balance_qty})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        type="number"
                        placeholder="Qty"
                        value={returnQty}
                        onChange={(e) => setReturnQty(e.target.value)}
                        min={1}
                      />
                      <div className="flex gap-1">
                        <Select value={itemReason} onValueChange={setItemReason}>
                          <SelectTrigger className="flex-1">
                            <SelectValue placeholder="Reason" />
                          </SelectTrigger>
                          <SelectContent>
                            {RETURN_REASONS.map((reason) => (
                              <SelectItem key={reason} value={reason}>{reason}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button type="button" size="icon" onClick={addReturnItem}>
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    {/* Items List */}
                    {returnItems.length > 0 && (
                      <div className="border rounded-lg divide-y max-h-60 overflow-y-auto">
                        {returnItems.map((item) => (
                          <div key={item.batchId} className="flex items-center justify-between p-3">
                            <div className="flex-1">
                              <p className="font-medium text-sm">{item.medicineName}</p>
                              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                <span>Batch: {item.batchNumber}</span>
                                <span>|</span>
                                <span>Exp: {format(new Date(item.expiryDate), "MMM yyyy")}</span>
                                {item.reason && (
                                  <>
                                    <span>|</span>
                                    <Badge variant="outline" className="text-xs h-5">
                                      <AlertTriangle className="h-3 w-3 mr-1" />
                                      {item.reason}
                                    </Badge>
                                  </>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-4">
                              <div className="text-right">
                                <p className="text-sm font-medium">{item.quantity} units</p>
                                <p className="text-xs text-muted-foreground">
                                  @ ৳{item.tradePrice}
                                </p>
                              </div>
                              <p className="text-sm font-semibold w-20 text-right">
                                ৳{Number(Number(item.quantity || 0) * Number(item.tradePrice || 0) || 0).toFixed(2)}
                              </p>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => removeReturnItem(item.batchId)}
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </div>
                          </div>
                        ))}
                        <div className="p-3 bg-muted/30 flex justify-between">
                          <span className="font-semibold">Total Return Value</span>
                          <span className="font-bold text-lg">৳{Number(totalValue || 0).toFixed(2)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Notes */}
                <div className="space-y-2">
                  <Label>Notes (Optional)</Label>
                  <Textarea
                    placeholder="Additional notes about this return..."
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
                  onClick={() => createReturnMutation.mutate()}
                  disabled={!supplierId || !locationId || !mainReason || returnItems.length === 0 || createReturnMutation.isPending}
                  className="h-11 text-base"
                >
                  {createReturnMutation.isPending ? "Processing..." : "Create Return"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Returns Table */}
      <div className="card-elevated overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="text-left p-4 text-sm font-medium text-foreground">Return #</th>
                <th className="text-left p-4 text-sm font-medium text-foreground">Supplier</th>
                <th className="text-left p-4 text-sm font-medium text-foreground">Location</th>
                <th className="text-left p-4 text-sm font-medium text-foreground">Reason</th>
                <th className="text-right p-4 text-sm font-medium text-foreground">Value</th>
                <th className="text-center p-4 text-sm font-medium text-foreground">Status</th>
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
              ) : filteredReturns.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-foreground">
                    No returns found
                  </td>
                </tr>
              ) : (
                filteredReturns.map((ret: any) => (
                  <tr key={ret.id} className="border-b border-border hover:bg-muted/20 transition-colors">
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Undo2 className="h-4 w-4 text-primary" />
                        <span className="font-mono text-sm font-medium">{ret.return_number}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Truck className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm">{ret.supplier?.name}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm">{ret.location?.name}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <Badge variant="secondary" className="gap-1">
                        <AlertTriangle className="h-3 w-3" />
                        {ret.reason}
                      </Badge>
                    </td>
                    <td className="p-4 text-right">
                      <span className="font-semibold">৳{Number(ret.total_amount || 0).toFixed(2)}</span>
                    </td>
                    <td className="p-4 text-center">
                      {getStatusBadge(ret.status)}
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-1 text-sm text-muted-foreground">
                        <Calendar className="h-3 w-3" />
                        {format(new Date(ret.created_at), "dd MMM yyyy")}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center justify-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setSelectedReturn(ret.id);
                            setIsViewOpen(true);
                          }}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {ret.status === "pending" && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => completeReturnMutation.mutate(ret.id)}
                              disabled={completeReturnMutation.isPending}
                            >
                              <Check className="h-4 w-4 mr-1" />
                              Complete
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => cancelReturnMutation.mutate(ret.id)}
                              disabled={cancelReturnMutation.isPending}
                            >
                              <X className="h-4 w-4 text-destructive" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View Return Details Dialog */}
      <Dialog open={isViewOpen} onOpenChange={setIsViewOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Undo2 className="h-5 w-5" />
              Return Details
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {returnDetails.length === 0 ? (
              <p className="text-muted-foreground text-center py-4">Loading items...</p>
            ) : (
              <div className="border rounded-lg divide-y">
                {(returnDetails as any[]).map((item) => (
                  <div key={item.id} className="flex items-center justify-between p-3">
                    <div>
                      <p className="font-medium text-sm">{item.batch?.medicine?.name || item.batch?.item_name}</p>
                      <p className="text-xs text-muted-foreground">
                        Batch: {item.batch?.batch_number || item.batch?.batch_no} | Exp: {item.batch?.expiry_date ? format(new Date(item.batch.expiry_date), "MMM yyyy") : "N/A"}
                      </p>
                      {item.reason && (
                        <Badge variant="outline" className="text-xs mt-1">
                          {item.reason}
                        </Badge>
                      )}
                    </div>
                    <div className="text-right">
                      <Badge>{item.quantity} units</Badge>
                      <p className="text-xs text-muted-foreground mt-1">
                        @ ৳{Number(item.batch?.trade_price || 0).toFixed(2)}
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
