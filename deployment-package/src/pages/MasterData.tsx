import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Store, Plus, Edit, Trash2, Loader2, Search } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";
import { useActionConfirm } from "@/hooks/useActionConfirm";

interface Location {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export default function MasterData() {
  const queryClient = useQueryClient();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const [searchTerm, setSearchTerm] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<Location | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    address: "",
    phone: "",
  });

  // Fetch all locations (including inactive) for master data management
  const { data: locations, isLoading } = useQuery<Location[]>({
    queryKey: ["locations-all"],
    queryFn: () => apiClient.get<Location[]>("/inventory/locations?active_only=false"),
  });

  // Create location mutation
  const createMutation = useMutation({
    mutationFn: async (data: { name: string; address?: string; phone?: string }) => {
      return apiClient.post<Location>("/inventory/locations", data);
    },
    onSuccess: () => {
      // Invalidate all location queries to refresh all pages throughout the application
      queryClient.invalidateQueries({ queryKey: ["locations-all"] });
      queryClient.invalidateQueries({ queryKey: ["locations"] });
      toast.success("Store added successfully");
      setIsDialogOpen(false);
      resetForm();
    },
    onError: (error: any) => {
      toast.error(`Failed to add store: ${error.message || "Unknown error"}`);
    },
  });

  // Update location mutation
  const updateMutation = useMutation({
    mutationFn: async (data: { id: string; name?: string; address?: string; phone?: string; is_active?: boolean }) => {
      return apiClient.patch<Location>("/inventory/locations", data);
    },
    onSuccess: () => {
      // Invalidate all location queries to refresh all pages throughout the application
      queryClient.invalidateQueries({ queryKey: ["locations-all"] });
      queryClient.invalidateQueries({ queryKey: ["locations"] });
      toast.success("Store updated successfully");
      setIsDialogOpen(false);
      resetForm();
    },
    onError: (error: any) => {
      toast.error(`Failed to update store: ${error.message || "Unknown error"}`);
    },
  });

  // Delete location mutation (soft delete)
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiClient.delete<{ message: string; data: Location }>(`/inventory/locations?id=${id}`);
    },
    onSuccess: () => {
      // Invalidate all location queries to refresh all pages throughout the application
      queryClient.invalidateQueries({ queryKey: ["locations-all"] });
      queryClient.invalidateQueries({ queryKey: ["locations"] });
      toast.success("Store deleted successfully");
    },
    onError: (error: any) => {
      toast.error(`Failed to delete store: ${error.message || "Unknown error"}`);
    },
  });

  // Toggle active status mutation
  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      return apiClient.patch<Location>("/inventory/locations", { id, is_active });
    },
    onSuccess: () => {
      // Invalidate all location queries to refresh all pages throughout the application
      queryClient.invalidateQueries({ queryKey: ["locations-all"] });
      queryClient.invalidateQueries({ queryKey: ["locations"] });
      toast.success("Store status updated");
    },
    onError: (error: any) => {
      toast.error(`Failed to update store status: ${error.message || "Unknown error"}`);
    },
  });

  const resetForm = () => {
    setFormData({ name: "", address: "", phone: "" });
    setEditingLocation(null);
  };

  const handleOpenDialog = (location?: Location) => {
    if (location) {
      setEditingLocation(location);
      setFormData({
        name: location.name,
        address: location.address || "",
        phone: location.phone || "",
      });
    } else {
      resetForm();
    }
    setIsDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setIsDialogOpen(false);
    resetForm();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.name.trim()) {
      toast.error("Store name is required");
      return;
    }

    const label = formData.name.trim();
    requestConfirm({
      title: editingLocation ? "Update store?" : "Add store?",
      description: editingLocation
        ? `Save changes to store "${label}"?`
        : `Create store "${label}"?`,
      confirmLabel: editingLocation ? "Update" : "Add",
      variant: "success",
      onConfirm: () => {
        if (editingLocation) {
          updateMutation.mutate({
            id: editingLocation.id,
            name: label,
            address: formData.address.trim() || undefined,
            phone: formData.phone.trim() || undefined,
          });
        } else {
          createMutation.mutate({
            name: label,
            address: formData.address.trim() || undefined,
            phone: formData.phone.trim() || undefined,
          });
        }
      },
    });
  };

  const handleDelete = (location: Location) => {
    requestConfirm({
      title: "Deactivate store?",
      description: `Deactivate store "${location.name}"? This will remove it from active use.`,
      confirmLabel: "Deactivate",
      variant: "destructive",
      onConfirm: () => deleteMutation.mutate(location.id),
    });
  };

  const handleToggleActive = (location: Location) => {
    const nextActive = !location.is_active;
    requestConfirm({
      title: nextActive ? "Activate store?" : "Deactivate store?",
      description: nextActive
        ? `Activate "${location.name}" for transactions and stock?`
        : `Deactivate "${location.name}"? It will be hidden from active lists.`,
      confirmLabel: nextActive ? "Activate" : "Deactivate",
      variant: nextActive ? "success" : "destructive",
      onConfirm: () =>
        toggleActiveMutation.mutate({
          id: location.id,
          is_active: nextActive,
        }),
    });
  };

  const filteredLocations = locations?.filter((location) =>
    location.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    location.address?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    location.phone?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const activeCount = locations?.filter((l) => l.is_active).length || 0;
  const inactiveCount = locations?.filter((l) => !l.is_active).length || 0;

  return (
    <MainLayout title="Store Setup" subtitle="Manage store locations">
      {confirmDialog}
      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-3 mb-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Stores</CardTitle>
            <Store className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{locations?.length || 0}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Stores</CardTitle>
            <Store className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">{activeCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Inactive Stores</CardTitle>
            <Store className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-muted-foreground">{inactiveCount}</div>
          </CardContent>
        </Card>
      </div>

      {/* Search and Add Button */}
      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search stores by name, address, or phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Button onClick={() => handleOpenDialog()}>
              <Plus className="mr-2 h-4 w-4" />
              Add Store
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Stores Table */}
      <Card>
        <CardHeader>
          <CardTitle>Stores</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredLocations && filteredLocations.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Address</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLocations.map((location) => (
                  <TableRow key={location.id}>
                    <TableCell className="font-medium">{location.name}</TableCell>
                    <TableCell>{location.address || "-"}</TableCell>
                    <TableCell>{location.phone || "-"}</TableCell>
                    <TableCell>
                      <Badge variant={location.is_active ? "default" : "secondary"}>
                        {location.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {format(new Date(location.created_at), "MMM d, yyyy")}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleToggleActive(location)}
                          disabled={toggleActiveMutation.isPending}
                        >
                          {location.is_active ? "Deactivate" : "Activate"}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenDialog(location)}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDelete(location)}
                          disabled={deleteMutation.isPending}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              {searchTerm ? "No stores found matching your search." : "No stores found. Add your first store to get started."}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add/Edit Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={handleCloseDialog}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold">
              {editingLocation ? "Edit Store" : "Add New Store"}
            </DialogTitle>
            <DialogDescription className="text-base">
              {editingLocation
                ? "Update store information below."
                : "Enter store information to add a new location."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit}>
            <div className="space-y-4 py-4 px-6">
              <div className="space-y-2">
                <Label htmlFor="name" className="text-sm font-medium">
                  Store Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="name"
                  placeholder="Enter store name"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  required
                  className="w-full"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="address" className="text-sm font-medium">
                  Address
                </Label>
                <Textarea
                  id="address"
                  placeholder="Enter store address"
                  value={formData.address}
                  onChange={(e) =>
                    setFormData({ ...formData, address: e.target.value })
                  }
                  rows={3}
                  className="resize-none"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone" className="text-sm font-medium">
                  Phone
                </Label>
                <Input
                  id="phone"
                  placeholder="Enter phone number"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: e.target.value })
                  }
                  className="w-full"
                />
              </div>
            </div>
            <DialogFooter className="px-6 pb-6 gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={handleCloseDialog}
                disabled={createMutation.isPending || updateMutation.isPending}
                className="flex-1 sm:flex-initial"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createMutation.isPending || updateMutation.isPending}
                className="flex-1 sm:flex-initial bg-green-600 hover:bg-green-700 text-white"
              >
                {(createMutation.isPending || updateMutation.isPending) ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {editingLocation ? "Updating..." : "Adding..."}
                  </>
                ) : (
                  editingLocation ? "Update Store" : "Add Store"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
