import { useState, useEffect, useMemo } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Package, Plus, Trash2, Check, ChevronsUpDown } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';

interface ReceiveItem {
  id?: string;
  item_code: string;
  item_name: string;
  generic: string;
  uom: string;
  batch_no: string;
  batch_id?: string;
  receive_qty: string;
  rate: string;
  expiry_date: string;
  total_amount: number;
  medicine_id: string;
}

interface GrnListRow {
  id: string;
  grn_number: string;
  location_id?: string;
  location_name?: string;
  supplier_id: string;
  invoice_number?: string;
  invoice_date?: string;
}

interface MedicineRow {
  id: string;
  name: string;
  barcode?: string;
  item_code?: string;
  generic_name?: string;
  unit?: string;
}

interface SupplierReturnLine {
  medicine_id: string;
  medicine_name?: string;
  item_code?: string;
  generic_name?: string;
  uom?: string;
  quantity?: number;
  unit_price?: number;
  trade_price?: number;
  batch_id?: string;
  batch_number?: string;
  payable_amount?: number;
}

/** Approved supplier return used as the reference for this receive document. */
interface ApprovedSupplierReturn {
  id: string;
  return_number: string;
  supplier_id?: string;
  store_id?: string;
  grn_reference?: string;
  supplier_invoice_no?: string;
  supplier_invoice_date?: string;
  supplier_name?: string;
  location_name?: string;
  notes?: string;
  items?: SupplierReturnLine[];
}

