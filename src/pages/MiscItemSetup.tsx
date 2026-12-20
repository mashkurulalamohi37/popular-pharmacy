import { useState, useEffect, useMemo, type FormEvent } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { Loader2, Plus, Edit, Trash2, CheckCircle2, XCircle, Search, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { apiClient } from "@/lib/api-client";
import { safeToFixed } from "@/lib/safe-number";
import { format } from "date-fns";
import { ProductClassificationFields } from "@/components/master-data/ProductClassificationFields";
import { useActionConfirm } from "@/hooks/useActionConfirm";

interface MiscItem {
  id: string | number;
  item_code: string | null;
  barcode?: string | null;
  name: string;
  uom_name: string | null;
  unit?: string | null;
  unit_price: number | null;
  re_order_qty: number | null;
  supplier_id: string | null;
  manufacturer: string | null;
  category: string | null;
  is_active: boolean;
  approved: boolean;
  created_at: string;
  updated_at: string;
  product_class_id?: string | null;
  product_family_id?: string | null;
  product_segment_id?: string | null;
}

interface Supplier {
  id: string;
  company_name: string;
  name?: string;
}

interface UomOption {
  id: string;
  name: string;
  abbreviation: string | null;
}

export default function MiscItemSetup() {
  const queryClient = useQueryClient();
  const { request: requestConfirm, dialog: confirmDialog } = useActionConfirm();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [editingItem, setEditingItem] = useState<MiscItem | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [formData, setFormData] = useState({
    item_code: "",
    name: "",
    uom_name: "",
    unit_price: "",
    re_order_qty: "",
    supplier_id: "",
    manufacturer: "",
    category: "MISC",
    active: true,
    product_class_id: "",
    product_family_id: "",
    product_segment_id: "",
  });

  // Fetch suppliers for dropdown
  const { data: suppliers = [], isLoading: loadingSuppliers } = useQuery<Supplier[]>({
    queryKey: ["suppliers"],
    queryFn: () => apiClient.get<Supplier[]>("/purchasing/suppliers?is_active=true"),
  });

  const { data: uoms = [], isLoading: loadingUoms } = useQuery<UomOption[]>({
    queryKey: ["uom", "active"],
    queryFn: () => apiClient.get<UomOption[]>("/inventory/uom?active_only=true"),
  });

  const { data: miscCategoriesRaw = [] } = useQuery<Array<{ id: string; name: string }>>({
    queryKey: ["misc-categories"],
    queryFn: () => apiClient.getMiscCategories(),
  });

  const miscCategories = useMemo(() => {
    const list = [...miscCategoriesRaw];
    const cur = formData.category?.trim();
    if (cur && !list.some((c) => c.id === cur)) {
      list.unshift({ id: cur, name: cur });
    }
    return list;
  }, [miscCategoriesRaw, formData.category]);

  const seedUomMutation = useMutation({
    mutationFn: () => apiClient.seedDefaultUoms(),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ["uom"] });
      toast.success(data?.message ?? "Default units loaded");
    },
    onError: (e: Error) => toast.error(e.message || "Failed to load default units"),
  });

  const { data: items = [], isLoading: loadingItems, refetch: refetchItems } = useQuery<MiscItem[]>({
    queryKey: ["misc-items"],
    queryFn: () =>
      apiClient.get<MiscItem[]>("/inventory/medicines?active_only=false&category_type=misc"),
  });

  // Create misc item mutation
  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      return apiClient.post<MiscItem>("/inventory/medicines", {
        ...data,
        category: data.category || "MISC",
        expirable: false, // Misc items are never expirable
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["misc-items"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["approved-medicines"] });
      refetchItems();
      toast.success("Misc item added successfully");
      resetForm();
    },
    onError: (error: any) => {
      toast.error(`Failed to add misc item: ${error.message || "Unknown error"}`);
    },
  });

  // Update misc item mutation
  const updateMutation = useMutation({
    mutationFn: async (data: any) => {
      return apiClient.patch<MiscItem>("/inventory/medicines", {
        ...data,
        category: data.category || "MISC",
        expirable: false, // Misc items are never expirable
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["misc-items"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["approved-medicines"] });
      refetchItems();
      toast.success("Misc item updated successfully");
      resetForm();
    },
    onError: (error: any) => {
      toast.error(`Failed to update misc item: ${error.message || "Unknown error"}`);
    },
  });

  // Delete misc item mutation (soft delete)
  const deleteMutation = useMutation({
    mutationFn: async (id: string | number) => {
      return apiClient.patch<MiscItem>(`/inventory/medicines/${id}`, { is_active: false });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["misc-items"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      toast.success("Misc item deleted successfully");
    },
    onError: (error: any) => {
      toast.error(`Failed to delete misc item: ${error.message || "Unknown error"}`);
    },
  });

  // Approve misc item mutation
  const approveMutation = useMutation({
    mutationFn: async (id: string | number) => {
      return apiClient.patch<MiscItem>(`/inventory/medicines/${id}/approve`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["misc-items"] });
      queryClient.invalidateQueries({ queryKey: ["medicines"] });
      queryClient.invalidateQueries({ queryKey: ["approved-medicines"] });
      refetchItems();
      toast.success("Misc item approved successfully");
    },
    onError: (error: any) => {
      toast.error(`Failed to approve misc item: ${error.message || "Unknown error"}`);
    },
  });

  const handleApprove = (item: MiscItem) => {
    requestConfirm({
      title: "Approve misc item?",
      description: `Approve "${item.name}"? It will become available throughout the application.`,
      confirmLabel: "Approve",
      variant: "success",
      onConfirm: () => approveMutation.mutate(item.id),
    });
  };

  const resetForm = () => {
    setFormData({
      item_code: "",
      name: "",
      uom_name: "",
      unit_price: "",
      re_order_qty: "",
      supplier_id: "",
      manufacturer: "",
      category: "MISC",
      active: true,
      product_class_id: "",
      product_family_id: "",
      product_segment_id: "",
    });
    setEditingItem(null);
  };

  const handleOpenEdit = (item: MiscItem) => {
    setEditingItem(item);
    setFormData({
      item_code: item.item_code || item.barcode || "",
      name: item.name,
      uom_name: item.uom_name || item.unit || "",
      unit_price: item.unit_price?.toString() || "",
      re_order_qty: item.re_order_qty?.toString() || "",
      supplier_id: item.supplier_id || "",
      manufacturer: item.manufacturer || "",
      category: item.category || "MISC",
      active: item.is_active,
      product_class_id: item.product_class_id ? String(item.product_class_id) : "",
      product_family_id: item.product_family_id ? String(item.product_family_id) : "",
      product_segment_id: item.product_segment_id ? String(item.product_segment_id) : "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Check if editing from URL parameter (from MiscItemsList)
  useEffect(() => {
    const editId = searchParams.get("edit");
    if (editId && items.length > 0) {
      const itemToEdit = items.find((item) => String(item.id) === editId);
      if (itemToEdit && !editingItem) {
        handleOpenEdit(itemToEdit);
        // Clear the URL parameter
        navigate("/master-data/misc-items", { replace: true });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, items]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();

    if (!formData.name) {
      toast.error("Item Name is required");
      return;
    }
    if (!formData.uom_name) {
      toast.error("UoM Name is required");
      return;
    }
    if (!formData.product_class_id || !formData.product_family_id) {
      toast.error("Product class and product family are required");
      return;
    }

    // Generate item_code if not provided
    let itemCode = formData.item_code?.trim();
    if (!itemCode && !editingItem) {
      // Generate barcode for misc items (format: MISC000001)
      const prefix = formData.category || "MISC";
      const timestamp = Date.now().toString().slice(-6);
      itemCode = `${prefix}${timestamp}`;
    }

    const submitData = {
      ...(editingItem && { id: editingItem.id }),
      item_code: itemCode || "",
      barcode: itemCode || "",
      name: formData.name.trim(),
      uom_name: formData.uom_name,
      unit: formData.uom_name,
      unit_price: formData.unit_price ? parseFloat(formData.unit_price) : undefined,
      re_order_qty: formData.re_order_qty ? parseInt(formData.re_order_qty) : undefined,
      reorder_level: formData.re_order_qty ? parseInt(formData.re_order_qty) : undefined,
      supplier_id: formData.supplier_id || undefined,
      manufacturer: formData.manufacturer || undefined,
      category: formData.category || "MISC",
      expirable: false, // Misc items never expire
      is_active: formData.active,
      product_class_id: formData.product_class_id,
      product_family_id: formData.product_family_id,
      product_segment_id: formData.product_segment_id || undefined,
    };

    const label = formData.name.trim();
    requestConfirm({
      title: editingItem ? "Update misc item?" : "Save misc item?",
      description: editingItem
        ? `Save changes to "${label}"?`
        : `Create misc item "${label}"?`,
      confirmLabel: editingItem ? "Update" : "Save",
      variant: "success",
      onConfirm: () => {
        if (editingItem) {
          updateMutation.mutate(submitData);
        } else {
          createMutation.mutate(submitData);
        }
      },
    });
  };

  const handleDelete = (item: MiscItem) => {
    requestConfirm({
      title: "Deactivate misc item?",
      description: `Deactivate "${item.name}"? This will remove it from active use.`,
      confirmLabel: "Deactivate",
      variant: "destructive",
      onConfirm: () => deleteMutation.mutate(item.id),
    });
  };

  const filteredItems = useMemo(() => {
    if (!searchTerm) return items;
    const term = searchTerm.toLowerCase();
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(term) ||
        item.item_code?.toLowerCase().includes(term) ||
        item.category?.toLowerCase().includes(term) ||
        item.manufacturer?.toLowerCase().includes(term)
    );
  }, [items, searchTerm]);

  return (
    <MainLayout title="Misc Items Setup" subtitle="Manage miscellaneous items and equipment">
      {confirmDialog}
      {/* Add Misc Item Form */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>{editingItem ? "Edit Misc Item" : "Add Misc Item"}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
              <ProductClassificationFields
                value={{
                  product_class_id: formData.product_class_id,
                  product_family_id: formData.product_family_id,
                  product_segment_id: formData.product_segment_id,
                }}
                onChange={(v) =>
                  setFormData((prev) => ({
                    ...prev,
                    product_class_id: v.product_class_id,
                    product_family_id: v.product_family_id,
                    product_segment_id: v.product_segment_id,
                  }))
                }
              />
              {/* Category */}
              <div className="space-y-2">
                <Label htmlFor="category">
                  Category <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={formData.category}
                  onValueChange={(value) => setFormData({ ...formData, category: value })}
                  required
                >
                  <SelectTrigger id="category">
                    <SelectValue placeholder="Select Category" />
                  </SelectTrigger>
                  <SelectContent>
                    {miscCategories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                  {miscCategories.length === 0 && (
                    <p className="text-xs text-muted-foreground mt-1">Loading categories…</p>
                  )}
                </Select>
              </div>

              {/* Item Code */}
              <div className="space-y-2">
                <Label htmlFor="item_code">
                  Item Code / Barcode
                </Label>
                <Input
                  id="item_code"
                  placeholder="Auto-generated"
                  value={formData.item_code}
                  onChange={(e) => setFormData({ ...formData, item_code: e.target.value })}
                />
              </div>

              {/* Item Name */}
              <div className="space-y-2">
                <Label htmlFor="name">
                  Item Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="name"
                  placeholder="e.g., BP Machine, Stethoscope"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>

              {/* UoM Name */}
              <div className="space-y-2">
                <Label htmlFor="uom_name">
                  Unit of Measure <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={formData.uom_name}
                  onValueChange={(value) => setFormData({ ...formData, uom_name: value })}
                  required
                  disabled={loadingUoms}
                >
                  <SelectTrigger id="uom_name">
                    <SelectValue
                      placeholder={loadingUoms ? "Loading UOM..." : "Select UoM"}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {uoms.map((uom) => (
                      <SelectItem key={uom.id} value={uom.name}>
                        {uom.abbreviation ? `${uom.name} (${uom.abbreviation})` : uom.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {uoms.length === 0 && !loadingUoms && (
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => seedUomMutation.mutate()}
                      disabled={seedUomMutation.isPending}
                    >
                      {seedUomMutation.isPending ? (
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="mr-1 h-3 w-3" />
                      )}
                      Load default units
                    </Button>
                    <span className="text-xs text-muted-foreground">
                      or{" "}
                      <Link to="/master-data/uom" className="text-primary underline">
                        UOM Setup
                      </Link>
                    </span>
                  </div>
                )}
              </div>

              {/* Unit Price */}
              <div className="space-y-2">
                <Label htmlFor="unit_price">Unit Price</Label>
                <Input
                  id="unit_price"
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={formData.unit_price}
                  onChange={(e) => setFormData({ ...formData, unit_price: e.target.value })}
                />
              </div>

              {/* Re-order Quantity */}
              <div className="space-y-2">
                <Label htmlFor="re_order_qty">Re-order Level</Label>
                <Input
                  id="re_order_qty"
                  type="number"
                  placeholder="0"
                  value={formData.re_order_qty}
                  onChange={(e) => setFormData({ ...formData, re_order_qty: e.target.value })}
                />
              </div>

              {/* Supplier */}
              <div className="space-y-2">
                <Label htmlFor="supplier_id">Supplier</Label>
                <Select
                  value={formData.supplier_id}
                  onValueChange={(value) => setFormData({ ...formData, supplier_id: value })}
                  disabled={loadingSuppliers}
                >
                  <SelectTrigger id="supplier_id">
                    <SelectValue placeholder="Select Supplier" />
                  </SelectTrigger>
                  <SelectContent>
                    {suppliers.map((supplier) => (
                      <SelectItem key={supplier.id} value={supplier.id}>
                        {supplier.company_name || supplier.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Manufacturer */}
              <div className="space-y-2">
                <Label htmlFor="manufacturer">Manufacturer / Brand</Label>
                <Input
                  id="manufacturer"
                  placeholder="Manufacturer name"
                  value={formData.manufacturer}
                  onChange={(e) => setFormData({ ...formData, manufacturer: e.target.value })}
                />
              </div>

              {/* Active Status */}
              <div className="space-y-2 flex items-center">
                <Checkbox
                  id="active"
                  checked={formData.active}
                  onCheckedChange={(checked) =>
                    setFormData({ ...formData, active: checked as boolean })
                  }
                />
                <Label htmlFor="active" className="ml-2 cursor-pointer">
                  Active
                </Label>
              </div>
            </div>

            <div className="flex gap-2">
              <Button
                type="submit"
                disabled={createMutation.isPending || updateMutation.isPending}
              >
                {(createMutation.isPending || updateMutation.isPending) ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {editingItem ? "Updating..." : "Adding..."}
                  </>
                ) : (
                  <>
                    <Plus className="mr-2 h-4 w-4" />
                    {editingItem ? "Update Item" : "Add Item"}
                  </>
                )}
              </Button>
              {editingItem && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetForm}
                  disabled={createMutation.isPending || updateMutation.isPending}
                >
                  Cancel Edit
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Misc Items List */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <CardTitle>Misc Items List</CardTitle>
            <div className="relative w-full sm:w-auto">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search items..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 w-full sm:w-[300px]"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loadingItems ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredItems.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>UoM</TableHead>
                    <TableHead>Unit Price</TableHead>
                    <TableHead>Re-order Level</TableHead>
                    <TableHead>Manufacturer</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Approved</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-mono text-sm">
                        {item.item_code || item.barcode || "-"}
                      </TableCell>
                      <TableCell className="font-medium">{item.name}</TableCell>
                      <TableCell>
                        <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">
                          {item.category || "MISC"}
                        </span>
                      </TableCell>
                      <TableCell>{item.uom_name || item.unit || "-"}</TableCell>
                      <TableCell>
                        {item.unit_price != null && Number(item.unit_price) !== 0
                          ? `৳${safeToFixed(item.unit_price)}`
                          : "-"}
                      </TableCell>
                      <TableCell>{item.re_order_qty || item.reorder_level || "-"}</TableCell>
                      <TableCell>{item.manufacturer || "-"}</TableCell>
                      <TableCell>
                        {item.is_active ? (
                          <span className="text-green-600 flex items-center gap-1">
                            <CheckCircle2 className="h-4 w-4" />
                            Active
                          </span>
                        ) : (
                          <span className="text-red-600 flex items-center gap-1">
                            <XCircle className="h-4 w-4" />
                            Inactive
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {item.approved ? (
                          <span className="text-green-600">Yes</span>
                        ) : (
                          <span className="text-orange-600">Pending</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          {!item.approved && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleApprove(item)}
                              disabled={approveMutation.isPending}
                              title="Approve Item"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenEdit(item)}
                            title="Edit Item"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDelete(item)}
                            disabled={deleteMutation.isPending}
                            title="Delete Item"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              {searchTerm
                ? "No misc items found matching your search."
                : "No misc items found. Add your first misc item to get started."}
            </div>
          )}
        </CardContent>
      </Card>
    </MainLayout>
  );
}
