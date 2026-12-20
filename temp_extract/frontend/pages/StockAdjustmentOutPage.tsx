import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiClient, type StockTransaction } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Trash2, Settings, RefreshCw } from 'lucide-react';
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
  uom_id?: string;
  uom?: { id: string; name: string; code: string };
}

interface AdjustmentItem {
  id: string;
  itemCode: string;
  itemName: string;
  category: string;
  currentStock: number;
  adjustedQuantity: number;
  difference: number;
  reason: string;
  uom?: { id: string; name: string; code: string };
}

const StockAdjustmentOutPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [stockTransactions, setStockTransactions] = useState<StockTransaction[]>([]);
  const [adjustmentItems, setAdjustmentItems] = useState<AdjustmentItem[]>([]);
  const [adjustmentType, setAdjustmentType] = useState<'write_on' | 'write_off'>('write_off');
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');

  const [newItem, setNewItem] = useState({
    itemCode: '',
    itemName: '',
    category: '',
    currentStock: 0,
    adjustedQuantity: 0,
    reason: 'Stock Count Adjustment'
  });

  // Product search states
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [searchValue, setSearchValue] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);

  useEffect(() => {
    fetchProducts();
  }, [location.pathname]);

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
          return { ...prev, currentStock: storeStock, adjustedQuantity: storeStock };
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
      adjustedQuantity: storeStock,
      reason: 'Stock Count Adjustment'
    });
  };

  const handleAddItem = () => {
    if (!selectedProduct || newItem.adjustedQuantity < 0) {
      toast.error('Please select a product and enter adjusted quantity');
      return;
    }

    if (!newItem.reason) {
      toast.error('Please select an adjustment reason');
      return;
    }

    // For write_off, adjusted quantity should be less than current stock
    if (adjustmentType === 'write_off' && newItem.adjustedQuantity >= newItem.currentStock) {
      toast.error('For write-off, adjusted quantity must be less than current stock');
      return;
    }

    const item: AdjustmentItem = {
      id: selectedProduct.id,
      itemCode: newItem.itemCode,
      itemName: newItem.itemName,
      category: newItem.category,
      currentStock: newItem.currentStock,
      adjustedQuantity: newItem.adjustedQuantity,
      difference: adjustmentType === 'write_on' 
        ? newItem.adjustedQuantity - newItem.currentStock 
        : newItem.currentStock - newItem.adjustedQuantity,
      reason: newItem.reason,
      uom: selectedProduct.uom
    };

    setAdjustmentItems((prevItems) => [...prevItems, item]);
    
    // Reset form
    setSelectedProduct(null);
    setSearchValue('');
    setShowDropdown(false);
    setNewItem({
      itemCode: '',
      itemName: '',
      category: '',
      currentStock: 0,
      adjustedQuantity: 0,
      reason: 'Stock Count Adjustment'
    });
  };

  const removeItem = (id: string) => {
    setAdjustmentItems((prevItems) => prevItems.filter((item) => item.id !== id));
  };

  const processAdjustment = async () => {
    if (!selectedStoreId || selectedStoreId === '') {
      toast.error('Please select a store');
      return;
    }
    
    if (adjustmentItems.length === 0) {
      toast.error('Please add items to process adjustment');
      return;
    }

    if (!selectedStoreId) {
      toast.error('Please select a store');
      return;
    }

    try {
      setLoading(true);
      
      // Convert to the API format
      const items = adjustmentItems.map(item => ({
        product_id: item.id,
        quantity: item.adjustedQuantity,
        unit_price: 0,
        total_price: 0,
        reason: item.reason
      }));

      const response = await apiClient.createStockAdjustment({
        adjustment_type: adjustmentType === 'write_on' ? 'increase' : 'decrease',
        store_id: selectedStoreId,
        items: items
      });
      
      toast.success(`Stock adjustment (${adjustmentType === 'write_on' ? 'Write On' : 'Write Off'}) processed successfully! ${response.sa_number || 'Adjustment saved'}`);
      
      setAdjustmentItems([]);
      
      fetchProducts(); // Refresh product stock quantities
      
      // Navigate to list page after successful save
      navigate('/inventory/stock-out/stock-adjustment-list');
      
    } catch (error: any) {
      console.error('Error processing adjustment:', error);
      toast.error(error.message || 'Failed to process adjustment');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-full bg-primary/10">
          <Settings className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Stock Adjustment Management</h1>
          <p className="text-muted-foreground">
            Adjust stock quantities based on physical count or other reasons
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

      {/* Store Selection */}
      <div className="bg-white border rounded-lg p-6 mb-6">
        <StoreSelector
          value={selectedStoreId}
          onChange={setSelectedStoreId}
        />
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
                <TableHead className="text-white font-semibold text-right">Adjusted Qty *</TableHead>
                <TableHead className="text-white font-semibold text-right">Adjustment Type</TableHead>
                <TableHead className="text-white font-semibold text-right">Adjustment Reason</TableHead>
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
                            adjustedQuantity: 0,
                            reason: 'Stock Count Adjustment'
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
                          .filter(product =>
                            product.name.toLowerCase().includes(searchValue.toLowerCase()) ||
                            product.sku.toLowerCase().includes(searchValue.toLowerCase())
                          )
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
                    value={newItem.adjustedQuantity}
                    onChange={(e) => setNewItem({...newItem, adjustedQuantity: Number(e.target.value)})}
                    className="border-0 focus:ring-0 text-right placeholder:text-right"
                  />
                </TableCell>
                <TableCell className="text-right">
                  <Select value={adjustmentType} onValueChange={(value: 'write_on' | 'write_off') => setAdjustmentType(value)}>
                    <SelectTrigger className="border-0 focus:ring-0 text-right">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="write_on">Write On (Add Stock)</SelectItem>
                      <SelectItem value="write_off">Write Off (Remove Stock)</SelectItem>
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell className="text-right">
                  <Select value={newItem.reason} onValueChange={(value) => setNewItem({...newItem, reason: value})}>
                    <SelectTrigger className="border-0 focus:ring-0 text-right">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Stock Count Adjustment">Stock Count Adjustment</SelectItem>
                      <SelectItem value="Damaged Goods">Damaged Goods</SelectItem>
                      <SelectItem value="Theft/Loss">Theft/Loss</SelectItem>
                      <SelectItem value="Expired Items">Expired Items</SelectItem>
                      <SelectItem value="Other">Other</SelectItem>
                    </SelectContent>
                  </Select>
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
          {adjustmentItems.length === 0 ? (
            <div className="text-center text-gray-500 py-8">
              <Settings className="h-12 w-12 mx-auto mb-2 opacity-50" />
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
                    <TableHead className="text-white font-semibold text-right">Adjusted Qty</TableHead>
                    <TableHead className="text-white font-semibold text-right">Adjustment Type</TableHead>
                    <TableHead className="text-white font-semibold text-right">Difference</TableHead>
                    <TableHead className="text-white font-semibold text-right">Reason</TableHead>
                    <TableHead className="text-white font-semibold text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {adjustmentItems.map((item, index) => (
                    <TableRow key={item.id} className="hover:bg-gray-50">
                      <TableCell className="text-right py-4">{index + 1}</TableCell>
                      <TableCell className="text-right font-medium py-4">{item.itemCode}</TableCell>
                      <TableCell className="text-right py-4">{item.itemName}</TableCell>
                      <TableCell className="text-right text-gray-500 py-4">{item.category}</TableCell>
                      <TableCell className="text-right text-gray-500 py-4">{item.currentStock}</TableCell>
                      <TableCell className="text-right font-semibold py-4">{item.adjustedQuantity}</TableCell>
                      <TableCell className="text-right py-4">
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                          adjustmentType === 'write_on' 
                            ? 'bg-green-100 text-green-800' 
                            : 'bg-red-100 text-red-800'
                        }`}>
                          {adjustmentType === 'write_on' ? 'Write On' : 'Write Off'}
                        </span>
                      </TableCell>
                      <TableCell className={`text-right font-semibold py-4 ${item.difference > 0 ? 'text-green-600' : item.difference < 0 ? 'text-red-600' : 'text-gray-500'}`}>
                        {adjustmentType === 'write_on' ? '+' : '-'}{Math.abs(item.difference)}
                      </TableCell>
                      <TableCell className="text-right text-gray-500 py-4">{item.reason}</TableCell>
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
        <div className="bg-gray-50 p-4 flex justify-end gap-3">
          <Button variant="outline" className="bg-gray-600 text-white hover:bg-gray-700">
            Cancel
          </Button>
          <Button onClick={processAdjustment} disabled={loading} className="bg-green-600 hover:bg-green-700 text-white">
            {loading ? 'Processing...' : 'Process Adjustment'}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default StockAdjustmentOutPage;