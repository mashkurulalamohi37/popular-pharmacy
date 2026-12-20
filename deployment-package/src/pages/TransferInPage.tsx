import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { Plus, Trash2, ArrowRight, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { apiClient } from '@/lib/api-client';
import { useNavigate } from 'react-router-dom';

interface Location {
  id: string;
  name: string;
}

interface Medicine {
  id: string;
  name: string;
  barcode?: string;
  category?: string;
  trade_price?: number;
  stock_quantity?: number;
}

interface TransferInItem {
  id: string;
  medicineId: string;
  medicineName: string;
  category: string;
  currentStock: number;
  quantity: number;
  unitPrice: number;
  fromLocation: string;
}

const TransferInPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(true);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [transferInItems, setTransferInItems] = useState<TransferInItem[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [fromLocation, setFromLocation] = useState<string>('');
  const [notes, setNotes] = useState('');

  const [newItem, setNewItem] = useState({
    medicineId: '',
    medicineName: '',
    category: '',
    currentStock: 0,
    quantity: 0,
    unitPrice: 0,
    fromLocation: ''
  });

  const [selectedMedicine, setSelectedMedicine] = useState<Medicine | null>(null);
  const [searchValue, setSearchValue] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ['locations'],
    queryFn: () => apiClient.getLocations(true),
  });

  useEffect(() => {
    fetchMedicines();
    if (locations.length > 0 && !selectedStoreId) {
      setSelectedStoreId(locations[0].id);
    }
  }, [locations]);

  const fetchMedicines = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getProducts();
      setMedicines(data || []);
    } catch (error) {
      console.error('Error fetching medicines:', error);
      toast.error('Failed to fetch medicines');
    } finally {
      setLoading(false);
    }
  };

  const filteredMedicines = medicines.filter(m =>
    m.name.toLowerCase().includes(searchValue.toLowerCase()) ||
    m.barcode?.toLowerCase().includes(searchValue.toLowerCase())
  );

  const handleProductSelect = (medicine: Medicine) => {
    setSelectedMedicine(medicine);
    setNewItem({
      medicineId: medicine.id,
      medicineName: medicine.name,
      category: medicine.category || '',
      currentStock: medicine.stock_quantity || 0,
      quantity: 0,
      unitPrice: medicine.trade_price || 0,
      fromLocation: fromLocation
    });
    setSearchValue(medicine.barcode || medicine.name);
    setShowDropdown(false);
  };

  const handleAddItem = () => {
    if (!selectedMedicine || newItem.quantity <= 0 || !fromLocation) {
      toast.error('Please select a medicine, enter quantity, and specify source location');
      return;
    }

    const item: TransferInItem = {
      id: selectedMedicine.id,
      medicineId: selectedMedicine.id,
      medicineName: newItem.medicineName,
      category: newItem.category,
      currentStock: newItem.currentStock,
      quantity: newItem.quantity,
      unitPrice: newItem.unitPrice,
      fromLocation: fromLocation
    };

    setTransferInItems((prevItems) => [...prevItems, item]);
    
    setSelectedMedicine(null);
    setSearchValue('');
    setShowDropdown(false);
    setNewItem({
      medicineId: '',
      medicineName: '',
      category: '',
      currentStock: 0,
      quantity: 0,
      unitPrice: 0,
      fromLocation: ''
    });
  };

  const removeItem = (id: string) => {
    setTransferInItems((prevItems) => prevItems.filter((item) => item.id !== id));
  };

  const createMutation = useMutation({
    mutationFn: (data: any) => apiClient.createTransferIn(data),
    onSuccess: () => {
      toast.success('Transfer In created successfully!');
      queryClient.invalidateQueries({ queryKey: ['transferIns'] });
      setTransferInItems([]);
      setFromLocation('');
      setNotes('');
      navigate('/stock/transfer-ins/list');
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Failed to create transfer in');
    },
  });

  const processTransferIn = () => {
    if (transferInItems.length === 0) {
      toast.error('Please add items to process transfer in');
      return;
    }

    if (!selectedStoreId) {
      toast.error('Please select a store');
      return;
    }

    if (!fromLocation) {
      toast.error('Please select source location');
      return;
    }

    const items = transferInItems.map(item => ({
      medicine_id: item.medicineId,
      quantity: item.quantity,
      unit_price: item.unitPrice
    }));

    createMutation.mutate({
      from_store: fromLocation,
      store_id: selectedStoreId,
      notes: notes,
      items: items
    });
  };

  return (
    <MainLayout title="Transfer In" subtitle="Record stock transfers from other locations">
      <div className="space-y-6">
        {/* Store Selection */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label>To Store *</Label>
            <Select value={selectedStoreId} onValueChange={setSelectedStoreId}>
              <SelectTrigger>
                <SelectValue placeholder="Select store" />
              </SelectTrigger>
              <SelectContent>
                {locations.map((loc) => (
                  <SelectItem key={loc.id} value={loc.id}>
                    {loc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>From Location *</Label>
            <Select value={fromLocation} onValueChange={setFromLocation}>
              <SelectTrigger>
                <SelectValue placeholder="Select source location" />
              </SelectTrigger>
              <SelectContent>
                {locations.map((loc) => (
                  <SelectItem key={loc.id} value={loc.name}>
                    {loc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Notes */}
        <div className="space-y-2">
          <Label>Notes</Label>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes..."
            rows={2}
          />
        </div>

        {/* Add Item Form */}
        <div className="border rounded-lg p-4 space-y-4">
          <h3 className="font-semibold">Add Item</h3>
          <div className="grid gap-4 md:grid-cols-6">
            <div className="space-y-2 relative">
              <Label>Search Medicine</Label>
              <Input
                placeholder="Barcode or name"
                value={searchValue}
                onChange={(e) => {
                  setSearchValue(e.target.value);
                  setShowDropdown(e.target.value.length > 0);
                }}
              />
              {showDropdown && filteredMedicines.length > 0 && (
                <div className="absolute z-50 mt-1 w-full max-h-64 overflow-auto border rounded-md bg-white shadow-lg">
                  {filteredMedicines.slice(0, 10).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="w-full text-left px-3 py-2 hover:bg-gray-100 text-sm"
                      onClick={() => handleProductSelect(m)}
                    >
                      <div className="font-medium">{m.name}</div>
                      <div className="text-xs text-gray-500">
                        {m.barcode || '—'} • {m.category || 'MEDICINE'}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label>Medicine</Label>
              <Input value={newItem.medicineName} readOnly />
            </div>
            <div className="space-y-2">
              <Label>Category</Label>
              <Input value={newItem.category} readOnly />
            </div>
            <div className="space-y-2">
              <Label>Current Stock</Label>
              <Input type="number" value={newItem.currentStock} readOnly />
            </div>
            <div className="space-y-2">
              <Label>Quantity *</Label>
              <Input
                type="number"
                min="0"
                value={newItem.quantity || ''}
                onChange={(e) => setNewItem({...newItem, quantity: parseInt(e.target.value) || 0})}
              />
            </div>
            <div className="space-y-2">
              <Label>Unit Price</Label>
              <Input
                type="number"
                step="0.01"
                value={newItem.unitPrice || ''}
                onChange={(e) => setNewItem({...newItem, unitPrice: parseFloat(e.target.value) || 0})}
              />
            </div>
          </div>
          <Button onClick={handleAddItem} disabled={!selectedMedicine || newItem.quantity <= 0}>
            <Plus className="h-4 w-4 mr-2" />
            Add Item
          </Button>
        </div>

        {/* Items List */}
        {transferInItems.length > 0 && (
          <div className="border rounded-lg">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SL</TableHead>
                  <TableHead>Medicine</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Current Stock</TableHead>
                  <TableHead>Quantity</TableHead>
                  <TableHead>Unit Price</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead>From Location</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transferInItems.map((item, index) => (
                  <TableRow key={item.id}>
                    <TableCell>{index + 1}</TableCell>
                    <TableCell className="font-medium">{item.medicineName}</TableCell>
                    <TableCell>{item.category}</TableCell>
                    <TableCell>{item.currentStock}</TableCell>
                    <TableCell>{item.quantity}</TableCell>
                    <TableCell>৳{Number(item.unitPrice || 0).toFixed(2)}</TableCell>
                    <TableCell>৳{Number(Number(item.quantity || 0) * Number(item.unitPrice || 0) || 0).toFixed(2)}</TableCell>
                    <TableCell>{item.fromLocation}</TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeItem(item.id)}
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="p-4 border-t flex justify-between items-center">
              <div className="font-semibold">
                Total: ৳{Number(transferInItems.reduce((sum, item) => sum + (Number(item.quantity || 0) * Number(item.unitPrice || 0)), 0) || 0).toFixed(2)}
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => navigate('/stock/transfer-ins')}>
                  Cancel
                </Button>
                <Button onClick={processTransferIn} disabled={createMutation.isPending}>
                  {createMutation.isPending ? 'Processing...' : 'Process Transfer In'}
                </Button>
              </div>
            </div>
          </div>
        )}

        {transferInItems.length === 0 && (
          <div className="text-center py-12 text-muted-foreground border rounded-lg">
            <ArrowRight className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No items added yet</p>
            <p className="text-sm">Add items using the form above</p>
          </div>
        )}
      </div>
    </MainLayout>
  );
};

export default TransferInPage;
