import { useState, useEffect, useRef } from 'react';
import { apiClient, type Customer } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Plus, Minus, Trash2, ShoppingCart, CreditCard, Banknote, Search, X, RefreshCw, Calculator, Check, ChevronsUpDown, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { StoreSelector } from '@/components/common/StoreSelector';

interface Product {
  id: string;
  name: string;
  sku: string;
  brand: string;
  category: string;
  stock_quantity: number;
  unit_price: number;
  mrp_unit: number;
  cost_price: number;
}

interface CartItem {
  product: Product;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

const SalesPOSNew = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [productSearchOpen, setProductSearchOpen] = useState(false);
  const [productSearchValue, setProductSearchValue] = useState('');
  const [customerSearchOpen, setCustomerSearchOpen] = useState(false);
  const [customerSearchValue, setCustomerSearchValue] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [isNewCustomerDialogOpen, setIsNewCustomerDialogOpen] = useState(false);
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  
  // New customer form
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [newCustomerEmail, setNewCustomerEmail] = useState('');
  const [newCustomerAddress, setNewCustomerAddress] = useState('');
  const [newCustomerCompany, setNewCustomerCompany] = useState('');
  
  // Payment
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'upi' | 'bank_transfer'>('cash');
  const [discount, setDiscount] = useState(0);
  const [tax, setTax] = useState(0);
  const [nextSaleNumber, setNextSaleNumber] = useState('');
  const [lastSaleNumber, setLastSaleNumber] = useState<string | null>(null);
  const [amountPaid, setAmountPaid] = useState(0);

  useEffect(() => {
    fetchProducts();
    fetchCustomers();
    fetchNextSaleNumber();
  }, []);

