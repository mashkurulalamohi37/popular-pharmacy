import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { Ruler, Plus, Edit, Trash2, Search, Loader2, Sparkles } from "lucide-react";
import { format } from "date-fns";
import { apiClient } from "@/lib/api-client";
import { useActionConfirm } from "@/hooks/useActionConfirm";

interface UOM {
  id: string;
  name: string;
  abbreviation: string | null;
  description: string | null;
  is_active: boolean;
  status: number;
  created_at: string;
  updated_at: string;
}

export default function UOMSetup() {
  const queryClient = useQueryClient();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const [searchTerm, setSearchTerm] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<UOM | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    abbreviation: "",
    description: "",
    is_active: true,
  });

  const { data: uoms = [], isLoading } = useQuery<UOM[]>({
    queryKey: ["uom", "all"],
    queryFn: () => apiClient.get<UOM[]>("/inventory/uom?active_only=false"),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: formData.name.trim(),
        abbreviation: formData.abbreviation.trim() || null,
        description: formData.description.trim() || null,
        is_active: formData.is_active,
      };
      if (editingItem) {
        return apiClient.patch<UOM>("/inventory/uom", { id: editingItem.id, ...payload });
      }
      return apiClient.post<UOM>("/inventory/uom", payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["uom"] });
      toast.success(editingItem ? "UOM updated" : "UOM created");
      setIsDialogOpen(false);
      resetForm();
    },
    onError: (e: Error) => toast.error(e.message || "Save failed"),
  });

  const seedMutation = useMutation({
    mutationFn: () => apiClient.seedDefaultUoms(),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ["uom"] });
      toast.success(data?.message ?? "Default units loaded");
    },
    onError: (e: Error) => toast.error(e.message || "Seed failed"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => {
      const q = new URLSearchParams({ id });
      return apiClient.delete(`/inventory/uom?${q.toString()}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["uom"] });
      toast.success("UOM deactivated");
    },
    onError: (e: Error) => toast.error(e.message || "Delete failed"),
  });

  const resetForm = () => {
    setFormData({ name: "", abbreviation: "", description: "", is_active: true });
    setEditingItem(null);
  };

  const handleOpenDialog = (item?: UOM) => {
    if (item) {
      setEditingItem(item);
      setFormData({
        name: item.name,
        abbreviation: item.abbreviation || "",
        description: item.description || "",
        is_active: item.is_active,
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
      toast.error("UOM name is required");
      return;
    }
    const label = formData.name.trim();
    requestConfirm({
      title: editingItem ? "Update UOM?" : "Add UOM?",
      description: editingItem
        ? `Save changes to unit "${label}"?`
        : `Create unit of measure "${label}"?`,
      confirmLabel: editingItem ? "Update" : "Add",
      variant: "success",
      onConfirm: () => saveMutation.mutate(),
    });
  };

  const handleDelete = (item: UOM) => {
    requestConfirm({
      title: "Deactivate UOM?",
      description: `Deactivate "${item.name}"? Existing medicines using this UOM will keep their stored value.`,
      confirmLabel: "Deactivate",
      variant: "destructive",
      onConfirm: () => deleteMutation.mutate(item.id),
    });
  };

  const filteredItems = useMemo(
    () =>
      uoms.filter(
        (item) =>
          item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          item.abbreviation?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          item.description?.toLowerCase().includes(searchTerm.toLowerCase())
      ),
    [uoms, searchTerm]
  );

  const activeCount = uoms.filter((item) => item.is_active).length;
  const inactiveCount = uoms.filter((item) => !item.is_active).length;

  return (
    <MainLayout title="UOM Setup" subtitle="Manage units of measure">
      {confirmDialog}
      <div className="grid gap-4 md:grid-cols-3 mb-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total UOM</CardTitle>
            <Ruler className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{uoms.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active</CardTitle>
            <Ruler className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">{activeCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Inactive</CardTitle>
            <Ruler className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-muted-foreground">{inactiveCount}</div>
          </CardContent>
        </Card>
      </div>

      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search UOM..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {uoms.length === 0 && !isLoading && (
                <Button
                  variant="secondary"
                  onClick={() => seedMutation.mutate()}
                  disabled={seedMutation.isPending}
                >
                  {seedMutation.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="mr-2 h-4 w-4" />
                  )}
                  Load default units
                </Button>
              )}
              <Button onClick={() => handleOpenDialog()}>
                <Plus className="mr-2 h-4 w-4" />
                Add UOM
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Units of Measure</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredItems.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Abbreviation</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredItems.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">{item.name}</TableCell>
                    <TableCell>{item.abbreviation || "-"}</TableCell>
                    <TableCell>{item.description || "-"}</TableCell>
                    <TableCell>
                      <Badge variant={item.is_active ? "default" : "secondary"}>
                        {item.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {format(new Date(item.created_at), "MMM d, yyyy")}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => handleOpenDialog(item)}>
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDelete(item)}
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
            <div className="text-center py-8 space-y-3 text-muted-foreground">
              <p>
                {searchTerm
                  ? "No UOM found matching your search."
                  : "No units of measure yet."}
              </p>
              {!searchTerm && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => seedMutation.mutate()}
                  disabled={seedMutation.isPending}
                >
                  {seedMutation.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="mr-2 h-4 w-4" />
                  )}
                  Load pharmacy default units (Pcs, Box, Bottle…)
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={(open) => !open && handleCloseDialog()}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold">
              {editingItem ? "Edit UOM" : "Add New UOM"}
            </DialogTitle>
            <DialogDescription className="text-base">
              {editingItem
                ? "Update UOM information below."
                : "Enter UOM information to add a new entry."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit}>
            <div className="space-y-4 py-4 px-6">
              <div className="space-y-2">
                <Label htmlFor="name">
                  Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="name"
                  placeholder="e.g., Pcs, Box, Bottle"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="abbreviation">Abbreviation</Label>
                <Input
                  id="abbreviation"
                  placeholder="e.g., Pcs, Btl, Stp"
                  value={formData.abbreviation}
                  onChange={(e) => setFormData({ ...formData, abbreviation: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  placeholder="Enter description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={3}
                />
              </div>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="is_active"
                  checked={formData.is_active}
                  onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                  className="w-4 h-4"
                />
                <Label htmlFor="is_active" className="cursor-pointer">
                  Active
                </Label>
              </div>
            </div>
            <DialogFooter className="px-6 pb-6 gap-3">
              <Button type="button" variant="outline" onClick={handleCloseDialog}>
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-green-600 hover:bg-green-700 text-white"
                disabled={saveMutation.isPending}
              >
                {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editingItem ? "Update" : "Add"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
