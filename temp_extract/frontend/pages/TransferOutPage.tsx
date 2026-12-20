import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiClient, type Company, type StockTransaction } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ArrowRightLeft, RefreshCw, Plus, Trash2 } from 'lucide-react';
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

interface TransferItem {
  id: string;
  itemCode: string;
  itemName: string;
  category: string;
  currentStock: number;
  quantity: number;
  toLocation: string;
  uom?: { id: string; name: string; code: string };
}

const TransferOutPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]);
  const [stockTransactions, setStockTransactions] = useState<StockTransaction[]>([]);
  const [transferItems, setTransferItems] = useState<TransferItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [toLocation, setToLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [companies, setCompanies] = useState<Company[]>([]);
  const [toNumber, setToNumber] = useState('');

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
    toLocation: ''
  });

  useEffect(() => {
    fetchData();
    fetchCompanies();
  }, [location.pathname]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [productsData, transactionsData, nextNumber] = await Promise.all([
        apiClient.getProducts(),
        apiClient.getStockTransactions(),
        apiClient.getNextTONumber().catch(() => ''),
      ]);
      setProducts(productsData);
      setStockTransactions(transactionsData || []);
      if (typeof nextNumber === 'string') {
        setToNumber(nextNumber);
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

  // Calculate store-specific stock for a product
  const getStoreStock = (productId: string, storeId: string | null | undefined): number => {
    const product = products.find(p => p.id === productId);
    if (!product) return 0;
    
    // If no store is selected or storeId is empty, return product's stock_quantity
    if (!storeId || storeId === '') {
      return product.stock_quantity || 0;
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

  // Update current stock when store selection changes or transactions are loaded
  useEffect(() => {
    if (selectedProduct) {
      const storeStock = getStoreStock(selectedProduct.id, selectedStoreId || null);
      setNewItem(prev => ({
        ...prev,
        currentStock: storeStock
      }));
    }
  }, [selectedStoreId, selectedProduct, stockTransactions, products]);

  // Refresh stock transactions when store changes
  useEffect(() => {
    if (selectedStoreId) {
      fetchStockTransactions();
    }
  }, [selectedStoreId]);

  const fetchCompanies = async () => {
    try {
      const data = await apiClient.getCompanies();
      setCompanies(data || []);
    } catch (error) {
      console.error('Error fetching companies:', error);
      toast.error('Failed to fetch stores');
    }
  };

  const handleProductSelect = (product: Product) => {
    setSelectedProduct(product);
    const storeStock = getStoreStock(product.id, selectedStoreId);
    setNewItem({
      itemCode: product.sku,
      itemName: product.name,
      category: product.category || 'Unknown',
      currentStock: storeStock,
      quantity: 0,
      toLocation: toLocation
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

    if (!toLocation) {
      toast.error('Please select destination store');
      return;
    }

    const item: TransferItem = {
      id: selectedProduct.id,
      itemCode: newItem.itemCode,
      itemName: newItem.itemName,
      category: newItem.category,
      currentStock: newItem.currentStock,
      quantity: newItem.quantity,
      toLocation: toLocation,
      uom: selectedProduct.uom
    };

    setTransferItems((prevItems) => [...prevItems, item]);
    setSelectedProduct(null);
    setNewItem({
      itemCode: '',
      itemName: '',
      category: '',
      currentStock: 0,
      quantity: 0,
      toLocation: toLocation
    });
    setSearchValue('');
  };

  const removeItem = (id: string) => {
    setTransferItems((prevItems) => prevItems.filter((item) => item.id !== id));
  };

  const handleSubmitTransfer = async () => {
    if (transferItems.length === 0) {
      toast.error('Please add items to transfer');
      return;
    }

    if (!selectedStoreId) {
      toast.error('Please select a store');
      return;
    }

    if (!toLocation) {
      toast.error('Please select destination store');
      return;
    }

    try {
      const items = transferItems.map(item => ({
        product_id: item.id,
        quantity: item.quantity,
        unit_price: 0,
        total_price: 0
      }));

      await apiClient.createTransferOut({
        to_store: toLocation,
        store_id: selectedStoreId,
        notes: notes || undefined,
        items: items
      });

      toast.success('Transfer out created successfully!');
      setTransferItems([]);
      setToLocation('');
      setNotes('');
      const nextNumber = await apiClient.getNextTONumber().catch(() => '');
      setToNumber(nextNumber);
      navigate('/inventory/stock-out/transfer-out-list');
    } catch (error: any) {
      console.error('Error processing transfer out:', error);
      toast.error(error.message || 'Failed to process transfer out');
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
            <ArrowRightLeft className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-bold">Transfer to Other Store</h1>
            <p className="text-muted-foreground">Send stock to other locations</p>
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
          <ArrowRightLeft className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Transfer to Other Store</h1>
          <p className="text-muted-foreground">
            Send stock to other locations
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
              <Label htmlFor="toLocation">To Location *</Label>
              <Select value={toLocation} onValueChange={setToLocation}>
                <SelectTrigger id="toLocation">
                  <SelectValue placeholder="Select destination store" />
                </SelectTrigger>
                <SelectContent>
                  {companies.map((company) => (
                    <SelectItem key={company.id} value={company.name}>
                      {company.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="toNumber">Transfer Number</Label>
              <Input
                id="toNumber"
                placeholder={toNumber || "Generating transfer number..."}
                value={toNumber}
                disabled
                className="bg-gray-100"
              />
              <p className="text-xs text-muted-foreground">
                Transfer number is auto-generated and reserved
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
          <h3 className="text-lg font-semibold mb-4">Add Transfer Item</h3>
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
                    <div className="text-sm text-gray-500">SKU: {product.sku} | Stock: {selectedStoreId ? getStoreStock(product.id, selectedStoreId) : (product.stock_quantity || 0)}</div>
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
                <Label>Category</Label>
                <Input value={newItem.category} disabled className="bg-gray-100" />
              </div>
            </div>
          )}

          <Button
            onClick={handleAddItem}
            className="mt-4 bg-green-600 hover:bg-green-700 text-white"
            disabled={!selectedProduct || newItem.quantity <= 0 || !toLocation}
          >
            <Plus className="h-4 w-4 mr-2" />
            Add Item
          </Button>
        </div>

        {/* Items List */}
        {transferItems.length > 0 && (
          <div className="border-t p-4">
            <h3 className="text-lg font-semibold mb-4">Transfer Items</h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Item Code</TableHead>
                  <TableHead>Item Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Current Stock</TableHead>
                  <TableHead>Quantity</TableHead>
                  <TableHead>To Location</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transferItems.map((item, index) => (
                  <TableRow key={item.id}>
                    <TableCell>{index + 1}</TableCell>
                    <TableCell>{item.itemCode}</TableCell>
                    <TableCell>{item.itemName}</TableCell>
                    <TableCell>{item.category}</TableCell>
                    <TableCell>{item.currentStock}</TableCell>
                    <TableCell>{item.quantity}</TableCell>
                    <TableCell>{item.toLocation}</TableCell>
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
            Total Quantity: {transferItems.reduce((sum, item) => sum + item.quantity, 0)}
          </div>
          <div className="flex gap-3">
            <Button 
              variant="outline" 
              className="bg-gray-600 text-white hover:bg-gray-700"
              onClick={() => {
                setTransferItems([]);
                setToLocation('');
                setNotes('');
                setSearchValue('');
                setSelectedProduct(null);
              }}
            >
              Cancel
            </Button>
            <Button 
              onClick={handleSubmitTransfer} 
              disabled={transferItems.length === 0 || !selectedStoreId || !toLocation}
              className="bg-green-600 hover:bg-green-700 text-white"
            >
              Save Transfer Out
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TransferOutPage;
