import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ReturnTierFields } from '@/components/stock/ReturnTierFields';
import { Plus, Trash2, PackageX } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import type { PurchaseReturnTier } from '@/lib/returnLineFinancials';
import { linePayableFromTiers, parseTierValue } from '@/lib/returnLineFinancials';

interface Location {
  id: string;
  name: string;
}

interface Supplier {
  id: string;
  company_name: string;
}

interface Medicine {
  id: string;
  name: string;
  barcode?: string;
  item_code?: string;
  generic_name?: string | null;
  uom?: string;
  unit?: string;
  category?: string;
  trade_price?: number;
  approved?: boolean | string | null;
}

function isApprovedCatalogMedicine(m: Medicine): boolean {
  if (m.approved === false || m.approved === 'false') return false;
  return true;
}

interface InvBatch {
  id: string;
  batch_number: string;
  expiry_date: string;
  quantity: number;
  trade_price: number;
  mrp?: number;
  medicine_id: string;
}

interface SupplierReturnLine {
  id: string;
  medicineId: string;
  medicineName: string;
  itemCode: string;
  uom: string;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  stockQty: number;
  receiveQty: number;
  freeQty: number;
  tradePrice: number;
  mrp: number;
  discountType: PurchaseReturnTier;
  discountValue: string;
  taxType: PurchaseReturnTier;
  taxValue: string;
  vatType: PurchaseReturnTier;
  vatValue: string;
  returnQty: number;
}

function emptyDraft(): Omit<SupplierReturnLine, 'id'> {
  return {
    medicineId: '',
    medicineName: '',
    itemCode: '',
    uom: '',
    batchId: '',
    batchNumber: '',
    expiryDate: '',
    stockQty: 0,
    receiveQty: 0,
    freeQty: 0,
    tradePrice: 0,
    mrp: 0,
    discountType: 'none',
    discountValue: '',
    taxType: 'none',
    taxValue: '',
    vatType: 'none',
    vatValue: '',
    returnQty: 0,
  };
}