  const fetchProducts = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getProducts();
      setProducts(data || []);
    } catch (error) {
      console.error('Error fetching products:', error);
      toast.error('Failed to fetch products');
    } finally {
      setLoading(false);
    }
  };

  const fetchCustomers = async () => {
    try {
      const data = await apiClient.getCustomers();
      setCustomers(data || []);
    } catch (error) {
      console.error('Error fetching customers:', error);
      toast.error('Failed to fetch customers');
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
        toast.error('Insufficient stock');
        return;
      }
      updateCartQuantity(product.id, existingItem.quantity + 1);
    } else {
      const newItem: CartItem = {
        product,
        quantity: 1,
        unitPrice: product.unit_price,
        totalPrice: product.unit_price
      };
      setCart([...cart, newItem]);
      toast.success(`${product.name} added to cart`);
    }
    
    // Clear search and close dropdown
    setProductSearchValue('');
    setProductSearchOpen(false);
  };

  const updateCartQuantity = (productId: string, newQuantity: number) => {
    if (newQuantity <= 0) {
      removeFromCart(productId);
      return;
    }

    const product = products.find(p => p.id === productId);
    if (!product) return;

    // Calculate available stock (excluding current item being updated)
    const otherCartItems = cart.filter(item => item.product.id !== productId);
    const quantityInOtherItems = otherCartItems.reduce((sum, item) => {
      if (item.product.id === productId) return sum;
      return sum;
    }, 0);
    
    const availableStock = Math.max(0, (product.stock_quantity || 0) - quantityInOtherItems);
    
    if (newQuantity > availableStock) {
      toast.error(`Insufficient stock. Available: ${availableStock}`);
      return;
    }

    setCart(cart.map(item =>
      item.product.id === productId
        ? {
            ...item,
            quantity: newQuantity,
            totalPrice: Math.round((item.unitPrice * newQuantity) * 100) / 100
          }
        : item
    ));
  };

  const updateCartPrice = (productId: string, newPrice: number) => {
    if (newPrice < 0) {
      toast.error('Price cannot be negative');
      return;
    }

    setCart(cart.map(item =>
      item.product.id === productId
        ? {
            ...item,
            unitPrice: newPrice,
            totalPrice: newPrice * item.quantity
          }
        : item
    ));
  };

  const removeFromCart = (productId: string) => {
    setCart(cart.filter(item => item.product.id !== productId));
  };

  const handleCustomerSelect = (customer: Customer) => {
    setSelectedCustomer(customer);
    setCustomerSearchValue(customer.name);
    setCustomerSearchOpen(false);
  };

  const handleCreateNewCustomer = async () => {
    if (!newCustomerName.trim()) {
      toast.error('Customer name is required');
      return;
    }

    try {
      const newCustomer = await apiClient.createCustomer({
        name: newCustomerName.trim(),
        phone: newCustomerPhone.trim() || undefined,
        email: newCustomerEmail.trim() || undefined,
        address: newCustomerAddress.trim() || undefined,
        company: newCustomerCompany.trim() || undefined,
      });

      // Refresh customers list
      await fetchCustomers();
      
      // Select the newly created customer
      setSelectedCustomer(newCustomer);
      setCustomerSearchValue(newCustomer.name);
      
      // Reset form
      setNewCustomerName('');
      setNewCustomerPhone('');
      setNewCustomerEmail('');
      setNewCustomerAddress('');
      setNewCustomerCompany('');
      setIsNewCustomerDialogOpen(false);
      
      toast.success('Customer created successfully!');
    } catch (error: any) {
      console.error('Error creating customer:', error);
      // Check if it's a duplicate error
      if (error.message && error.message.includes('Duplicate')) {
        toast.error(error.message || 'Duplicate customer found');
      } else {
        toast.error(error.message || 'Failed to create customer');
      }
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
      toast.error('Please add items to cart');
      return;
    }

    if (!selectedCustomer) {
      toast.error('Please select or create a customer');
      return;
    }

    if (!selectedStoreId) {
      toast.error('Please select a store');
      return;
    }

    try {
      const { grossAmount, discountAmount, taxAmount, netAmount } = calculateTotals();
      const paymentAmount = Math.min(Math.max(amountPaid, 0), netAmount);
      const remainingDue = Math.max(netAmount - paymentAmount, 0);
      const paymentStatus = remainingDue > 0 ? 'partial' : 'completed';
      
      const saleData = {
        customer_id: selectedCustomer.id,
        customer_name: selectedCustomer.name,
        customer_phone: selectedCustomer.phone || null,
        customer_email: selectedCustomer.email || null,
        payment_method: paymentMethod,
        payment_status: paymentStatus,
        total_amount: grossAmount,
        discount: discountAmount,
        tax: taxAmount,
        net_amount: netAmount,
        amount_paid: paymentAmount,
        amount_due: remainingDue,
        emi_enabled: false,
        emi_months: null,
        emi_amount: null,
        store_id: selectedStoreId || undefined,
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
        toast.info(`Customer due updated: ৳${remainingDue.toLocaleString(undefined, { maximumFractionDigits: 2 })}`);
      }
      setLastSaleNumber(sale.sale_number ?? sale.id);
      
      // Reset form
      setCart([]);
      setSelectedCustomer(null);
      setCustomerSearchValue('');
      setDiscount(0);
      setTax(0);
      setPaymentMethod('cash');
      setAmountPaid(0);
      
      // Refresh products to update stock
      fetchProducts();
      fetchNextSaleNumber();
      
    } catch (error: any) {
      console.error('Error processing sale:', error);
      toast.error(error.message || 'Failed to process sale');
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

  const filteredProducts = productSearchValue
    ? products.filter(product =>
        product.name.toLowerCase().includes(productSearchValue.toLowerCase()) ||
        product.sku.toLowerCase().includes(productSearchValue.toLowerCase()) ||
        product.brand?.toLowerCase().includes(productSearchValue.toLowerCase())
      ).slice(0, 100)
    : [];

  const filteredCustomers = customerSearchValue
    ? customers.filter(customer =>
        customer.name.toLowerCase().includes(customerSearchValue.toLowerCase()) ||
        customer.phone?.toLowerCase().includes(customerSearchValue.toLowerCase()) ||
        customer.email?.toLowerCase().includes(customerSearchValue.toLowerCase())
      ).slice(0, 100)
    : customers.slice(0, 100);

  const sanitizedAmountPaid = Math.min(Math.max(amountPaid, 0), netAmount);
  const dueAmount = Math.max(netAmount - sanitizedAmountPaid, 0);

  return (
    <div className="h-screen flex flex-col bg-gray-50 overflow-hidden">
      {/* Header */}
      <div className="bg-white border-b p-4 flex items-center justify-between shrink-0">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold">POS Terminal</h1>
          <p className="text-sm text-muted-foreground">Point of Sale System</p>
          <p className="text-xs text-muted-foreground">
            {nextSaleNumber ? `Next Sale #: ${nextSaleNumber}` : 'Preparing sale number...'}
            {lastSaleNumber && (
              <span className="ml-2 text-emerald-600">
                Last Sale #: {lastSaleNumber}
              </span>
            )}
          </p>
        </div>
        <Button onClick={fetchProducts} variant="outline" size="sm" disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Refresh Products
        </Button>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left Panel - Product Search */}
        <div className="w-1/3 flex flex-col border-r bg-white p-6 overflow-hidden">
          <div className="space-y-4">
            <div>
              <Label className="text-base font-semibold mb-2 block">Search Product</Label>
              <Popover open={productSearchOpen} onOpenChange={setProductSearchOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={productSearchOpen}
                    className="w-full justify-between h-12 text-left font-normal"
                  >
                    {productSearchValue || "Search products by name, SKU, or brand..."}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[400px] p-0" align="start">
                  <Command>
                    <CommandInput 
                      placeholder="Search products..." 
                      value={productSearchValue}
                      onValueChange={setProductSearchValue}
                    />
                    <CommandList>
                      <CommandEmpty>No products found.</CommandEmpty>
                      <CommandGroup>
                        {filteredProducts.map((product) => (
                          <CommandItem
                            key={product.id}
                            value={`${product.name} ${product.sku} ${product.brand || ''}`}
                            onSelect={() => addToCart(product)}
                            disabled={product.stock_quantity <= 0}
                            className={cn(
                              "cursor-pointer",
                              product.stock_quantity <= 0 && "opacity-50"
                            )}
                          >
                            <div className="flex items-center justify-between w-full">
                              <div className="flex-1 min-w-0">
                                <div className="font-medium truncate">{product.name}</div>
                                <div className="text-xs text-muted-foreground truncate">
                                  {product.sku} • Stock: {product.stock_quantity} • ৳{product.unit_price.toLocaleString()}
                                </div>
                              </div>
                              <Check
                                className={cn(
                                  "ml-2 h-4 w-4 shrink-0",
                                  cart.some(item => item.product.id === product.id) ? "opacity-100" : "opacity-0"
                                )}
                              />
                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            {/* Quick Stats */}
            <div className="grid grid-cols-2 gap-3">
              <Card className="p-3">
                <div className="text-sm text-muted-foreground">Total Products</div>
                <div className="text-2xl font-bold">{products.length}</div>
              </Card>
              <Card className="p-3">
                <div className="text-sm text-muted-foreground">Cart Items</div>
                <div className="text-2xl font-bold">{cart.length}</div>
              </Card>
            </div>
          </div>
        </div>

        {/* Right Panel - Unified Checkout Section */}
        <div className="w-2/3 flex flex-col bg-white overflow-hidden min-h-0">
          <ScrollArea className="flex-1 h-full w-full overflow-y-auto">
            <div className="p-6 space-y-6 pb-8">
              {/* Store Selection */}
              <div className="space-y-2">
                <StoreSelector
                  value={selectedStoreId}
                  onChange={setSelectedStoreId}
                />
                <p className="text-xs text-muted-foreground">
                  Select the store where this sale is being made. This helps track inventory by location.
                </p>
              </div>

              <Separator />

              {/* Customer Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-semibold">Customer Information</h2>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsNewCustomerDialogOpen(true)}
                    className="flex items-center gap-2"
                  >
                    <UserPlus className="h-4 w-4" />
                    Add New Customer
                  </Button>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm">Customer *</Label>
                  <Popover open={customerSearchOpen} onOpenChange={setCustomerSearchOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        role="combobox"
                        aria-expanded={customerSearchOpen}
                        className="w-full justify-between h-12 text-left font-normal"
                      >
                        {selectedCustomer ? (
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{selectedCustomer.name}</span>
                            {selectedCustomer.phone && (
                              <span className="text-sm text-muted-foreground">({selectedCustomer.phone})</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">Search or select customer...</span>
                        )}
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-full p-0" align="start">
                      <Command>
                        <CommandInput 
                          placeholder="Search customers by name, phone, or email..." 
                          value={customerSearchValue}
                          onValueChange={setCustomerSearchValue}
                        />
                        <CommandList>
                          <CommandEmpty>No customers found.</CommandEmpty>
                          <CommandGroup>
                            {filteredCustomers.map((customer) => (
                              <CommandItem
                                key={customer.id}
                                value={`${customer.name} ${customer.phone || ''} ${customer.email || ''}`}
                                onSelect={() => handleCustomerSelect(customer)}
                                className="cursor-pointer"
                              >
                                <div className="flex items-center justify-between w-full">
                                  <div className="flex-1 min-w-0">
                                    <div className="font-medium truncate">{customer.name}</div>
                                    {(customer.phone || customer.email) && (
                                      <div className="text-xs text-muted-foreground truncate">
                                        {customer.phone && <span>{customer.phone}</span>}
                                        {customer.phone && customer.email && <span> • </span>}
                                        {customer.email && <span>{customer.email}</span>}
                                      </div>
                                    )}
                                  </div>
                                  <Check
                                    className={cn(
                                      "ml-2 h-4 w-4 shrink-0",
                                      selectedCustomer?.id === customer.id ? "opacity-100" : "opacity-0"
                                    )}
                                  />
                                </div>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>
                {selectedCustomer && (
                  <Card className="p-3 bg-gray-50">
                    <div className="space-y-1 text-sm">
                      <div className="font-medium">{selectedCustomer.name}</div>
                      {selectedCustomer.phone && <div className="text-muted-foreground">Phone: {selectedCustomer.phone}</div>}
                      {selectedCustomer.email && <div className="text-muted-foreground">Email: {selectedCustomer.email}</div>}
                      {selectedCustomer.address && <div className="text-muted-foreground">Address: {selectedCustomer.address}</div>}
                    </div>
                  </Card>
                )}
              </div>

              <Separator />

              {/* Cart Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-semibold flex items-center gap-2">
                    <ShoppingCart className="h-5 w-5" />
                    Cart ({cart.length})
                  </h2>
                  {cart.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setCart([]);
                        toast.info('Cart cleared');
                      }}
                      className="text-red-500 hover:text-red-700"
                    >
                      Clear All
                    </Button>
                  )}
                </div>

                {cart.length === 0 ? (
                  <Card className="p-8 text-center text-muted-foreground">
                    <ShoppingCart className="h-16 w-16 mx-auto mb-4 opacity-50" />
                    <p className="text-lg">Cart is empty</p>
                    <p className="text-sm">Search and add products to get started</p>
                  </Card>
                ) : (
                  <div className="space-y-2">
                    {cart.map((item) => (
                      <Card key={item.product.id} className="p-4">
                        <div className="space-y-3">
                          <div className="flex items-center gap-4">
                            <div className="flex-1 min-w-0">
                              <h4 className="font-medium text-sm truncate">{item.product.name}</h4>
                              <p className="text-xs text-muted-foreground">
                                {item.product.sku} • Stock: {item.product.stock_quantity}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 w-8 p-0 text-red-500 hover:text-red-700"
                              onClick={() => removeFromCart(item.product.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                          <div className="grid grid-cols-3 gap-3">
                            {/* Quantity Input */}
                            <div className="space-y-1">
                              <Label className="text-xs text-muted-foreground">Quantity</Label>
                              <div className="flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 w-8 p-0"
                                  onClick={() => updateCartQuantity(item.product.id, item.quantity - 1)}
                                >
                                  <Minus className="h-3 w-3" />
                                </Button>
                                <Input
                                  type="number"
                                  min="0"
                                  step="0.1"
                                  max={item.product.stock_quantity}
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
                                  className="h-8 w-8 p-0"
                                  onClick={() => updateCartQuantity(item.product.id, item.quantity + 1)}
                                >
                                  <Plus className="h-3 w-3" />
                                </Button>
                              </div>
                            </div>
                            {/* Price Input */}
                            <div className="space-y-1">
                              <Label className="text-xs text-muted-foreground">Unit Price</Label>
                              <Input
                                type="number"
                                min="0"
                                step="0.01"
                                value={item.unitPrice}
                                onChange={(e) => {
                                  const newPrice = parseFloat(e.target.value) || 0;
                                  updateCartPrice(item.product.id, newPrice);
                                }}
                                className="h-8 text-sm"
                                placeholder="0.00"
                              />
                            </div>
                            {/* Total Price Display */}
                            <div className="space-y-1">
                              <Label className="text-xs text-muted-foreground">Total</Label>
                              <div className="h-8 flex items-center justify-end">
                                <p className="text-sm font-semibold">৳{item.totalPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                              </div>
                            </div>
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </div>

              <Separator />

              {/* Payment Options */}
              <div className="space-y-3">
                <h2 className="text-xl font-semibold">Payment Options</h2>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <Label className="text-sm">Payment Method</Label>
                    <Select value={paymentMethod} onValueChange={(value: any) => setPaymentMethod(value)}>
                      <SelectTrigger className="h-10">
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
                  <div className="space-y-2">
                    <Label htmlFor="discount" className="text-sm">Discount (%)</Label>
                    <Input
                      id="discount"
                      type="number"
                      min="0"
                      max="100"
                      value={discount}
                      onChange={(e) => setDiscount(Number(e.target.value))}
                      className="h-10"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="tax" className="text-sm">Tax (%)</Label>
                    <Input
                      id="tax"
                      type="number"
                      min="0"
                      value={tax}
                      onChange={(e) => setTax(Number(e.target.value))}
                      className="h-10"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="amountPaid" className="text-sm">Amount Paid</Label>
                    <Input
                      id="amountPaid"
                      type="number"
                      min="0"
                      max={Math.max(netAmount, 0)}
                      value={amountPaid}
                      onChange={(e) => setAmountPaid(Number(e.target.value) || 0)}
                      className="h-10"
                    />
                    <p className="text-xs text-muted-foreground">
                      Due after payment: ৳{dueAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                  </div>
                </div>
              </div>

              <Separator />

              {/* Order Summary */}
              <div className="space-y-3">
                <h2 className="text-xl font-semibold flex items-center gap-2">
                  <Calculator className="h-5 w-5" />
                  Order Summary
                </h2>
                <Card className="border-2 border-primary bg-primary/5">
                  <CardContent className="p-4 space-y-2">
                    <div className="flex justify-between text-sm">
                      <span>Subtotal:</span>
                      <span>৳{grossAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                    {discount > 0 && (
                      <div className="flex justify-between text-sm text-green-600">
                        <span>Discount ({discount}%):</span>
                        <span>-৳{discountAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}
                    {tax > 0 && (
                      <div className="flex justify-between text-sm">
                        <span>Tax ({tax}%):</span>
                        <span>৳{taxAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    )}
                    <Separator />
                    <div className="flex justify-between font-bold text-lg">
                      <span>Total:</span>
                      <span className="text-primary">৳{netAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span>Amount Paid:</span>
                      <span>৳{sanitizedAmountPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                    <div className={`flex justify-between text-sm ${dueAmount > 0 ? 'text-red-600 font-semibold' : 'text-muted-foreground'}`}>
                      <span>Due:</span>
                      <span>৳{dueAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                  </CardContent>
                </Card>
                <Button
                  onClick={processSale}
                  className="w-full h-12 text-lg font-semibold"
                  size="lg"
                  disabled={cart.length === 0 || !selectedCustomer || !selectedStoreId}
                >
                  <CreditCard className="h-5 w-5 mr-2" />
                  Complete Sale
                </Button>
              </div>
            </div>
          </ScrollArea>
        </div>
      </div>

      {/* New Customer Dialog */}
      <Dialog open={isNewCustomerDialogOpen} onOpenChange={setIsNewCustomerDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add New Customer</DialogTitle>
            <DialogDescription>
              Create a new customer profile. The system will check for duplicates.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="newCustomerName">Name *</Label>
              <Input
                id="newCustomerName"
                placeholder="Customer name"
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="newCustomerPhone">Phone</Label>
                <Input
                  id="newCustomerPhone"
                  placeholder="Phone number"
                  value={newCustomerPhone}
                  onChange={(e) => setNewCustomerPhone(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="newCustomerEmail">Email</Label>
                <Input
                  id="newCustomerEmail"
                  type="email"
                  placeholder="Email address"
                  value={newCustomerEmail}
                  onChange={(e) => setNewCustomerEmail(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="newCustomerAddress">Address</Label>
              <Textarea
                id="newCustomerAddress"
                placeholder="Customer address"
                value={newCustomerAddress}
                onChange={(e) => setNewCustomerAddress(e.target.value)}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="newCustomerCompany">Company</Label>
              <Input
                id="newCustomerCompany"
                placeholder="Company name"
                value={newCustomerCompany}
                onChange={(e) => setNewCustomerCompany(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsNewCustomerDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateNewCustomer}>
              <UserPlus className="h-4 w-4 mr-2" />
              Create Customer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default SalesPOSNew;
