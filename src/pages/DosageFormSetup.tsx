import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Pill, Plus, Edit, Trash2, Search, Loader2 } from "lucide-react";
import { format } from "date-fns";
import { apiClient } from "@/lib/api-client";
import { useActionConfirm } from "@/hooks/useActionConfirm";

interface DosageForm {
  id: string;
  name: string;
  code: string | null;
  unified_numeric_code?: number;
  description: string | null;
  is_active: boolean;
  status: number;
  created_at: string;
  updated_at: string;
}

export default function DosageFormSetup() {
  const qc = useQueryClient();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const [searchTerm, setSearchTerm] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DosageForm | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    code: "",
    unified_numeric_code: "",
    description: "",
    is_active: true,
  });

  const { data: dosageForms = [], isLoading } = useQuery<DosageForm[]>({
    queryKey: ["dosage-forms", "all"],
    queryFn: () => apiClient.get<DosageForm[]>("/inventory/dosage-forms?active_only=false"),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {
        name: formData.name.trim(),
        code: formData.code.trim() || null,
        description: formData.description.trim() || null,
        is_active: formData.is_active,
      };
      if (formData.unified_numeric_code.trim() !== "") {
        payload.unified_numeric_code = parseInt(formData.unified_numeric_code, 10);
      }
      if (editingItem) {
        return apiClient.patch("/inventory/dosage-forms", { id: editingItem.id, ...payload });
      }
      return apiClient.post("/inventory/dosage-forms", payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dosage-forms"] });
      toast.success(editingItem ? "Dosage form updated" : "Dosage form created");
      setIsDialogOpen(false);
      resetForm();
    },
    onError: (e: Error) => toast.error(e.message || "Save failed"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => {
      const q = new URLSearchParams({ id });
      return apiClient.delete(`/inventory/dosage-forms?${q.toString()}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dosage-forms"] });
      toast.success("Dosage form deactivated");
    },
    onError: (e: Error) => toast.error(e.message || "Delete failed"),
  });

  const resetForm = () => {
    setFormData({
      name: "",
      code: "",
      unified_numeric_code: "",
      description: "",
      is_active: true,
    });
    setEditingItem(null);
  };

  const handleOpenDialog = (item?: DosageForm) => {
    if (item) {
      setEditingItem(item);
      setFormData({
        name: item.name,
        code: item.code || "",
        unified_numeric_code: String(item.unified_numeric_code ?? ""),
        description: item.description || "",
        is_active: item.is_active,
      });
    } else {
      resetForm();
    }
    setIsDialogOpen(true);
  };

  const handleDialogOpenChange = (open: boolean) => {
    if (!open) {
      setIsDialogOpen(false);
      resetForm();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Dosage form name is required");
      return;
    }
    const label = formData.name.trim();
    requestConfirm({
      title: editingItem ? "Update dosage form?" : "Add dosage form?",
      description: editingItem
        ? `Save changes to "${label}"?`
        : `Create dosage form "${label}"?`,
      confirmLabel: editingItem ? "Update" : "Add",
      variant: "success",
      onConfirm: () => saveMutation.mutate(),
    });
  };

  const handleDelete = (item: DosageForm) => {
    requestConfirm({
      title: "Deactivate dosage form?",
      description: `Deactivate "${item.name}"? Items already using this name are unchanged.`,
      confirmLabel: "Deactivate",
      variant: "destructive",
      onConfirm: () => deleteMutation.mutate(item.id),
    });
  };

  const filteredItems = useMemo(
    () =>
      dosageForms.filter(
        (item) =>
          item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          item.code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          item.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          String(item.unified_numeric_code).includes(searchTerm.trim())
      ),
    [dosageForms, searchTerm]
  );

  const activeCount = dosageForms.filter((item) => item.is_active).length;
  const inactiveCount = dosageForms.filter((item) => !item.is_active).length;

  return (
    <MainLayout title="Dosage Form Setup" subtitle="Manage dosage forms and unified numeric codes">
      {confirmDialog}
      <div className="grid gap-4 md:grid-cols-3 mb-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Dosage Forms</CardTitle>
            <Pill className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{dosageForms.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active</CardTitle>
            <Pill className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">{activeCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Inactive</CardTitle>
            <Pill className="h-4 w-4 text-muted-foreground" />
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
                placeholder="Search by name, code, unified #, description…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Button type="button" onClick={() => handleOpenDialog()}>
              <Plus className="mr-2 h-4 w-4" />
              Add Dosage Form
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Dosage Forms</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center gap-2 text-muted-foreground py-8">
              <Loader2 className="h-5 w-5 animate-spin" />
              Loading…
            </div>
          ) : filteredItems.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Unified #</TableHead>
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
                    <TableCell>{item.code || "—"}</TableCell>
                    <TableCell>{item.unified_numeric_code ?? "—"}</TableCell>
                    <TableCell>{item.description || "—"}</TableCell>
                    <TableCell>
                      <Badge variant={item.is_active ? "default" : "secondary"}>
                        {item.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell>{format(new Date(item.created_at), "MMM d, yyyy")}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenDialog(item)}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleDelete(item)}
                          disabled={!item.is_active}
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
              {searchTerm
                ? "No dosage forms match your search."
                : "No dosage forms found. Run DB migrations or add a row."}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isDialogOpen} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold">{editingItem ? "Edit Dosage Form" : "Add Dosage Form"}</DialogTitle>
            <DialogDescription className="text-base">
              Unified # is a stable numeric code (e.g. Tab = 9, Cap = 10). Leave blank on create to
              auto-assign.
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
                  placeholder="e.g., Tab, Cap, Syr"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="code">Short code</Label>
                <Input
                  id="code"
                  placeholder="Optional legacy / display code"
                  value={formData.code}
                  onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="unified_numeric_code">Unified numeric code</Label>
                <Input
                  id="unified_numeric_code"
                  type="number"
                  min={0}
                  max={32767}
                  placeholder="Leave empty to auto-assign on create"
                  value={formData.unified_numeric_code}
                  onChange={(e) =>
                    setFormData({ ...formData, unified_numeric_code: e.target.value })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={3}
                />
              </div>
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="is_active"
                  checked={formData.is_active}
                  onCheckedChange={(v) =>
                    setFormData({ ...formData, is_active: v === true })
                  }
                />
                <Label htmlFor="is_active" className="cursor-pointer">
                  Active
                </Label>
              </div>
            </div>
            <DialogFooter className="px-6 pb-6 gap-3">
              <Button type="button" variant="outline" onClick={() => handleDialogOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending} className="bg-green-600 hover:bg-green-700 text-white">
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
