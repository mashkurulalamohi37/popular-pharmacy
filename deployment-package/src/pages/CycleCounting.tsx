import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { apiClient } from "@/lib/api-client";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  Plus,
  ClipboardCheck,
  CheckCircle2,
  AlertTriangle,
  ArrowUpDown,
  Save,
  X,
  Eye,
} from "lucide-react";
import { format } from "date-fns";

type CycleCount = {
  id: string;
  count_number: string;
  location_id: string;
  status: string;
  notes: string | null;
  created_at: string | null;
  completed_at: string | null;
  location?: { name: string };
};

type CycleCountItem = {
  id: string;
  cycle_count_id: string;
  batch_id: string;
  system_quantity: number;
  counted_quantity: number | null;
  variance: number | null;
  is_counted: boolean | null;
  notes: string | null;
  batch?: {
    batch_number: string;
    expiry_date: string;
    medicine?: { name: string };
  };
};

export default function CycleCounting() {
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedCount, setSelectedCount] = useState<CycleCount | null>(null);
  const [newCount, setNewCount] = useState({
    location_id: "",
    notes: "",
  });
  const [countedValues, setCountedValues] = useState<Record<string, { quantity: string; notes: string }>>({});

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

  // Fetch cycle counts
  const { data: cycleCounts = [], isLoading } = useQuery({
    queryKey: ["cycle_counts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cycle_counts")
        .select("*, location:locations(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as CycleCount[];
    },
  });

  // Fetch items for selected count
  const { data: countItems = [] } = useQuery({
    queryKey: ["cycle_count_items", selectedCount?.id],
    queryFn: async () => {
      if (!selectedCount) return [];
      const { data, error } = await supabase
        .from("cycle_count_items")
        .select("*")
        .eq("cycle_count_id", selectedCount.id);
      if (error) throw error;
      
      // Fetch batch details from EDI stock endpoints
      const itemsWithBatches = await Promise.all(
        (data as any[]).map(async (item) => {
          try {
            // Get batch details from EDI stock
            const batches = await apiClient.get<any[]>(`/inventory/batches`);
            const batch = batches.find((b) => b.stockdtl_pk_no === item.batch_id || b.id === item.batch_id);
            
            return {
              ...item,
              batch: batch ? {
                batch_number: batch.batch_no || batch.batch_number,
                expiry_date: batch.expiry_date,
                medicine: { name: batch.item_name }
              } : null
            };
          } catch (err) {
            console.error("Error fetching batch details:", err);
            return { ...item, batch: null };
          }
        })
      );
      
      return itemsWithBatches as CycleCountItem[];
    },
    enabled: !!selectedCount,
  });

  // Create cycle count mutation
  const createCountMutation = useMutation({
    mutationFn: async () => {
      // Generate count number
      const { data: countNumber, error: seqError } = await supabase.rpc("generate_cycle_count_number");
      if (seqError) throw seqError;

      // Create the cycle count
      const { data: cycleCount, error: countError } = await supabase
        .from("cycle_counts")
        .insert({
          count_number: countNumber,
          location_id: newCount.location_id,
          notes: newCount.notes || null,
          status: "in_progress",
        })
        .select()
        .single();
      if (countError) throw countError;

      // Get all batches with stock for this location using EDI stock endpoints
      const batches = await apiClient.get<any[]>(`/inventory/batches?locationId=${newCount.location_id}&quantity_gt=0`);
      
      // Create count items for each batch
      if (batches && batches.length > 0) {
        const items = batches.map((batch) => ({
          cycle_count_id: cycleCount.id,
          batch_id: batch.stockdtl_pk_no || batch.id, // Use EDI stock detail PK
          system_quantity: batch.balance_qty || batch.quantity || 0,
        }));

        const { error: itemsError } = await supabase.from("cycle_count_items").insert(items);
        if (itemsError) throw itemsError;
      }

      return cycleCount;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cycle_counts"] });
      setIsCreateOpen(false);
      setNewCount({ location_id: "", notes: "" });
      toast.success("Cycle count created successfully");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  // Update count item mutation
  const updateItemMutation = useMutation({
    mutationFn: async ({ itemId, countedQuantity, notes }: { itemId: string; countedQuantity: number; notes: string }) => {
      const item = countItems.find((i) => i.id === itemId);
      if (!item) throw new Error("Item not found");

      const variance = countedQuantity - item.system_quantity;

      const { error } = await supabase
        .from("cycle_count_items")
        .update({
          counted_quantity: countedQuantity,
          variance,
          is_counted: true,
          notes: notes || null,
          counted_at: new Date().toISOString(),
        })
        .eq("id", itemId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cycle_count_items"] });
      toast.success("Count recorded");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  // Complete cycle count and reconcile
  const completeCountMutation = useMutation({
    mutationFn: async () => {
      if (!selectedCount) throw new Error("No count selected");

      const uncountedItems = countItems.filter((i) => !i.is_counted);
      if (uncountedItems.length > 0) {
        throw new Error(`${uncountedItems.length} items have not been counted yet`);
      }

      // Process stock adjustments for variances using backend API.
      // The /stock/adjustment endpoint expects camelCase keys and 'positive' /
      // 'negative' as adjustType values (which it then maps to
      // adjustment_positive / adjustment_negative movements at approve time).
      for (const item of countItems) {
        if (item.variance && item.variance !== 0) {
          const adjustType = item.variance > 0 ? "positive" : "negative";
          await apiClient.post("/stock/adjustment", {
            storeId: selectedCount.location_id,
            chalanNo: selectedCount.count_number,
            notes: `Cycle count adjustment (${selectedCount.count_number}): ${item.notes || "Physical count reconciliation"}`,
            items: [{
              batchId: item.batch_id,
              adjustedQty: Math.abs(item.variance),
              adjustType,
              adjustReason: item.notes || "Physical count reconciliation",
            }],
          });
        }
      }

      // Mark cycle count as completed
      const { error } = await supabase
        .from("cycle_counts")
        .update({
          status: "completed",
          completed_at: new Date().toISOString(),
        })
        .eq("id", selectedCount.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cycle_counts"] });
      queryClient.invalidateQueries({ queryKey: ["batches"] });
      setSelectedCount(null);
      toast.success("Cycle count completed and stock reconciled");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  // Cancel cycle count
  const cancelCountMutation = useMutation({
    mutationFn: async () => {
      if (!selectedCount) throw new Error("No count selected");

      const { error } = await supabase
        .from("cycle_counts")
        .update({ status: "cancelled" })
        .eq("id", selectedCount.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cycle_counts"] });
      setSelectedCount(null);
      toast.success("Cycle count cancelled");
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const handleSaveCount = (itemId: string) => {
    const values = countedValues[itemId];
    if (!values || values.quantity === "") {
      toast.error("Please enter a count quantity");
      return;
    }
    updateItemMutation.mutate({
      itemId,
      countedQuantity: parseInt(values.quantity),
      notes: values.notes,
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "in_progress":
        return <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/30">In Progress</Badge>;
      case "completed":
        return <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30">Completed</Badge>;
      case "cancelled":
        return <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/30">Cancelled</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const totalItems = countItems.length;
  const countedItems = countItems.filter((i) => i.is_counted).length;
  const varianceItems = countItems.filter((i) => i.is_counted && i.variance !== 0).length;

  return (
    <MainLayout title="Cycle Counting" subtitle="Physical stock verification and reconciliation">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-end">
          <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="h-4 w-4 mr-2" />
                New Cycle Count
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create Cycle Count</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 pt-4">
                <div className="space-y-2">
                  <Label>Location *</Label>
                  <Select
                    value={newCount.location_id}
                    onValueChange={(value) => setNewCount({ ...newCount, location_id: value })}
                  >
                    <SelectTrigger>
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
                <div className="space-y-2">
                  <Label>Notes</Label>
                  <Textarea
                    value={newCount.notes}
                    onChange={(e) => setNewCount({ ...newCount, notes: e.target.value })}
                    placeholder="Optional notes..."
                  />
                </div>
                <Button
                  className="w-full"
                  onClick={() => createCountMutation.mutate()}
                  disabled={!newCount.location_id || createCountMutation.isPending}
                >
                  {createCountMutation.isPending ? "Creating..." : "Create Cycle Count"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {/* Cycle Count Detail View */}
        {selectedCount && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ClipboardCheck className="h-5 w-5" />
                  {selectedCount.count_number}
                </CardTitle>
                <p className="text-sm text-muted-foreground mt-1">
                  {selectedCount.location?.name} • {format(new Date(selectedCount.created_at!), "PPp")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {getStatusBadge(selectedCount.status)}
                <Button variant="ghost" size="icon" onClick={() => setSelectedCount(null)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Progress Stats */}
              <div className="grid grid-cols-3 gap-4">
                <div className="text-center p-3 rounded-lg bg-muted/50">
                  <p className="text-2xl font-bold text-foreground">{countedItems}/{totalItems}</p>
                  <p className="text-sm text-muted-foreground">Items Counted</p>
                </div>
                <div className="text-center p-3 rounded-lg bg-muted/50">
                  <p className="text-2xl font-bold text-foreground">{varianceItems}</p>
                  <p className="text-sm text-muted-foreground">With Variance</p>
                </div>
                <div className="text-center p-3 rounded-lg bg-muted/50">
                  <p className="text-2xl font-bold text-foreground">
                    {totalItems > 0 ? Math.round((countedItems / totalItems) * 100) : 0}%
                  </p>
                  <p className="text-sm text-muted-foreground">Complete</p>
                </div>
              </div>

              {/* Count Items Table */}
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Medicine</TableHead>
                      <TableHead>Batch</TableHead>
                      <TableHead>Expiry</TableHead>
                      <TableHead className="text-center">System Qty</TableHead>
                      <TableHead className="text-center">Counted Qty</TableHead>
                      <TableHead className="text-center">Variance</TableHead>
                      <TableHead>Notes</TableHead>
                      <TableHead className="w-[100px]">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {countItems.map((item) => (
                      <TableRow key={item.id} className={item.is_counted && item.variance !== 0 ? "bg-amber-500/5" : ""}>
                        <TableCell className="font-medium">{item.batch?.medicine?.name}</TableCell>
                        <TableCell>{item.batch?.batch_number}</TableCell>
                        <TableCell>{format(new Date(item.batch?.expiry_date!), "MMM yyyy")}</TableCell>
                        <TableCell className="text-center">{item.system_quantity}</TableCell>
                        <TableCell className="text-center">
                          {item.is_counted ? (
                            item.counted_quantity
                          ) : selectedCount.status === "in_progress" ? (
                            <Input
                              type="number"
                              min="0"
                              className="w-20 text-center mx-auto"
                              value={countedValues[item.id]?.quantity || ""}
                              onChange={(e) =>
                                setCountedValues({
                                  ...countedValues,
                                  [item.id]: { ...countedValues[item.id], quantity: e.target.value },
                                })
                              }
                            />
                          ) : (
                            "-"
                          )}
                        </TableCell>
                        <TableCell className="text-center">
                          {item.is_counted ? (
                            <span
                              className={
                                item.variance === 0
                                  ? "text-emerald-600"
                                  : item.variance! > 0
                                  ? "text-blue-600"
                                  : "text-destructive"
                              }
                            >
                              {item.variance! > 0 ? "+" : ""}
                              {item.variance}
                            </span>
                          ) : (
                            "-"
                          )}
                        </TableCell>
                        <TableCell>
                          {item.is_counted ? (
                            item.notes || "-"
                          ) : selectedCount.status === "in_progress" ? (
                            <Input
                              className="w-32"
                              placeholder="Notes..."
                              value={countedValues[item.id]?.notes || ""}
                              onChange={(e) =>
                                setCountedValues({
                                  ...countedValues,
                                  [item.id]: { ...countedValues[item.id], notes: e.target.value },
                                })
                              }
                            />
                          ) : (
                            "-"
                          )}
                        </TableCell>
                        <TableCell>
                          {!item.is_counted && selectedCount.status === "in_progress" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleSaveCount(item.id)}
                              disabled={updateItemMutation.isPending}
                            >
                              <Save className="h-4 w-4" />
                            </Button>
                          )}
                          {item.is_counted && (
                            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                    {countItems.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                          No items to count at this location
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>

              {/* Action Buttons */}
              {selectedCount.status === "in_progress" && (
                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => cancelCountMutation.mutate()}
                    disabled={cancelCountMutation.isPending}
                  >
                    Cancel Count
                  </Button>
                  <Button
                    onClick={() => completeCountMutation.mutate()}
                    disabled={completeCountMutation.isPending || countedItems < totalItems}
                  >
                    <ArrowUpDown className="h-4 w-4 mr-2" />
                    Complete & Reconcile
                  </Button>
                </div>
              )}

              {selectedCount.status === "completed" && varianceItems > 0 && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-500/10 text-emerald-600">
                  <CheckCircle2 className="h-5 w-5" />
                  <span className="text-sm font-medium">
                    Stock reconciled. {varianceItems} adjustment(s) applied.
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Cycle Counts List */}
        <Card>
          <CardHeader>
            <CardTitle>Cycle Count History</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Count #</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Completed</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead className="w-[80px]">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      Loading...
                    </TableCell>
                  </TableRow>
                ) : cycleCounts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      No cycle counts yet. Create one to start verifying stock.
                    </TableCell>
                  </TableRow>
                ) : (
                  cycleCounts.map((count) => (
                    <TableRow key={count.id}>
                      <TableCell className="font-medium">{count.count_number}</TableCell>
                      <TableCell>{count.location?.name}</TableCell>
                      <TableCell>{getStatusBadge(count.status)}</TableCell>
                      <TableCell>
                        {count.created_at ? format(new Date(count.created_at), "PP") : "-"}
                      </TableCell>
                      <TableCell>
                        {count.completed_at ? format(new Date(count.completed_at), "PP") : "-"}
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate">{count.notes || "-"}</TableCell>
                      <TableCell>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setSelectedCount(count)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
