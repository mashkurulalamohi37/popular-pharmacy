import { useState, useEffect } from 'react';
import { useLocation, useSearchParams, useNavigate } from 'react-router-dom';
import { apiClient, type TransferIn, type Company } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Plus, Trash2, ArrowRightLeft, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

interface Product {
  id: string;
  name: string;
  sku: string;
  unit_price: number;
  cost_price: number;
  stock_quantity: number;
  category_id?: string;
  category?: string;
}

interface TransferItem {
  id: string;
  itemCode: string;
  itemName: string;
  category: string;
  currentStock: number;
  quantity: number;
  unitPrice: number;
  totalValue: number;
}

const TransferInPageNew = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editOrderId = searchParams.get('edit');
  const [isEditMode, setIsEditMode] = useState(false);
  const [editingOrder, setEditingOrder] = useState<TransferIn | null>(null);
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [transferItems, setTransferItems] = useState<TransferItem[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);

  const [fromStore, setFromStore] = useState<string>('');
  const [tiNumber, setTiNumber] = useState<string>('');
  const [notes, setNotes] = useState('');

  const [newItem, setNewItem] = useState({
    itemCode: '',
    itemName: '',
    category: '',
    currentStock: 0,
    quantity: 0,
    unitPrice: 0
  });

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [searchValue, setSearchValue] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);

  const fetchNextTINumber = async () => {
    try {
      const nextTI = await apiClient.getNextTINumber();
      setTiNumber(nextTI);
    } catch (error) {
      console.error('Error fetching next TI number:', error);
      const now = new Date();
      const dateStr = now.toISOString().split('T')[0].replace(/-/g, '');
      setTiNumber(`TI-${dateStr}-0001`);
    }
  };

  const loadTransferInForEdit = async (orderId: string) => {
    try {
      setLoading(true);
      const order = await apiClient.getTransferIn(orderId);
      
      if (order.status === 'approved') {
        toast.error('Cannot edit approved transfer in');
        window.history.replaceState({}, '', '/inventory/stock-in/transfer-in');
        return;
      }
      
      setEditingOrder(order);
      setIsEditMode(true);
      setTiNumber(order.ti_number);
      setFromStore(order.from_store);
      setNotes(order.notes || '');
      
      let productsList = products;
      if (productsList.length === 0) {
        productsList = await apiClient.getProducts();
      }
      
      const items: TransferItem[] = await Promise.all(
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
            currentStock: product?.stock_quantity || 0,
            quantity: item.quantity,
            unitPrice: item.unit_price,
            totalValue: item.total_price
          };
        })
      );
      
      setTransferItems(items);
    } catch (error) {
      console.error('Error loading transfer in:', error);
      toast.error('Failed to load transfer in for editing');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
    fetchCompanies();
    
    if (!editOrderId) {
      fetchNextTINumber();
    }
  }, [location.pathname]);

  useEffect(() => {
    if (editOrderId && products.length > 0) {
      loadTransferInForEdit(editOrderId);
    } else if (editOrderId) {
      const timer = setTimeout(() => {
        if (editOrderId) {
          loadTransferInForEdit(editOrderId);
        }
      }, 500);
      return () => clearTimeout(timer);
    } else {
      setIsEditMode(false);
      setEditingOrder(null);
      setTransferItems([]);
      setFromStore('');
      setNotes('');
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
    setNewItem({
      itemCode: product.sku,
      itemName: product.name,
      category: product.category || 'Unknown',
      currentStock: product.stock_quantity,
      quantity: 0,
      unitPrice: product.cost_price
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

    const item: TransferItem = {
      id: selectedProduct.id,
      itemCode: newItem.itemCode,
      itemName: newItem.itemName,
      category: newItem.category,
      currentStock: newItem.currentStock,
      quantity: newItem.quantity,
      unitPrice: newItem.unitPrice,
      totalValue: newItem.quantity * newItem.unitPrice
    };

    setTransferItems((prevItems) => [...prevItems, item]);
    setSelectedProduct(null);
    setNewItem({
      itemCode: '',
      itemName: '',
      category: '',
      currentStock: 0,
      quantity: 0,
      unitPrice: 0
    });
    setSearchValue('');
  };

  const removeItem = (id: string) => {
    setTransferItems((prevItems) => prevItems.filter((item) => item.id !== id));
  };

  const processTransferIn = async () => {
    if (transferItems.length === 0) {
      toast.error('Please add items to process transfer in');
      return;
    }

    if (!fromStore.trim()) {
      toast.error('Please enter source store');
      return;
    }

    try {
      const items = transferItems.map(item => ({
        product_id: item.id,
        quantity: item.quantity,
        unit_price: item.unitPrice,
        total_price: item.quantity * item.unitPrice
      }));

      if (isEditMode && editingOrder) {
        await apiClient.updateTransferIn(editingOrder.id, {
          from_store: fromStore,
          notes: notes || undefined,
          items: items
        });
        
        toast.success(`Transfer in ${editingOrder.ti_number} updated successfully!`);
        navigate('/inventory/stock-in/transfer-in-list');
      } else {
        const transferIn = await apiClient.createTransferIn({
          from_store: fromStore,
          notes: notes || undefined,
          items: items
        });

        toast.success(`Transfer in ${transferIn.ti_number} created successfully!`);
        navigate('/inventory/stock-in/transfer-in-list');
      }
      
    } catch (error: any) {
      console.error('Error processing transfer in:', error);
      
      if (error.message && error.message.includes('session has expired')) {
        toast.error('Your session has expired. Please log in again.');
      } else {
        toast.error(error.message || 'Failed to save transfer in');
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
          <ArrowRightLeft className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">
            {isEditMode ? 'Edit Transfer In' : 'Transfer In Management'}
          </h1>
          <p className="text-muted-foreground">
            {isEditMode 
              ? `Editing transfer in ${tiNumber}`
              : 'Record stock transfers from other locations'}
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

      <div className="bg-white border rounded-lg overflow-hidden">
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="fromStore">From Store *</Label>
              {companies.length > 0 ? (
                <Select
                  value={fromStore}
                  onValueChange={setFromStore}
                >
                  <SelectTrigger id="fromStore">
                    <SelectValue placeholder="Select source store" />
                  </SelectTrigger>
                  <SelectContent>
                    {companies.map((company) => (
                      <SelectItem key={company.id} value={company.name}>
                        {company.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id="fromStore"
                  placeholder="Enter source store name"
                  value={fromStore}
                  onChange={(e) => setFromStore(e.target.value)}
                />
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="tiNumber">TI Number</Label>
              <Input
                id="tiNumber"
                placeholder={isEditMode ? tiNumber : (tiNumber || "Generating TI number...")}
                value={tiNumber}
                disabled
                className="bg-gray-100"
              />
              <p className="text-xs text-muted-foreground">
                {isEditMode ? 'Editing existing transfer in' : 'TI number is auto-generated and reserved'}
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
                    <div className="text-sm text-gray-500">SKU: {product.sku} | Stock: {product.stock_quantity}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {selectedProduct && (
            <div className="mt-4 grid grid-cols-4 gap-4">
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
                  <TableHead>MRP</TableHead>
                  <TableHead>Total</TableHead>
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
                    <TableCell>৳{item.unitPrice.toFixed(2)}</TableCell>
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

        <div className="bg-gray-50 p-4 flex justify-between items-center">
          <div className="text-lg font-semibold">
            Total: ৳{transferItems.reduce((sum, item) => sum + item.totalValue, 0).toFixed(2)}
          </div>
          <div className="flex gap-3">
            <Button 
              variant="outline" 
              className="bg-gray-600 text-white hover:bg-gray-700"
              onClick={() => {
                if (isEditMode) {
                  window.history.replaceState({}, '', '/inventory/stock-in/transfer-in');
                  setIsEditMode(false);
                  setEditingOrder(null);
                  setTransferItems([]);
                  setFromStore('');
                  setTiNumber('');
                  setNotes('');
                }
              }}
            >
              {isEditMode ? 'Cancel Edit' : 'Cancel'}
            </Button>
            <Button onClick={processTransferIn} className="bg-green-600 hover:bg-green-700 text-white">
              {isEditMode ? 'Update Transfer In' : 'Save Transfer In'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TransferInPageNew;

