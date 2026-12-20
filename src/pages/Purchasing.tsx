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
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  ShoppingCart,
  Search,
  Plus,
  Truck,
  Building2,
  FileText,
  Calendar,
  CheckCircle,
  Clock,
  Package,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { format } from "date-fns";

export default function Purchasing() {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [newPO, setNewPO] = useState({
    supplierId: "",
    locationId: "",
    expectedDate: "",
    notes: "",
    items: [] as { medicineId: string; quantity: number; unitPrice: number }[],
  });
  const [selectedMedicine, setSelectedMedicine] = useState("");
  const [itemQuantity, setItemQuantity] = useState(0);
  const [itemPrice, setItemPrice] = useState(0);

  const queryClient = useQueryClient();

  // Fetch suppliers
  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => apiClient.getSuppliers(),
  });

  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data: medicines = [] } = useQuery({
    queryKey: ["medicines-po"],
    queryFn: () => apiClient.getApprovedMedicines(),
  });

  const { data: purchaseOrders = [], isLoading } = useQuery({
    queryKey: ["purchase-orders-legacy", statusFilter],
    queryFn: () =>
      apiClient.getPurchaseOrders(
        statusFilter !== "all" ? { status: statusFilter } : undefined
      ),
  });

  const createPOMutation = useMutation({
    mutationFn: async () => {
      if (!newPO.supplierId || !newPO.locationId || newPO.items.length === 0) {
        throw new Error("Please fill all required fields");
      }

      return apiClient.createPurchaseOrder({
        supplier_id: newPO.supplierId,
        location_id: newPO.locationId,
        expected_date: newPO.expectedDate || undefined,
        notes: newPO.notes,
        items: newPO.items.map((item) => ({
          medicine_id: item.medicineId,
          quantity_ordered: item.quantity,
          unit_price: item.unitPrice,
        })),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["purchase-orders-legacy"] });
      toast.success("Purchase Order created successfully");
      setIsCreateDialogOpen(false);
      setNewPO({ supplierId: "", locationId: "", expectedDate: "", notes: "", items: [] });
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const addItemToPO = () => {
    if (!selectedMedicine || itemQuantity <= 0) return;

    const medicine = medicines.find((m) => m.id === selectedMedicine);
    if (!medicine) return;

    setNewPO((prev) => ({
      ...prev,
      items: [...prev.items, { medicineId: selectedMedicine, quantity: itemQuantity, unitPrice: itemPrice }],
    }));
    setSelectedMedicine("");
    setItemQuantity(0);
    setItemPrice(0);
  };

  const removeItemFromPO = (index: number) => {
    setNewPO((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "draft":
        return <span className="badge-default">Draft</span>;
      case "sent":
        return <span className="badge-info">Sent</span>;
      case "partial":
        return <span className="badge-warning">Partial</span>;
      case "received":
        return <span className="badge-success">Received</span>;
      case "cancelled":
        return <span className="badge-danger">Cancelled</span>;
      default:
        return <span className="badge-default">{status}</span>;
    }
  };

  const filteredOrders = purchaseOrders.filter((po) => {
    if (!searchQuery) return true;
    const poNumber = po.po_number?.toLowerCase() || "";
    const supplierName = po.supplier?.name?.toLowerCase() || "";
    return poNumber.includes(searchQuery.toLowerCase()) || supplierName.includes(searchQuery.toLowerCase());
  });

  return (
    <MainLayout title="Purchasing" subtitle="Manage purchase orders and supplier transactions">
      {/* Actions */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by PO number or supplier..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 input-search"
          />
        </div>

        <div className="flex gap-3">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="sent">Sent</SelectItem>
              <SelectItem value="partial">Partial</SelectItem>
              <SelectItem value="received">Received</SelectItem>
            </SelectContent>
          </Select>

          <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
            <DialogTrigger asChild>
              <Button className="btn-gradient-primary gap-2">
                <Plus className="h-4 w-4" />
                Create PO
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col p-0">
              <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30 flex-shrink-0">
                <DialogTitle className="text-xl font-semibold">Create Purchase Order</DialogTitle>
              </DialogHeader>
              <div className="px-6 py-6 overflow-y-auto flex-1 min-h-0">
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-base">Supplier *</Label>
                    <Select value={newPO.supplierId} onValueChange={(v) => setNewPO((prev) => ({ ...prev, supplierId: v }))}>
                      <SelectTrigger className="h-12">
                        <SelectValue placeholder="Select supplier" />
                      </SelectTrigger>
                      <SelectContent>
                        {suppliers.map((s) => (
                          <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-base">Delivery Location *</Label>
                    <Select value={newPO.locationId} onValueChange={(v) => setNewPO((prev) => ({ ...prev, locationId: v }))}>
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

                <div>
                  <Label className="text-base">Expected Delivery Date</Label>
                  <Input
                    type="date"
                    className="h-12 text-lg"
                    value={newPO.expectedDate}
                    onChange={(e) => setNewPO((prev) => ({ ...prev, expectedDate: e.target.value }))}
                  />
                </div>

                <div>
                  <Label className="text-base">Notes</Label>
                  <Textarea
                    className="text-lg min-h-[100px]"
                    value={newPO.notes}
                    onChange={(e) => setNewPO((prev) => ({ ...prev, notes: e.target.value }))}
                    placeholder="Additional notes..."
                  />
                </div>

                {/* Add Items */}
                <div className="border-t border-border pt-6">
                  <Label className="mb-3 block text-base">Add Items</Label>
                  <div className="flex gap-3 mb-4">
                    <Select value={selectedMedicine} onValueChange={setSelectedMedicine}>
                      <SelectTrigger className="flex-1 h-12">
                        <SelectValue placeholder="Select medicine" />
                      </SelectTrigger>
                      <SelectContent>
                        {medicines.map((m) => (
                          <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      type="number"
                      placeholder="Qty"
                      className="w-20 h-12 text-lg"
                      value={itemQuantity || ""}
                      onChange={(e) => setItemQuantity(parseInt(e.target.value) || 0)}
                    />
                    <Input
                      type="number"
                      placeholder="Price"
                      className="w-24 h-12 text-lg"
                      value={itemPrice || ""}
                      onChange={(e) => setItemPrice(parseFloat(e.target.value) || 0)}
                    />
                    <Button variant="outline" className="h-12 w-12" onClick={addItemToPO} disabled={!selectedMedicine || itemQuantity <= 0}>
                      <Plus className="h-5 w-5" />
                    </Button>
                  </div>

                  {/* Items List */}
                  {newPO.items.length > 0 && (
                    <div className="space-y-2 max-h-40 overflow-y-auto">
                      {newPO.items.map((item, index) => {
                        const medicine = medicines.find((m) => m.id === item.medicineId);
                        return (
                          <div key={index} className="flex items-center justify-between p-2 bg-muted/30 rounded">
                            <span className="text-sm">{medicine?.name}</span>
                            <div className="flex items-center gap-3">
                              <span className="text-sm text-muted-foreground">
                                {item.quantity} × ৳{Number(item.unitPrice || 0)} = ৳{Number(Number(item.quantity || 0) * Number(item.unitPrice || 0) || 0).toFixed(2)}
                              </span>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6 text-destructive"
                                onClick={() => removeItemFromPO(index)}
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                      <div className="text-right pt-2 border-t border-border">
                        <span className="font-semibold">
                          Total: ৳{Number(newPO.items.reduce((sum, i) => sum + (Number(i.quantity || 0) * Number(i.unitPrice || 0)), 0) || 0).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
              </div>
              <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20 flex-shrink-0 flex gap-3">
                <Button
                  variant="outline"
                  onClick={() => setIsCreateDialogOpen(false)}
                  className="h-11 text-base"
                >
                  Cancel
                </Button>
                <Button
                  className="btn-gradient-primary h-11 text-base"
                  onClick={() => createPOMutation.mutate()}
                  disabled={!newPO.supplierId || !newPO.locationId || newPO.items.length === 0 || createPOMutation.isPending}
                >
                  {createPOMutation.isPending ? "Creating..." : "Create Purchase Order"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Purchase Orders Table */}
      <div className="card-elevated overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="table-header text-left p-4">PO Number</th>
                <th className="table-header text-left p-4">Supplier</th>
                <th className="table-header text-left p-4">Location</th>
                <th className="table-header text-center p-4">Items</th>
                <th className="table-header text-right p-4">Total</th>
                <th className="table-header text-center p-4">Status</th>
                <th className="table-header text-left p-4">Expected</th>
                <th className="table-header text-left p-4">Created</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-foreground">Loading...</td>
                </tr>
              ) : filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-foreground">No purchase orders found</td>
                </tr>
              ) : (
                filteredOrders.map((po) => (
                  <tr key={po.id} className="table-row">
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-primary" />
                        <span className="font-medium text-foreground">{po.po_number}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Truck className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm text-foreground">{po.supplier?.name}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm text-foreground">{po.location?.name}</span>
                      </div>
                    </td>
                    <td className="p-4 text-center">
                      <span className="text-sm font-medium">{po.items?.length || 0}</span>
                    </td>
                    <td className="p-4 text-right">
                      <span className="font-semibold text-foreground">৳{Number(po.total_amount || 0).toFixed(2)}</span>
                    </td>
                    <td className="p-4 text-center">
                      {getStatusBadge(po.status)}
                    </td>
                    <td className="p-4">
                      {po.expected_date ? (
                        <div className="flex items-center gap-1 text-sm text-muted-foreground">
                          <Calendar className="h-3 w-3" />
                          {format(new Date(po.expected_date), "dd MMM yyyy")}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-1 text-sm text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {format(new Date(po.created_at), "dd MMM yyyy")}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </MainLayout>
  );
}
