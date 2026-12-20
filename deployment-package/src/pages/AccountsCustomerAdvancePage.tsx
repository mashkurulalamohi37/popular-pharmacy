import { Fragment, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { StepsPagination } from '@/components/ui/steps-pagination';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { apiClient } from '@/lib/api-client';
import {
  ArrowLeft,
  Banknote,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  PlusCircle,
  RefreshCw,
  Search,
  User,
  Loader2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAccountsEnabled } from '@/hooks/useAccountsEnabled';
import { Skeleton } from '@/components/ui/skeleton';
import { formatBackendDateTime } from '@/utils/dateTimeDisplay';
import { cn } from '@/lib/utils';

interface AdvanceSummaryRow {
  customer_id: string;
  customer_name: string;
  customer_phone?: string;
  customer_email?: string;
  advance_balance: number;
  receivable_due?: number;
}

interface AdvanceHistoryResponse {
  deposits: Array<{
    id: string;
    date?: string;
    created_at: string;
    amount: number;
    description?: string;
  }>;
  applications: Array<{
    id: string;
    sale_id: string;
    invoice_number?: string;
    created_at: string;
    amount: number;
    description?: string;
  }>;
}

function AdvanceHistoryPanel({
  history,
  loading,
}: {
  history: AdvanceHistoryResponse | null | undefined;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="px-4 py-4 space-y-2 border-t bg-muted/30">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  const fmt = (v: number | undefined | null) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return '৳0.00';
    return `৳${n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  };

  const deposits = [...(history?.deposits ?? [])].sort(
    (a, b) =>
      new Date(a.created_at || a.date || 0).getTime() -
      new Date(b.created_at || b.date || 0).getTime()
  );
  const applications = [...(history?.applications ?? [])].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  return (
    <div className="border-t bg-muted/30 px-4 py-4 space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
          Advance deposits
        </p>
        {deposits.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No separate deposit entries (balance may be from POS overpayment or migrated data).
          </p>
        ) : (
          <div className="rounded-md border bg-background overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="whitespace-nowrap">Date</TableHead>
                  <TableHead className="text-right whitespace-nowrap">Amount</TableHead>
                  <TableHead>Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deposits.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground text-sm tabular-nums">
                      {formatBackendDateTime(t.created_at || t.date, 'dd MMM yyyy, HH:mm')}
                    </TableCell>
                    <TableCell className="text-right font-semibold text-emerald-700 whitespace-nowrap tabular-nums">
                      +{fmt(t.amount)}
                    </TableCell>
                    <TableCell className="text-sm max-w-md break-words">{t.description || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
          Applied to invoices (reduces advance)
        </p>
        {applications.length === 0 ? (
          <p className="text-sm text-muted-foreground">No advance applied to sales yet.</p>
        ) : (
          <div className="rounded-md border bg-background overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="whitespace-nowrap">Date</TableHead>
                  <TableHead className="text-right whitespace-nowrap">Applied</TableHead>
                  <TableHead>Detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {applications.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground text-sm tabular-nums">
                      {formatBackendDateTime(t.created_at, 'dd MMM yyyy, HH:mm')}
                    </TableCell>
                    <TableCell className="text-right font-medium text-amber-800 whitespace-nowrap tabular-nums">
                      {fmt(t.amount)}
                    </TableCell>
                    <TableCell className="text-sm max-w-md break-words">
                      {t.description || t.invoice_number || '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}

const AccountsCustomerAdvancePage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { enabled: accountsEnabled } = useAccountsEnabled();
  const [depositOpen, setDepositOpen] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [expandedCustomerId, setExpandedCustomerId] = useState<string | null>(null);

  const { data: summary = [], isLoading, refetch } = useQuery<AdvanceSummaryRow[]>({
    queryKey: ['customerAdvanceSummary'],
    queryFn: () => apiClient.getCustomerAdvanceSummary(),
    enabled: accountsEnabled,
  });

  const { data: customers = [], isLoading: customersLoading } = useQuery({
    queryKey: ['customers'],
    queryFn: () => apiClient.getCustomers(),
    enabled: accountsEnabled && depositOpen,
  });

  const {
    data: expandedHistory,
    isLoading: expandedHistoryLoading,
    isFetching: expandedHistoryFetching,
  } = useQuery({
    queryKey: ['customerAdvanceHistory', expandedCustomerId],
    queryFn: () => apiClient.getCustomerAdvanceHistory(expandedCustomerId as string),
    enabled: accountsEnabled && !!expandedCustomerId,
  });

  const breakdownLoading = !!expandedCustomerId && (expandedHistoryLoading || expandedHistoryFetching);

  const sortedCustomers = useMemo(
    () =>
      [...(customers as { id: string; name: string; phone?: string; email?: string }[])].sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' })
      ),
    [customers]
  );

  const filteredPickerCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return sortedCustomers;
    return sortedCustomers.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q)
    );
  }, [sortedCustomers, customerQuery]);

  const selectedCustomerForDeposit = useMemo(
    () => sortedCustomers.find((c) => c.id === customerId) ?? null,
    [sortedCustomers, customerId]
  );

  const filteredAccounts = useMemo(() => {
    if (!searchTerm.trim()) return summary;
    const lower = searchTerm.toLowerCase();
    return summary.filter(
      (a) =>
        (a.customer_name || '').toLowerCase().includes(lower) ||
        (a.customer_phone || '').toLowerCase().includes(lower) ||
        (a.customer_email || '').toLowerCase().includes(lower)
    );
  }, [summary, searchTerm]);

  const totalPages = Math.ceil(filteredAccounts.length / itemsPerPage) || 1;
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedAccounts = filteredAccounts.slice(startIndex, startIndex + itemsPerPage);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm]);

  const formatCurrency = (value: number | undefined | null) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return '৳0.00';
    return `৳${n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  };

  const totalAdvancePool = useMemo(
    () => summary.reduce((s, a) => s + (a.advance_balance ?? 0), 0),
    [summary]
  );

  const mutation = useMutation({
    mutationFn: () =>
      apiClient.postCustomerAdvanceDeposit({
        customer_id: customerId,
        amount: parseFloat(amount),
        notes: notes.trim() || undefined,
      }),
    onSuccess: (data) => {
      const applied = (data as { advance_applied_to_sales?: number })?.advance_applied_to_sales ?? 0;
      if (applied > 0) {
        toast.success(
          `Advance recorded. ৳${applied.toFixed(2)} was applied to unpaid sales (oldest first).`
        );
      } else {
        toast.success('Customer advance recorded. Cash and advance balance updated.');
      }
      setDepositOpen(false);
      setCustomerId('');
      setAmount('');
      setNotes('');
      queryClient.invalidateQueries({ queryKey: ['customerAdvanceSummary'] });
      queryClient.invalidateQueries({ queryKey: ['customerAdvanceHistory'] });
      queryClient.invalidateQueries({ queryKey: ['customerDues'] });
      queryClient.invalidateQueries({ queryKey: ['accountsSummary'] });
      queryClient.invalidateQueries({ queryKey: ['accountTransactions'] });
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to record advance');
    },
  });

  const depositCustomerRow = useMemo(
    () => summary.find((r) => r.customer_id === customerId),
    [summary, customerId]
  );

  const { data: depositContext, isFetching: depositContextFetching } = useQuery({
    queryKey: ['depositCustomerContext', customerId],
    queryFn: async () => {
      const [adv, due] = await Promise.all([
        apiClient.getCustomerAdvanceBalance(customerId),
        apiClient.getCustomerOutstandingSalesDue(customerId),
      ]);
      return {
        advance_balance: adv.advance_balance,
        receivable_due: due.total_due,
      };
    },
    enabled: accountsEnabled && depositOpen && !!customerId,
  });

  const displayAdvance =
    depositCustomerRow?.advance_balance ?? depositContext?.advance_balance ?? 0;
  const displayReceivable =
    depositCustomerRow?.receivable_due ?? depositContext?.receivable_due ?? 0;
  const depositContextLoading = !!customerId && depositContextFetching && !depositCustomerRow;

  const openDepositDialog = (preselectCustomerId?: string) => {
    setCustomerId(preselectCustomerId || '');
    setCustomerQuery('');
    setCustomerPickerOpen(false);
    setAmount('');
    setNotes('');
    setDepositOpen(true);
  };

  const handleSubmitDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(amount);
    if (!customerId) {
      toast.error('Select a customer');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error('Enter a valid amount greater than zero');
      return;
    }
    mutation.mutate();
  };

  return (
    <MainLayout
      title="Customer advance"
      subtitle="Prepaid deposits; advance auto-applies to unpaid sales (oldest due first)"
    >
      <div className="space-y-6">
        <Button
          variant="ghost"
          size="sm"
          className="w-fit -ml-2 text-muted-foreground"
          onClick={() => navigate('/accounts')}
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to accounts
        </Button>

        <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4 min-w-0">
            <div className="p-3 rounded-full bg-primary/10 shrink-0">
              <Banknote className="h-7 w-7 text-primary" aria-hidden />
            </div>
            <div className="space-y-2.5 min-w-0 pt-0.5">
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Customer advance</h1>
              <p className="text-muted-foreground text-sm sm:text-base leading-relaxed max-w-2xl">
                Only customers who currently hold prepaid advance are listed. Record new deposits with the
                button below; advance applies to unpaid sales automatically (oldest due first), including
                POS invoices.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button variant="default" size="sm" className="whitespace-nowrap" onClick={() => openDepositDialog()}>
              <PlusCircle className="h-4 w-4 mr-2" />
              Record advance deposit
            </Button>
            <Button variant="outline" size="sm" className="whitespace-nowrap gap-2" onClick={() => refetch()}>
              <RefreshCw className="h-4 w-4" />
              Refresh
            </Button>
          </div>
        </div>

        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="pt-6">
            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <p className="text-sm text-muted-foreground">Total advance on deposit</p>
                <p className="text-2xl font-bold text-emerald-700">{formatCurrency(totalAdvancePool)}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Customers with advance on hand</p>
                <p className="text-2xl font-bold">{summary.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Customers with advance balance</CardTitle>
                <CardDescription>
                  {isLoading ? 'Loading…' : `${filteredAccounts.length} customer(s) with prepaid advance`}
                </CardDescription>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search name, phone…"
                  className="pl-9"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : paginatedAccounts.length > 0 ? (
              <>
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Customer</TableHead>
                        <TableHead>Phone</TableHead>
                        <TableHead className="text-right">Advance balance</TableHead>
                        <TableHead className="text-right">Receivable (due)</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedAccounts.map((row) => {
                        const isOpen = expandedCustomerId === row.customer_id;
                        return (
                          <Fragment key={row.customer_id}>
                            <TableRow>
                              <TableCell className="font-medium">
                                <div className="flex items-center gap-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                                    aria-expanded={isOpen}
                                    aria-label={isOpen ? 'Hide advance history' : 'Show advance history'}
                                    onClick={() =>
                                      setExpandedCustomerId((id) =>
                                        id === row.customer_id ? null : row.customer_id
                                      )
                                    }
                                  >
                                    {isOpen ? (
                                      <ChevronDown className="h-4 w-4" aria-hidden />
                                    ) : (
                                      <ChevronRight className="h-4 w-4" aria-hidden />
                                    )}
                                  </Button>
                                  <User className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden />
                                  <span>{row.customer_name || '—'}</span>
                                </div>
                              </TableCell>
                              <TableCell>{row.customer_phone || '—'}</TableCell>
                              <TableCell className="text-right font-semibold text-emerald-700 tabular-nums">
                                {formatCurrency(row.advance_balance ?? 0)}
                              </TableCell>
                              <TableCell className="text-right text-red-600 tabular-nums">
                                {formatCurrency(row.receivable_due ?? 0)}
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => openDepositDialog(row.customer_id)}
                                >
                                  <PlusCircle className="h-4 w-4 mr-1" />
                                  Deposit
                                </Button>
                              </TableCell>
                            </TableRow>
                            {isOpen && (
                              <TableRow className="hover:bg-muted/30 bg-muted/20">
                                <TableCell colSpan={5} className="p-0">
                                  <AdvanceHistoryPanel
                                    history={expandedHistory}
                                    loading={breakdownLoading}
                                  />
                                </TableCell>
                              </TableRow>
                            )}
                          </Fragment>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                {totalPages > 1 && (
                  <div className="mt-4 flex justify-center">
                    <StepsPagination
                      currentPage={currentPage}
                      totalPages={totalPages}
                      onPageChange={setCurrentPage}
                    />
                  </div>
                )}
              </>
            ) : (
              <div className="py-12 text-center text-muted-foreground">
                <Banknote className="h-12 w-12 mx-auto mb-4 opacity-40" />
                <p>
                  {searchTerm
                    ? 'No customers match your search.'
                    : 'No customers have an advance balance right now.'}
                </p>
                <p className="text-sm mt-2">Use Record advance deposit to add prepaid advance for a customer.</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Dialog
          open={depositOpen}
          onOpenChange={(open) => {
            setDepositOpen(open);
            if (!open) {
              setCustomerId('');
              setCustomerQuery('');
              setCustomerPickerOpen(false);
              setAmount('');
              setNotes('');
            }
          }}
        >
          <DialogContent className="sm:max-w-lg p-0 gap-0 overflow-hidden">
            <DialogHeader className="px-6 pt-6 pb-4 border-b bg-muted/30 shrink-0">
              <div className="flex items-start gap-3 pr-6">
                <div className="p-2.5 rounded-full bg-primary/10 shrink-0 mt-0.5">
                  <Banknote className="h-5 w-5 text-primary" aria-hidden />
                </div>
                <div className="min-w-0 space-y-1">
                  <DialogTitle className="text-xl leading-snug">Record advance deposit</DialogTitle>
                  <DialogDescription className="text-left font-normal leading-relaxed">
                    Cash received as prepaid advance. Posts to the customer ledger and increases
                    business cash (same as a customer payment). Unpaid sales are paid from advance
                    automatically (oldest due first).
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <form onSubmit={handleSubmitDeposit} className="flex flex-col min-h-0">
              <div className="px-6 py-5 space-y-5">
              <div className="space-y-2">
                <Label htmlFor="advance-customer-combo">Customer *</Label>
                <Popover
                  open={customerPickerOpen}
                  onOpenChange={(open) => {
                    setCustomerPickerOpen(open);
                    if (open) setCustomerQuery('');
                  }}
                >
                  <PopoverTrigger asChild>
                    <Button
                      id="advance-customer-combo"
                      type="button"
                      variant="outline"
                      role="combobox"
                      aria-expanded={customerPickerOpen}
                      disabled={customersLoading}
                      className="w-full justify-between h-11 font-normal"
                    >
                      {customersLoading ? (
                        <span className="text-muted-foreground">Loading customers…</span>
                      ) : selectedCustomerForDeposit ? (
                        <span className="flex min-w-0 items-center gap-2 text-left">
                          <User className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                          <span className="truncate font-medium">{selectedCustomerForDeposit.name}</span>
                          {selectedCustomerForDeposit.phone ? (
                            <span className="shrink-0 text-muted-foreground text-sm">
                              ({selectedCustomerForDeposit.phone})
                            </span>
                          ) : null}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Search or select customer…</span>
                      )}
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" aria-hidden />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[min(calc(100vw-2rem),28rem)] p-0" align="start" sideOffset={4}>
                    <Command shouldFilter={false}>
                      <CommandInput
                        placeholder="Search by name, phone, or email…"
                        value={customerQuery}
                        onValueChange={setCustomerQuery}
                      />
                      <CommandList className="max-h-64">
                        <CommandEmpty>
                          {customersLoading
                            ? 'Loading…'
                            : sortedCustomers.length === 0
                              ? 'No customers found in the system.'
                              : 'No customers match your search.'}
                        </CommandEmpty>
                        <CommandGroup>
                          {filteredPickerCustomers.map((c) => (
                            <CommandItem
                              key={c.id}
                              value={`${c.id} ${c.name} ${c.phone || ''} ${c.email || ''}`}
                              onSelect={() => {
                                setCustomerId(c.id);
                                setCustomerPickerOpen(false);
                                setCustomerQuery('');
                              }}
                              className="cursor-pointer"
                            >
                              <div className="flex w-full items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="truncate font-medium">{c.name}</div>
                                  {(c.phone || c.email) && (
                                    <div className="truncate text-xs text-muted-foreground">
                                      {[c.phone, c.email].filter(Boolean).join(' · ')}
                                    </div>
                                  )}
                                </div>
                                <Check
                                  className={cn(
                                    'h-4 w-4 shrink-0',
                                    customerId === c.id ? 'opacity-100' : 'opacity-0'
                                  )}
                                  aria-hidden
                                />
                              </div>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>

                {customerId && (
                  <Card className="shadow-sm border-primary/10 bg-primary/[0.03]">
                    <CardContent className="p-4 sm:p-5">
                      {depositContextLoading ? (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground py-1">
                          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                          Loading customer balances…
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <p className="text-xs text-muted-foreground">Current advance</p>
                            <p className="text-xl font-semibold tabular-nums text-emerald-700 mt-0.5">
                              {formatCurrency(displayAdvance)}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">Receivable (due)</p>
                            <p
                              className={cn(
                                'text-xl font-semibold tabular-nums mt-0.5',
                                displayReceivable > 0 ? 'text-red-600' : 'text-muted-foreground'
                              )}
                            >
                              {formatCurrency(displayReceivable)}
                            </p>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {customerId && displayReceivable > 0 && (
                  <div className="rounded-lg border border-sky-200 bg-sky-50/80 px-4 py-3 text-sm text-sky-950">
                    <p className="font-medium mb-1">Automatic allocation</p>
                    <p className="text-xs leading-relaxed text-sky-900/90">
                      After you save, this deposit (and any existing advance) can be applied to unpaid
                      POS/sales invoices automatically, starting with the oldest due first.
                    </p>
                  </div>
                )}

              <div className="space-y-2">
                <Label htmlFor="adv-amt">Amount received (৳) *</Label>
                <Input
                  id="adv-amt"
                  className="h-11 text-base tabular-nums"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="adv-notes">Notes (optional)</Label>
                <Textarea
                  id="adv-notes"
                  className="resize-none"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Advance for medicine order"
                />
              </div>
              </div>

              <DialogFooter className="px-6 py-4 border-t bg-muted/20 gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  disabled={mutation.isPending}
                  onClick={() => setDepositOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" className="h-11 min-w-[120px]" disabled={mutation.isPending}>
                  {mutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Saving…
                    </>
                  ) : (
                    'Save advance'
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
};

export default AccountsCustomerAdvancePage;
