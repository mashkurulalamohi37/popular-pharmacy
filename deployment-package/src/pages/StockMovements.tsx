import { useState } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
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
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowLeftRight,
  RotateCcw,
  Trash2,
  Plus,
  Search,
  Filter,
  Package,
  Calendar,
  Building2,
  FileText,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { format } from "date-fns";

type MovementType = 
  | "purchase_in" 
  | "dispense_out" 
  | "adjustment_positive" 
  | "adjustment_negative" 
  | "transfer_in" 
  | "transfer_out" 
  | "return_to_supplier" 
  | "damage_wastage" 
  | "opening_stock";

const movementTypeConfig: Record<MovementType, { label: string; icon: React.ElementType; color: string }> = {
  purchase_in: { label: "Purchase In", icon: ArrowDownToLine, color: "text-success" },
  dispense_out: { label: "Dispense Out", icon: ArrowUpFromLine, color: "text-primary" },
  adjustment_positive: { label: "Adjustment (+)", icon: Plus, color: "text-success" },
  adjustment_negative: { label: "Adjustment (-)", icon: Trash2, color: "text-destructive" },
  transfer_in: { label: "Transfer In", icon: ArrowLeftRight, color: "text-info" },
  transfer_out: { label: "Transfer Out", icon: ArrowLeftRight, color: "text-warning" },
  return_to_supplier: { label: "Return to Supplier", icon: RotateCcw, color: "text-warning" },
  damage_wastage: { label: "Damage/Wastage", icon: Trash2, color: "text-destructive" },
  opening_stock: { label: "Opening Stock", icon: Package, color: "text-muted-foreground" },
};

