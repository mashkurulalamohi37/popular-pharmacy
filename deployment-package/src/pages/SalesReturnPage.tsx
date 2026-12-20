import { useState, useEffect, useMemo, useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import {
  Plus,
  Loader2,
  Package,
  ExternalLink,
  X,
  ChevronsUpDown,
  Check,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiClient } from '@/lib/api-client';
import { useNavigate } from 'react-router-dom';
import { format, subDays } from 'date-fns';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';

interface Location {
  id: string;
  name: string;
}

interface SaleLineRow {
  saleItemId: string;
  medicine_id: string | null;
  medicine_name: string;
  batch_number: string | null;
  sold_qty: number;
  already_returned: number;
  unit_price: number;
  line_total: number;
  return_qty: number;
  reason: string;
}

interface LoadedSale {
  id: string;
  invoice_number?: string;
  customer_name?: string | null;
  customer_id?: string | null;
  customer_phone?: string | null;
  net_amount?: number;
  created_at?: string;
  location_id?: string | null;
}

interface SelectedCustomer {
  id: string;
  name: string;
  phone?: string;
}

export default function SalesReturnPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [invoiceInput, setInvoiceInput] = useState('');
  const [loadedSale, setLoadedSale] = useState<LoadedSale | null>(null);
  const [lines, setLines] = useState<SaleLineRow[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState('');
  const [notes, setNotes] = useState('');
  const [lookupPending, setLookupPending] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<SelectedCustomer | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [invoicePopoverOpen, setInvoicePopoverOpen] = useState(false);
  const [invoicePickSearch, setInvoicePickSearch] = useState('');
  const [debouncedInvoicePick, setDebouncedInvoicePick] = useState('');

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: ['locations'],
    queryFn: () => apiClient.getLocations(true),
  });

  const { data: customerHits = [] } = useQuery({
    queryKey: ['customers-search', customerSearch],
    queryFn: () => apiClient.getCustomers(customerSearch.trim()),
    enabled: customerSearch.trim().length >= 2 && !!loadedSale,
  });

  useEffect(() => {
    if (locations.length > 0 && !selectedStoreId) {
      setSelectedStoreId(locations[0].id);
    }
  }, [locations, selectedStoreId]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedInvoicePick(invoicePickSearch), 300);
    return () => clearTimeout(t);
  }, [invoicePickSearch]);

  const invoicePickFrom = useMemo(() => format(subDays(new Date(), 365), 'yyyy-MM-dd'), []);

  const { data: invoicePickSales = [], isFetching: invoicePickLoading } = useQuery({
    queryKey: ['sales-invoice-pick', invoicePickFrom, debouncedInvoicePick],
    queryFn: () =>
      apiClient.getSales({
        from_date: invoicePickFrom,
        q: debouncedInvoicePick.trim() || undefined,
        limit: debouncedInvoicePick.trim() ? 80 : 120,
      }),
    enabled: invoicePopoverOpen,
    staleTime: 20_000,
  });

  const invoiceDone = !!loadedSale;
  const formActive = invoiceDone && !!selectedStoreId;

  const loadInvoice = useCallback(
    async (explicitInvoice?: string) => {
      const inv = (explicitInvoice !== undefined ? explicitInvoice : invoiceInput).trim();
      if (!inv) {
        toast.error('Choose or enter an invoice number');
        return;
      }
      if (explicitInvoice !== undefined) setInvoiceInput(inv);
      setLookupPending(true);
      try {
        const sale = await apiClient.getSaleByInvoice(inv);
        setLoadedSale({
          id: sale.id,
          invoice_number: sale.invoice_number,
          customer_name: sale.customer_name,
          customer_id: sale.customer_id,
          customer_phone: sale.customer_phone,
          net_amount: sale.net_amount,
          created_at: sale.created_at,
          location_id: sale.location_id,
        });
        if (sale.customer_id) {
          setSelectedCustomer({
            id: sale.customer_id,
            name: sale.customer_name || 'Customer',
            phone: sale.customer_phone || undefined,
          });
        } else if (sale.customer_name) {
          setSelectedCustomer({
            id: '',
            name: sale.customer_name,
            phone: sale.customer_phone || undefined,
          });
        } else {
          setSelectedCustomer(null);
        }
        setCustomerSearch('');
        if (sale.location_id && locations.some((l) => l.id === sale.location_id)) {
          setSelectedStoreId(sale.location_id);
        }
        const items = Array.isArray(sale.sale_items) ? sale.sale_items : [];
        setLines(
          items.map((si: Record<string, unknown>) => ({
            saleItemId: String(si.id),
            medicine_id: (si.medicine_id as string) ?? null,
            medicine_name: String(si.medicine_name || '—'),
            batch_number: (si.batch_number as string) ?? null,
            sold_qty: Number(si.quantity) || 0,
            already_returned: Number(si.already_returned) || 0,
            unit_price: Number(si.unit_price) || 0,
            line_total: Number(si.line_total) || 0,
            return_qty: 0,
            reason: '',
          }))
        );
        toast.success(`Loaded ${items.length} item${items.length === 1 ? '' : 's'}`);
      } catch (e: unknown) {
        setLoadedSale(null);
        setLines([]);
        setSelectedCustomer(null);
        const msg = e instanceof Error ? e.message : 'Invoice not found';
        toast.error(msg);
      } finally {
        setLookupPending(false);
      }
    },
    [invoiceInput, locations]
  );

  const updateLine = (saleItemId: string, patch: Partial<SaleLineRow>) => {
    setLines((prev) =>
      prev.map((row) => (row.saleItemId === saleItemId ? { ...row, ...patch } : row))
    );
  };

  const returnTotal = useMemo(() => {
    return lines.reduce((sum, row) => {
      const maxRet = Math.max(0, row.sold_qty - row.already_returned);
      const q = Math.min(Math.max(0, Math.floor(Number(row.return_qty) || 0)), maxRet);
      const sold = Number(row.sold_qty) || 0;
      const lineTot = Number(row.line_total) || 0;
      const lineRefund = sold > 0 ? (lineTot / sold) * q : 0;
      return sum + lineRefund;
    }, 0);
  }, [lines]);

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => apiClient.createSalesReturn(data),
    onSuccess: () => {
      toast.success('Sales return saved. Approve from the list to update stock and accounts.');
      queryClient.invalidateQueries({ queryKey: ['salesReturns'] });
      navigate('/stock/sales-returns/list');
    },
    onError: (error: unknown) => {
      const msg = error instanceof Error ? error.message : 'Could not save';
      toast.error(msg);
    },
  });

  const resetForm = () => {
    setInvoiceInput('');
    setLoadedSale(null);
    setLines([]);
    setNotes('');
    setSelectedCustomer(null);
    setCustomerSearch('');
    if (locations.length > 0) setSelectedStoreId(locations[0].id);
  };

  const submit = () => {
    const picked = lines.filter((r) => (Number(r.return_qty) || 0) > 0);
    if (picked.length === 0) {
      toast.error('Enter return quantity on at least one product row');
      return;
    }
    for (const row of picked) {
      const maxRet = Math.max(0, row.sold_qty - row.already_returned);
      const rq = Math.floor(Number(row.return_qty) || 0);
      if (rq > maxRet) {
        toast.error(
          `Return qty cannot exceed remaining qty for ${row.medicine_name} (max ${maxRet})`
        );
        return;
      }
      if (!row.medicine_id) {
        toast.error(
          `Missing product reference for ${row.medicine_name}. Reload the invoice or contact support.`
        );
        return;
      }
    }
    if (!selectedStoreId) {
      toast.error('Choose which store is receiving stock back');
      return;
    }

    const cid =
      selectedCustomer?.id && selectedCustomer.id.length > 0
        ? selectedCustomer.id
        : loadedSale?.customer_id ?? null;
    const cname = selectedCustomer?.name?.trim() || loadedSale?.customer_name || null;

    createMutation.mutate({
      customer_id: cid,
      customer_name: cname,
      sale_id: loadedSale?.id ?? null,
      store_id: selectedStoreId,
      notes: notes.trim() || null,
      items: picked.map((row) => ({
        medicine_id: row.medicine_id,
        sale_item_id: row.saleItemId,
        quantity: Math.floor(Number(row.return_qty)),
        unit_price: row.unit_price,
        reason: row.reason.trim() || 'Customer return',
      })),
    });
  };

  const customerNeedsLink =
    invoiceDone && selectedCustomer && !selectedCustomer.id && !!selectedCustomer.name;

  return (
    <MainLayout
      title="Sales Return Entry"
      subtitle="Load a sale invoice, confirm customer, enter return quantities, then save and approve from the list"
    >
      <div className="space-y-6">
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
          <div className="space-y-2 min-w-0">
            <Label className="text-xs sm:text-sm">Sale invoice *</Label>
            <Popover
              open={invoicePopoverOpen}
              onOpenChange={(open) => {
                setInvoicePopoverOpen(open);
                if (!open) setInvoicePickSearch('');
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  role="combobox"
                  aria-expanded={invoicePopoverOpen}
                  className="w-full justify-between font-normal h-10"
                  disabled={lookupPending}
                >
                  <span
                    className={cn(
                      'truncate text-sm',
                      !loadedSale && !invoiceInput.trim() && 'text-muted-foreground'
                    )}
                  >
                    {lookupPending
                      ? 'Loading invoice…'
                      : loadedSale?.invoice_number || invoiceInput.trim() || 'Search or choose invoice…'}
                  </span>
                  {lookupPending ? (
                    <Loader2 className="ml-2 h-4 w-4 shrink-0 animate-spin opacity-50" />
                  ) : (
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[min(100vw-2rem,480px)] p-0" align="start">
                <Command shouldFilter={false}>
                  <CommandInput
                    placeholder="Invoice #, customer name, or phone…"
                    value={invoicePickSearch}
                    onValueChange={setInvoicePickSearch}
                  />
                  <CommandList className="max-h-[300px]">
                    {invoicePickLoading && (
                      <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Loading sales…
                      </div>
                    )}
                    {!invoicePickLoading && invoicePickSales.length === 0 && (
                      <CommandEmpty>No invoices match in the last year.</CommandEmpty>
                    )}
                    {!invoicePickLoading && invoicePickSales.length > 0 && (
                      <CommandGroup heading="Recent sales">
                        {(invoicePickSales as Record<string, unknown>[]).map((sale) => {
                          const sid = String(sale.id ?? '');
                          const inv = String(sale.invoice_number ?? sale.invoiceNumber ?? '');
                          const created = sale.created_at
                            ? format(new Date(String(sale.created_at)), 'dd MMM yyyy HH:mm')
                            : null;
                          const total = Number(sale.grand_total ?? sale.net_amount ?? 0).toFixed(2);
                          const cust = (sale.customer_name as string) || 'Walk-in';
                          const phone = (sale.customer_phone as string) || '';
                          return (
                            <CommandItem
                              key={sid || inv}
                              value={`${inv} ${cust} ${phone}`}
                              onSelect={() => {
                                if (!inv) return;
                                void loadInvoice(inv);
                                setInvoicePopoverOpen(false);
                                setInvoicePickSearch('');
                              }}
                            >
                              <Check
                                className={cn(
                                  'mr-2 h-4 w-4 shrink-0',
                                  loadedSale?.id === sid ? 'opacity-100' : 'opacity-0'
                                )}
                              />
                              <div className="flex flex-col min-w-0">
                                <span className="truncate font-medium">{inv || '—'}</span>
                                <span className="truncate text-xs text-muted-foreground">
                                  {[cust, phone, created, `৳${total}`].filter(Boolean).join(' · ')}
                                </span>
                              </div>
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    )}
                    {invoicePickSearch.trim() &&
                      !invoicePickSales.some(
                        (s: Record<string, unknown>) =>
                          String(s.invoice_number ?? s.invoiceNumber ?? '')
                            .toLowerCase()
                            .trim() === invoicePickSearch.trim().toLowerCase()
                      ) && (
                        <CommandGroup heading="Exact invoice">
                          <CommandItem
                            value={`manual-${invoicePickSearch}`}
                            onSelect={() => {
                              void loadInvoice(invoicePickSearch.trim());
                              setInvoicePopoverOpen(false);
                              setInvoicePickSearch('');
                            }}
                          >
                            Load “{invoicePickSearch.trim()}”
                          </CommandItem>
                        </CommandGroup>
                      )}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
            <p className="text-xs text-muted-foreground">
              Click the field above to search recent sales or type an invoice number in the search
              box, then pick a row or choose Load for an exact match.
            </p>
          </div>

          <div className="space-y-2 min-w-0">
            <Label className="text-xs sm:text-sm">Store *</Label>
            <Select value={selectedStoreId || undefined} onValueChange={setSelectedStoreId}>
              <SelectTrigger className="h-10">
                <SelectValue placeholder="Select store" />
              </SelectTrigger>
              <SelectContent className="z-[100]">
                {locations.map((loc) => (
                  <SelectItem key={loc.id} value={loc.id}>
                    {loc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {loadedSale && (
          <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Invoice</p>
              <p className="font-semibold">{loadedSale.invoice_number || '—'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Customer on receipt</p>
              <p className="font-medium">{loadedSale.customer_name || 'Walk-in'}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Sale total</p>
              <p className="font-medium tabular-nums">৳{Number(loadedSale.net_amount ?? 0).toFixed(2)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Sold at</p>
              <p className="font-medium">
                {loadedSale.created_at
                  ? format(new Date(loadedSale.created_at), 'dd MMM yyyy, HH:mm')
                  : '—'}
              </p>
            </div>
          </div>
        )}

        <div
          className={cn(
            'border rounded-xl bg-card shadow-sm p-4 space-y-3',
            !invoiceDone && 'opacity-60'
          )}
        >
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-semibold text-sm">Returning customer</h3>
              <p className="text-xs text-muted-foreground">
                Filled from the invoice when possible. Search to change or link for accounts.
              </p>
            </div>
            {invoiceDone && selectedCustomer && (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => navigate('/accounts')}>
                  <ExternalLink className="h-3.5 w-3.5 mr-1" />
                  Accounts
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setSelectedCustomer(null)}>
                  <X className="h-3.5 w-3.5 mr-1" />
                  Clear
                </Button>
              </div>
            )}
          </div>

          {!invoiceDone && (
            <p className="text-xs text-muted-foreground">Load an invoice above to enable customer search.</p>
          )}

          {invoiceDone && selectedCustomer && (
            <div className="rounded-md border border-emerald-500/25 bg-emerald-500/5 px-3 py-2">
              <p className="text-xs text-muted-foreground">Customer for this return</p>
              <p className="font-semibold">{selectedCustomer.name}</p>
              {selectedCustomer.phone && (
                <p className="text-xs text-muted-foreground">{selectedCustomer.phone}</p>
              )}
              {customerNeedsLink && (
                <p className="text-xs text-amber-800 dark:text-amber-200 mt-1">
                  Name only on receipt — search below to link a saved customer for account history.
                </p>
              )}
            </div>
          )}

          {invoiceDone && !selectedCustomer && (
            <p className="text-xs text-amber-800 dark:text-amber-200">
              No customer on this sale — search below to attach someone for accounts tracking.
            </p>
          )}

          <div className="space-y-2">
            <Label htmlFor="cust-search" className="text-xs sm:text-sm">
              Search customer directory
            </Label>
            <Input
              id="cust-search"
              className="h-10"
              placeholder={invoiceDone ? 'Name or phone (min. 2 characters)' : 'Load invoice first…'}
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              disabled={!invoiceDone}
            />
            {invoiceDone && customerSearch.trim().length >= 2 && customerHits.length === 0 && (
              <p className="text-xs text-muted-foreground">No matches — try another spelling or phone.</p>
            )}
            {invoiceDone && customerSearch.trim().length >= 2 && customerHits.length > 0 && (
              <div className="max-h-40 overflow-auto rounded-md border bg-popover">
                {customerHits.map((c: { id: string; name: string; phone?: string }) => (
                  <button
                    key={c.id}
                    type="button"
                    className="flex w-full flex-col border-b border-border/50 px-3 py-2 text-left text-sm last:border-0 hover:bg-muted"
                    onClick={() => {
                      setSelectedCustomer({ id: c.id, name: c.name, phone: c.phone });
                      setCustomerSearch('');
                      toast.success('Customer selected');
                    }}
                  >
                    <span className="font-medium">{c.name}</span>
                    <span className="text-xs text-muted-foreground">{c.phone || 'No phone on file'}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <Label>Notes</Label>
          <Textarea
            placeholder="Optional internal note for staff…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            className="resize-y min-h-[72px]"
          />
        </div>

        <div
          className={cn(
            'border rounded-xl bg-card shadow-sm overflow-hidden',
            !formActive && 'opacity-60 pointer-events-none'
          )}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-4 py-3 border-b bg-muted/40">
            <div>
              <h3 className="font-semibold text-base">Return line items</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Enter return quantity per row for products the customer is sending back. “Max” is what
                remains after prior returns on this invoice.
              </p>
            </div>
          </div>

          <div className="border-t">
            {lines.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground px-4">
                <Package className="h-10 w-10 mx-auto mb-2 opacity-40" />
                <p className="font-medium text-foreground text-sm">No lines yet</p>
                <p className="text-xs mt-1 max-w-md mx-auto">
                  Load a sale invoice above — sold products will appear here for return entry.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent bg-muted/30">
                      <TableHead className="min-w-[140px]">Product</TableHead>
                      <TableHead>Batch</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Sold</TableHead>
                      <TableHead className="text-right whitespace-nowrap hidden sm:table-cell">
                        Prior returns
                      </TableHead>
                      <TableHead className="text-right whitespace-nowrap">Max</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Price</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Return qty</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Refund</TableHead>
                      <TableHead className="min-w-[100px]">Reason</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((row) => {
                      const maxReturnable = Math.max(0, row.sold_qty - row.already_returned);
                      const rq = Math.min(
                        Math.max(0, Math.floor(Number(row.return_qty) || 0)),
                        maxReturnable
                      );
                      const sold = Number(row.sold_qty) || 0;
                      const lineTot = Number(row.line_total) || 0;
                      const lineSum = sold > 0 ? (lineTot / sold) * rq : 0;
                      return (
                        <TableRow key={row.saleItemId}>
                          <TableCell className="text-sm font-medium">{row.medicine_name}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {row.batch_number || '—'}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-sm">{row.sold_qty}</TableCell>
                          <TableCell className="text-right tabular-nums text-sm hidden sm:table-cell">
                            {row.already_returned > 0 ? row.already_returned : '—'}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-sm font-medium">
                            {maxReturnable}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-sm">
                            ৳{Number(row.unit_price).toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right">
                            <Input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={maxReturnable}
                              disabled={maxReturnable <= 0}
                              title={
                                maxReturnable <= 0
                                  ? 'Nothing left to return on this line'
                                  : `Up to ${maxReturnable} units`
                              }
                              aria-label={`Return quantity for ${row.medicine_name}`}
                              className="ml-auto h-9 w-[4.5rem] text-right"
                              value={row.return_qty === 0 ? '' : row.return_qty}
                              onChange={(e) => {
                                const v = e.target.value;
                                if (v === '') {
                                  updateLine(row.saleItemId, { return_qty: 0 });
                                  return;
                                }
                                const n = parseInt(v, 10);
                                if (!Number.isFinite(n)) return;
                                updateLine(row.saleItemId, {
                                  return_qty: Math.min(Math.max(0, n), maxReturnable),
                                });
                              }}
                            />
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-sm text-muted-foreground">
                            ৳{lineSum.toFixed(2)}
                          </TableCell>
                          <TableCell>
                            <Input
                              placeholder="Optional"
                              className="h-9"
                              value={row.reason}
                              onChange={(e) =>
                                updateLine(row.saleItemId, { reason: e.target.value })
                              }
                            />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>

          {(lines.length > 0 || invoiceDone) && (
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3 px-4 py-3 border-t bg-muted/20">
              <div className="text-sm">
                <span className="text-muted-foreground">Lines with return: </span>
                <span className="font-semibold">{lines.filter((r) => (Number(r.return_qty) || 0) > 0).length}</span>
                <span className="text-muted-foreground mx-2">·</span>
                <span className="text-muted-foreground">Estimated refund: </span>
                <span className="font-semibold tabular-nums">৳{returnTotal.toFixed(2)}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={resetForm}>
                  Clear form
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/stock/sales-returns/list')}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={submit}
                  disabled={createMutation.isPending || lines.length === 0}
                >
                  {createMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Saving…
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4 mr-2" />
                      Save return
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>

        {lines.length === 0 && !invoiceDone && (
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={resetForm}>
              Clear form
            </Button>
            <Button type="button" variant="outline" onClick={() => navigate('/stock/sales-returns/list')}>
              Go to list
            </Button>
          </div>
        )}
      </div>
    </MainLayout>
  );
}

