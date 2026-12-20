import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiClient, type StockTransaction } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Package2, RefreshCw, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { StoreSelector } from '@/components/common/StoreSelector';

interface Product {
  id: string;
  name: string;
  sku: string;
  unit_price: number;
  cost_price: number;
  stock_quantity: number;
  store_id?: string;
  category?: string;
  uom_id?: string;
  uom?: { id: string; name: string; code: string };
}

interface MiscItem {
  id: string;
  itemCode: string;
  itemName: string;
  category: string;
  currentStock: number;
  quantity: number;
  issueType: string;
  uom?: { id: string; name: string; code: string };
}

const MiscIssuePage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]);
  const [stockTransactions, setStockTransactions] = useState<StockTransaction[]>([]);
  const [miscItems, setMiscItems] = useState<MiscItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState('');
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [miNumber, setMiNumber] = useState('');

  // Product search states
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [searchValue, setSearchValue] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);

  const [newItem, setNewItem] = useState({
    itemCode: '',
    itemName: '',
    category: '',
    currentStock: 0,
    quantity: 0,
    issueType: ''
  });

  useEffect(() => {
    fetchData();
  }, [location.pathname]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [productsData, transactionsData, nextNumber] = await Promise.all([
        apiClient.getProducts(),
        apiClient.getStockTransactions(),
        apiClient.getNextMINumber().catch(() => ''),
      ] as const);
      setProducts(productsData);
      setStockTransactions(transactionsData || []);
      if (typeof nextNumber === 'string') {
        setMiNumber(nextNumber);
      }
    } catch (error) {
      console.error('Error fetching data:', error);
      toast.error('Failed to fetch data');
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
    if (product.store_id === storeId) {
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
      issueType: ''
    });
    setSearchValue(product.name);
    setShowDropdown(false);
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

    if (newItem.quantity > selectedProduct.stock_quantity) {
      toast.error('Quantity cannot exceed current stock');
      return;
    }

    if (!newItem.issueType) {
      toast.error('Please select an issue type');
      return;
    }

    const item: MiscItem = {
      id: selectedProduct.id,
      itemCode: newItem.itemCode,
      itemName: newItem.itemName,
      category: newItem.category,
      currentStock: newItem.currentStock,
      quantity: newItem.quantity,
      issueType: newItem.issueType,
      uom: selectedProduct.uom
    };

    setMiscItems((prevItems) => [...prevItems, item]);
    setSelectedProduct(null);
    setNewItem({
      itemCode: '',
      itemName: '',
      category: '',
      currentStock: 0,
      quantity: 0,
      issueType: ''
    });
    setSearchValue('');
  };

  const removeItem = (id: string) => {
    setMiscItems((prevItems) => prevItems.filter((item) => item.id !== id));
  };

  const handleSubmitMiscIssue = async () => {
    if (miscItems.length === 0) {
      toast.error('Please add items for misc issue');
      return;
    }

    if (!selectedStoreId) {
      toast.error('Please select a store');
      return;
    }

    try {
      const items = miscItems.map(item => ({
        product_id: item.id,
        quantity: item.quantity,
        unit_price: 0,
        total_price: 0,
        issue_type: item.issueType || undefined,
        notes: undefined
      }));

      await apiClient.createMiscIssue({
        issue_type: undefined,
        store_id: selectedStoreId,
        notes: notes || undefined,
        items: items
      });

      toast.success('Misc issue created successfully!');
      setMiscItems([]);
      setNotes('');
      const nextNumber = await apiClient.getNextMINumber().catch(() => '');
      setMiNumber(nextNumber);
      navigate('/inventory/stock-out/misc-issue-list');
    } catch (error: any) {
      console.error('Error processing misc issue:', error);
      toast.error(error.message || 'Failed to process misc issue');
    }
  };

  // Filter products by store if store is selected, then by search query
  const filteredProducts = products.filter(product => {
    // If store is selected, only show products for that store
    if (selectedStoreId) {
      if (product.store_id !== selectedStoreId) {
        return false;
      }
    }
    // Then filter by search query
    return product.name.toLowerCase().includes(searchValue.toLowerCase()) ||
           product.sku.toLowerCase().includes(searchValue.toLowerCase());
  }).slice(0, 5);

  if (loading) {
    return (
      <div className="space-y-8 p-8">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-full bg-primary/10">
            <Package2 className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-bold">Misc/Others Issue</h1>
            <p className="text-muted-foreground">Handle miscellaneous stock issues</p>
          </div>
        </div>
        <div className="text-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
          <p className="text-muted-foreground mt-2">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-full bg-primary/10">
          <Package2 className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Misc/Others Issue</h1>
          <p className="text-muted-foreground">
            Handle miscellaneous stock issues
          </p>
        </div>
        <Button
          onClick={fetchData}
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
          <div className="grid grid-cols-2 gap-4">
            <StoreSelector
              value={selectedStoreId}
              onChange={setSelectedStoreId}
            />

            <div className="space-y-2">
              <Label htmlFor="miNumber">MI Number</Label>
              <Input
                id="miNumber"
                placeholder={miNumber || "Generating MI number..."}
                value={miNumber}
                disabled
                className="bg-gray-100"
              />
              <p className="text-xs text-muted-foreground">
                MI number is auto-generated and reserved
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
          <h3 className="text-lg font-semibold mb-4">Add Issue Item</h3>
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
            <div className="mt-4 grid grid-cols-5 gap-4">
              <div>
                <Label>Item Code</Label>
                <Input value={newItem.itemCode} disabled className="bg-gray-100" />
              </div>
              <div>
                <Label>Item Name</Label>
                <Input value={newItem.itemName} disabled className="bg-gray-100" />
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
                <Label>Current Stock</Label>
                <Input value={newItem.currentStock} disabled className="bg-gray-100" />
              </div>
              <div>
                <Label>Issue Type</Label>
                <Select value={newItem.issueType} onValueChange={(value) => setNewItem({...newItem, issueType: value})}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="damaged">Damaged</SelectItem>
                    <SelectItem value="expired">Expired</SelectItem>
                    <SelectItem value="lost">Lost</SelectItem>
                    <SelectItem value="theft">Theft</SelectItem>
                    <SelectItem value="waste">Waste</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <Button
            onClick={handleAddItem}
            className="mt-4 bg-green-600 hover:bg-green-700 text-white"
            disabled={!selectedProduct || newItem.quantity <= 0 || !newItem.issueType}
          >
            <Plus className="h-4 w-4 mr-2" />
            Add Item
          </Button>
        </div>

        {/* Items List */}
        {miscItems.length > 0 && (
          <div className="border-t p-4">
            <h3 className="text-lg font-semibold mb-4">Issue Items</h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Item Code</TableHead>
                  <TableHead>Item Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Current Stock</TableHead>
                  <TableHead>Quantity</TableHead>
                  <TableHead>Issue Type</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {miscItems.map((item, index) => (
                  <TableRow key={item.id}>
                    <TableCell>{index + 1}</TableCell>
                    <TableCell>{item.itemCode}</TableCell>
                    <TableCell>{item.itemName}</TableCell>
                    <TableCell>{item.category}</TableCell>
                    <TableCell>{item.currentStock}</TableCell>
                    <TableCell>{item.quantity}</TableCell>
                    <TableCell>{item.issueType}</TableCell>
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
            Total Quantity: {miscItems.reduce((sum, item) => sum + item.quantity, 0)}
          </div>
          <div className="flex gap-3">
            <Button 
              variant="outline" 
              className="bg-gray-600 text-white hover:bg-gray-700"
              onClick={() => {
                setMiscItems([]);
                setNotes('');
                setSearchValue('');
                setSelectedProduct(null);
              }}
            >
              Cancel
            </Button>
            <Button 
              onClick={handleSubmitMiscIssue} 
              disabled={miscItems.length === 0 || !selectedStoreId}
              className="bg-green-600 hover:bg-green-700 text-white"
            >
              Save Misc Issue
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MiscIssuePage;
