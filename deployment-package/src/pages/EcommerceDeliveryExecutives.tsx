import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { Loader2, Plus, Edit, Trash2 } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
  DialogFooter,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

export default function EcommerceDeliveryExecutives() {
  const queryClient = useQueryClient();
  const [locationId, setLocationId] = useState<string>("");
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedExecutive, setSelectedExecutive] = useState<any>(null);
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    vehicle_number: "",
    is_active: true,
    current_status: "offline",
  });

  // Fetch locations
  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: () => apiClient.getLocations(true),
  });

  useEffect(() => {
    const saved = localStorage.getItem("selected_location_id");
    if (saved && locations.some((loc: any) => loc.id === saved)) {
      setLocationId(saved);
    } else if (locations.length > 0) {
      setLocationId(locations[0].id);
    }
  }, [locations]);

  // Fetch delivery executives
  const { data: executives = [], isLoading, error } = useQuery({
    queryKey: ["delivery-executives", locationId],
    queryFn: async () => {
      try {
        return await apiClient.getDeliveryExecutives(locationId) || [];
      } catch (err: any) {
        console.error("Error fetching delivery executives:", err);
        toast.error(err.message || "Failed to load delivery executives");
        return [];
      }
    },
    enabled: !!locationId,
    retry: 1,
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => apiClient.createDeliveryExecutive(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["delivery-executives"] });
      toast.success("Delivery executive created successfully");
      setIsCreateDialogOpen(false);
      resetForm();
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to create delivery executive");
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) =>
      apiClient.updateDeliveryExecutive(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["delivery-executives"] });
      toast.success("Delivery executive updated successfully");
      setIsEditDialogOpen(false);
      resetForm();
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to update delivery executive");
    },
  });

  const resetForm = () => {
    setFormData({
      name: "",
      phone: "",
      vehicle_number: "",
      is_active: true,
      current_status: "offline",
    });
    setSelectedExecutive(null);
  };

  const handleCreate = () => {
    if (!locationId) {
      toast.error("Please select a location");
      return;
    }
    createMutation.mutate({
      ...formData,
      location_id: locationId,
    });
  };

  const handleEdit = (executive: any) => {
    setSelectedExecutive(executive);
    setFormData({
      name: executive.name,
      phone: executive.phone,
      vehicle_number: executive.vehicle_number || "",
      is_active: executive.is_active,
      current_status: executive.current_status,
    });
    setIsEditDialogOpen(true);
  };

  const handleUpdate = () => {
    if (!selectedExecutive) return;
    updateMutation.mutate({
      id: selectedExecutive.id,
      data: formData,
    });
  };

  return (
    <MainLayout>
      <div className="container mx-auto p-6 space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold">Delivery Executives</h1>
            <p className="text-muted-foreground mt-2">
              Manage delivery staff and their availability
            </p>
          </div>
          <div className="flex gap-2">
            <Select value={locationId} onValueChange={setLocationId}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="Select location" />
              </SelectTrigger>
              <SelectContent>
                {locations.map((loc: any) => (
                  <SelectItem key={loc.id} value={loc.id}>
                    {loc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={() => setIsCreateDialogOpen(true)} disabled={!locationId}>
              <Plus className="mr-2 h-4 w-4" />
              Add Executive
            </Button>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Delivery Staff</CardTitle>
            <CardDescription>
              {executives.length} executive{executives.length !== 1 ? "s" : ""} found
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Vehicle Number</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Active</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {executives.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                        No delivery executives found. Click "Add Executive" to create one.
                      </TableCell>
                    </TableRow>
                  ) : (
                    executives.map((executive: any) => (
                      <TableRow key={executive.id}>
                        <TableCell className="font-medium">{executive.name}</TableCell>
                        <TableCell>{executive.phone}</TableCell>
                        <TableCell>{executive.vehicle_number || "N/A"}</TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              executive.current_status === "available"
                                ? "default"
                                : executive.current_status === "busy"
                                ? "secondary"
                                : "outline"
                            }
                          >
                            {executive.current_status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={executive.is_active ? "default" : "secondary"}>
                            {executive.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleEdit(executive)}
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Create Dialog */}
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col p-0">
            <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30">
              <DialogTitle>Add Delivery Executive</DialogTitle>
            </DialogHeader>
            <div className="px-6 py-4 overflow-y-auto flex-1">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Name *</Label>
                  <Input
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Executive name"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Phone *</Label>
                  <Input
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="Phone number"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Vehicle Number</Label>
                  <Input
                    value={formData.vehicle_number}
                    onChange={(e) =>
                      setFormData({ ...formData, vehicle_number: e.target.value })
                    }
                    placeholder="Optional"
                  />
                </div>
              </div>
            </div>
            <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20">
              <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleCreate} disabled={createMutation.isPending}>
                {createMutation.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Create
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Edit Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col p-0">
            <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30">
              <DialogTitle>Edit Delivery Executive</DialogTitle>
            </DialogHeader>
            <div className="px-6 py-4 overflow-y-auto flex-1">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Name *</Label>
                  <Input
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Phone *</Label>
                  <Input
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Vehicle Number</Label>
                  <Input
                    value={formData.vehicle_number}
                    onChange={(e) =>
                      setFormData({ ...formData, vehicle_number: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>Status</Label>
                  <Select
                    value={formData.current_status}
                    onValueChange={(value) =>
                      setFormData({ ...formData, current_status: value })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="available">Available</SelectItem>
                      <SelectItem value="busy">Busy</SelectItem>
                      <SelectItem value="offline">Offline</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20">
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleUpdate} disabled={updateMutation.isPending}>
                {updateMutation.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Update
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}
