import { useState, useEffect, useMemo, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowRightLeft, Check, ChevronsUpDown, Search } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient } from '@/lib/api-client';
import { runFilterReset } from '@/lib/run-filter-reset';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import type { PurchaseReturnTier } from '@/lib/returnLineFinancials';
import { linePayableFromTiers, parseTierValue } from '@/lib/returnLineFinancials';
import { ReturnTierFields } from '@/components/stock/ReturnTierFields';

interface Location {
  id: string;
  name: string;
}

interface Supplier {
  id: string;
  company_name: string;
  is_active?: boolean;
}

interface GRN {
  id: string;
  grn_number: string;
  invoice_number?: string;
  invoice_date?: string;
  supplier_name: string;
  supplier_id: string;
  location_name: string;
  status: string;
  total_amount: number;
  created_at: string;
}

interface GrnBatchRow {
  id: string;
  medicine_id: string;
  location_id?: string | null;
  batch_number: string;
  expiry_date: string;
  quantity: number;
  trade_price: number;
  mrp?: number | null;
  grn_received_qty?: number;
  medicine_name?: string;
  medicine_barcode?: string;
  medicine_unit?: string;
}

interface GrnDetail extends GRN {
  batches: GrnBatchRow[];
}

/** One editable row per GRN batch line */
interface GrnReturnLine {
  batchId: string;
  medicineId: string;
  medicineName: string;
  itemCode: string;
  uom: string;
  batchNumber: string;
  expiryDate: string;
  receiveQty: number;
  stockQty: number;
  freeQty: number;
  /** Unit purchase cost for the line (from GRN batch). Payable gross = return qty × trade price. */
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

function linePayable(l: GrnReturnLine): number {
  return linePayableFromTiers(l);
}

function buildLineFromBatch(b: GrnBatchRow): GrnReturnLine {
  const recv = Number(b.grn_received_qty ?? 0);
  const cost = Number(b.trade_price ?? 0);
  const mrp = Number(b.mrp ?? cost);
  return {
    batchId: b.id,
    medicineId: b.medicine_id,
    medicineName: b.medicine_name?.trim() || '—',
    itemCode: b.medicine_barcode?.trim() || '—',
    uom: b.medicine_unit?.trim() || '—',
    batchNumber: b.batch_number,
    expiryDate: b.expiry_date,
    receiveQty: recv,
    stockQty: Number(b.quantity ?? 0),
    freeQty: 0,
    tradePrice: cost,
    mrp,
    discountType: 'none',
    discountValue: '',
    taxType: 'none',
    taxValue: '',
    vatType: 'none',
    vatValue: '',
    returnQty: 0,
  };
}

const PurchaseReturnPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [grnNumber, setGrnNumber] = useState<string>('');
  const [selectedGRN, setSelectedGRN] = useState<GRN | null>(null);
  const [grnSearchOpen, setGrnSearchOpen] = useState(false);
  const [grnSearchValue, setGrnSearchValue] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState<string>('');
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const [invoiceDate, setInvoiceDate] = useState<string>('');
  const [returnReason, setReturnReason] = useState<string>('');
  const [lineFilter, setLineFilter] = useState('');
  const [lineState, setLineState] = useState<Record<string, GrnReturnLine>>({});

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ['locations'],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data: suppliers = [] } = useQuery<Supplier[]>({
    queryKey: ['purchase-return-suppliers'],
    queryFn: async () => {
      const data = await apiClient.get<Supplier[]>('/purchasing/suppliers?is_active=true');
      return data || [];
    },
  });

  const { data: approvedGRNs = [] } = useQuery<GRN[]>({
    queryKey: ['approved-grns'],
    queryFn: async () => {
      const data = await apiClient.get<GRN[]>('/stock/grn?status=approved');
      return data || [];
    },
  });

  const { data: grnDetail, isError: grnDetailError, isFetching: grnDetailFetching } = useQuery<GrnDetail>({
    queryKey: ['purchase-return-grn-detail', selectedGRN?.id],
    queryFn: async () => {
      if (!selectedGRN?.id) throw new Error('No GRN');
      return apiClient.get<GrnDetail>(`/stock/grn/${selectedGRN.id}`);
    },
    enabled: !!selectedGRN?.id,
  });

  const grnLinesForStore = useMemo(() => {
    if (!grnDetail?.batches?.length || !selectedStoreId) return [];
    return grnDetail.batches
      .filter(
        (b) => b.location_id == null || String(b.location_id) === String(selectedStoreId)
      )
      .slice()
      .sort((a, b) => {
        const na = (a.medicine_name || '').localeCompare(b.medicine_name || '');
        if (na !== 0) return na;
        return String(a.batch_number).localeCompare(String(b.batch_number));
      });
  }, [grnDetail?.batches, selectedStoreId]);

  const linesFingerprint = useMemo(() => {
    if (!selectedGRN?.id || !selectedStoreId) return '';
    const ids = grnLinesForStore.map((b) => b.id).join(',');
    return `${selectedGRN.id}|${selectedStoreId}|${ids}`;
  }, [selectedGRN?.id, selectedStoreId, grnLinesForStore]);

  useEffect(() => {
    if (locations.length > 0 && !selectedStoreId) {
      setSelectedStoreId(locations[0].id);
    }
  }, [locations, selectedStoreId]);

  useEffect(() => {
    if (selectedGRN) {
      setGrnNumber(selectedGRN.grn_number);
      setSelectedSupplierId(selectedGRN.supplier_id);
      const location = locations.find((loc) => loc.name === selectedGRN.location_name);
      if (location) setSelectedStoreId(location.id);
      if (selectedGRN.invoice_number) setSupplierInvoiceNo(selectedGRN.invoice_number);
      if (selectedGRN.invoice_date) {
        const d = selectedGRN.invoice_date.includes('T')
          ? selectedGRN.invoice_date.slice(0, 10)
          : selectedGRN.invoice_date;
        setInvoiceDate(d);
      }
    }
  }, [selectedGRN, locations]);

  useEffect(() => {
    if (!selectedGRN?.id || !linesFingerprint) {
      setLineState({});
      return;
    }
    const next: Record<string, GrnReturnLine> = {};
    for (const b of grnLinesForStore) {
      next[b.id] = buildLineFromBatch(b);
    }
    setLineState(next);
  }, [linesFingerprint, selectedGRN?.id, grnLinesForStore]);

  const patchLine = useCallback((batchId: string, patch: Partial<GrnReturnLine>) => {
    setLineState((prev) => {
      const cur = prev[batchId];
      if (!cur) return prev;
      return { ...prev, [batchId]: { ...cur, ...patch } };
    });
  }, []);

  const filteredLines = useMemo(() => {
    const q = lineFilter.trim().toLowerCase();
    const rows = Object.values(lineState);
    if (!q) return rows;
    return rows.filter(
      (l) =>
        l.medicineName.toLowerCase().includes(q) ||
        l.itemCode.toLowerCase().includes(q) ||
        l.batchNumber.toLowerCase().includes(q)
    );
  }, [lineState, lineFilter]);

  const linesWithReturn = useMemo(
    () => Object.values(lineState).filter((l) => l.returnQty > 0),
    [lineState]
  );

  const totalPayable = useMemo(
    () => linesWithReturn.reduce((sum, l) => sum + linePayable(l), 0),
    [linesWithReturn]
  );

  const clearReturnQuantities = () => {
    setLineState((prev) => {
      const next = { ...prev };
      for (const id of Object.keys(next)) {
        next[id] = {
          ...next[id],
          returnQty: 0,
          freeQty: 0,
          discountType: 'none',
          discountValue: '',
          taxType: 'none',
          taxValue: '',
          vatType: 'none',
          vatValue: '',
        };
      }
      return next;
    });
  };

  const resetForm = () => {
    setSelectedSupplierId('');
    setSelectedGRN(null);
    setGrnNumber('');
    setSupplierInvoiceNo('');
    setInvoiceDate('');
    setReturnReason('');
    setLineFilter('');
    setLineState({});
  };

  const createMutation = useMutation({
    mutationFn: (data: unknown) => apiClient.createPurchaseReturn(data),
    onSuccess: () => {
      toast.success('Purchase Return created successfully!');
      queryClient.invalidateQueries({ queryKey: ['purchaseReturns'] });
      resetForm();
      navigate('/stock/purchase-returns/list');
    },
    onError: (error: { message?: string }) => {
      toast.error(error?.message || 'Failed to create purchase return');
    },
  });

  const processPurchaseReturn = () => {
    if (!selectedGRN || !grnNumber) {
      toast.error('Please select a GRN');
      return;
    }
    if (linesWithReturn.length === 0) {
      toast.error('Enter return quantity on at least one line');
      return;
    }
    if (!selectedStoreId) {
      toast.error('Please select a store');
      return;
    }
    if (!selectedSupplierId) {
      toast.error('Please select a supplier');
      return;
    }

    for (const l of linesWithReturn) {
      if (l.returnQty > l.stockQty) {
        toast.error(
          `Return qty for "${l.medicineName}" / ${l.batchNumber} cannot exceed current stock (${l.stockQty}).`
        );
        return;
      }
    }

    const items = linesWithReturn.map((l) => {
      const payable = linePayable(l);
      return {
        medicine_id: l.medicineId,
        batch_id: l.batchId,
        batch_number: l.batchNumber,
        quantity: l.returnQty,
        unit_price: l.tradePrice,
        total_price: payable,
        payable_amount: payable,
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
        reason: 'Purchase Return',
      };
    });

    createMutation.mutate({
      supplier_id: selectedSupplierId,
      store_id: selectedStoreId,
      grn_number: grnNumber,
      supplier_invoice_no: supplierInvoiceNo || undefined,
      supplier_invoice_date: invoiceDate || undefined,
      return_reason: returnReason.trim() || undefined,
      items,
    });
  };

  const selectedSupplier = suppliers.find((s) => s.id === selectedSupplierId);
  const showLinesTable = !!selectedGRN;
  const grnLoading = !!selectedGRN && grnDetailFetching && !grnDetail;
  const noLinesForStore =
    showLinesTable && !grnLoading && grnDetail && grnLinesForStore.length === 0;

  return (
    <MainLayout title="Purchase Return" subtitle="Record purchase returns to suppliers">
      <div className="space-y-6">
        {grnDetailError && selectedGRN && (
          <p className="text-sm text-destructive">
            Could not load GRN line details. Ensure GRN migrations are applied and try again.
          </p>
        )}

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <div className="space-y-2 xl:col-span-2">
            <Label>GRN No *</Label>
            <Popover open={grnSearchOpen} onOpenChange={setGrnSearchOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" role="combobox" aria-expanded={grnSearchOpen} className="w-full justify-between">
                  {selectedGRN ? selectedGRN.grn_number : 'Search GRN...'}
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[400px] p-0">
                <Command>
                  <CommandInput
                    placeholder="Search GRN number or supplier..."
                    value={grnSearchValue}
                    onValueChange={setGrnSearchValue}
                  />
                  <CommandList>
                    <CommandEmpty>No GRN found.</CommandEmpty>
                    <CommandGroup>
                      {approvedGRNs.map((grn) => (
                        <CommandItem
                          key={grn.id}
                          value={`${grn.grn_number} ${grn.supplier_name} ${grn.location_name}`}
                          onSelect={() => {
                            setSelectedGRN(grn);
                            setGrnSearchOpen(false);
                            setGrnSearchValue('');
                          }}
                        >
                          <Check
                            className={cn('mr-2 h-4 w-4', selectedGRN?.id === grn.id ? 'opacity-100' : 'opacity-0')}
                          />
                          <div className="flex flex-col">
                            <span className="font-medium">{grn.grn_number}</span>
                            <span className="text-xs text-muted-foreground">
                              {grn.supplier_name} • {grn.location_name}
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
          <div className="space-y-2">
            <Label>Supplier Invoice No</Label>
            <Input
              placeholder="Invoice number"
              value={supplierInvoiceNo}
              onChange={(e) => setSupplierInvoiceNo(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label>Invoice date</Label>
            <Input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Store *</Label>
            <Select value={selectedStoreId || undefined} onValueChange={setSelectedStoreId}>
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
            <Label>Supplier *</Label>
            <Select value={selectedSupplierId || undefined} onValueChange={setSelectedSupplierId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder={selectedSupplier?.company_name || 'Select supplier'} />
              </SelectTrigger>
              <SelectContent className="z-[100]">
                {suppliers.length === 0 ? (
                  <SelectItem value="no-suppliers" disabled>
                    No suppliers
                  </SelectItem>
                ) : (
                  suppliers.map((supplier) => (
                    <SelectItem key={supplier.id} value={supplier.id}>
                      {supplier.company_name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-2">
          <Label>Reason</Label>
          <Textarea
            placeholder="Reason for this purchase return..."
            value={returnReason}
            onChange={(e) => setReturnReason(e.target.value)}
            rows={2}
            className="resize-y min-h-[72px]"
          />
        </div>

        {showLinesTable && (
          <div className="border rounded-xl bg-card shadow-sm overflow-hidden">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-4 py-3 border-b bg-muted/40">
              <div>
                <h3 className="font-semibold text-base">Products on this GRN</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  All receipt lines are listed below. Tick a row and enter return quantity for items you are sending back.
                  Payable uses <span className="font-medium text-foreground">return qty × trade price</span> (from the GRN batch, editable), then
                  discount, tax, and VAT. MRP is reference only.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-8 h-9"
                  placeholder="Filter by item, code, batch..."
                  value={lineFilter}
                  onChange={(e) => setLineFilter(e.target.value)}
                />
              </div>
            </div>

            {grnLoading && (
              <div className="p-4 space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            )}

            {noLinesForStore && (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No batch lines on this GRN for the selected store. Change store or pick another GRN.
              </div>
            )}

            {!grnLoading && !noLinesForStore && filteredLines.length === 0 && Object.keys(lineState).length > 0 && (
              <div className="p-8 text-center text-sm text-muted-foreground">No lines match your filter.</div>
            )}

            {!grnLoading && !noLinesForStore && filteredLines.length > 0 && (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-10 sticky left-0 bg-card z-10 border-r">Return</TableHead>
                      <TableHead className="min-w-[180px] sticky left-10 bg-card z-10 border-r">Item</TableHead>
                      <TableHead className="min-w-[90px]">Code</TableHead>
                      <TableHead className="w-14">UoM</TableHead>
                      <TableHead className="min-w-[100px]">Batch</TableHead>
                      <TableHead className="min-w-[88px]">Expiry</TableHead>
                      <TableHead className="text-right w-20">Recv</TableHead>
                      <TableHead className="text-right w-20">Stock</TableHead>
                      <TableHead className="text-right w-24">Free</TableHead>
                      <TableHead
                        className="text-right w-28 min-w-[5.5rem]"
                        title="Unit purchase cost (from GRN). Gross for this line = return qty × trade price."
                      >
                        Trade price
                      </TableHead>
                      <TableHead className="text-right w-28">MRP</TableHead>
                      <TableHead className="min-w-[124px]">Discount</TableHead>
                      <TableHead className="min-w-[124px]">Tax</TableHead>
                      <TableHead className="min-w-[124px]">VAT</TableHead>
                      <TableHead className="text-right w-24">Ret. qty</TableHead>
                      <TableHead className="text-right min-w-[88px]">Payable</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredLines.map((line) => {
                      const active = line.returnQty > 0;
                      const payable = linePayable(line);
                      return (
                        <TableRow
                          key={line.batchId}
                          className={cn(active && 'bg-primary/5')}
                        >
                          <TableCell
                            className={cn(
                              'sticky left-0 z-10 border-r align-middle',
                              active ? 'bg-primary/[0.07]' : 'bg-card'
                            )}
                          >
                            <Checkbox
                              checked={active}
                              onCheckedChange={(c) => {
                                const on = c === true;
                                patchLine(line.batchId, {
                                  returnQty: on ? Math.max(1, line.returnQty || 1) : 0,
                                });
                              }}
                              aria-label="Include in return"
                            />
                          </TableCell>
                          <TableCell
                            className={cn(
                              'sticky left-10 z-10 border-r font-medium text-sm max-w-[220px]',
                              active ? 'bg-primary/[0.07]' : 'bg-card'
                            )}
                          >
                            <span className="line-clamp-2">{line.medicineName}</span>
                          </TableCell>
                          <TableCell className="text-muted-foreground text-xs whitespace-nowrap">{line.itemCode}</TableCell>
                          <TableCell className="text-xs">{line.uom}</TableCell>
                          <TableCell className="text-xs font-mono">{line.batchNumber}</TableCell>
                          <TableCell className="text-xs whitespace-nowrap">
                            {line.expiryDate ? new Date(line.expiryDate).toLocaleDateString() : '—'}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">{line.receiveQty}</TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">{line.stockQty}</TableCell>
                          <TableCell className="text-right p-1">
                            <Input
                              type="number"
                              min={0}
                              step={1}
                              className="h-8 text-right text-xs"
                              disabled={!active}
                              value={line.freeQty || ''}
                              onChange={(e) =>
                                patchLine(line.batchId, { freeQty: parseFloat(e.target.value) || 0 })
                              }
                            />
                          </TableCell>
                          <TableCell className="text-right p-1">
                            <Input
                              type="number"
                              step={0.01}
                              min={0}
                              className="h-8 text-right text-xs"
                              disabled={!active}
                              value={line.tradePrice || ''}
                              onChange={(e) =>
                                patchLine(line.batchId, { tradePrice: parseFloat(e.target.value) || 0 })
                              }
                            />
                          </TableCell>
                          <TableCell className="text-right p-1">
                            <Input
                              type="number"
                              step={0.01}
                              min={0}
                              className="h-8 text-right text-xs"
                              disabled={!active}
                              value={line.mrp || ''}
                              onChange={(e) => patchLine(line.batchId, { mrp: parseFloat(e.target.value) || 0 })}
                            />
                          </TableCell>
                          <TableCell className="p-1 align-top">
                            <ReturnTierFields
                              disabled={!active}
                              type={line.discountType}
                              valueStr={line.discountValue}
                              onTypeChange={(t) =>
                                patchLine(line.batchId, {
                                  discountType: t,
                                  discountValue: t === 'none' ? '' : line.discountValue,
                                })
                              }
                              onValueChange={(s) => patchLine(line.batchId, { discountValue: s })}
                            />
                          </TableCell>
                          <TableCell className="p-1 align-top">
                            <ReturnTierFields
                              disabled={!active}
                              type={line.taxType}
                              valueStr={line.taxValue}
                              onTypeChange={(t) =>
                                patchLine(line.batchId, {
                                  taxType: t,
                                  taxValue: t === 'none' ? '' : line.taxValue,
                                })
                              }
                              onValueChange={(s) => patchLine(line.batchId, { taxValue: s })}
                            />
                          </TableCell>
                          <TableCell className="p-1 align-top">
                            <ReturnTierFields
                              disabled={!active}
                              type={line.vatType}
                              valueStr={line.vatValue}
                              onTypeChange={(t) =>
                                patchLine(line.batchId, {
                                  vatType: t,
                                  vatValue: t === 'none' ? '' : line.vatValue,
                                })
                              }
                              onValueChange={(s) => patchLine(line.batchId, { vatValue: s })}
                            />
                          </TableCell>
                          <TableCell className="text-right p-1">
                            <Input
                              type="number"
                              min={0}
                              max={line.stockQty}
                              className="h-8 text-right text-xs font-medium"
                              value={line.returnQty || ''}
                              onChange={(e) => {
                                const v = parseInt(e.target.value, 10) || 0;
                                patchLine(line.batchId, { returnQty: v });
                              }}
                            />
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-sm font-medium">
                            {active ? `৳${payable.toFixed(2)}` : '—'}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {showLinesTable && !grnLoading && !noLinesForStore && Object.keys(lineState).length > 0 && (
              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3 px-4 py-3 border-t bg-muted/20">
                <div className="text-sm">
                  <span className="text-muted-foreground">Lines selected: </span>
                  <span className="font-semibold">{linesWithReturn.length}</span>
                  <span className="text-muted-foreground mx-2">·</span>
                  <span className="text-muted-foreground">Total payable: </span>
                  <span className="font-semibold tabular-nums">৳{totalPayable.toFixed(2)}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={clearReturnQuantities}>
                    Clear selection
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => runFilterReset(resetForm)}>
                    Reset form
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={processPurchaseReturn}
                    disabled={createMutation.isPending || linesWithReturn.length === 0}
                  >
                    {createMutation.isPending ? 'Saving...' : 'Save return'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {!selectedGRN && (
          <div className="text-center py-14 text-muted-foreground border border-dashed rounded-xl bg-muted/20">
            <ArrowRightLeft className="h-12 w-12 mx-auto mb-3 opacity-40" />
            <p className="font-medium text-foreground">Select a GRN to begin</p>
            <p className="text-sm mt-1 max-w-md mx-auto">
              After you choose an approved GRN, every product line from that receipt will appear in the table so you can
              mark what to return.
            </p>
          </div>
        )}
      </div>
    </MainLayout>
  );
};

export default PurchaseReturnPage;
