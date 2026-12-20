import { useState, useEffect } from 'react';
import { useLocation, useSearchParams, useNavigate } from 'react-router-dom';
import { apiClient, type SalesReturn, type Customer, type StockTransaction } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Plus, Trash2, RotateCcw, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { StoreSelector } from '@/components/common/StoreSelector';

interface Product {
  id: string;
  name: string;
  sku: string;
  unit_price: number;
  cost_price: number;
  stock_quantity: number;
  store_id?: string;
  category_id?: string;
  category?: string;
}

interface ReturnItem {
  id: string;
  itemCode: string;
  itemName: string;
  category: string;
  currentStock: number;
  quantity: number;
  unitPrice: number;
  reason: string;
  totalValue: number;
}

const SalesReturnPageNew = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editOrderId = searchParams.get('edit');
  const [isEditMode, setIsEditMode] = useState(false);
  const [editingOrder, setEditingOrder] = useState<SalesReturn | null>(null);
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [stockTransactions, setStockTransactions] = useState<StockTransaction[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [returnItems, setReturnItems] = useState<ReturnItem[]>([]);

  const [selectedCustomer, setSelectedCustomer] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [srNumber, setSrNumber] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');

  const [newItem, setNewItem] = useState({
    itemCode: '',
    itemName: '',
    category: '',
    currentStock: 0,
    quantity: 0,
    unitPrice: 0,
    reason: ''
  });

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [searchValue, setSearchValue] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);

  const fetchNextSRNumber = async () => {
    try {
      const nextSR = await apiClient.getNextSRNumber();
      setSrNumber(nextSR);
    } catch (error) {
      console.error('Error fetching next SR number:', error);
      const now = new Date();
      const dateStr = now.toISOString().split('T')[0].replace(/-/g, '');
      setSrNumber(`SR-${dateStr}-0001`);
    }
  };

  const loadSalesReturnForEdit = async (orderId: string) => {
    try {
      setLoading(true);
      const order = await apiClient.getSalesReturn(orderId);
      
      if (order.status === 'approved') {
        toast.error('Cannot edit approved sales return');
        window.history.replaceState({}, '', '/inventory/stock-in/sales-return');
        return;
      }
      
      setEditingOrder(order);
      setIsEditMode(true);
      setSrNumber(order.sr_number);
      setSelectedCustomer(order.customer_id || '');
      setCustomerName(order.customer_name || '');
      setNotes(order.notes || '');
      setSelectedStoreId((order as any).store_id || '');
      
      let productsList = products;
      if (productsList.length === 0) {
        productsList = await apiClient.getProducts();
      }
      
      const items: ReturnItem[] = await Promise.all(
        order.items.map(async (item) => {
          let product = productsList.find(p => p.id === item.product_id);
          if (!product) {
            try {
              product = await apiClient.getProduct(item.product_id);
            } catch (error) {
              console.error('Error fetching product:', error);
            }
          }
          
          return {
            id: item.product_id,
            itemCode: item.product_sku || product?.sku || '',
            itemName: item.product_name || product?.name || '',
            category: product?.category || 'Unknown',
            currentStock: product ? getStoreStock(product.id, (order as any).store_id || selectedStoreId) : 0,
            quantity: item.quantity,
            unitPrice: item.unit_price,
            reason: item.reason || '',
            totalValue: item.total_price
          };
        })
      );
      
      setReturnItems(items);
    } catch (error) {
      console.error('Error loading sales return:', error);
      toast.error('Failed to load sales return for editing');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
    fetchCustomers();
    fetchStockTransactions(); // Load transactions on page load
    
    if (!editOrderId) {
      fetchNextSRNumber();
    }
  }, [location.pathname]);

  useEffect(() => {
    if (editOrderId && products.length > 0) {
      loadSalesReturnForEdit(editOrderId);
    } else if (editOrderId) {
      const timer = setTimeout(() => {
        if (editOrderId) {
          loadSalesReturnForEdit(editOrderId);
        }
      }, 500);
      return () => clearTimeout(timer);
    } else {
      setIsEditMode(false);
      setEditingOrder(null);
      setReturnItems([]);
      setSelectedCustomer('');
      setCustomerName('');
      setNotes('');
    }
  }, [editOrderId, products.length]);

  const fetchProducts = async () => {
    try {
      setLoading(true);
      const [productsData, transactionsData] = await Promise.all([
        apiClient.getProducts(),
        apiClient.getStockTransactions()
      ]);
      setProducts(productsData || []);
      setStockTransactions(transactionsData || []);
    } catch (error) {
      console.error('Error fetching products:', error);
      toast.error('Failed to fetch products');
    } finally {
      setLoading(false);
    }
  };

  const fetchStockTransactions = async () => {
    try {
      const data = await apiClient.getStockTransactions();
      setStockTransactions(data || []);
    } catch (error) {
      console.error('Error fetching stock transactions:', error);
    }
  };

  // Calculate store-specific stock for a product (only from selected store)
  const getStoreStock = (productId: string, storeId: string | null | undefined): number => {
    const product = products.find(p => p.id === productId);
    if (!product) return 0;
    
    // Store must be selected - return 0 if not
    if (!storeId || storeId === '') {
      return 0;
    }
    
    // Filter transactions for this product and store
    const storeTransactions = stockTransactions.filter(
      tx => tx.product_id === productId && tx.store_id === storeId
    );
    
    // If there are transactions, calculate from them
    if (storeTransactions.length > 0) {
      const stock = storeTransactions.reduce((sum, tx) => sum + tx.quantity, 0);
      return Math.max(0, stock);
    }
    
    // If no transactions but product belongs to this store, fall back to stock_quantity
    // This is important - if product.store_id matches selectedStoreId, show stock_quantity
    if (product.store_id && product.store_id === storeId) {
      return product.stock_quantity || 0;
    }
    
    // Product doesn't belong to this store and has no transactions
    return 0;
  };

  // Update current stock when store selection changes (but not when product is first selected)
  useEffect(() => {
    if (selectedProduct && selectedStoreId && stockTransactions.length > 0) {
      // Only update if transactions are loaded and store changed
      const storeStock = getStoreStock(selectedProduct.id, selectedStoreId);
      setNewItem(prev => {
        // Only update if stock actually changed to avoid unnecessary re-renders
        if (prev.currentStock !== storeStock) {
          return { ...prev, currentStock: storeStock };
        }
        return prev;
      });
    }
  }, [selectedStoreId, stockTransactions]);

  // Refresh stock transactions when store changes
  useEffect(() => {
    if (selectedStoreId) {
      fetchStockTransactions();
    }
  }, [selectedStoreId]);

  const fetchCustomers = async () => {
    try {
      const data = await apiClient.getCustomers();
      setCustomers(data || []);
    } catch (error) {
      console.error('Error fetching customers:', error);
      toast.error('Failed to fetch customers');
    }
  };

  const handleProductSelect = async (product: Product) => {
    // Store must be selected before selecting a product
    if (!selectedStoreId || selectedStoreId === '') {
      toast.error('Please select a store first');
      return;
    }
    
    // Ensure transactions are loaded before calculating stock
    let transactions = stockTransactions;
    if (transactions.length === 0) {
      const data = await apiClient.getStockTransactions();
      transactions = data || [];
      setStockTransactions(transactions);
    }
    
    // Calculate stock directly with loaded transactions
    const storeTransactions = transactions.filter(
      tx => tx.product_id === product.id && tx.store_id === selectedStoreId
    );
    
    let storeStock = 0;
    if (storeTransactions.length > 0) {
      // Sum transactions for this product and store
      storeStock = storeTransactions.reduce((sum, tx) => sum + tx.quantity, 0);
    } else if (product.store_id === selectedStoreId) {
      // If no transactions but product belongs to this store, use stock_quantity
      storeStock = product.stock_quantity || 0;
    }
    
    setSelectedProduct(product);
    setNewItem({
      itemCode: product.sku,
      itemName: product.name,
      category: product.category || 'Unknown',
      currentStock: storeStock,
      quantity: 0,
      unitPrice: product.unit_price,
      reason: ''
    });
    setShowDropdown(false);
    setSearchValue('');
  };

  const handleAddItem = () => {
    if (!selectedProduct) {
      toast.error('Please select a product');
      return;
    }

    if (newItem.quantity <= 0) {
      toast.error('Please enter a valid quantity');
      return;
    }

    const item: ReturnItem = {
      id: selectedProduct.id,
      itemCode: newItem.itemCode,
      itemName: newItem.itemName,
      category: newItem.category,
      currentStock: newItem.currentStock,
      quantity: newItem.quantity,
      unitPrice: newItem.unitPrice,
      reason: newItem.reason,
      totalValue: newItem.quantity * newItem.unitPrice
    };

    setReturnItems((prevItems) => [...prevItems, item]);
    setSelectedProduct(null);
    setNewItem({
      itemCode: '',
      itemName: '',
      category: '',
      currentStock: 0,
      quantity: 0,
      unitPrice: 0,
      reason: ''
    });
    setSearchValue('');
  };

  const removeItem = (id: string) => {
    setReturnItems((prevItems) => prevItems.filter((item) => item.id !== id));
  };

  const processSalesReturn = async () => {
    if (!selectedStoreId || selectedStoreId === '') {
      toast.error('Please select a store');
      return;
    }
    
    if (returnItems.length === 0) {
      toast.error('Please add items to process sales return');
      return;
    }

    if (!customerName.trim()) {
      toast.error('Please enter customer name');
      return;
    }

    if (!selectedStoreId) {
      toast.error('Please select a store');
      return;
    }

    try {
      const items = returnItems.map(item => ({
        product_id: item.id,
        quantity: item.quantity,
        unit_price: item.unitPrice,
        total_price: item.quantity * item.unitPrice,
        reason: item.reason || undefined
      }));

      if (isEditMode && editingOrder) {
        await apiClient.updateSalesReturn(editingOrder.id, {
          customer_id: selectedCustomer || undefined,
          customer_name: customerName,
          notes: notes || undefined,
          store_id: selectedStoreId || undefined,
          items: items
        });
        
        toast.success(`Sales return ${editingOrder.sr_number} updated successfully!`);
        navigate('/inventory/stock-in/sales-return-list');
      } else {
        // Ensure customer_name is set when customer_id is provided
        const finalCustomerName = selectedCustomer && customerName 
          ? customerName 
          : (selectedCustomer ? customers.find(c => c.id === selectedCustomer)?.name || '' : '');
        
        const salesReturn = await apiClient.createSalesReturn({
          customer_id: selectedCustomer || undefined,
          customer_name: finalCustomerName || undefined,
          notes: notes || undefined,
          store_id: selectedStoreId || undefined,
          items: items
        });

        toast.success(`Sales return ${salesReturn.sr_number} created successfully!`);
        navigate('/inventory/stock-in/sales-return-list');
      }
      
    } catch (error: any) {
      console.error('Error processing sales return:', error);
      
      if (error.message && error.message.includes('session has expired')) {
        toast.error('Your session has expired. Please log in again.');
      } else {
        toast.error(error.message || 'Failed to save sales return');
      }
    }
  };

  const filteredProducts = products.filter(product =>
    product.name.toLowerCase().includes(searchValue.toLowerCase()) ||
    product.sku.toLowerCase().includes(searchValue.toLowerCase())
  ).slice(0, 5);

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-full bg-primary/10">
          <RotateCcw className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">
            {isEditMode ? 'Edit Sales Return' : 'Sales Return Management'}
          </h1>
          <p className="text-muted-foreground">
            {isEditMode 
              ? `Editing sales return ${srNumber}`
              : 'Record items returned from customers and update inventory'}
          </p>
        </div>
        <Button
          onClick={fetchProducts}
          disabled={loading}
          variant="outline"
          className="ml-auto flex items-center gap-2"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Form Section */}
      <div className="bg-white border rounded-lg overflow-hidden">
        <div className="p-6 space-y-4">
          <StoreSelector
            value={selectedStoreId}
            onChange={setSelectedStoreId}
          />

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="customer">Customer *</Label>
              <Select 
                value={selectedCustomer} 
                onValueChange={(value) => {
                  const customer = customers.find(c => c.id === value);
                  if (customer) {
                    setSelectedCustomer(value);
                    setCustomerName(customer.name);
                  } else {
                    setSelectedCustomer('');
                    setCustomerName('');
                  }
                }}
              >
                <SelectTrigger id="customer">
                  <SelectValue placeholder="Select customer" />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((customer) => (
                    <SelectItem key={customer.id} value={customer.id}>
                      {customer.name} {customer.phone ? `(${customer.phone})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="srNumber">SR Number</Label>
              <Input
                id="srNumber"
                placeholder={isEditMode ? srNumber : (srNumber || "Generating SR number...")}
                value={srNumber}
                disabled
                className="bg-gray-100"
              />
              <p className="text-xs text-muted-foreground">
                {isEditMode ? 'Editing existing sales return' : 'SR number is auto-generated and reserved'}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="notes">Notes</Label>
              <Input
                id="notes"
                placeholder="Additional notes (optional)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Add Item Section */}
        <div className="border-t bg-gray-50 p-4">
          <h3 className="text-lg font-semibold mb-4">Add Return Item</h3>
          <div className="relative">
            <Input
              placeholder="Search product by name or SKU..."
              value={searchValue}
              onChange={(e) => {
                setSearchValue(e.target.value);
                setShowDropdown(true);
              }}
              onFocus={() => setShowDropdown(true)}
            />
            {showDropdown && searchValue && filteredProducts.length > 0 && (
              <div className="absolute z-10 w-full mt-1 bg-white border rounded-lg shadow-lg max-h-60 overflow-auto">
                {filteredProducts.map((product) => (
                  <div
                    key={product.id}
                    onClick={() => handleProductSelect(product)}
                    className="p-3 hover:bg-gray-100 cursor-pointer border-b last:border-b-0"
                  >
                    <div className="font-medium">{product.name}</div>
                    <div className="text-sm text-gray-500">SKU: {product.sku} | Stock: {selectedStoreId ? getStoreStock(product.id, selectedStoreId) : 'Select store'}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {selectedProduct && (
            <div className="mt-4 grid grid-cols-6 gap-4">
              <div>
                <Label>Item Code</Label>
                <Input value={newItem.itemCode} disabled className="bg-gray-100" />
              </div>
              <div>
                <Label>Item Name</Label>
                <Input value={newItem.itemName} disabled className="bg-gray-100" />
              </div>
              <div>
                <Label>Current Stock</Label>
                <Input value={newItem.currentStock} disabled className="bg-gray-100" />
              </div>
              <div>
                <Label>Quantity</Label>
                <Input
                  type="number"
                  value={newItem.quantity}
                  onChange={(e) => setNewItem({...newItem, quantity: Number(e.target.value)})}
                />
              </div>
              <div>
                <Label>MRP</Label>
                <Input
                  type="number"
                  value={newItem.unitPrice}
                  onChange={(e) => setNewItem({...newItem, unitPrice: Number(e.target.value)})}
                />
              </div>
              <div>
                <Label>Reason</Label>
                <Input
                  value={newItem.reason}
                  onChange={(e) => setNewItem({...newItem, reason: e.target.value})}
                  placeholder="Return reason"
                />
              </div>
            </div>
          )}

          <Button
            onClick={handleAddItem}
            className="mt-4 bg-green-600 hover:bg-green-700 text-white"
            disabled={!selectedProduct || newItem.quantity <= 0}
          >
            <Plus className="h-4 w-4 mr-2" />
            Add Item
          </Button>
        </div>

        {/* Items List */}
        {returnItems.length > 0 && (
          <div className="border-t p-4">
            <h3 className="text-lg font-semibold mb-4">Return Items</h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Item Code</TableHead>
                  <TableHead>Item Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Current Stock</TableHead>
                  <TableHead>Quantity</TableHead>
                  <TableHead>MRP</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {returnItems.map((item, index) => (
                  <TableRow key={item.id}>
                    <TableCell>{index + 1}</TableCell>
                    <TableCell>{item.itemCode}</TableCell>
                    <TableCell>{item.itemName}</TableCell>
                    <TableCell>{item.category}</TableCell>
                    <TableCell>{item.currentStock}</TableCell>
                    <TableCell>{item.quantity}</TableCell>
                    <TableCell>৳{item.unitPrice.toFixed(2)}</TableCell>
                    <TableCell>{item.reason || '-'}</TableCell>
                    <TableCell>৳{item.totalValue.toFixed(2)}</TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeItem(item.id)}
                        className="text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {/* Footer */}
        <div className="bg-gray-50 p-4 flex justify-between items-center">
          <div className="text-lg font-semibold">
            Total: ৳{returnItems.reduce((sum, item) => sum + item.totalValue, 0).toFixed(2)}
          </div>
          <div className="flex gap-3">
            <Button 
              variant="outline" 
              className="bg-gray-600 text-white hover:bg-gray-700"
              onClick={() => {
                if (isEditMode) {
                  window.history.replaceState({}, '', '/inventory/stock-in/sales-return');
                  setIsEditMode(false);
                  setEditingOrder(null);
                  setReturnItems([]);
                  setSelectedCustomer('');
                  setCustomerName('');
                  setSrNumber('');
                  setNotes('');
                }
              }}
            >
              {isEditMode ? 'Cancel Edit' : 'Cancel'}
            </Button>
            <Button 
              onClick={processSalesReturn} 
              className="bg-green-600 hover:bg-green-700 text-white"
              disabled={returnItems.length === 0 || !customerName.trim() || !selectedStoreId}
            >
              {isEditMode ? 'Update Sales Return' : 'Save Sales Return'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SalesReturnPageNew;