export default function StockReturnReceiveEntry() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [returnNo, setReturnNo] = useState('');
  const [returnNoOpen, setReturnNoOpen] = useState(false);
  const [returnNoSearch, setReturnNoSearch] = useState('');

  const [grnNo, setGrnNo] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [storeId, setStoreId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [supplierInvoiceDate, setSupplierInvoiceDate] = useState('');
  const [notes, setNotes] = useState('');

  const [selectedMedicine, setSelectedMedicine] = useState<MedicineRow | null>(null);
  const [itemOpen, setItemOpen] = useState(false);
  const [itemSearch, setItemSearch] = useState('');

  const [batchNo, setBatchNo] = useState('');
  const [receiveQty, setReceiveQty] = useState('');
  const [rate, setRate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');

  const [items, setItems] = useState<ReceiveItem[]>([]);

  const { data: approvedSupplierReturns = [] } = useQuery({
    queryKey: ['stock-return-receive-approved-supplier-returns'],
    queryFn: async () => {
      const result = await apiClient.getSupplierReturns({ status: 'approved' });
      return (result || []) as ApprovedSupplierReturn[];
    },
  });

  /** Supplier return numbers already used on a stock return receive. */
  const { data: linkedReceiveNumbers = [] } = useQuery({
    queryKey: ['stock-return-receive-linked-numbers'],
    queryFn: async () => {
      const result = await apiClient.getStockReturnReceives();
      return (result || [])
        .map((r: { receive_number?: string }) => r.receive_number?.trim())
        .filter((n): n is string => !!n);
    },
  });

  const { data: grns = [] } = useQuery({
    queryKey: ['stock-return-receive-grns-approved'],
    queryFn: async () => {
      const result = await apiClient.get<GrnListRow[]>('/stock/grn?status=approved');
      return result || [];
    },
  });

  const { data: locations = [] } = useQuery({
    queryKey: ['locations'],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ['suppliers'],
    queryFn: async () => {
      const result = await apiClient.get('/purchasing/suppliers?is_active=true');
      return result;
    },
  });

  const { data: medicines = [] } = useQuery({
    queryKey: ['medicines'],
    queryFn: async () => {
      const result = await apiClient.get('/inventory/medicines?active_only=true&approved_only=true');
      return result as MedicineRow[];
    },
  });

  const matchedGrn = useMemo(() => {
    const t = grnNo.trim().toLowerCase();
    if (!t) return null;
    return grns.find((g) => String(g.grn_number).toLowerCase() === t) ?? null;
  }, [grnNo, grns]);

  const { data: grnBatches = [] } = useQuery({
    queryKey: ['stock-return-receive-grn-batches', matchedGrn?.id],
    queryFn: async () => {
      if (!matchedGrn?.id) return [];
      const result = await apiClient.get(`/stock/grn/${matchedGrn.id}`);
      return result.batches || [];
    },
    enabled: !!matchedGrn?.id,
  });

  const selectedMedicineId = selectedMedicine?.id;

  const { data: invBatches = [] } = useQuery({
    queryKey: ['stock-return-receive-inv-batches', selectedMedicineId, storeId],
    queryFn: async () => {
      if (!selectedMedicineId || !storeId) return [];
      const data = await apiClient.get(
        `/inventory/batches?medicine_id=${selectedMedicineId}&location_id=${storeId}&quantity_gt=0&order=expiry_date&orderDir=asc`
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: !matchedGrn?.id && !!selectedMedicineId && !!storeId,
  });

  const hasResolvedGrn = !!matchedGrn?.id;

  const availableBatches = useMemo(() => {
    if (hasResolvedGrn) {
      const mid = selectedMedicineId;
      return grnBatches.filter((b: { medicine_id?: string }) => !mid || b.medicine_id === mid);
    }
    return invBatches;
  }, [hasResolvedGrn, grnBatches, invBatches, selectedMedicineId]);

  const medicineById = useMemo(() => {
    const map = new Map<string, MedicineRow>();
    for (const m of medicines) {
      if (m.id) map.set(m.id, m);
    }
    return map;
  }, [medicines]);

  const resolveLineCatalogFields = (medicineId: string, line?: SupplierReturnLine) => {
    const m = medicineById.get(medicineId);
    return {
      item_code: line?.item_code || m?.item_code || m?.barcode || '',
      generic: line?.generic_name || m?.generic_name || '',
      uom: line?.uom || m?.unit || 'Piece',
    };
  };

  const returnNoOptions = useMemo(() => {
    const linked = new Set(linkedReceiveNumbers.map((n) => n.toLowerCase()));
    const byNumber = new Map<string, ApprovedSupplierReturn>();
    for (const sr of approvedSupplierReturns) {
      const num = sr.return_number?.trim();
      if (!num || linked.has(num.toLowerCase())) continue;
      if (!byNumber.has(num)) byNumber.set(num, sr);
    }
    return Array.from(byNumber.values()).slice(0, 80);
  }, [approvedSupplierReturns, linkedReceiveNumbers]);

  const applySupplierReturn = (sr: ApprovedSupplierReturn) => {
    setReturnNo(sr.return_number);
    if (sr.supplier_id) setSupplierId(sr.supplier_id);
    if (sr.store_id) setStoreId(sr.store_id);
    if (sr.grn_reference) setGrnNo(String(sr.grn_reference));
    if (sr.supplier_invoice_no) setSupplierInvoiceNo(sr.supplier_invoice_no);
    if (sr.supplier_invoice_date) {
      const d = String(sr.supplier_invoice_date);
      setSupplierInvoiceDate(d.includes('T') ? d.slice(0, 10) : d);
    }
    if (sr.notes) setNotes(sr.notes);

    const lineItems = Array.isArray(sr.items) ? sr.items : [];
    if (lineItems.length > 0) {
      setItems(
        lineItems.map((it) => {
          const qty = Number(it.quantity) || 0;
          const rateNum = Number(it.trade_price ?? it.unit_price) || 0;
          const total = Number(it.payable_amount) || qty * rateNum;
          const catalog = resolveLineCatalogFields(it.medicine_id, it);
          return {
            item_code: catalog.item_code,
            item_name: it.medicine_name || '',
            generic: catalog.generic,
            uom: catalog.uom,
            batch_no: it.batch_number || '',
            batch_id: it.batch_id,
            receive_qty: String(qty),
            rate: String(rateNum),
            expiry_date: '',
            total_amount: total,
            medicine_id: it.medicine_id,
          };
        })
      );
    }
    setReturnNoOpen(false);
    setReturnNoSearch('');
  };

  useEffect(() => {
    if (locations.length > 0 && !storeId) {
      setStoreId(locations[0].id);
    }
  }, [locations, storeId]);

  /** Backfill code/generic when medicine catalog finishes loading after SR selection. */
  useEffect(() => {
    if (medicineById.size === 0) return;
    setItems((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map((row) => {
        if (row.item_code && row.generic) return row;
        const catalog = resolveLineCatalogFields(row.medicine_id);
        if (!catalog.item_code && !catalog.generic) return row;
        changed = true;
        return {
          ...row,
          item_code: row.item_code || catalog.item_code,
          generic: row.generic || catalog.generic,
          uom: row.uom || catalog.uom,
        };
      });
      return changed ? next : prev;
    });
  }, [medicineById]);

  useEffect(() => {
    if (matchedGrn) {
      setSupplierId(matchedGrn.supplier_id);
      if (matchedGrn.location_id) {
        setStoreId(String(matchedGrn.location_id));
      } else if (matchedGrn.location_name) {
        const loc = locations.find((l: { name: string }) => l.name === matchedGrn.location_name);
        if (loc) setStoreId(loc.id);
      }
      if (matchedGrn.invoice_number) setSupplierInvoiceNo(matchedGrn.invoice_number);
      if (matchedGrn.invoice_date) {
        const d = String(matchedGrn.invoice_date).includes('T')
          ? String(matchedGrn.invoice_date).slice(0, 10)
          : String(matchedGrn.invoice_date);
        setSupplierInvoiceDate(d);
      }
    }
  }, [matchedGrn, locations]);

  const filteredMedicines = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return medicines.slice(0, 80);
    return medicines
      .filter(
        (m) =>
          m.name?.toLowerCase().includes(q) ||
          (m.barcode && m.barcode.toLowerCase().includes(q)) ||
          (m.item_code && m.item_code.toLowerCase().includes(q))
      )
      .slice(0, 100);
  }, [medicines, itemSearch]);

  const pickMedicine = (m: MedicineRow) => {
    setSelectedMedicine(m);
    setBatchNo('');
    setReceiveQty('');
    setRate('');
    setExpiryDate('');
    setItemOpen(false);
    setItemSearch('');
  };

  const handleBatchSelect = (batchNumber: string) => {
    const batch = availableBatches.find((b: { batch_number: string }) => b.batch_number === batchNumber);
    if (batch) {
      setBatchNo(batchNumber);
      setReceiveQty(String(batch.quantity ?? '0'));
      setRate(String(batch.trade_price ?? '0'));
      if (batch.expiry_date) {
        setExpiryDate(String(batch.expiry_date).split('T')[0]);
      }
    }
  };

  const resetItemFields = () => {
    setSelectedMedicine(null);
    setBatchNo('');
    setReceiveQty('');
    setRate('');
    setExpiryDate('');
    setItemSearch('');
  };

  const addItem = () => {
    if (!hasResolvedGrn && !storeId) {
      toast.error('Select a store before choosing batches (or enter a GRN that exists in the system).');
      return;
    }
    if (!selectedMedicine || !batchNo || !receiveQty || !rate || !expiryDate) {
      toast.error('Fill item, batch, receive qty, rate, and expiry date.');
      return;
    }

    const batch = availableBatches.find((b: { batch_number: string }) => b.batch_number === batchNo);
    const receiveQtyNum = parseFloat(receiveQty) || 0;
    const rateNum = parseFloat(rate) || 0;
    const totalAmount = receiveQtyNum * rateNum;

    const newItem: ReceiveItem = {
      item_code: selectedMedicine.item_code || selectedMedicine.barcode || '',
      item_name: selectedMedicine.name,
      generic: selectedMedicine.generic_name || '',
      uom: selectedMedicine.unit || 'Piece',
      batch_no: batchNo,
      batch_id: batch?.id,
      receive_qty: receiveQty,
      rate,
      expiry_date: expiryDate,
      total_amount: totalAmount,
      medicine_id: selectedMedicine.id,
    };

    setItems((prev) => [...prev, newItem]);
    resetItemFields();
  };

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const totalAmount = items.reduce((sum, item) => sum + Number(item.total_amount || 0), 0);

  const createReceiveMutation = useMutation({
    mutationFn: async () => {
      if (!returnNo?.trim()) {
        throw new Error('Select an approved supplier return number');
      }
      if (!storeId) {
        throw new Error('Store is required');
      }
      if (items.length === 0) {
        throw new Error('Add at least one line item');
      }

      const payload = {
        return_number: returnNo.trim(),
        grn_number: grnNo.trim() || undefined,
        supplier_id: supplierId || undefined,
        store_id: storeId,
        supplier_invoice_no: supplierInvoiceNo || undefined,
        supplier_invoice_date: supplierInvoiceDate || undefined,
        notes: notes.trim() || undefined,
        items: items.map((item) => ({
          medicine_id: item.medicine_id,
          batch_id: item.batch_id || undefined,
          batch_number: item.batch_no,
          item_code: item.item_code,
          item_name: item.item_name,
          generic: item.generic,
          uom: item.uom,
          receive_qty: parseInt(item.receive_qty, 10) || 0,
          rate: parseFloat(item.rate) || 0,
          expiry_date: item.expiry_date?.trim() ? item.expiry_date : undefined,
          total_amount: item.total_amount,
        })),
      };

      return apiClient.createStockReturnReceive(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock-return-receives'] });
      queryClient.invalidateQueries({ queryKey: ['stock-return-receive-approved-supplier-returns'] });
      queryClient.invalidateQueries({ queryKey: ['stock-return-receive-linked-numbers'] });
      queryClient.invalidateQueries({ queryKey: ['inventory-batches'] });
      toast.success('Stock return receive saved successfully');
      resetForm();
      navigate('/stock/stock-return-receives/list');
    },
    onError: (error: { message?: string }) => {
      toast.error(error?.message || 'Failed to save stock return receive');
    },
  });

  const resetForm = () => {
    setReturnNo('');
    setReturnNoSearch('');
    setGrnNo('');
    setSupplierInvoiceNo('');
    setSupplierId('');
    setSupplierInvoiceDate('');
    setNotes('');
    setItems([]);
    resetItemFields();
    setStoreId(locations[0]?.id || '');
  };

  const grnHint = grnNo.trim() && !matchedGrn;

  return (
    <MainLayout
      title="Stock Return Receive Entry"
      subtitle="Receive stock against an approved supplier return (select SR number, then confirm lines)"
    >
      <div className="space-y-6">
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[9.5rem_minmax(0,1fr)_minmax(0,1fr)_8.75rem_minmax(0,1fr)_minmax(0,1fr)] xl:items-end">
          <div className="space-y-2 min-w-0">
            <Label className="text-xs sm:text-sm whitespace-nowrap">Supplier Return No *</Label>
            <Popover open={returnNoOpen} onOpenChange={setReturnNoOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  role="combobox"
                  aria-expanded={returnNoOpen}
                  className="w-full justify-between font-normal h-10 px-2 text-sm"
                >
                  <span className={cn('truncate', !returnNo && 'text-muted-foreground')}>
                    {returnNo || 'Select SR…'}
                  </span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[min(100vw-2rem,420px)] p-0" align="start">
                <Command shouldFilter={false}>
                  <CommandInput
                    placeholder="Search by SR number, supplier, or store…"
                    value={returnNoSearch}
                    onValueChange={setReturnNoSearch}
                  />
                  <CommandList className="max-h-[280px]">
                    <CommandEmpty>No approved supplier returns available (or already received).</CommandEmpty>
                    <CommandGroup heading="Approved supplier returns">
                      {returnNoOptions
                        .filter((sr) => {
                          const q = returnNoSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            sr.return_number.toLowerCase().includes(q) ||
                            (sr.supplier_name && sr.supplier_name.toLowerCase().includes(q)) ||
                            (sr.location_name && sr.location_name.toLowerCase().includes(q))
                          );
                        })
                        .map((sr) => (
                          <CommandItem
                            key={sr.id}
                            value={`${sr.return_number} ${sr.supplier_name || ''} ${sr.location_name || ''}`}
                            onSelect={() => applySupplierReturn(sr)}
                          >
                            <Check
                              className={cn(
                                'mr-2 h-4 w-4 shrink-0',
                                returnNo === sr.return_number ? 'opacity-100' : 'opacity-0'
                              )}
                            />
                            <div className="flex flex-col min-w-0">
                              <span className="font-medium truncate">{sr.return_number}</span>
                              <span className="text-xs text-muted-foreground truncate">
                                {[sr.supplier_name, sr.location_name].filter(Boolean).join(' · ') || '—'}
                              </span>
                            </div>
                          </CommandItem>
                        ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>

          <div className="space-y-2 min-w-0">
            <Label className="text-xs sm:text-sm">GRN No</Label>
            <Input
              placeholder="Reference"
              value={grnNo}
              onChange={(e) => setGrnNo(e.target.value)}
              className="h-10"
            />
          </div>

          <div className="space-y-2 min-w-0">
            <Label className="text-xs sm:text-sm">Supplier invoice no</Label>
            <Input
              placeholder="Invoice number"
              value={supplierInvoiceNo}
              onChange={(e) => setSupplierInvoiceNo(e.target.value)}
              className="h-10"
            />
          </div>

          <div className="space-y-2 min-w-0">
            <Label className="text-xs sm:text-sm">Invoice date</Label>
            <Input
              type="date"
              value={supplierInvoiceDate}
              onChange={(e) => setSupplierInvoiceDate(e.target.value)}
              className="h-10"
            />
          </div>

          <div className="space-y-2 min-w-0">
            <Label className="text-xs sm:text-sm">Store *</Label>
            <Select value={storeId || undefined} onValueChange={setStoreId}>
              <SelectTrigger className="h-10">
                <SelectValue placeholder="Select store" />
              </SelectTrigger>
              <SelectContent className="z-[100]">
                {locations.map((loc: { id: string; name: string }) => (
                  <SelectItem key={loc.id} value={loc.id}>
                    {loc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2 min-w-0">
            <Label className="text-xs sm:text-sm">Supplier</Label>
            <Select value={supplierId || undefined} onValueChange={setSupplierId}>
              <SelectTrigger className="h-10 w-full">
                <SelectValue placeholder="Select supplier" />
              </SelectTrigger>
              <SelectContent className="z-[100]">
                {suppliers.map((supplier: { id: string; company_name: string }) => (
                  <SelectItem key={supplier.id} value={supplier.id}>
                    {supplier.company_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {grnHint && (
          <p className="text-xs text-muted-foreground -mt-2">
            No matching approved GRN — saved as reference only; batches use store stock.
          </p>
        )}

        <div className="space-y-2">
          <Label>Notes</Label>
          <Textarea
            placeholder="Optional notes for this receive…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            className="resize-y min-h-[72px]"
          />
        </div>

        <div className="border rounded-xl bg-card shadow-sm overflow-hidden">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-4 py-3 border-b bg-muted/40">
            <div>
              <h3 className="font-semibold text-base">Add line items</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Search an item, pick a batch (from the GRN if it matches an approved receipt, otherwise from store stock),
                then set receive quantity and rate.
              </p>
            </div>
          </div>

          <div className="p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-12 xl:items-end">
            <div className="space-y-2 xl:col-span-3">
              <Label>Item *</Label>
              <Popover open={itemOpen} onOpenChange={setItemOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    className="w-full justify-between font-normal h-10"
                  >
                    <span className={cn('truncate', !selectedMedicine && 'text-muted-foreground')}>
                      {selectedMedicine ? selectedMedicine.name : 'Search item…'}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[min(100vw-2rem,400px)] p-0" align="start">
                  <Command shouldFilter={false}>
                    <CommandInput placeholder="Name or barcode…" value={itemSearch} onValueChange={setItemSearch} />
                    <CommandList className="max-h-[260px]">
                      <CommandEmpty>No medicine found.</CommandEmpty>
                      <CommandGroup>
                        {filteredMedicines.map((m) => (
                          <CommandItem
                            key={m.id}
                            value={`${m.name} ${m.barcode || ''}`}
                            onSelect={() => pickMedicine(m)}
                          >
                            <Check
                              className={cn(
                                'mr-2 h-4 w-4',
                                selectedMedicine?.id === m.id ? 'opacity-100' : 'opacity-0'
                              )}
                            />
                            <div className="flex flex-col min-w-0">
                              <span className="truncate">{m.name}</span>
                              {m.barcode && (
                                <span className="text-xs text-muted-foreground truncate">{m.barcode}</span>
                              )}
                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            <div className="space-y-2 xl:col-span-2">
              <Label>Generic</Label>
              <Input readOnly value={selectedMedicine?.generic_name || ''} placeholder="—" className="h-10 bg-muted/40" />
            </div>

            <div className="space-y-2 xl:col-span-1">
              <Label>UoM</Label>
              <Input readOnly value={selectedMedicine?.unit || ''} placeholder="—" className="h-10 bg-muted/40" />
            </div>

            <div className="space-y-2 xl:col-span-2">
              <Label>Batch *</Label>
              <Select value={batchNo || undefined} onValueChange={handleBatchSelect}>
                <SelectTrigger className="h-10">
                  <SelectValue
                    placeholder={
                      hasResolvedGrn
                        ? 'From GRN'
                        : storeId
                          ? 'From store stock'
                          : 'Select store'
                    }
                  />
                </SelectTrigger>
                <SelectContent className="z-[100]">
                  {availableBatches.map((batch: { id: string; batch_number: string; quantity?: number }) => (
                    <SelectItem key={batch.id} value={batch.batch_number}>
                      {batch.batch_number} (Qty: {batch.quantity ?? 0})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 xl:col-span-1">
              <Label>Receive qty *</Label>
              <Input
                type="number"
                className="h-10"
                value={receiveQty}
                onChange={(e) => setReceiveQty(e.target.value)}
                min={0}
              />
            </div>

            <div className="space-y-2 xl:col-span-1">
              <Label>Rate *</Label>
              <Input
                type="number"
                className="h-10"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                min={0}
                step={0.01}
              />
            </div>

            <div className="space-y-2 xl:col-span-1">
              <Label>Expiry *</Label>
              <Input type="date" className="h-10" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
            </div>

            <div className="space-y-2 xl:col-span-1 flex flex-col justify-end">
              <Button type="button" className="h-10 w-full" onClick={addItem}>
                <Plus className="h-4 w-4 mr-2" />
                Add line
              </Button>
            </div>
          </div>

          <div className="border-t">
            {items.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground px-4">
                <Package className="h-10 w-10 mx-auto mb-2 opacity-40" />
                <p className="font-medium text-foreground text-sm">No lines yet</p>
                <p className="text-xs mt-1 max-w-md mx-auto">
                  Add one or more items above. Total value updates automatically.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent bg-muted/30">
                      <TableHead className="w-10">SL</TableHead>
                      <TableHead>Code</TableHead>
                      <TableHead className="min-w-[160px]">Item</TableHead>
                      <TableHead>Generic</TableHead>
                      <TableHead className="w-14">UoM</TableHead>
                      <TableHead>Batch</TableHead>
                      <TableHead className="text-right">Rate</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead>Expiry</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="w-12 text-center" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((item, index) => (
                      <TableRow key={`${item.medicine_id}-${item.batch_no}-${index}`}>
                        <TableCell className="tabular-nums">{index + 1}</TableCell>
                        <TableCell className="text-sm">{item.item_code || '—'}</TableCell>
                        <TableCell className="text-sm font-medium">{item.item_name}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{item.generic || '—'}</TableCell>
                        <TableCell className="text-sm">{item.uom}</TableCell>
                        <TableCell className="text-sm font-mono">{item.batch_no}</TableCell>
                        <TableCell className="text-right tabular-nums text-sm">{item.rate}</TableCell>
                        <TableCell className="text-right tabular-nums text-sm">{item.receive_qty}</TableCell>
                        <TableCell className="text-sm tabular-nums">{item.expiry_date}</TableCell>
                        <TableCell className="text-right tabular-nums text-sm font-medium">
                          {Number(item.total_amount || 0).toFixed(2)}
                        </TableCell>
                        <TableCell className="text-center">
                          <Button type="button" variant="ghost" size="icon" onClick={() => removeItem(index)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          {items.length > 0 && (
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3 px-4 py-3 border-t bg-muted/20">
              <div className="text-sm">
                <span className="text-muted-foreground">Lines: </span>
                <span className="font-semibold">{items.length}</span>
                <span className="text-muted-foreground mx-2">·</span>
                <span className="text-muted-foreground">Total amount: </span>
                <span className="font-semibold tabular-nums">৳{Number(totalAmount || 0).toFixed(2)}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={resetForm}>
                  Clear form
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => createReceiveMutation.mutate()}
                  disabled={createReceiveMutation.isPending}
                >
                  {createReceiveMutation.isPending ? 'Saving…' : 'Save receive'}
                </Button>
              </div>
            </div>
          )}
        </div>

        {items.length === 0 && (
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={resetForm}>
              Clear form
            </Button>
            <Button
              type="button"
              onClick={() => createReceiveMutation.mutate()}
              disabled={createReceiveMutation.isPending}
            >
              {createReceiveMutation.isPending ? 'Saving…' : 'Save receive'}
            </Button>
          </div>
        )}
      </div>
    </MainLayout>
  );
}
