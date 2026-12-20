import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";
import { toast } from "sonner";
import {
  Search,
  ShoppingCart,
  Star,
  Package,
  Filter,
  X,
  Plus,
  Minus,
  Heart,
  Loader2,
} from "lucide-react";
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
import { cn } from "@/lib/utils";

interface CartItem {
  product_id: string;
  product_name: string;
  price: number;
  quantity: number;
  max_quantity: number;
  available_stock: number;
}

export default function EcommerceStore() {
  const [locationId, setLocationId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [featuredFilter, setFeaturedFilter] = useState<string>("all");
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [isProductDialogOpen, setIsProductDialogOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);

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

  // Fetch e-commerce products (public API)
  const { data: products = [], isLoading, error } = useQuery({
    queryKey: ["ecommerce-products-public", locationId, featuredFilter],
    queryFn: async () => {
      try {
        const result = await apiClient.getEcommerceProductsPublic(locationId, {
          featured: featuredFilter === "featured" ? true : undefined,
        });
        return result || [];
      } catch (err: any) {
        console.error("Error fetching products:", err);
        // Don't show error toast for public API - might be expected if ecommerce not enabled
        if (err.status !== 404) {
          toast.error(err.message || "Failed to load products");
        }
        return [];
      }
    },
    enabled: !!locationId,
    retry: 1,
  });

  // Filter products by search
  const filteredProducts = useMemo(() => {
    if (!searchQuery) return products;
    const query = searchQuery.toLowerCase();
    return products.filter((p: any) =>
      p.medicine_name?.toLowerCase().includes(query) ||
      p.medicine_barcode?.toLowerCase().includes(query)
    );
  }, [products, searchQuery]);

  // Calculate cart total
  const cartTotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + (Number(item.price || 0) * Number(item.quantity || 0)), 0);
  }, [cart]);

  // Calculate cart item count
  const cartItemCount = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.quantity, 0);
  }, [cart]);

  const handleAddToCart = (product: any) => {
    const price = product.online_price
      ? parseFloat(product.online_price) *
        (1 - (product.discount_percentage || 0) / 100)
      : 0;

    const existingItem = cart.find((item) => item.product_id === product.id);

    if (existingItem) {
      if (existingItem.quantity >= (product.max_quantity_per_order || 10)) {
        toast.error(`Maximum quantity of ${product.max_quantity_per_order || 10} allowed`);
        return;
      }
      if (existingItem.quantity >= (product.available_stock || 0)) {
        toast.error("Insufficient stock");
        return;
      }
      setCart(
        cart.map((item) =>
          item.product_id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        )
      );
    } else {
      if (product.available_stock <= 0) {
        toast.error("Product out of stock");
        return;
      }
      setCart([
        ...cart,
        {
          product_id: product.id,
          product_name: product.medicine_name || "Unknown Product",
          price: price,
          quantity: 1,
          max_quantity: product.max_quantity_per_order || 10,
          available_stock: product.available_stock || 0,
        },
      ]);
    }
    toast.success("Added to cart");
  };

  const handleUpdateQuantity = (productId: string, delta: number) => {
    setCart(
      cart
        .map((item) => {
          if (item.product_id === productId) {
            const newQuantity = item.quantity + delta;
            if (newQuantity <= 0) return null;
            if (newQuantity > item.max_quantity) {
              toast.error(`Maximum quantity of ${item.max_quantity} allowed`);
              return item;
            }
            if (newQuantity > item.available_stock) {
              toast.error("Insufficient stock");
              return item;
            }
            return { ...item, quantity: newQuantity };
          }
          return item;
        })
        .filter((item): item is CartItem => item !== null)
    );
  };

  const handleRemoveFromCart = (productId: string) => {
    setCart(cart.filter((item) => item.product_id !== productId));
    toast.success("Removed from cart");
  };

  const handleViewProduct = (product: any) => {
    setSelectedProduct(product);
    setIsProductDialogOpen(true);
  };

  return (
    <MainLayout>
      <div className="container mx-auto p-6 space-y-6">
        {/* Header */}
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold">Online Store</h1>
            <p className="text-muted-foreground mt-2">
              Browse and order products online
            </p>
          </div>
          <Button
            onClick={() => setIsCartOpen(true)}
            className="relative"
            size="lg"
          >
            <ShoppingCart className="mr-2 h-5 w-5" />
            Cart
            {cartItemCount > 0 && (
              <Badge
                variant="destructive"
                className="absolute -top-2 -right-2 h-6 w-6 rounded-full p-0 flex items-center justify-center"
              >
                {cartItemCount}
              </Badge>
            )}
          </Button>
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="p-4">
            <div className="flex gap-4 flex-wrap">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search products..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select value={featuredFilter} onValueChange={setFeaturedFilter}>
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Products</SelectItem>
                  <SelectItem value="featured">Featured Only</SelectItem>
                </SelectContent>
              </Select>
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
          </CardContent>
        </Card>

        {/* Products Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <Skeleton key={i} className="h-80" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <Card>
            <CardContent className="p-12 text-center">
              <Package className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">No products found</h3>
              <p className="text-muted-foreground">
                {searchQuery
                  ? "Try adjusting your search terms"
                  : "No products are currently listed"}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filteredProducts.map((product: any) => {
              const price = product.online_price
                ? parseFloat(product.online_price)
                : 0;
              const discount = product.discount_percentage || 0;
              const finalPrice = price * (1 - discount / 100);
              const inStock = (product.available_stock || 0) > 0;
              const inCart = cart.find((item) => item.product_id === product.id);
              const cartQuantity = inCart?.quantity || 0;

              return (
                <Card
                  key={product.id}
                  className={cn(
                    "overflow-hidden hover:shadow-lg transition-shadow",
                    product.featured && "ring-2 ring-primary"
                  )}
                >
                  {product.featured && (
                    <div className="bg-primary text-primary-foreground text-xs font-semibold px-3 py-1 text-center">
                      ⭐ Featured
                    </div>
                  )}
                  <CardContent className="p-4">
                    <div className="space-y-3">
                      <div>
                        <h3
                          className="font-semibold text-lg cursor-pointer hover:text-primary transition-colors"
                          onClick={() => handleViewProduct(product)}
                        >
                          {product.medicine_name || "Unknown Product"}
                        </h3>
                        {product.medicine_barcode && (
                          <p className="text-xs text-muted-foreground">
                            {product.medicine_barcode}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {product.average_rating && (
                          <div className="flex items-center gap-1">
                            <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                            <span className="text-sm font-medium">
                              {Number(product.average_rating || 0).toFixed(1)}
                            </span>
                            {product.review_count > 0 && (
                              <span className="text-xs text-muted-foreground">
                                ({product.review_count})
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1">
                        {discount > 0 ? (
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-2xl font-bold text-primary">
                                ৳{Number(finalPrice || 0).toFixed(2)}
                              </span>
                              <Badge variant="destructive" className="text-xs">
                                {discount}% OFF
                              </Badge>
                            </div>
                            <span className="text-sm text-muted-foreground line-through">
                              ৳{Number(price || 0).toFixed(2)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-2xl font-bold text-primary">
                            ৳{Number(price || 0).toFixed(2)}
                          </span>
                        )}
                      </div>

                      {product.show_stock_availability && (
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={inStock ? "default" : "destructive"}
                          >
                            {inStock
                              ? `${product.available_stock} in stock`
                              : "Out of stock"}
                          </Badge>
                        </div>
                      )}

                      <div className="flex gap-2 pt-2">
                        {inCart ? (
                          <div className="flex items-center gap-2 flex-1">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                handleUpdateQuantity(product.id, -1)
                              }
                              disabled={cartQuantity <= 1}
                            >
                              <Minus className="h-4 w-4" />
                            </Button>
                            <span className="flex-1 text-center font-medium">
                              {cartQuantity}
                            </span>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                handleUpdateQuantity(product.id, 1)
                              }
                              disabled={
                                cartQuantity >=
                                  (product.max_quantity_per_order || 10) ||
                                cartQuantity >= (product.available_stock || 0)
                              }
                            >
                              <Plus className="h-4 w-4" />
                            </Button>
                          </div>
                        ) : (
                          <Button
                            className="flex-1"
                            onClick={() => handleAddToCart(product)}
                            disabled={!inStock}
                          >
                            <ShoppingCart className="mr-2 h-4 w-4" />
                            Add to Cart
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => handleViewProduct(product)}
                        >
                          <Package className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {/* Product Detail Dialog */}
        <Dialog open={isProductDialogOpen} onOpenChange={setIsProductDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col p-0">
            <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30 flex-shrink-0">
              <DialogTitle className="text-xl font-semibold">
                {selectedProduct?.medicine_name || "Product Details"}
              </DialogTitle>
            </DialogHeader>
            {selectedProduct && (
              <div className="px-6 py-4 overflow-y-auto flex-1 space-y-4">
                <div>
                  <h3 className="font-semibold text-lg">
                    {selectedProduct.medicine_name}
                  </h3>
                  {selectedProduct.medicine_barcode && (
                    <p className="text-sm text-muted-foreground">
                      Barcode: {selectedProduct.medicine_barcode}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-4">
                  {selectedProduct.average_rating && (
                    <div className="flex items-center gap-1">
                      <Star className="h-5 w-5 fill-yellow-400 text-yellow-400" />
                      <span className="font-medium">
                        {Number(selectedProduct.average_rating || 0).toFixed(1)}
                      </span>
                      {selectedProduct.review_count > 0 && (
                        <span className="text-sm text-muted-foreground">
                          ({selectedProduct.review_count} reviews)
                        </span>
                      )}
                    </div>
                  )}
                  {selectedProduct.featured && (
                    <Badge variant="outline">⭐ Featured</Badge>
                  )}
                </div>

                <div className="space-y-2">
                  {selectedProduct.discount_percentage > 0 ? (
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-3xl font-bold text-primary">
                          ৳
                          {Number(
                            Number(selectedProduct.online_price || 0) *
                            (1 - Number(selectedProduct.discount_percentage || 0) / 100) || 0
                          ).toFixed(2)}
                        </span>
                        <Badge variant="destructive">
                          {selectedProduct.discount_percentage}% OFF
                        </Badge>
                      </div>
                      <span className="text-lg text-muted-foreground line-through">
                        ৳{Number(selectedProduct.online_price || 0).toFixed(2)}
                      </span>
                    </div>
                  ) : (
                    <span className="text-3xl font-bold text-primary">
                      ৳{Number(selectedProduct.online_price || 0).toFixed(2)}
                    </span>
                  )}
                </div>

                {selectedProduct.show_stock_availability && (
                  <div>
                    <Badge
                      variant={
                        selectedProduct.available_stock > 0
                          ? "default"
                          : "destructive"
                      }
                    >
                      {selectedProduct.available_stock > 0
                        ? `${selectedProduct.available_stock} in stock`
                        : "Out of stock"}
                    </Badge>
                  </div>
                )}

                <div className="pt-4">
                  <Button
                    className="w-full"
                    onClick={() => {
                      handleAddToCart(selectedProduct);
                      setIsProductDialogOpen(false);
                    }}
                    disabled={selectedProduct.available_stock <= 0}
                  >
                    <ShoppingCart className="mr-2 h-4 w-4" />
                    Add to Cart
                  </Button>
                </div>
              </div>
            )}
            <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20 flex-shrink-0">
              <Button variant="outline" onClick={() => setIsProductDialogOpen(false)} className="h-11 text-base">
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Shopping Cart Dialog */}
        <Dialog open={isCartOpen} onOpenChange={setIsCartOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col p-0">
            <DialogHeader>
              <DialogTitle>Shopping Cart</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              {cart.length === 0 ? (
                <div className="text-center py-12">
                  <ShoppingCart className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
                  <p className="text-muted-foreground">Your cart is empty</p>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    {cart.map((item) => (
                      <Card key={item.product_id}>
                        <CardContent className="p-4">
                          <div className="flex items-center justify-between">
                            <div className="flex-1">
                              <h4 className="font-medium">{item.product_name}</h4>
                              <p className="text-sm text-muted-foreground">
                                ৳{Number(item.price || 0).toFixed(2)} × {item.quantity} = ৳
                                {Number(Number(item.price || 0) * Number(item.quantity || 0) || 0).toFixed(2)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  handleUpdateQuantity(item.product_id, -1)
                                }
                              >
                                <Minus className="h-4 w-4" />
                              </Button>
                              <span className="w-8 text-center font-medium">
                                {item.quantity}
                              </span>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  handleUpdateQuantity(item.product_id, 1)
                                }
                                disabled={
                                  item.quantity >= item.max_quantity ||
                                  item.quantity >= item.available_stock
                                }
                              >
                                <Plus className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  handleRemoveFromCart(item.product_id)
                                }
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                  <div className="border-t pt-4 space-y-2">
                    <div className="flex justify-between text-lg font-semibold">
                      <span>Total:</span>
                      <span>৳{Number(cartTotal || 0).toFixed(2)}</span>
                    </div>
                    <Button className="w-full" size="lg">
                      Proceed to Checkout
                    </Button>
                  </div>
                </>
              )}
            </div>
            <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20 flex-shrink-0">
              <Button variant="outline" onClick={() => setIsCartOpen(false)} className="h-11 text-base">
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}
