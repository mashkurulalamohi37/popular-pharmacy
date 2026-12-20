import { useState, useEffect } from 'react';
import { apiClient } from '@/integrations/api/client';
import { useNavigate, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { Plus, Minus, Trash2, ShoppingCart, CreditCard, Banknote, Receipt, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { format } from 'date-fns';

interface Product {
  id: string;
  name: string;
  sku: string;
  brand: string;
  category: string;
  subcategory: string;
  supplier: string;
  country: string;
  stock_quantity: number;
  unit_price: number;
  mrp_unit: number;
  cost_price: number;
  description: string;
  created_at: string;
  updated_at: string;
}

interface CartItem {
  product: Product;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

interface Sale {
  id: string;
  sale_number?: string;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  payment_method: string;
  payment_status: string;
  total_amount: number;
  discount: number;
  tax: number;
  net_amount: number;
  emi_enabled: boolean;
  emi_months: number | null;
  emi_amount: number | null;
  created_at: string;
}

const Sales = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [products, setProducts] = useState<Product[]>([]);
  const [filteredProducts, setFilteredProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sales, setSales] = useState<Sale[]>([]);
  const [nextSaleNumber, setNextSaleNumber] = useState('');
  const [lastSaleNumber, setLastSaleNumber] = useState<string | null>(null);
  
  // POS Terminal only - no history view
  const [activeView] = useState<'pos'>('pos');
  
  // Customer info
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  
  // Payment
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'upi' | 'bank_transfer'>('cash');
  const [discount, setDiscount] = useState(0);
  const [tax, setTax] = useState(0);
  const [amountPaid, setAmountPaid] = useState(0);
  
  // EMI
  const [emiEnabled, setEmiEnabled] = useState(false);
  const [emiMonths, setEmiMonths] = useState<number>(3);
  const [emiInterestRate, setEmiInterestRate] = useState(12);

  useEffect(() => {
    fetchProducts();
    fetchSales();
    fetchNextSaleNumber();
  }, []);

  useEffect(() => {
    if (searchQuery.trim() === '') {
      setFilteredProducts(products);
    } else {
      const filtered = products.filter(product =>
        product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        product.sku.toLowerCase().includes(searchQuery.toLowerCase()) ||
        product.brand.toLowerCase().includes(searchQuery.toLowerCase())
      );
      setFilteredProducts(filtered);
    }
  }, [searchQuery, products]);

  const fetchProducts = async () => {
    if (emiEnabled && (!emiMonths || emiMonths <= 0)) {
      toast.error('Please select a valid EMI tenure');
      return;
    }

    try {
      setLoading(true);
      const data = await apiClient.getProducts();
      setProducts(data || []);
      setFilteredProducts(data || []);
    } catch (error) {
      console.error('Error fetching products:', error);
      toast.error('Failed to fetch products');
    } finally {
      setLoading(false);
    }
  };

  const fetchNextSaleNumber = async () => {
    try {
      const number = await apiClient.getNextSaleNumber();
      setNextSaleNumber(number);
    } catch (error) {
      console.error('Error fetching next sale number:', error);
    }
  };

  const fetchSales = async () => {
    try {
      const data = await apiClient.getSales();
      setSales(data || []);
    } catch (error) {
      console.error('Error fetching sales:', error);
      toast.error('Failed to fetch sales');
    }
  };

  // Calculate available stock for a product (considering items already in cart)
  const getAvailableStock = (productId: string): number => {
    const product = products.find(p => p.id === productId);
    if (!product) return 0;
    
    const cartItem = cart.find(item => item.product.id === productId);
    const quantityInCart = cartItem ? cartItem.quantity : 0;
    
    // Available stock = total stock - quantity already in cart
    return Math.max(0, (product.stock_quantity || 0) - quantityInCart);
  };

  const addToCart = (product: Product) => {
    const availableStock = getAvailableStock(product.id);
    
    if (availableStock <= 0) {
      toast.error('Product is out of stock');
      return;
    }

    const existingItem = cart.find(item => item.product.id === product.id);
    
    if (existingItem) {
      // Check if adding one more would exceed available stock
      if (existingItem.quantity >= product.stock_quantity) {
        toast.error('Cannot add more items than available in stock');
        return;
      }
      setCart(cart.map(item =>
        item.product.id === product.id
          ? { ...item, quantity: item.quantity + 1, totalPrice: (item.quantity + 1) * item.unitPrice }
          : item
      ));
    } else {
      setCart([...cart, {
        product,
        quantity: 1,
        unitPrice: product.unit_price,
        totalPrice: product.unit_price
      }]);
    }
  };

  const updateCartQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      setCart(cart.filter(item => item.product.id !== productId));
    } else {
      const product = products.find(p => p.id === productId);
      if (product && quantity > product.stock_quantity) {
        toast.error('Cannot sell more items than available in stock');
        return;
      }
      setCart(cart.map(item =>
        item.product.id === productId
          ? { ...item, quantity, totalPrice: Math.round((quantity * item.unitPrice) * 100) / 100 }
          : item
      ));
    }
  };

  const removeFromCart = (productId: string) => {
    setCart(cart.filter(item => item.product.id !== productId));
  };

  const getPaymentMethodBadge = (method: string) => {
    switch (method) {
      case 'cash': return 'default';
      case 'card': return 'secondary';
      case 'upi': return 'outline';
      case 'bank_transfer': return 'destructive';
      default: return 'default';
    }
  };

  const calculateTotals = () => {
    const grossAmount = cart.reduce((sum, item) => sum + item.totalPrice, 0);
    const discountAmount = (grossAmount * discount) / 100;
    const taxableAmount = grossAmount - discountAmount;
    const taxAmount = (taxableAmount * tax) / 100;
    const netAmount = taxableAmount + taxAmount;
    
    return { grossAmount, discountAmount, taxAmount, netAmount };
  };

  const processSale = async () => {
    if (cart.length === 0) {
      toast.error('Cart is empty');
      return;
    }

    if (!customerName.trim()) {
      toast.error('Customer name is required');
      return;
    }

    try {
      const { grossAmount, discountAmount, taxAmount, netAmount } = calculateTotals();
      const paymentAmount = Math.min(Math.max(amountPaid, 0), netAmount);
      const remainingDue = Math.max(netAmount - paymentAmount, 0);
      const paymentStatus = remainingDue > 0 ? 'partial' : 'completed';
      
      const saleData = {
        customer_name: customerName,
        customer_phone: customerPhone || null,
        customer_email: customerEmail || null,
        payment_method: paymentMethod,
        payment_status: paymentStatus,
        total_amount: grossAmount,
        discount: discountAmount,
        tax: taxAmount,
        net_amount: netAmount,
        amount_paid: paymentAmount,
        amount_due: remainingDue,
        emi_enabled: emiEnabled,
        emi_months: emiEnabled ? emiMonths : null,
        emi_amount: emiEnabled ? netAmount / emiMonths : null,
        emi_interest_rate: emiEnabled ? emiInterestRate : null,
      };

      const sale = await apiClient.createSale(saleData);

      // Create sale items
      for (const item of cart) {
        await apiClient.createSaleItem({
          sale_id: sale.id,
          product_id: item.product.id,
          quantity: item.quantity,
          unit_price: item.unitPrice,
          total_price: item.totalPrice,
        });
      }

      toast.success(`Sale ${sale.sale_number ?? sale.id} completed successfully!`);
      if (remainingDue > 0) {
        toast.info(`Customer due recorded: ৳${remainingDue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
      }
      setLastSaleNumber(sale.sale_number ?? sale.id);
      
      // Reset form
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setCustomerEmail('');
      setDiscount(0);
      setTax(0);
      setEmiEnabled(false);
      setAmountPaid(0);
      
      // Refresh sales
      fetchSales();
      fetchNextSaleNumber();
      
    } catch (error) {
      console.error('Error processing sale:', error);
      toast.error('Failed to process sale');
    }
  };

  const { grossAmount, discountAmount, taxAmount, netAmount } = calculateTotals();

  useEffect(() => {
    if (netAmount <= 0) {
      setAmountPaid(0);
      return;
    }
    setAmountPaid((prev) => {
      if (prev === 0 || prev > netAmount) {
        return netAmount;
      }
      return prev;
    });
  }, [netAmount]);

  const sanitizedAmountPaid = Math.min(Math.max(amountPaid, 0), netAmount);
  const dueAmount = Math.max(netAmount - sanitizedAmountPaid, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold mb-2">Point of Sale System</h1>
          <p className="text-muted-foreground">
            Complete sales with multiple payment options and EMI management
          </p>
          <p className="text-sm text-muted-foreground">
            {nextSaleNumber ? `Next Sale #: ${nextSaleNumber}` : 'Preparing sale number...'}
            {lastSaleNumber && (
              <span className="ml-2 text-emerald-600">
                Last Sale #: {lastSaleNumber}
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Content Area */}
      <div className="space-y-6">
        {/* POS Terminal Content */}
        {activeView === 'pos' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Product Selection */}
              <div className="lg:col-span-2 space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Search className="h-5 w-5" />
                      Product Selection
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="relative">
                      <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Search products by name, SKU, or brand..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-10"
                      />
                      {searchQuery && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="absolute right-1 top-1"
                          onClick={() => setSearchQuery('')}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-96 overflow-y-auto">
                      {loading ? (
                        Array.from({ length: 6 }).map((_, i) => (
                          <Skeleton key={i} className="h-24" />
                        ))
                      ) : (
                        filteredProducts.map((product) => (
                          <Card key={product.id} className="hover:shadow-md transition-smooth cursor-pointer" onClick={() => addToCart(product)}>
                            <CardContent className="p-4">
                              <div className="space-y-2">
                                <div className="flex items-start justify-between">
                                  <div className="space-y-1">
                                    <h3 className="font-semibold text-sm line-clamp-1">{product.name}</h3>
                                    <p className="text-xs text-muted-foreground">{product.sku}</p>
                                    <p className="text-xs text-muted-foreground">{product.brand}</p>
                                  </div>
                                  <Badge variant="outline" className="text-xs">
                                    {product.stock_quantity} in stock
                                  </Badge>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-lg font-bold">৳{product.unit_price.toLocaleString()}</span>
                                  <Button size="sm" variant="outline">
                                    <Plus className="h-4 w-4" />
                                  </Button>
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        ))
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Cart & Checkout */}
              <div className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <ShoppingCart className="h-5 w-5" />
                      Cart ({cart.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {cart.length === 0 ? (
                      <div className="text-center py-8 text-muted-foreground">
                        <ShoppingCart className="h-12 w-12 mx-auto mb-2 opacity-50" />
                        <p>Cart is empty</p>
                        <p className="text-sm">Add products to get started</p>
                      </div>
                    ) : (
                      <div className="space-y-3 max-h-64 overflow-y-auto">
                        {cart.map((item) => (
                          <div key={item.product.id} className="flex items-center gap-3 p-3 border rounded-lg">
                            <div className="flex-1 space-y-1">
                              <h4 className="font-medium text-sm">{item.product.name}</h4>
                              <p className="text-xs text-muted-foreground">৳{item.unitPrice.toLocaleString()}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => updateCartQuantity(item.product.id, item.quantity - 1)}
                              >
                                <Minus className="h-3 w-3" />
                              </Button>
                              <Input
                                type="number"
                                min="0"
                                step="0.1"
                                value={item.quantity}
                                onChange={(e) => {
                                  const newQty = parseFloat(e.target.value) || 0;
                                  updateCartQuantity(item.product.id, newQty);
                                }}
                                className="h-8 w-16 text-center text-sm font-medium"
                              />
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => updateCartQuantity(item.product.id, item.quantity + 1)}
                              >
                                <Plus className="h-3 w-3" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => removeFromCart(item.product.id)}
                                className="text-destructive hover:text-destructive"
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Customer Info */}
                <Card>
                  <CardHeader>
                    <CardTitle>Customer Information</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="customerName">Name *</Label>
                      <Input
                        id="customerName"
                        placeholder="Enter customer name"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="customerPhone">Phone</Label>
                      <Input
                        id="customerPhone"
                        placeholder="Enter phone number"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="customerEmail">Email</Label>
                      <Input
                        id="customerEmail"
                        placeholder="Enter email address"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                      />
                    </div>
                  </CardContent>
                </Card>

                {/* Payment Options */}
                <Card>
                  <CardHeader>
                    <CardTitle>Payment Options</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label>Payment Method</Label>
                      <Select value={paymentMethod} onValueChange={(value: any) => setPaymentMethod(value)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="cash">
                            <div className="flex items-center gap-2">
                              <Banknote className="h-4 w-4" />
                              Cash
                            </div>
                          </SelectItem>
                          <SelectItem value="card">
                            <div className="flex items-center gap-2">
                              <CreditCard className="h-4 w-4" />
                              Card
                            </div>
                          </SelectItem>
                          <SelectItem value="upi">UPI</SelectItem>
                          <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="discount">Discount (%)</Label>
                        <Input
                          id="discount"
                          type="number"
                          min="0"
                          max="100"
                          value={discount}
                          onChange={(e) => setDiscount(Number(e.target.value))}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="tax">Tax (%)</Label>
                        <Input
                          id="tax"
                          type="number"
                          min="0"
                          value={tax}
                          onChange={(e) => setTax(Number(e.target.value))}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="amountPaid">Amount Paid</Label>
                        <Input
                          id="amountPaid"
                          type="number"
                          min="0"
                          value={amountPaid}
                          onChange={(e) => setAmountPaid(Number(e.target.value) || 0)}
                        />
                        <p className="text-xs text-muted-foreground">
                          Due after payment: ৳{dueAmount.toLocaleString()}
                        </p>
                      </div>
                    </div>

                    {/* EMI Options */}
                    <div className="space-y-3">
                      <div className="flex items-center space-x-2">
                        <Switch
                          id="emi"
                          checked={emiEnabled}
                          onCheckedChange={setEmiEnabled}
                        />
                        <Label htmlFor="emi">Enable EMI</Label>
                      </div>
                      {emiEnabled && (
                        <div className="space-y-2">
                          <Label htmlFor="emiMonths">EMI Months</Label>
                          <Select value={emiMonths.toString()} onValueChange={(value) => setEmiMonths(Number(value))}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="3">3 Months</SelectItem>
                              <SelectItem value="6">6 Months</SelectItem>
                              <SelectItem value="12">12 Months</SelectItem>
                              <SelectItem value="24">24 Months</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Order Summary */}
                <Card>
                  <CardHeader>
                    <CardTitle>Order Summary</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex justify-between text-sm">
                      <span>Gross Amount:</span>
                      <span>৳{grossAmount.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span>Discount ({discount}%):</span>
                      <span>-৳{discountAmount.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span>Tax ({tax}%):</span>
                      <span>৳{taxAmount.toLocaleString()}</span>
                    </div>
                    <Separator />
                    <div className="flex justify-between font-bold text-lg">
                      <span>Total:</span>
                      <span>৳{netAmount.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span>Amount Paid:</span>
                      <span>৳{sanitizedAmountPaid.toLocaleString()}</span>
                    </div>
                    <div className={`flex justify-between text-sm ${dueAmount > 0 ? 'text-red-600 font-semibold' : 'text-muted-foreground'}`}>
                      <span>Due:</span>
                      <span>৳{dueAmount.toLocaleString()}</span>
                    </div>
                    {emiEnabled && (
                      <div className="text-sm text-muted-foreground">
                        Monthly EMI: ৳{(netAmount / emiMonths).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </div>
                    )}
                    <Button
                      onClick={processSale}
                      className="w-full"
                      size="lg"
                      disabled={cart.length === 0 || !customerName.trim()}
                    >
                      <CreditCard className="h-4 w-4 mr-2" />
                      Complete Sale
                    </Button>
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

export default Sales;