export default function SupplierReturnEntry() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [grnReference, setGrnReference] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [supplierInvoiceDate, setSupplierInvoiceDate] = useState('');
  const [storeId, setStoreId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [returnReason, setReturnReason] = useState('');

  const [lines, setLines] = useState<SupplierReturnLine[]>([]);
  const [draft, setDraft] = useState<Omit<SupplierReturnLine, 'id'>>(() => emptyDraft());
  const [selectedMedicine, setSelectedMedicine] = useState<Medicine | null>(null);
  const [searchValue, setSearchValue] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ['locations'],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data: suppliers = [] } = useQuery<Supplier[]>({
    queryKey: ['supplier-return-suppliers'],
    queryFn: async () => {
      const data = await apiClient.get<Supplier[]>('/purchasing/suppliers?is_active=true');
      return data || [];
    },
  });

  useEffect(() => {
    if (locations.length > 0 && !storeId) setStoreId(locations[0].id);
  }, [locations, storeId]);

  /** Same catalog as Inventory — approved medicines only (pending master data hidden). */
  const { data: medicines = [] } = useQuery<Medicine[]>({
    queryKey: ['supplier-return-medicines'],
    queryFn: async () => {
      const data = await apiClient.getApprovedMedicines();
      return (data || []).filter(isApprovedCatalogMedicine);
    },
  });

  const { data: batches = [] } = useQuery<InvBatch[]>({
    queryKey: ['supplier-return-batches', selectedMedicine?.id, storeId],
    queryFn: async () => {
      if (!selectedMedicine?.id || !storeId) return [];
      const data = await apiClient.get<InvBatch[]>(
        `/inventory/batches?medicine_id=${selectedMedicine.id}&location_id=${storeId}&quantity_gt=0&order=expiry_date&orderDir=asc&approved_only=true`
      );
      return (data || []).sort(
        (a, b) => new Date(a.expiry_date).getTime() - new Date(b.expiry_date).getTime()
      );
    },
    enabled: !!selectedMedicine?.id && !!storeId,
  });

  useEffect(() => {
    if (batches.length > 0 && selectedMedicine && !draft.batchId) {
      const b = batches[0];
      const cost = Number(b.trade_price ?? 0);
      const mrp = Number(b.mrp ?? cost);
      setDraft((d) => ({
        ...d,
        batchId: b.id,
        batchNumber: b.batch_number,
        expiryDate: b.expiry_date,
        stockQty: Number(b.quantity ?? 0),
        receiveQty: Number(b.quantity ?? 0),
        tradePrice: cost,
        mrp,
      }));
    }
  }, [batches, selectedMedicine]);

  const filteredMedicines = useMemo(() => {
    const q = searchValue.toLowerCase().trim();
    if (!q) return [];
    return medicines.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.barcode?.toLowerCase().includes(q) ||
        m.item_code?.toLowerCase().includes(q) ||
        (m.generic_name || '').toLowerCase().includes(q)
    );
  }, [medicines, searchValue]);

  const selectMedicine = (m: Medicine) => {
    setSelectedMedicine(m);
    const u = m.uom || m.unit || '';
    setDraft({
      ...emptyDraft(),
      medicineId: m.id,
      medicineName: m.name,
      itemCode: m.item_code || m.barcode || '',
      uom: u,
      tradePrice: m.trade_price || 0,
      mrp: m.trade_price || 0,
    });
    setSearchValue(m.barcode || m.name);
    setShowDropdown(false);
  };

  const onBatchChange = (batchId: string) => {
    const b = batches.find((x) => x.id === batchId);
    if (!b) return;
    const cost = Number(b.trade_price ?? 0);
    const mrp = Number(b.mrp ?? cost);
    setDraft((d) => ({
      ...d,
      batchId: b.id,
      batchNumber: b.batch_number,
      expiryDate: b.expiry_date,
      stockQty: Number(b.quantity ?? 0),
      receiveQty: Number(b.quantity ?? 0),
      tradePrice: cost,
      mrp,
    }));
  };

  const draftPayable = linePayableFromTiers({
    returnQty: draft.returnQty,
    tradePrice: draft.tradePrice,
    discountType: draft.discountType,
    discountValue: draft.discountValue,
    taxType: draft.taxType,
    taxValue: draft.taxValue,
    vatType: draft.vatType,
    vatValue: draft.vatValue,
  });

  const addLine = () => {
    if (!supplierId) {
      toast.error('Select a supplier');
      return;
    }
    if (!storeId) {
      toast.error('Select a store');
      return;
    }
    if (!selectedMedicine || !draft.batchId || !draft.batchNumber) {
      toast.error('Select item and batch');
      return;
    }
    if (draft.returnQty <= 0) {
      toast.error('Enter return quantity');
      return;
    }
    if (draft.returnQty > draft.stockQty) {
      toast.error(`Return qty cannot exceed stock (${draft.stockQty})`);
      return;
    }

    const row: SupplierReturnLine = {
      id: `${draft.medicineId}-${draft.batchId}-${Date.now()}`,
      ...draft,
    };
    setLines((prev) => [...prev, row]);
    setSelectedMedicine(null);
    setSearchValue('');
    setDraft(emptyDraft());
    setShowDropdown(false);
  };

  const removeLine = (id: string) => setLines((prev) => prev.filter((r) => r.id !== id));

  const totalPayable = useMemo(
    () => lines.reduce((s, l) => s + linePayableFromTiers(l), 0),
    [lines]
  );

  const createMutation = useMutation({
    mutationFn: () =>
      apiClient.createSupplierReturn({
        supplier_id: supplierId,
        store_id: storeId,
        grn_reference: grnReference.trim() || undefined,
        supplier_invoice_no: supplierInvoiceNo.trim() || undefined,
        supplier_invoice_date: supplierInvoiceDate || undefined,
        return_reason: returnReason.trim() || undefined,
        items: lines.map((l) => ({
          medicine_id: l.medicineId,
          batch_id: l.batchId,
          batch_number: l.batchNumber,
          quantity: l.returnQty,
          unit_price: l.tradePrice,
          free_qty: l.freeQty,
          trade_price: l.tradePrice,
          mrp: l.mrp,
          discount_type: l.discountType,
          discount_value: parseTierValue(l.discountType, l.discountValue),
          tax_type: l.taxType,
          tax_value: parseTierValue(l.taxType, l.taxValue),
          vat_type: l.vatType,
          vat_value: parseTierValue(l.vatType, l.vatValue),
          receive_qty: l.receiveQty,
          reason: 'Supplier Return',
        })),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['supplier-returns'] });
      toast.success('Supplier return saved');
      setGrnReference('');
      setSupplierInvoiceNo('');
      setSupplierInvoiceDate('');
      setReturnReason('');
      setLines([]);
      setDraft(emptyDraft());
      setSelectedMedicine(null);
      setSearchValue('');
      navigate('/stock/supplier-returns/list');
    },
    onError: (e: Error & { message?: string }) => {
      toast.error(e?.message || 'Failed to save');
    },
  });

  const save = () => {
    if (!supplierId) {
      toast.error('Supplier is required');
      return;
    }
    if (!storeId) {
      toast.error('Store is required');
      return;
    }
    if (lines.length === 0) {
      toast.error('Add at least one line');
      return;
    }
    createMutation.mutate();
  };

  const formActive = !!(supplierId && storeId);

  return (
    <MainLayout title="Supplier Return Entry" subtitle="Return stock to a supplier (no GRN required)">
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 border rounded-xl p-4 bg-card">
          <div className="space-y-2 xl:col-span-2">
            <Label>GRN / reference (optional)</Label>
            <Input
              placeholder="Type reference if any"
              value={grnReference}
              onChange={(e) => setGrnReference(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label>Supplier invoice no</Label>
            <Input value={supplierInvoiceNo} onChange={(e) => setSupplierInvoiceNo(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Invoice date</Label>
            <Input type="date" value={supplierInvoiceDate} onChange={(e) => setSupplierInvoiceDate(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Store *</Label>
            <Select value={storeId || undefined} onValueChange={setStoreId}>
              <SelectTrigger>
                <SelectValue placeholder="Store" />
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
            <Label>Supplier *</Label>
            <Select value={supplierId || undefined} onValueChange={setSupplierId}>
              <SelectTrigger>
                <SelectValue placeholder="Supplier" />
              </SelectTrigger>
              <SelectContent>
                {suppliers.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.company_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-2">
          <Label>Reason</Label>
          <Textarea
            rows={2}
            placeholder="Reason for return…"
            value={returnReason}
            onChange={(e) => setReturnReason(e.target.value)}
            className="resize-y min-h-[72px]"
          />
        </div>

        <div
          className={cn(
            'border rounded-xl bg-card overflow-hidden',
            !formActive && 'opacity-60 pointer-events-none'
          )}
        >
          <div className="px-4 py-3 border-b bg-muted/40">
            <h3 className="font-semibold">Add line</h3>
            {!formActive && (
              <p className="text-xs text-muted-foreground mt-1">Choose supplier and store first.</p>
            )}
            {formActive && (
              <p className="text-xs text-muted-foreground mt-1">
                Search item, pick batch from current stock, set cost / MRP and tiers. Line payable is summarized below (same rules as
                purchase return).
              </p>
            )}
          </div>
          <div className="p-4 overflow-x-auto">
            <div className="grid gap-3 min-w-[980px] md:grid-cols-12 items-end">
              <div className="md:col-span-2 space-y-2 relative">
                <Label>Item search</Label>
                <Input
                  placeholder="Name or code"
                  value={searchValue}
                  disabled={!formActive}
                  onChange={(e) => {
                    setSearchValue(e.target.value);
                    setShowDropdown(e.target.value.length > 0);
                  }}
                />
                {showDropdown && filteredMedicines.length > 0 && formActive && (
                  <div className="absolute z-50 mt-1 w-full max-h-56 overflow-auto border rounded-md bg-popover shadow-md">
                    {filteredMedicines.slice(0, 12).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className="w-full text-left px-3 py-2 hover:bg-muted text-sm"
                        onClick={() => selectMedicine(m)}
                      >
                        <div className="font-medium">{m.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {m.item_code || m.barcode || '—'}
                          {m.generic_name ? ` · ${m.generic_name}` : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="md:col-span-2 space-y-2">
                <Label>Item name</Label>
                <Input readOnly value={draft.medicineName} />
              </div>
              <div className="md:col-span-1 space-y-2">
                <Label>UoM</Label>
                <Input readOnly value={draft.uom} />
              </div>
              <div className="md:col-span-2 space-y-2">
                <Label>Batch *</Label>
                <Select
                  value={draft.batchId}
                  onValueChange={onBatchChange}
                  disabled={!formActive || !selectedMedicine || batches.length === 0}
                >
                  <SelectTrigger>
                    <SelectValue
                      placeholder={
                        !selectedMedicine
                          ? 'Item first'
                          : batches.length === 0
                            ? 'No stock'
                            : 'Batch'
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {batches.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.batch_number} (exp {new Date(b.expiry_date).toLocaleDateString()}, qty {b.quantity})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="md:col-span-1 space-y-2">
                <Label>Stock</Label>
                <Input readOnly className="bg-muted text-right" value={draft.stockQty || ''} />
              </div>
              <div className="md:col-span-1 space-y-2">
                <Label>Free qty</Label>
                <Input
                  type="number"
                  min={0}
                  className="text-right"
                  disabled={!formActive}
                  value={draft.freeQty || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, freeQty: parseFloat(e.target.value) || 0 }))}
                />
              </div>
              <div className="md:col-span-1 space-y-2">
                <Label>Trade price</Label>
                <Input
                  type="number"
                  step="0.01"
                  className="text-right"
                  disabled={!formActive}
                  value={draft.tradePrice || ''}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, tradePrice: parseFloat(e.target.value) || 0 }))
                  }
                />
              </div>
              <div className="md:col-span-1 space-y-2">
                <Label>MRP</Label>
                <Input
                  type="number"
                  step="0.01"
                  className="text-right"
                  disabled={!formActive}
                  value={draft.mrp || ''}
                  onChange={(e) => setDraft((d) => ({ ...d, mrp: parseFloat(e.target.value) || 0 }))}
                />
              </div>
              <div className="md:col-span-1 space-y-2">
                <Label>Return qty *</Label>
                <Input
                  type="number"
                  min={1}
                  max={draft.stockQty || undefined}
                  className="text-right font-medium"
                  disabled={!formActive}
                  value={draft.returnQty || ''}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, returnQty: parseInt(e.target.value, 10) || 0 }))
                  }
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-3 mt-4 items-end">
              <div className="space-y-1">
                <Label className="text-xs">Discount</Label>
                <ReturnTierFields
                  disabled={!formActive}
                  type={draft.discountType}
                  valueStr={draft.discountValue}
                  onTypeChange={(t) =>
                    setDraft((d) => ({
                      ...d,
                      discountType: t,
                      discountValue: t === 'none' ? '' : d.discountValue,
                    }))
                  }
                  onValueChange={(s) => setDraft((d) => ({ ...d, discountValue: s }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Tax</Label>
                <ReturnTierFields
                  disabled={!formActive}
                  type={draft.taxType}
                  valueStr={draft.taxValue}
                  onTypeChange={(t) =>
                    setDraft((d) => ({
                      ...d,
                      taxType: t,
                      taxValue: t === 'none' ? '' : d.taxValue,
                    }))
                  }
                  onValueChange={(s) => setDraft((d) => ({ ...d, taxValue: s }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">VAT</Label>
                <ReturnTierFields
                  disabled={!formActive}
                  type={draft.vatType}
                  valueStr={draft.vatValue}
                  onTypeChange={(t) =>
                    setDraft((d) => ({
                      ...d,
                      vatType: t,
                      vatValue: t === 'none' ? '' : d.vatValue,
                    }))
                  }
                  onValueChange={(s) => setDraft((d) => ({ ...d, vatValue: s }))}
                />
              </div>
              <Button type="button" className="mt-5" onClick={addLine} disabled={!formActive}>
                <Plus className="h-4 w-4 mr-2" />
                Add line
              </Button>
            </div>
            <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-4 py-3 -mx-4 -mb-4 border-t bg-muted/20 rounded-b-xl">
              <span className="text-sm text-muted-foreground">Line payable (this row, before Add)</span>
              <span className="text-lg font-semibold tabular-nums text-right">৳{draftPayable.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {lines.length > 0 ? (
          <div className="border rounded-xl overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>UoM</TableHead>
                  <TableHead>Batch</TableHead>
                  <TableHead className="text-right">Stock</TableHead>
                  <TableHead className="text-right">Free</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                  <TableHead className="text-right">MRP</TableHead>
                  <TableHead>Disc.</TableHead>
                  <TableHead>Tax</TableHead>
                  <TableHead>VAT</TableHead>
                  <TableHead className="text-right">Ret.</TableHead>
                  <TableHead className="text-right">Payable</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l, i) => (
                  <TableRow key={l.id}>
                    <TableCell>{i + 1}</TableCell>
                    <TableCell className="font-medium whitespace-nowrap max-w-[200px]">{l.medicineName}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{l.itemCode}</TableCell>
                    <TableCell className="text-xs">{l.uom}</TableCell>
                    <TableCell className="text-xs font-mono">{l.batchNumber}</TableCell>
                    <TableCell className="text-right">{l.stockQty}</TableCell>
                    <TableCell className="text-right">{l.freeQty}</TableCell>
                    <TableCell className="text-right">৳{l.tradePrice.toFixed(2)}</TableCell>
                    <TableCell className="text-right">৳{l.mrp.toFixed(2)}</TableCell>
                    <TableCell className="text-xs">
                      {l.discountType === 'none'
                        ? '—'
                        : l.discountType === 'percentage'
                          ? `${l.discountValue}%`
                          : `৳${l.discountValue}`}
                    </TableCell>
                    <TableCell className="text-xs">
                      {l.taxType === 'none' ? '—' : l.taxType === 'percentage' ? `${l.taxValue}%` : `৳${l.taxValue}`}
                    </TableCell>
                    <TableCell className="text-xs">
                      {l.vatType === 'none' ? '—' : l.vatType === 'percentage' ? `${l.vatValue}%` : `৳${l.vatValue}`}
                    </TableCell>
                    <TableCell className="text-right font-medium">{l.returnQty}</TableCell>
                    <TableCell className="text-right font-semibold">
                      ৳{linePayableFromTiers(l).toFixed(2)}
                    </TableCell>
                    <TableCell>
                      <Button type="button" variant="ghost" size="icon" onClick={() => removeLine(l.id)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex flex-wrap justify-between items-center gap-3 px-4 py-3 border-t bg-muted/20">
              <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-6">
                <span className="text-sm text-muted-foreground">Total payable</span>
                <span className="text-xl font-bold tabular-nums">৳{totalPayable.toFixed(2)}</span>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setLines([]);
                    setDraft(emptyDraft());
                    setSelectedMedicine(null);
                    setSearchValue('');
                  }}
                >
                  Clear lines
                </Button>
                <Button type="button" onClick={save} disabled={createMutation.isPending}>
                  {createMutation.isPending ? 'Saving…' : 'Save'}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-14 text-muted-foreground border border-dashed rounded-xl bg-muted/15">
            <PackageX className="h-12 w-12 mx-auto mb-3 opacity-40" />
            <p className="font-medium text-foreground">No lines yet</p>
            <p className="text-sm mt-1 max-w-md mx-auto">
              After supplier and store are set, search products and add lines one by one.
            </p>
          </div>
        )}
      </div>
    </MainLayout>
  );
}
