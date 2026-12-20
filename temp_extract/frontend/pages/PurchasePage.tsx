import { useState, useEffect } from 'react';
import { useLocation, useSearchParams, useNavigate } from 'react-router-dom';
import { apiClient, type PurchaseOrder, type StockTransaction } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Plus, Trash2, ShoppingCart, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { StoreSelector } from '@/components/common/StoreSelector';
import { ConfirmationDialog } from '@/components/common/ConfirmationDialog';
import { SuccessDialog } from '@/components/common/SuccessDialog';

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
  uom_id?: string;
  uom?: { id: string; name: string; code: string };
}

interface Supplier {
  id: string;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
}

interface PurchaseItem {
  id: string;
  itemCode: string;
  itemName: string;
  category: string;
  currentStock: number;
  quantity: number;
  unitPrice: number;
  totalValue: number;
  uom?: { id: string; name: string; code: string };
}

const PurchasePage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editOrderId = searchParams.get('edit');
  const [isEditMode, setIsEditMode] = useState(false);
  const [editingOrder, setEditingOrder] = useState<PurchaseOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [stockTransactions, setStockTransactions] = useState<StockTransaction[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchaseItems, setPurchaseItems] = useState<PurchaseItem[]>([]);

  const [selectedSupplier, setSelectedSupplier] = useState<string>('');
  const [poNumber, setPoNumber] = useState<string>(''); // Auto-generated PO number
  const [notes, setNotes] = useState('');
  const [chalanNo, setChalanNo] = useState<string>('');
  const [chalanDate, setChalanDate] = useState<string>('');
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [amountPaid, setAmountPaid] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<string>('cash');
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [successDialogOpen, setSuccessDialogOpen] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [successData, setSuccessData] = useState<{ poNumber: string; isEdit: boolean } | null>(null);

  const [newItem, setNewItem] = useState({
    itemCode: '',
    itemName: '',
    category: '',
    currentStock: 0,
    quantity: 0,
    unitPrice: 0
  });

  // Product search states
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [searchValue, setSearchValue] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);

  const loadPurchaseOrderForEdit = async (orderId: string) => {
    try {
      setLoading(true);
      const order = await apiClient.getPurchaseOrder(orderId);
      
      if (order.status === 'approved') {
        toast.error('Cannot edit approved purchase order');
        window.history.replaceState({}, '', '/inventory/stock-in/purchase');
        return;
      }
      
      setEditingOrder(order);
      setIsEditMode(true);
      setPoNumber(order.po_number);
      setChalanNo(order.chalan_no || '');
      setChalanDate(order.chalan_date ? order.chalan_date.split('T')[0] : '');
      setSelectedSupplier(order.supplier_id);
      setNotes(order.notes || '');
      setSelectedStoreId(order.store_id || '');
      setAmountPaid(order.amount_paid || 0);
      setPaymentMethod(order.payment_method || 'cash');
      
      // Convert order items to purchase items format
      // Fetch products if not already loaded
      let productsList = products;
      if (productsList.length === 0) {
        productsList = await apiClient.getProducts();
      }
      
      const items: PurchaseItem[] = await Promise.all(
        order.items.map(async (item) => {
          // Try to find product in already loaded products, otherwise fetch it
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
            currentStock: product?.stock_quantity || 0,
            quantity: item.quantity,
            unitPrice: item.unit_price,
            totalValue: item.total_price,
            uom: product?.uom
          };
        })
      );
      
      setPurchaseItems(items);
    } catch (error) {
      console.error('Error loading purchase order:', error);
      toast.error('Failed to load purchase order for editing');
    } finally {
      setLoading(false);
    }
  };

  const fetchNextPONumber = async () => {
    try {
      const nextPO = await apiClient.getNextPONumber();
      setPoNumber(nextPO);
    } catch (error) {
      console.error('Error fetching next PO number:', error);
      // Generate a preview PO number on frontend if API fails
      const now = new Date();
      const dateStr = now.toISOString().split('T')[0].replace(/-/g, '');
      setPoNumber(`PO-${dateStr}-0001`);
    }
  };

  useEffect(() => {
    fetchProducts();
    fetchStockTransactions();
    fetchSuppliers();
    
    // Generate PO number immediately when form loads (if not editing)
    if (!editOrderId) {
      fetchNextPONumber();
    }
  }, [location.pathname]);

  // Refresh stock transactions when store changes to ensure accurate stock calculation
  useEffect(() => {
    if (selectedStoreId) {
      fetchStockTransactions();
    }
  }, [selectedStoreId]);

  useEffect(() => {
    // Load purchase order if editing (after products are loaded)
    if (editOrderId) {
      // Wait for products to be loaded
      if (products.length > 0) {
        loadPurchaseOrderForEdit(editOrderId);
      } else {
        // If products not loaded yet, wait a bit and try again
        const timer = setTimeout(() => {
          if (editOrderId) {
            loadPurchaseOrderForEdit(editOrderId);
          }
        }, 500);
        return () => clearTimeout(timer);
      }
    } else {
      // Reset edit mode if no edit parameter
      setIsEditMode(false);
      setEditingOrder(null);
      setPurchaseItems([]);
      setSelectedSupplier('');
      // Don't reset PO number - it's already generated
      setNotes('');
      setChalanNo('');
      setChalanDate('');
    }
  }, [editOrderId, products.length]);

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

  const fetchStockTransactions = async () => {
    try {
      const data = await apiClient.getStockTransactions();
      setStockTransactions(data || []);
    } catch (error) {
      console.error('Error fetching stock transactions:', error);
    }
  };

  const fetchSuppliers = async () => {
    try {
      const data = await apiClient.getSuppliers();
      setSuppliers(data || []);
    } catch (error) {
      console.error('Error fetching suppliers:', error);
      toast.error('Failed to fetch suppliers');
    }
  };

  // Calculate store-specific stock for a product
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
      unitPrice: product.cost_price
    });
  };

  const handleAddItem = () => {
    if (!selectedProduct || newItem.quantity <= 0) {
      toast.error('Please select a product and enter quantity');
      return;
    }

    const item: PurchaseItem = {
      id: selectedProduct.id,
      itemCode: newItem.itemCode,
      itemName: newItem.itemName,
      category: newItem.category,
      currentStock: newItem.currentStock,
      quantity: newItem.quantity,
      unitPrice: newItem.unitPrice,
      totalValue: newItem.quantity * newItem.unitPrice,
      uom: selectedProduct.uom
    };

    setPurchaseItems((prevItems) => [...prevItems, item]);
    
    // Reset form
    setSelectedProduct(null);
    setSearchValue('');
    setShowDropdown(false);
    setNewItem({
      itemCode: '',
      itemName: '',
      category: '',
      currentStock: 0,
      quantity: 0,
      unitPrice: 0
    });
  };

  const removeItem = (id: string) => {
    setPurchaseItems((prevItems) => prevItems.filter((item) => item.id !== id));
  };

  const handleProcessPurchaseClick = () => {
    if (!selectedStoreId || selectedStoreId === '') {
      toast.error('Please select a store to continue');
      return;
    }
    
    if (!selectedSupplier) {
      toast.error('Please select a supplier to continue');
      return;
    }
    
    if (purchaseItems.length === 0) {
      toast.error('Please add at least one item to process the purchase order');
      return;
    }

    setConfirmDialogOpen(true);
  };

  const processPurchase = async () => {
    setProcessing(true);
    try {
      // Convert purchase items to API format
      const items = purchaseItems.map(item => ({
        product_id: item.id,
        quantity: item.quantity,
        unit_price: item.unitPrice,
        total_price: item.quantity * item.unitPrice
      }));

      // Calculate total amount
      const totalAmount = purchaseItems.reduce((sum, item) => sum + item.totalValue, 0);
      const paidAmount = amountPaid || 0;
      const dueAmount = Math.max(0, totalAmount - paidAmount);

      if (isEditMode && editingOrder) {
        // Update existing purchase order
        await apiClient.updatePurchaseOrder(editingOrder.id, {
          supplier_id: selectedSupplier,
          notes: notes || undefined,
          store_id: selectedStoreId || undefined,
          chalan_no: chalanNo || undefined,
          chalan_date: chalanDate || undefined,
          items: items,
          amount_paid: paidAmount,
          amount_due: dueAmount,
          payment_method: paymentMethod || undefined
        });
        
        setSuccessData({ poNumber: editingOrder.po_number, isEdit: true });
        fetchStockTransactions();
        setConfirmDialogOpen(false);
        setSuccessDialogOpen(true);
      } else {
        // Create new purchase order (will auto-generate PO number)
        const purchaseOrder = await apiClient.createPurchaseOrder({
          supplier_id: selectedSupplier,
          notes: notes || undefined,
          store_id: selectedStoreId || undefined,
          chalan_no: chalanNo || undefined,
          chalan_date: chalanDate || undefined,
          items: items,
          amount_paid: paidAmount,
          amount_due: dueAmount,
          payment_method: paymentMethod || undefined
        });

        setSuccessData({ poNumber: purchaseOrder.po_number, isEdit: false });
        fetchStockTransactions();
        setConfirmDialogOpen(false);
        setSuccessDialogOpen(true);
      }
      
    } catch (error: any) {
      console.error('Error processing purchase:', error);
      toast.error(error?.message || 'An error occurred while processing the purchase order. Please try again.');
      setProcessing(false);
    }
  };

  const handleSuccessContinue = () => {
    setSuccessDialogOpen(false);
    setProcessing(false);
    setSuccessData(null);
    navigate('/inventory/stock-in/purchase-list');
  };

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-full bg-primary/10">
          <ShoppingCart className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Purchase Management</h1>
          <p className="text-muted-foreground">
            Record goods purchased from suppliers and update inventory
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

      {/* Purchase Details */}
      <div className="bg-white border rounded-lg overflow-hidden mb-12">
        <div className="bg-gray-800 text-white p-4">
          <h2 className="text-lg font-semibold">Purchase Information</h2>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
            <StoreSelector
              value={selectedStoreId}
              onChange={setSelectedStoreId}
            />
            
            <div className="space-y-2">
              <Label htmlFor="supplier">Supplier *</Label>
              <Select value={selectedSupplier} onValueChange={setSelectedSupplier}>
                <SelectTrigger>
                  <SelectValue placeholder="Select supplier" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((supplier) => (
                    <SelectItem key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="poNumber">GRN Number</Label>
              <Input
                id="poNumber"
                placeholder={isEditMode ? poNumber : (poNumber || "Generating PO number...")}
                value={poNumber}
                disabled
                className="bg-gray-100"
              />
              <p className="text-xs text-muted-foreground">
                {isEditMode ? 'Editing existing goods received note' : 'GRN number is auto-generated and reserved'}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="chalanNo">Chalan No</Label>
              <Input
                id="chalanNo"
                placeholder="Enter chalan number"
                value={chalanNo}
                onChange={(e) => setChalanNo(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="chalanDate">Chalan Date</Label>
              <Input
                id="chalanDate"
                type="date"
                value={chalanDate}
                onChange={(e) => setChalanDate(e.target.value)}
              />
            </div>
          </div>

          {/* Payment Section */}
          <div className="border-t pt-4 mt-4">
            <h3 className="text-md font-semibold mb-4">Payment Information</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="paymentMethod">Payment Method *</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select payment method" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bkash">bKash</SelectItem>
                    <SelectItem value="upay">UPay</SelectItem>
                    <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                    <SelectItem value="visa">Visa</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="amountPaid">Amount Paid</Label>
                <Input
                  id="amountPaid"
                  type="number"
                  placeholder="0.00"
                  value={amountPaid}
                  onChange={(e) => {
                    const value = parseFloat(e.target.value) || 0;
                    setAmountPaid(value);
                  }}
                  min="0"
                  step="0.01"
                />
                <p className="text-xs text-muted-foreground">
                  Leave 0 for full payment later
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="amountDue">Amount Due (Auto-calculated)</Label>
                <Input
                  id="amountDue"
                  type="text"
                  value={`৳${Math.max(0, purchaseItems.reduce((sum, item) => sum + item.totalValue, 0) - (amountPaid || 0)).toFixed(2)}`}
                  disabled
                  className="bg-gray-100 font-semibold"
                />
                <p className="text-xs text-muted-foreground">
                  Total: ৳{purchaseItems.reduce((sum, item) => sum + item.totalValue, 0).toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add Item Form */}
      <div className="bg-white border rounded-lg overflow-hidden mb-12">
        {/* Header Row */}
        <div className="bg-gray-800 text-white">
          <Table>
            <TableHeader>
              <TableRow className="border-gray-700 hover:bg-gray-800">
                <TableHead className="text-white font-semibold text-right">Item Code</TableHead>
                <TableHead className="text-white font-semibold text-right">Item Name</TableHead>
                <TableHead className="text-white font-semibold text-right">Category</TableHead>
                <TableHead className="text-white font-semibold text-right">Current Stock</TableHead>
                <TableHead className="text-white font-semibold text-right">Quantity *</TableHead>
                <TableHead className="text-white font-semibold text-right">UOM</TableHead>
                <TableHead className="text-white font-semibold text-right">MRP</TableHead>
                <TableHead className="text-white font-semibold text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
          </Table>
        </div>

        {/* Input Row */}
        <div className="bg-white">
          <Table>
            <TableBody>
              <TableRow>
                <TableCell className="text-right">
                  <div className="relative w-full">
                    <Input
                      placeholder="Search product code..."
                      value={searchValue}
                      onChange={(e) => {
                        const value = e.target.value;
                        setSearchValue(value);
                        setShowDropdown(value.length > 0 && !selectedProduct);
                        if (value === '') {
                          setSelectedProduct(null);
                          setShowDropdown(false);
                          setNewItem({
                            itemCode: '',
                            itemName: '',
                            category: '',
                            currentStock: 0,
                            quantity: 0,
                            unitPrice: 0
                          });
                        }
                      }}
                      className="border-0 focus:ring-0 text-right placeholder:text-right"
                    />
                    {showDropdown && (
                      <div className="absolute top-full left-0 right-0 bg-white border border-gray-200 rounded-md shadow-lg z-50 max-h-60 overflow-y-auto mt-1" style={{scrollbarWidth: 'thin', scrollbarColor: '#cbd5e1 #f1f5f9'}}>
                        <style>{`
                          .dropdown-scroll::-webkit-scrollbar {
                            width: 8px;
                          }
                          .dropdown-scroll::-webkit-scrollbar-track {
                            background: #f1f5f9;
                            border-radius: 4px;
                          }
                          .dropdown-scroll::-webkit-scrollbar-thumb {
                            background: #cbd5e1;
                            border-radius: 4px;
                          }
                          .dropdown-scroll::-webkit-scrollbar-thumb:hover {
                            background: #94a3b8;
                          }
                        `}</style>
                        <div className="dropdown-scroll">
                        {products
                          .filter(product => {
                            // If store is selected, only show products for that store
                            if (selectedStoreId) {
                              if (product.store_id !== selectedStoreId) {
                                return false;
                              }
                            }
                            // Then filter by search query
                            return product.name.toLowerCase().includes(searchValue.toLowerCase()) ||
                                   product.sku.toLowerCase().includes(searchValue.toLowerCase());
                          })
                          .slice(0, 15)
                          .map((product) => (
                            <div
                              key={product.id}
                              className="p-3 hover:bg-gray-50 cursor-pointer border-b border-gray-100 last:border-b-0"
                              onClick={() => {
                                handleProductSelect(product);
                                setSearchValue(product.sku);
                                setShowDropdown(false);
                              }}
                            >
                              <div className="font-medium text-sm">{product.name}</div>
                              <div className="text-xs text-gray-500">
                                Code: {product.sku} | Stock: {selectedStoreId ? getStoreStock(product.id, selectedStoreId) : 'Select store'} | Trade Price: ৳{product.cost_price}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <Input
                    placeholder="Product name"
                    value={newItem.itemName}
                    readOnly
                    className="border-0 focus:ring-0 bg-gray-100 text-right placeholder:text-right"
                  />
                </TableCell>
                <TableCell className="text-right">
                  <Input
                    placeholder="Category"
                    value={newItem.category}
                    readOnly
                    className="border-0 focus:ring-0 bg-gray-100 text-right placeholder:text-right"
                  />
                </TableCell>
                <TableCell className="text-right">
                  <Input
                    type="number"
                    value={newItem.currentStock}
                    readOnly
                    className="border-0 focus:ring-0 bg-gray-100 text-right placeholder:text-right"
                  />
                </TableCell>
                <TableCell className="text-right">
                  <Input
                    type="number"
                    placeholder="0"
                    value={newItem.quantity}
                    onChange={(e) => setNewItem({...newItem, quantity: Number(e.target.value)})}
                    className="border-0 focus:ring-0 text-right placeholder:text-right"
                  />
                </TableCell>
                <TableCell className="text-right">
                  <Input
                    placeholder="UOM"
                    value={selectedProduct?.uom?.code || '-'}
                    readOnly
                    className="border-0 focus:ring-0 bg-gray-100 text-right placeholder:text-right"
                  />
                </TableCell>
                <TableCell className="text-right">
                  <Input
                    type="number"
                    placeholder="0"
                    value={newItem.unitPrice}
                    onChange={(e) => setNewItem({...newItem, unitPrice: Number(e.target.value)})}
                    className="border-0 focus:ring-0 text-right placeholder:text-right"
                  />
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    onClick={handleAddItem}
                    className="bg-green-600 hover:bg-green-700 text-white"
                    size="sm"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>

        {/* Items List Area */}
        <div className="bg-gray-50 p-6">
          {purchaseItems.length === 0 ? (
            <div className="text-center text-gray-500 py-8">
              <ShoppingCart className="h-12 w-12 mx-auto mb-2 opacity-50" />
              <p>No items added yet</p>
              <p className="text-sm">Add items using the form above</p>
            </div>
          ) : (
            <div className="bg-white border rounded-lg overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gray-800 hover:bg-gray-800">
                    <TableHead className="text-white font-semibold text-right">SL</TableHead>
                    <TableHead className="text-white font-semibold text-right">Item Code</TableHead>
                    <TableHead className="text-white font-semibold text-right">Item Name</TableHead>
                    <TableHead className="text-white font-semibold text-right">Category</TableHead>
                    <TableHead className="text-white font-semibold text-right">Current Stock</TableHead>
                    <TableHead className="text-white font-semibold text-right">Quantity</TableHead>
                    <TableHead className="text-white font-semibold text-right">UOM</TableHead>
                    <TableHead className="text-white font-semibold text-right">MRP</TableHead>
                    <TableHead className="text-white font-semibold text-right">Total</TableHead>
                    <TableHead className="text-white font-semibold text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {purchaseItems.map((item, index) => (
                    <TableRow key={item.id} className="hover:bg-gray-50">
                      <TableCell className="text-right py-4">{index + 1}</TableCell>
                      <TableCell className="text-right font-medium py-4">{item.itemCode}</TableCell>
                      <TableCell className="text-right py-4">{item.itemName}</TableCell>
                      <TableCell className="text-right text-gray-500 py-4">{item.category}</TableCell>
                      <TableCell className="text-right text-gray-500 py-4">{item.currentStock}</TableCell>
                      <TableCell className="text-right font-semibold py-4">{item.quantity}</TableCell>
                      <TableCell className="text-right text-gray-500 py-4">{item.uom?.code || '-'}</TableCell>
                      <TableCell className="text-right font-semibold py-4">৳{item.unitPrice.toFixed(2)}</TableCell>
                      <TableCell className="text-right font-semibold py-4">৳{item.totalValue.toFixed(2)}</TableCell>
                      <TableCell className="text-right py-4">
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
        </div>

        {/* Footer */}
        <div className="bg-gray-50 p-4 flex justify-between items-center">
          <div className="space-y-1">
            <div className="text-lg font-semibold">
              Total: ৳{purchaseItems.reduce((sum, item) => sum + item.totalValue, 0).toFixed(2)}
            </div>
            <div className="text-sm text-gray-600">
              <div>Amount Paid: ৳{amountPaid.toFixed(2)}</div>
              <div className={Math.max(0, purchaseItems.reduce((sum, item) => sum + item.totalValue, 0) - amountPaid) > 0 ? 'text-red-600 font-semibold' : ''}>
                Amount Due: ৳{Math.max(0, purchaseItems.reduce((sum, item) => sum + item.totalValue, 0) - amountPaid).toFixed(2)}
              </div>
            </div>
          </div>
          <div className="flex gap-3">
            <Button 
              variant="outline" 
              className="bg-gray-600 text-white hover:bg-gray-700"
              onClick={() => {
                if (isEditMode) {
                  window.history.replaceState({}, '', '/inventory/stock-in/purchase');
                  setIsEditMode(false);
                  setEditingOrder(null);
                  setPurchaseItems([]);
                  setSelectedSupplier('');
                  setPoNumber('');
                  setNotes('');
                  setAmountPaid(0);
                  setPaymentMethod('cash');
                }
              }}
            >
              {isEditMode ? 'Cancel Edit' : 'Cancel'}
            </Button>
            <Button 
              onClick={handleProcessPurchaseClick} 
              className="bg-green-600 hover:bg-green-700 text-white"
              disabled={processing}
            >
              {processing ? 'Processing...' : (isEditMode ? 'Update Purchase Order' : 'Save Purchase Order')}
            </Button>
          </div>
        </div>
      </div>

      {/* Confirmation Dialog */}
      <ConfirmationDialog
        open={confirmDialogOpen}
        onOpenChange={setConfirmDialogOpen}
        onConfirm={processPurchase}
        title={isEditMode ? "Confirm Purchase Order Update" : "Confirm Purchase Order Creation"}
        description={`You are about to ${isEditMode ? 'update' : 'create'} a purchase order with ${purchaseItems.length} item(s) totaling ৳${purchaseItems.reduce((sum, item) => sum + item.totalValue, 0).toFixed(2)}. ${amountPaid > 0 ? `Amount paid: ৳${amountPaid.toFixed(2)}. ` : ''}This action will update inventory stock. Please confirm to proceed.`}
        confirmText={isEditMode ? "Update Order" : "Create Order"}
        cancelText="Cancel"
        loading={processing}
      />

      {/* Success Dialog */}
      {successData && (
        <SuccessDialog
          open={successDialogOpen}
          onOpenChange={setSuccessDialogOpen}
          title={successData.isEdit ? "Purchase Order Updated Successfully" : "Purchase Order Created Successfully"}
          message={successData.isEdit 
            ? `Purchase Order ${successData.poNumber} has been updated successfully.`
            : `Purchase Order ${successData.poNumber} has been created successfully.`
          }
          details={[
            `PO Number: ${successData.poNumber}`,
            `Total items: ${purchaseItems.length}`,
            `Total amount: ৳${purchaseItems.reduce((sum, item) => sum + item.totalValue, 0).toFixed(2)}`,
            amountPaid > 0 ? `Amount paid: ৳${amountPaid.toFixed(2)}` : 'Full payment pending',
            'Inventory stock has been updated accordingly'
          ]}
          buttonText="View Purchase Orders"
          onButtonClick={handleSuccessContinue}
        />
      )}
    </div>
  );
};

export default PurchasePage;
