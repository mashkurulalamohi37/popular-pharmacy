import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiClient, type StockTransaction } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Plus, Trash2, Package, RotateCcw, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { StoreSelector } from '@/components/common/StoreSelector';
import { ConfirmationDialog } from '@/components/common/ConfirmationDialog';
import { SuccessDialog } from '@/components/common/SuccessDialog';
import { ErrorMessages, formatErrorMessage } from '@/utils/messages';

interface Product {
  id: string;
  name: string;
  sku: string;
  unit_price: number;
  cost_price: number;
  stock_quantity: number;
  store_id?: string;
  category?: string;
}

interface Supplier {
  id: string;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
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

const SupplierReturnPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]);
  const [stockTransactions, setStockTransactions] = useState<StockTransaction[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [returnItems, setReturnItems] = useState<ReturnItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSupplier, setSelectedSupplier] = useState<string>('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [returnNumber, setReturnNumber] = useState('');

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
    unitPrice: 0,
    reason: ''
  });

  useEffect(() => {
    fetchData();
  }, [location.pathname]);

  const fetchData = async () => {
    try {
      const [productsData, transactionsData, suppliersData, nextNumber] = await Promise.all([
        apiClient.getProducts(),
        apiClient.getStockTransactions(),
        apiClient.getSuppliers(),
        apiClient.getNextSupplierReturnNumber().catch(() => ''),
      ] as const);
      setProducts(productsData);
      setStockTransactions(transactionsData || []);
      setSuppliers(suppliersData);
      if (typeof nextNumber === 'string') {
        setReturnNumber(nextNumber);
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

  const handleProductSelect = (product: Product) => {
    setSelectedProduct(product);
    const storeStock = getStoreStock(product.id, selectedStoreId);
    setNewItem({
      itemCode: product.sku,
      itemName: product.name,
      category: product.category || 'Unknown',
      currentStock: storeStock,
      quantity: 0,
      unitPrice: product.cost_price ?? product.unit_price,
      reason: ''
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

    if (!newItem.reason) {
      toast.error('Please select a return reason');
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

  const handleSubmitReturnClick = () => {
    if (returnItems.length === 0) {
      toast.error(ErrorMessages.ITEMS_REQUIRED);
      return;
    }

    if (!selectedSupplier) {
      toast.error(ErrorMessages.SUPPLIER_REQUIRED);
      return;
    }

    if (!selectedStoreId) {
      toast.error(ErrorMessages.STORE_REQUIRED);
      return;
    }

    setConfirmDialogOpen(true);
  };

  const handleSubmitReturn = async () => {
    setProcessing(true);
    try {
      const payload = {
        supplier_id: selectedSupplier,
        store_id: selectedStoreId || undefined,
        notes: notes || undefined,
        items: returnItems.map((item) => ({
          product_id: item.id,
          quantity: item.quantity,
          unit_price: item.unitPrice,
          reason: item.reason || undefined,
          notes: undefined,
        })),
      };

      const response = await apiClient.createSupplierReturn(payload);
      const totalQuantity = returnItems.reduce((sum, item) => sum + item.quantity, 0);
      const totalValue = returnItems.reduce((sum, item) => sum + item.totalValue, 0);

      setSuccessReturnNumber(response.return_number);
      setReturnItems([]);
      setSelectedSupplier('');
      setReferenceNumber('');
      setNotes('');
      const nextNumber = await apiClient.getNextSupplierReturnNumber().catch(() => '');
      setReturnNumber(nextNumber);
      
      setConfirmDialogOpen(false);
      setSuccessDialogOpen(true);
    } catch (error: any) {
      console.error('Error processing return:', error);
      toast.error(formatErrorMessage(error, ErrorMessages.PROCESS_FAILED));
      setProcessing(false);
    }
  };

  const handleSuccessContinue = () => {
    setSuccessDialogOpen(false);
    setProcessing(false);
    setSuccessReturnNumber('');
    navigate('/inventory/stock-out/supplier-return-list');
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

  const totalReturnValue = returnItems.reduce((sum, item) => sum + item.totalValue, 0);

  if (loading) {
    return (
      <div className="space-y-8 p-8">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-full bg-primary/10">
            <RotateCcw className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-bold">Supplier Return</h1>
            <p className="text-muted-foreground">Return stock to suppliers</p>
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
          <RotateCcw className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Supplier Return Management</h1>
          <p className="text-muted-foreground">
            Record items returned to suppliers and update inventory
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
              <Label htmlFor="supplier">Supplier *</Label>
              <Select value={selectedSupplier} onValueChange={setSelectedSupplier}>
                <SelectTrigger id="supplier">
                  <SelectValue placeholder="Select supplier" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((supplier) => (
                    <SelectItem key={supplier.id} value={supplier.id}>
                      {supplier.name} {supplier.phone ? `(${supplier.phone})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="returnNumber">Return Number</Label>
              <Input
                id="returnNumber"
                placeholder={returnNumber || "Generating return number..."}
                value={returnNumber}
                disabled
                className="bg-gray-100"
              />
              <p className="text-xs text-muted-foreground">
                Return number is auto-generated and reserved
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
                <Label>MRP</Label>
                <Input
                  type="number"
                  value={newItem.unitPrice}
                  onChange={(e) => setNewItem({...newItem, unitPrice: Number(e.target.value)})}
                />
              </div>
              <div>
                <Label>Reason</Label>
                <Select value={newItem.reason} onValueChange={(value) => setNewItem({...newItem, reason: value})}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select reason" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="defective">Defective Product</SelectItem>
                    <SelectItem value="excess">Excess Stock</SelectItem>
                    <SelectItem value="wrong_item">Wrong Item Delivered</SelectItem>
                    <SelectItem value="damaged">Damaged in Transit</SelectItem>
                    <SelectItem value="expired">Expired Product</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <Button
            onClick={handleAddItem}
            className="mt-4 bg-green-600 hover:bg-green-700 text-white"
            disabled={!selectedProduct || newItem.quantity <= 0 || !newItem.reason}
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
            Total: ৳{totalReturnValue.toFixed(2)}
          </div>
          <div className="flex gap-3">
            <Button 
              variant="outline" 
              className="bg-gray-600 text-white hover:bg-gray-700"
              onClick={() => {
                setReturnItems([]);
                setSelectedSupplier('');
                setReferenceNumber('');
                setNotes('');
                setSearchValue('');
                setSelectedProduct(null);
              }}
            >
              Cancel
            </Button>
            <Button 
              onClick={handleSubmitReturnClick}
              disabled={processing || returnItems.length === 0 || !selectedSupplier || !selectedStoreId}
              className="bg-green-600 hover:bg-green-700 text-white"
            >
              {processing ? 'Processing...' : 'Save Supplier Return'}
            </Button>
          </div>
        </div>
      </div>

      {/* Confirmation Dialog */}
    <ConfirmationDialog
      open={confirmDialogOpen}
      onOpenChange={setConfirmDialogOpen}
      onConfirm={handleSubmitReturn}
      title="Confirm Supplier Return"
      description={`You are about to create a supplier return with ${returnItems.length} item(s) totaling ${returnItems.reduce((sum, item) => sum + item.quantity, 0)} unit(s) worth ৳${returnItems.reduce((sum, item) => sum + item.totalValue, 0).toFixed(2)}. This action will update the inventory stock. Please confirm to proceed.`}
      confirmText="Create Return"
      cancelText="Cancel"
      loading={processing}
    />

    {/* Success Dialog */}
    {successReturnNumber && (
      <SuccessDialog
        open={successDialogOpen}
        onOpenChange={setSuccessDialogOpen}
        title="Supplier Return Created Successfully"
        message={`Supplier Return ${successReturnNumber} has been created successfully.`}
        details={[
          `Return Number: ${successReturnNumber}`,
          `Total items: ${returnItems.length}`,
          `Total quantity: ${returnItems.reduce((sum, item) => sum + item.quantity, 0)} units`,
          `Total value: ৳${returnItems.reduce((sum, item) => sum + item.totalValue, 0).toFixed(2)}`,
          'Inventory stock has been updated accordingly'
        ]}
        buttonText="View Returns List"
        onButtonClick={handleSuccessContinue}
      />
    )}
    </div>
  );
};

export default SupplierReturnPage;