export default function StockMovements() {
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [locationFilter, setLocationFilter] = useState<string>("all");
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [newMovement, setNewMovement] = useState({
    batchId: "",
    movementType: "adjustment_positive" as MovementType,
    quantity: 0,
    notes: "",
  });

  const queryClient = useQueryClient();

  // Fetch locations
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  // Fetch batches with medicine info using EDI stock endpoints
  const { data: batches = [] } = useQuery({
    queryKey: ["batches-with-medicines"],
    queryFn: async () => {
      // Use the inventory/batches endpoint which uses edi_itemstock_dtl
      return apiClient.get<any[]>("/inventory/batches");
    },
  });

  // Fetch stock movements
  const { data: movements = [], isLoading } = useQuery({
    queryKey: ["stock-movements", typeFilter, locationFilter],
    queryFn: () =>
      apiClient.getStockMovements({
        movement_type: typeFilter,
        location_id: locationFilter,
        limit: 100,
      }),
  });

  // Add stock movement mutation
  const addMovementMutation = useMutation({
    mutationFn: async (movement: typeof newMovement) => {
      const batch = batches.find((b) => b.id === movement.batchId);
      if (!batch) throw new Error("Batch not found");

      // Calculate new quantity
      const isIncoming = ["purchase_in", "adjustment_positive", "transfer_in", "opening_stock"].includes(movement.movementType);
      const quantityChange = isIncoming ? movement.quantity : -movement.quantity;
      const newQuantity = batch.quantity + quantityChange;

      if (newQuantity < 0) {
        throw new Error("Insufficient stock");
      }

      const adjustType =
        movement.movementType === "adjustment_negative" ? "negative" : "positive";
      await apiClient.post("/stock/adjustment", {
        storeId: batch.location_id,
        notes: movement.notes || movement.movementType,
        items: [
          {
            batchId: movement.batchId,
            medicineId: batch.medicine_id,
            adjustedQty: movement.quantity,
            adjustType,
          },
        ],
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["stock-movements"] });
      queryClient.invalidateQueries({ queryKey: ["batches-with-medicines"] });
      toast.success("Stock movement recorded successfully");
      setIsAddDialogOpen(false);
      setNewMovement({ batchId: "", movementType: "adjustment_positive", quantity: 0, notes: "" });
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const filteredMovements = movements.filter((m) => {
    if (!searchQuery) return true;
    const medicineName = String(m.medicine_name || "").toLowerCase();
    const batchNumber = String(m.batch_number || "").toLowerCase();
    return medicineName.includes(searchQuery.toLowerCase()) || batchNumber.includes(searchQuery.toLowerCase());
  });

  return (
    <MainLayout title="Stock Movements" subtitle="Track all inventory transactions">
      {/* Actions Bar */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by medicine or batch..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 input-search"
          />
        </div>

        <div className="flex gap-3">
          <Select value={locationFilter} onValueChange={setLocationFilter}>
            <SelectTrigger className="w-44">
              <Building2 className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Location" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Locations</SelectItem>
              {locations.map((loc) => (
                <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-44">
              <Filter className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Movement Type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              {Object.entries(movementTypeConfig).map(([key, config]) => (
                <SelectItem key={key} value={key}>{config.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
            <DialogTrigger asChild>
              <Button className="btn-gradient-primary gap-2">
                <Plus className="h-4 w-4" />
                Record Movement
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Record Stock Movement</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 mt-4">
                <div>
                  <Label>Batch</Label>
                  <Select value={newMovement.batchId} onValueChange={(v) => setNewMovement((prev) => ({ ...prev, batchId: v }))}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select batch" />
                    </SelectTrigger>
                    <SelectContent>
                      {batches.map((batch) => (
                        <SelectItem key={batch.id} value={batch.id}>
                          {batch.medicine?.name} - {batch.batch_number} (Qty: {batch.quantity})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label>Movement Type</Label>
                  <Select 
                    value={newMovement.movementType} 
                    onValueChange={(v) => setNewMovement((prev) => ({ ...prev, movementType: v as MovementType }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(movementTypeConfig).map(([key, config]) => (
                        <SelectItem key={key} value={key}>{config.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label>Quantity</Label>
                  <Input
                    type="number"
                    min="1"
                    value={newMovement.quantity}
                    onChange={(e) => setNewMovement((prev) => ({ ...prev, quantity: parseInt(e.target.value) || 0 }))}
                  />
                </div>

                <div>
                  <Label>Notes</Label>
                  <Textarea
                    value={newMovement.notes}
                    onChange={(e) => setNewMovement((prev) => ({ ...prev, notes: e.target.value }))}
                    placeholder="Optional notes..."
                  />
                </div>

                <Button
                  className="w-full btn-gradient-primary"
                  onClick={() => addMovementMutation.mutate(newMovement)}
                  disabled={!newMovement.batchId || newMovement.quantity <= 0 || addMovementMutation.isPending}
                >
                  {addMovementMutation.isPending ? "Recording..." : "Record Movement"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Movements Table */}
      <div className="card-elevated overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="table-header text-left p-4">Date/Time</th>
                <th className="table-header text-left p-4">Type</th>
                <th className="table-header text-left p-4">Medicine</th>
                <th className="table-header text-left p-4">Batch</th>
                <th className="table-header text-left p-4">Location</th>
                <th className="table-header text-right p-4">Quantity</th>
                <th className="table-header text-left p-4">Notes</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-muted-foreground">Loading...</td>
                </tr>
              ) : filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-muted-foreground">No movements found</td>
                </tr>
              ) : (
                filteredMovements.map((movement) => {
                  const config = movementTypeConfig[movement.movement_type as MovementType];
                  const Icon = config?.icon || Package;
                  const isIncoming = ["purchase_in", "adjustment_positive", "transfer_in", "opening_stock"].includes(movement.movement_type);

                  return (
                    <tr key={movement.id} className="table-row">
                      <td className="p-4">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Calendar className="h-3 w-3" />
                          {format(new Date(movement.created_at), "dd MMM yyyy, HH:mm")}
                        </div>
                      </td>
                      <td className="p-4">
                        <div className={cn("flex items-center gap-2", config?.color)}>
                          <Icon className="h-4 w-4" />
                          <span className="text-sm font-medium">{config?.label}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <p className="text-sm font-medium text-foreground">
                          {movement.batch?.medicine?.name || "N/A"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {movement.batch?.medicine?.generic_name}
                        </p>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{movement.batch?.batch_number}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{movement.location?.name}</span>
                      </td>
                      <td className="p-4 text-right">
                        <span className={cn(
                          "text-sm font-semibold",
                          isIncoming ? "text-success" : "text-destructive"
                        )}>
                          {isIncoming ? "+" : "-"}{movement.quantity}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground truncate max-w-xs block">
                          {movement.notes || "-"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </MainLayout>
  );
}
