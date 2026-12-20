import { useState } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { Input } from "@/components/ui/input";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  ArrowRightLeft,
  Search,
  Plus,
  Package,
  MapPin,
  Clock,
  Check,
  X,
  Truck,
  Eye,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { format } from "date-fns";

interface TransferItem {
  batch_id: string;
  batch_number: string;
  medicine_name: string;
  quantity: number;
  available_quantity: number;
  expiry_date: string;
}

export default function BatchTransfers() {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isViewOpen, setIsViewOpen] = useState(false);
  const [selectedTransfer, setSelectedTransfer] = useState<string | null>(null);
  
  // New transfer form state
  const [fromLocationId, setFromLocationId] = useState("");
  const [toLocationId, setToLocationId] = useState("");
  const [notes, setNotes] = useState("");
  const [transferItems, setTransferItems] = useState<TransferItem[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [transferQty, setTransferQty] = useState("");

  const queryClient = useQueryClient();

  // Fetch locations
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("locations")
        .select("*")
        .eq("is_active", true);
      if (error) throw error;
      return data;
    },
  });

  // Fetch transfers with related data
  const { data: transfers = [], isLoading } = useQuery({
    queryKey: ["batch_transfers", statusFilter],
    queryFn: async () => {
      let query = supabase
        .from("batch_transfers")
        .select(`
          *,
          from_location:locations!batch_transfers_from_location_id_fkey(name),
          to_location:locations!batch_transfers_to_location_id_fkey(name)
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

  // Fetch batches available at selected source location using EDI stock endpoints
  const { data: availableBatches = [] } = useQuery({
    queryKey: ["batches_for_transfer", fromLocationId],
    queryFn: async () => {
      if (!fromLocationId) return [];
      // Use the inventory/batches endpoint which uses edi_itemstock_dtl
      return apiClient.get<any[]>(`/inventory/batches?location_id=${fromLocationId}&quantity_gt=0`);
    },
    enabled: !!fromLocationId,
  });

  // Fetch transfer items for viewing
  const { data: transferDetails = [] } = useQuery({
    queryKey: ["transfer_items", selectedTransfer],
    queryFn: async () => {
      if (!selectedTransfer) return [];
      const { data, error } = await supabase
        .from("batch_transfer_items")
        .select(`
          *,
          source_batch:batches!batch_transfer_items_source_batch_id_fkey(
            batch_number,
            expiry_date,
            medicine:medicines!batches_medicine_id_fkey(name)
          )
        `)
        .eq("transfer_id", selectedTransfer);
      if (error) throw error;
      return data;
    },
    enabled: !!selectedTransfer,
  });

  // Create transfer mutation
  const createTransferMutation = useMutation({
    mutationFn: async () => {
      // Generate transfer number
      const { data: transferNumber } = await supabase.rpc("generate_transfer_number");

      // Create transfer record
      const { data: transfer, error: transferError } = await supabase
        .from("batch_transfers")
        .insert({
          transfer_number: transferNumber,
          from_location_id: fromLocationId,
          to_location_id: toLocationId,
          notes,
          status: "pending",
        })
        .select()
        .single();

      if (transferError) throw transferError;

      // Create transfer items
      const items = transferItems.map((item) => ({
        transfer_id: transfer.id,
        source_batch_id: item.batch_id,
        quantity: item.quantity,
      }));

      const { error: itemsError } = await supabase
        .from("batch_transfer_items")
        .insert(items);

      if (itemsError) throw itemsError;

      // Deduct quantities from source batches and create stock movements
      for (const item of transferItems) {
        // Get current batch quantity
        const { data: batch } = await supabase
          .from("batches")
          .select("quantity")
          .eq("id", item.batch_id)
          .single();

        if (batch) {
          // Update source batch quantity
          await supabase
            .from("batches")
            .update({ quantity: batch.quantity - item.quantity })
            .eq("id", item.batch_id);

          // Record stock movement (transfer out)
          await supabase.from("stock_movements").insert({
            batch_id: item.batch_id,
            location_id: fromLocationId,
            movement_type: "transfer_out",
            quantity: item.quantity,
            reference_number: transferNumber,
            transfer_to_location_id: toLocationId,
            notes: `Transfer to ${locations.find((l) => l.id === toLocationId)?.name}`,
          });
        }
      }

      return transfer;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["batch_transfers"] });
      queryClient.invalidateQueries({ queryKey: ["batches_for_transfer"] });
      toast.success("Transfer created successfully");
      resetForm();
      setIsCreateOpen(false);
    },
    onError: (error) => {
      toast.error("Failed to create transfer: " + error.message);
    },
  });

  // Receive transfer mutation
  const receiveTransferMutation = useMutation({
    mutationFn: async (transferId: string) => {
      // Get transfer details
      const { data: transfer } = await supabase
        .from("batch_transfers")
        .select("*, from_location:locations!batch_transfers_from_location_id_fkey(name)")
        .eq("id", transferId)
        .single();

      if (!transfer) throw new Error("Transfer not found");

      // Get transfer items with source batch data
      const { data: items } = await supabase
        .from("batch_transfer_items")
        .select(`
          *,
          source_batch:batches!batch_transfer_items_source_batch_id_fkey(*)
        `)
        .eq("transfer_id", transferId);

      if (!items) throw new Error("No items found");

      // Create new batches at destination and record movements
      for (const item of items) {
        const sourceBatch = item.source_batch as any;
        if (!sourceBatch) continue;

        // Check if batch already exists at destination
        const { data: existingBatch } = await supabase
          .from("batches")
          .select("id, quantity")
          .eq("location_id", transfer.to_location_id)
          .eq("medicine_id", sourceBatch.medicine_id)
          .eq("batch_number", sourceBatch.batch_number)
          .maybeSingle();

        let destinationBatchId: string;

        if (existingBatch) {
          // Update existing batch quantity
          await supabase
            .from("batches")
            .update({ quantity: existingBatch.quantity + item.quantity })
            .eq("id", existingBatch.id);
          destinationBatchId = existingBatch.id;
        } else {
          // Create new batch at destination
          const { data: newBatch } = await supabase
            .from("batches")
            .insert({
              medicine_id: sourceBatch.medicine_id,
              batch_number: sourceBatch.batch_number,
              expiry_date: sourceBatch.expiry_date,
              quantity: item.quantity,
              trade_price: sourceBatch.trade_price,
              mrp: sourceBatch.mrp,
              location_id: transfer.to_location_id,
              supplier_id: sourceBatch.supplier_id,
            })
            .select()
            .single();
          destinationBatchId = newBatch!.id;
        }

        // Update transfer item with destination batch
        await supabase
          .from("batch_transfer_items")
          .update({ destination_batch_id: destinationBatchId })
          .eq("id", item.id);

        // Record stock movement (transfer in)
        await supabase.from("stock_movements").insert({
          batch_id: destinationBatchId,
          location_id: transfer.to_location_id,
          movement_type: "transfer_in",
          quantity: item.quantity,
          reference_number: transfer.transfer_number,
          notes: `Received from ${(transfer.from_location as any)?.name}`,
        });
      }

      // Update transfer status
      await supabase
        .from("batch_transfers")
        .update({
          status: "completed",
          received_at: new Date().toISOString(),
        })
        .eq("id", transferId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["batch_transfers"] });
      queryClient.invalidateQueries({ queryKey: ["batches"] });
      toast.success("Transfer received successfully");
    },
    onError: (error) => {
      toast.error("Failed to receive transfer: " + error.message);
    },
  });

  // Cancel transfer mutation
  const cancelTransferMutation = useMutation({
    mutationFn: async (transferId: string) => {
      // Get transfer items to restore quantities
      const { data: items } = await supabase
        .from("batch_transfer_items")
        .select("*")
        .eq("transfer_id", transferId);

      if (items) {
        for (const item of items) {
          // Restore source batch quantity
          const { data: batch } = await supabase
            .from("batches")
            .select("quantity")
            .eq("id", item.source_batch_id)
            .single();

          if (batch) {
            await supabase
              .from("batches")
              .update({ quantity: batch.quantity + item.quantity })
              .eq("id", item.source_batch_id);
          }
        }
      }

      // Update transfer status
      await supabase
        .from("batch_transfers")
        .update({ status: "cancelled" })
        .eq("id", transferId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["batch_transfers"] });
      queryClient.invalidateQueries({ queryKey: ["batches"] });
      toast.success("Transfer cancelled");
    },
    onError: (error) => {
      toast.error("Failed to cancel transfer: " + error.message);
    },
  });

  const addItemToTransfer = () => {
    if (!selectedBatchId || !transferQty) return;

    const batch = availableBatches.find((b) => b.id === selectedBatchId);
    if (!batch) return;

    const qty = parseInt(transferQty);
    if (qty <= 0 || qty > batch.quantity) {
      toast.error("Invalid quantity");
      return;
    }

    // Check if already added
    if (transferItems.some((i) => i.batch_id === selectedBatchId)) {
      toast.error("Batch already added");
      return;
    }

    setTransferItems([
      ...transferItems,
      {
        batch_id: batch.id,
        batch_number: batch.batch_number,
        medicine_name: batch.medicine?.name || "Unknown",
        quantity: qty,
        available_quantity: batch.quantity,
        expiry_date: batch.expiry_date,
      },
    ]);

    setSelectedBatchId("");
    setTransferQty("");
  };

  const removeItemFromTransfer = (batchId: string) => {
    setTransferItems(transferItems.filter((i) => i.batch_id !== batchId));
  };

  const resetForm = () => {
    setFromLocationId("");
    setToLocationId("");
    setNotes("");
    setTransferItems([]);
    setSelectedBatchId("");
    setTransferQty("");
  };

  const filteredTransfers = (transfers as any[]).filter((t) =>
    t.transfer_number?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.from_location?.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.to_location?.name?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const getStatusBadge = (status: string) => {
    const variants: Record<string, { className: string; icon: React.ReactNode }> = {
      pending: { className: "bg-warning/10 text-warning border-warning/20", icon: <Clock className="h-3 w-3" /> },
      in_transit: { className: "bg-blue-500/10 text-blue-500 border-blue-500/20", icon: <Truck className="h-3 w-3" /> },
      completed: { className: "bg-success/10 text-success border-success/20", icon: <Check className="h-3 w-3" /> },
      cancelled: { className: "bg-destructive/10 text-destructive border-destructive/20", icon: <X className="h-3 w-3" /> },
    };
    const variant = variants[status] || variants.pending;
    return (
      <Badge variant="outline" className={cn("gap-1", variant.className)}>
        {variant.icon}
        {status.charAt(0).toUpperCase() + status.slice(1).replace("_", " ")}
      </Badge>
    );
  };

  return (
    <MainLayout title="Batch Transfers" subtitle="Move stock between locations">
      {/* Top Actions */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by transfer number or location..."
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
              <SelectItem value="in_transit">In Transit</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>

          <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <Plus className="h-4 w-4" />
                New Transfer
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Create Batch Transfer</DialogTitle>
                <DialogDescription>
                  Transfer stock from one location to another
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-4">
                {/* Locations */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>From Location</Label>
                    <Select value={fromLocationId} onValueChange={(v) => {
                      setFromLocationId(v);
                      setTransferItems([]);
                    }}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select source" />
                      </SelectTrigger>
                      <SelectContent>
                        {locations.map((loc) => (
                          <SelectItem key={loc.id} value={loc.id} disabled={loc.id === toLocationId}>
                            {loc.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>To Location</Label>
                    <Select value={toLocationId} onValueChange={setToLocationId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select destination" />
                      </SelectTrigger>
                      <SelectContent>
                        {locations.map((loc) => (
                          <SelectItem key={loc.id} value={loc.id} disabled={loc.id === fromLocationId}>
                            {loc.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Add Items */}
                {fromLocationId && toLocationId && (
                  <div className="space-y-3">
                    <Label>Add Items to Transfer</Label>
                    <div className="flex gap-2">
                      <Select value={selectedBatchId} onValueChange={setSelectedBatchId}>
                        <SelectTrigger className="flex-1">
                          <SelectValue placeholder="Select batch" />
                        </SelectTrigger>
                        <SelectContent>
                          {availableBatches.map((batch) => (
                            <SelectItem key={batch.id} value={batch.id}>
                              {batch.medicine?.name} - {batch.batch_number} (Qty: {batch.quantity})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        type="number"
                        placeholder="Qty"
                        value={transferQty}
                        onChange={(e) => setTransferQty(e.target.value)}
                        className="w-24"
                        min={1}
                      />
                      <Button type="button" onClick={addItemToTransfer}>
                        Add
                      </Button>
                    </div>

                    {/* Items List */}
                    {transferItems.length > 0 && (
                      <div className="border rounded-lg divide-y">
                        {transferItems.map((item) => (
                          <div key={item.batch_id} className="flex items-center justify-between p-3">
                            <div>
                              <p className="font-medium text-sm">{item.medicine_name}</p>
                              <p className="text-xs text-muted-foreground">
                                Batch: {item.batch_number} | Exp: {format(new Date(item.expiry_date), "MMM yyyy")}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <Badge variant="secondary">{item.quantity} units</Badge>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => removeItemFromTransfer(item.batch_id)}
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Notes */}
                <div className="space-y-2">
                  <Label>Notes (Optional)</Label>
                  <Textarea
                    placeholder="Add any notes for this transfer..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setIsCreateOpen(false)}>
                  Cancel
                </Button>
                <Button
                  onClick={() => createTransferMutation.mutate()}
                  disabled={!fromLocationId || !toLocationId || transferItems.length === 0 || createTransferMutation.isPending}
                >
                  {createTransferMutation.isPending ? "Creating..." : "Create Transfer"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Transfers Table */}
      <div className="card-elevated overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="text-left p-4 text-sm font-medium text-foreground">Transfer #</th>
                <th className="text-left p-4 text-sm font-medium text-foreground">From → To</th>
                <th className="text-left p-4 text-sm font-medium text-foreground">Date</th>
                <th className="text-center p-4 text-sm font-medium text-foreground">Status</th>
                <th className="text-center p-4 text-sm font-medium text-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-muted-foreground">
                    Loading transfers...
                  </td>
                </tr>
              ) : filteredTransfers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-muted-foreground">
                    No transfers found
                  </td>
                </tr>
              ) : (
                filteredTransfers.map((transfer) => (
                  <tr key={transfer.id} className="border-b border-border hover:bg-muted/20 transition-colors">
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <ArrowRightLeft className="h-4 w-4 text-primary" />
                        <span className="font-mono text-sm">{transfer.transfer_number}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm">{transfer.from_location?.name}</span>
                        <ArrowRightLeft className="h-3 w-3 text-muted-foreground" />
                        <span className="text-sm">{transfer.to_location?.name}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">
                        {format(new Date(transfer.created_at), "MMM dd, yyyy HH:mm")}
                      </span>
                    </td>
                    <td className="p-4 text-center">
                      {getStatusBadge(transfer.status || "pending")}
                    </td>
                    <td className="p-4">
                      <div className="flex items-center justify-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setSelectedTransfer(transfer.id);
                            setIsViewOpen(true);
                          }}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {transfer.status === "pending" && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => receiveTransferMutation.mutate(transfer.id)}
                              disabled={receiveTransferMutation.isPending}
                            >
                              <Check className="h-4 w-4 mr-1" />
                              Receive
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => cancelTransferMutation.mutate(transfer.id)}
                              disabled={cancelTransferMutation.isPending}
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

      {/* View Transfer Details Dialog */}
      <Dialog open={isViewOpen} onOpenChange={setIsViewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transfer Details</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {transferDetails.length === 0 ? (
              <p className="text-muted-foreground text-center py-4">Loading items...</p>
            ) : (
              <div className="border rounded-lg divide-y">
                {(transferDetails as any[]).map((item) => (
                  <div key={item.id} className="flex items-center justify-between p-3">
                    <div>
                      <p className="font-medium text-sm">{item.source_batch?.medicine?.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Batch: {item.source_batch?.batch_number} | Exp: {item.source_batch?.expiry_date ? format(new Date(item.source_batch.expiry_date), "MMM yyyy") : "N/A"}
                      </p>
                    </div>
                    <Badge>{item.quantity} units</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
