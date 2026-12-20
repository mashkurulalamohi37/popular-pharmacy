import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import { Loader2, Plus, Search, RefreshCw, Edit, Eye } from "lucide-react";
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

export default function EcommerceProducts() {
  const queryClient = useQueryClient();
  const [locationId, setLocationId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [isListedFilter, setIsListedFilter] = useState<string>("all");
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    is_listed: false,
    online_price: "",
    discount_percentage: "0",
    max_quantity_per_order: "10",
    show_stock_availability: true,
    featured: false,
    seo_title: "",
    seo_description: "",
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

  // Fetch e-commerce products
  const { data: products = [], isLoading, error, refetch } = useQuery({
    queryKey: ["ecommerce-products", locationId, isListedFilter],
    queryFn: async () => {
      try {
        const result = await apiClient.getEcommerceProducts(locationId, {
          is_listed: isListedFilter === "all" ? undefined : isListedFilter === "true",
        });
        console.log("Fetched products:", result);
        return result || [];
      } catch (err: any) {
        console.error("Error fetching e-commerce products:", err);
        toast.error(err.message || "Failed to load products");
        return [];
      }
    },
    enabled: !!locationId,
    retry: 1,
  });

  // Fetch medicines for sync (not needed for display, but available if needed)
  // const { data: medicines = [] } = useQuery({
  //   queryKey: ["medicines"],
  //   queryFn: () => apiClient.get("/inventory/medicines?active_only=true"),
  // });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) =>
      apiClient.updateEcommerceProduct(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ecommerce-products"] });
      toast.success("Product updated successfully");
      setIsEditDialogOpen(false);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to update product");
    },
  });

  const syncMutation = useMutation({
    mutationFn: (medicineId?: string) =>
      apiClient.syncInventoryToEcommerce(locationId, medicineId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ecommerce-products"] });
      toast.success("Inventory synced successfully");
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to sync inventory");
    },
  });

  const handleEdit = (product: any) => {
    setSelectedProduct(product);
    setEditForm({
      is_listed: product.is_listed || false,
      online_price: product.online_price?.toString() || "",
      discount_percentage: product.discount_percentage?.toString() || "0",
      max_quantity_per_order: product.max_quantity_per_order?.toString() || "10",
      show_stock_availability: product.show_stock_availability ?? true,
      featured: product.featured || false,
      seo_title: product.seo_title || "",
      seo_description: product.seo_description || "",
    });
    setIsEditDialogOpen(true);
  };

  const handleSave = () => {
    if (!selectedProduct) return;
    updateMutation.mutate({
      id: selectedProduct.id,
      data: {
        is_listed: editForm.is_listed,
        online_price: editForm.online_price ? parseFloat(editForm.online_price) : null,
        discount_percentage: parseFloat(editForm.discount_percentage) || 0,
        max_quantity_per_order: parseInt(editForm.max_quantity_per_order) || 10,
        show_stock_availability: editForm.show_stock_availability,
        featured: editForm.featured,
        seo_title: editForm.seo_title || null,
        seo_description: editForm.seo_description || null,
      },
    });
  };

  const filteredProducts = products.filter((p: any) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      p.medicine?.name?.toLowerCase().includes(query) ||
      p.medicine?.barcode?.toLowerCase().includes(query)
    );
  });

  return (
    <MainLayout>
      <div className="container mx-auto p-6 space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold">E-commerce Product Catalog</h1>
            <p className="text-muted-foreground mt-2">
              Manage products listed on your e-commerce store
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() => syncMutation.mutate()}
              disabled={syncMutation.isPending || !locationId}
              variant="outline"
            >
              {syncMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              Sync Inventory
            </Button>
          </div>
        </div>

        <Card>
          <CardHeader>
            <div className="flex justify-between items-center">
              <div>
                <CardTitle>Products</CardTitle>
                <CardDescription>
                  {filteredProducts.length} product{filteredProducts.length !== 1 ? "s" : ""} found
                </CardDescription>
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
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex gap-4 mb-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search products..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select value={isListedFilter} onValueChange={setIsListedFilter}>
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Products</SelectItem>
                  <SelectItem value="true">Listed Only</SelectItem>
                  <SelectItem value="false">Not Listed</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : error ? (
              <div className="text-center py-8">
                <p className="text-destructive mb-4">Failed to load products</p>
                <Button onClick={() => refetch()} variant="outline">
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Retry
                </Button>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Online Price</TableHead>
                    <TableHead>Discount</TableHead>
                    <TableHead>Stock</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredProducts.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                        No products found. Click "Sync Inventory" to add products.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredProducts.map((product: any) => (
                      <TableRow key={product.id}>
                        <TableCell>
                          <div>
                            <div className="font-medium">{product.medicine?.name || "N/A"}</div>
                            <div className="text-sm text-muted-foreground">
                              {product.medicine?.barcode || "No barcode"}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          {product.online_price
                            ? `৳${Number(product.online_price || 0).toFixed(2)}`
                            : "Not set"}
                        </TableCell>
                        <TableCell>
                          {product.discount_percentage > 0
                            ? `${product.discount_percentage}%`
                            : "None"}
                        </TableCell>
                        <TableCell>
                          <Badge variant={product.available_stock > 0 ? "default" : "destructive"}>
                            {product.available_stock || 0}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-2">
                            <Badge variant={product.is_listed ? "default" : "secondary"}>
                              {product.is_listed ? "Listed" : "Not Listed"}
                            </Badge>
                            {product.featured && (
                              <Badge variant="outline">Featured</Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedProduct(product);
                                setIsViewDialogOpen(true);
                              }}
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEdit(product)}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Edit Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col p-0">
            <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30">
              <DialogTitle>Edit Product Listing</DialogTitle>
            </DialogHeader>
            <div className="px-6 py-4 overflow-y-auto flex-1">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <Label>List on E-commerce</Label>
                  <Switch
                    checked={editForm.is_listed}
                    onCheckedChange={(checked) =>
                      setEditForm({ ...editForm, is_listed: checked })
                    }
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Online Price</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={editForm.online_price}
                      onChange={(e) =>
                        setEditForm({ ...editForm, online_price: e.target.value })
                      }
                      placeholder="0.00"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Discount (%)</Label>
                    <Input
                      type="number"
                      step="0.1"
                      value={editForm.discount_percentage}
                      onChange={(e) =>
                        setEditForm({ ...editForm, discount_percentage: e.target.value })
                      }
                      placeholder="0"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Max Quantity per Order</Label>
                    <Input
                      type="number"
                      value={editForm.max_quantity_per_order}
                      onChange={(e) =>
                        setEditForm({ ...editForm, max_quantity_per_order: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <Label>Show Stock Availability</Label>
                  <Switch
                    checked={editForm.show_stock_availability}
                    onCheckedChange={(checked) =>
                      setEditForm({ ...editForm, show_stock_availability: checked })
                    }
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label>Featured Product</Label>
                  <Switch
                    checked={editForm.featured}
                    onCheckedChange={(checked) =>
                      setEditForm({ ...editForm, featured: checked })
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label>SEO Title</Label>
                  <Input
                    value={editForm.seo_title}
                    onChange={(e) =>
                      setEditForm({ ...editForm, seo_title: e.target.value })
                    }
                    placeholder="Optional SEO title"
                  />
                </div>

                <div className="space-y-2">
                  <Label>SEO Description</Label>
                  <textarea
                    className="w-full min-h-[100px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={editForm.seo_description}
                    onChange={(e) =>
                      setEditForm({ ...editForm, seo_description: e.target.value })
                    }
                    placeholder="Optional SEO description"
                  />
                </div>
              </div>
            </div>
            <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20">
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={updateMutation.isPending}>
                {updateMutation.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Save Changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* View Dialog */}
        <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col p-0">
            <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30">
              <DialogTitle>Product Details</DialogTitle>
            </DialogHeader>
            <div className="px-6 py-6 overflow-y-auto flex-1">
              {selectedProduct && (
                <div className="space-y-6">
                  <div>
                    <Label className="text-muted-foreground">Product Name</Label>
                    <p className="font-medium">{selectedProduct.medicine?.name || "N/A"}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground">Barcode</Label>
                    <p>{selectedProduct.medicine?.barcode || "N/A"}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-muted-foreground">Online Price</Label>
                      <p>
                        {selectedProduct.online_price
                          ? `৳${Number(selectedProduct.online_price || 0).toFixed(2)}`
                          : "Not set"}
                      </p>
                    </div>
                    <div>
                      <Label className="text-muted-foreground">Discount</Label>
                      <p>{selectedProduct.discount_percentage || 0}%</p>
                    </div>
                    <div>
                      <Label className="text-muted-foreground">Available Stock</Label>
                      <p>{selectedProduct.available_stock || 0}</p>
                    </div>
                    <div>
                      <Label className="text-muted-foreground">Max Quantity</Label>
                      <p>{selectedProduct.max_quantity_per_order || 10}</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Badge variant={selectedProduct.is_listed ? "default" : "secondary"}>
                      {selectedProduct.is_listed ? "Listed" : "Not Listed"}
                    </Badge>
                    {selectedProduct.featured && <Badge variant="outline">Featured</Badge>}
                  </div>
                </div>
              )}
            </div>
            <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/30 gap-3">
              <Button variant="outline" onClick={() => setIsViewDialogOpen(false)} className="h-11 px-6">
                Close
              </Button>
              <Button onClick={() => {
                setIsViewDialogOpen(false);
                if (selectedProduct) handleEdit(selectedProduct);
              }} className="h-11 px-6">
                Edit
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}
