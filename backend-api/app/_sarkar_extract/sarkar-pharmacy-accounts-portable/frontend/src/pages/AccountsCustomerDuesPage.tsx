import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { apiClient, CustomerDue, CustomerLedgerResponse, type Customer } from '@/integrations/api/client';
import { ArrowLeft, DollarSign, RefreshCw, User, Users, History, Search, PlusCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { formatBackendDateTime } from '@/utils/dateTimeDisplay';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useState, useMemo, useEffect } from 'react';
import PaymentForm from '@/components/accounts/PaymentForm';
import { toast } from 'sonner';

const AccountsCustomerDuesPage = () => {
  const navigate = useNavigate();
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerDue | null>(null);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [ledgerDialogOpen, setLedgerDialogOpen] = useState(false);
  const [ledger, setLedger] = useState<CustomerLedgerResponse | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [openingOpen, setOpeningOpen] = useState(false);
  const [openingCustomerId, setOpeningCustomerId] = useState('');
  const [openingAmount, setOpeningAmount] = useState('');
  const [openingNotes, setOpeningNotes] = useState('');
  const [openingSubmitting, setOpeningSubmitting] = useState(false);

  const { data: customerDues, isLoading, refetch } = useQuery<CustomerDue[]>({
    queryKey: ['customerDues'],
    queryFn: () => apiClient.getCustomerDues(),
  });

  const { data: customersForOpening = [] } = useQuery<Customer[]>({
    queryKey: ['customers', 'opening-due'],
    queryFn: () => apiClient.getCustomers(),
    enabled: openingOpen,
  });

  const queryClient = useQueryClient();

  // Filter and paginate customer dues
  const filteredDues = useMemo(() => {
    if (!customerDues) return [];
    if (!searchTerm.trim()) return customerDues;
    
    const lower = searchTerm.toLowerCase();
    return customerDues.filter((due) =>
      (due.customer_name || '').toLowerCase().includes(lower) ||
      (due.customer_phone || '').toLowerCase().includes(lower) ||
      String(due.total_due ?? '').includes(lower) ||
      String(due.advance_balance ?? '').includes(lower)
    );
  }, [customerDues, searchTerm]);

  const totalPages = Math.ceil(filteredDues.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedDues = filteredDues.slice(startIndex, endIndex);

  // Reset to page 1 when search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm]);

  const formatCurrency = (amount: number) => {
    return `৳${amount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  };

  const formatCurrencyValue = (value: number | undefined | null) => {
    if (value === null || value === undefined || isNaN(value) || !isFinite(value)) {
      return '৳0.00';
    }
    return `৳${Number(value).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  };

  const handleRecordPayment = (customer: CustomerDue) => {
    setSelectedCustomer(customer);
    setPaymentDialogOpen(true);
  };

  const handlePaymentSuccess = () => {
    setPaymentDialogOpen(false);
    setSelectedCustomer(null);
    queryClient.invalidateQueries({ queryKey: ['accountsSummary'] });
    queryClient.invalidateQueries({ queryKey: ['accountTransactions'] });
    refetch();
  };

  const handleSubmitOpeningDue = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(openingAmount);
    if (!openingCustomerId) {
      toast.error('Select a customer');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error('Enter a valid amount greater than zero');
      return;
    }
    setOpeningSubmitting(true);
    try {
      await apiClient.postCustomerOpeningDue({
        customer_id: openingCustomerId,
        amount: amt,
        notes: openingNotes.trim() || undefined,
      });
      toast.success('Opening balance recorded');
      setOpeningOpen(false);
      setOpeningCustomerId('');
      setOpeningAmount('');
      setOpeningNotes('');
      refetch();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setOpeningSubmitting(false);
    }
  };

  const handleOpenLedger = async (customer: CustomerDue) => {
    try {
      setSelectedCustomer(customer);
      setLedgerLoading(true);
      setLedgerDialogOpen(true);
      const response = await apiClient.getCustomerLedger(customer.customer_id);
      setLedger(response);
    } catch (error: any) {
      console.error('Error fetching ledger:', error);
      toast.error(error?.message || 'Failed to load customer ledger');
    } finally {
      setLedgerLoading(false);
    }
  };

  const totalNetOwed =
    customerDues?.reduce((sum, due) => sum + (due.net_owed ?? due.total_due), 0) || 0;
  const totalAdvancePool =
    customerDues?.reduce((sum, due) => sum + (due.advance_balance ?? 0), 0) || 0;

  return (
    <div className="space-y-6 p-6 md:p-8">
      <div className="flex flex-col gap-6">
        <Button variant="ghost" size="sm" className="w-fit -ml-2 text-muted-foreground" onClick={() => navigate('/accounts')}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back
        </Button>

        <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4 min-w-0">
            <div className="p-3 rounded-full bg-primary/10 shrink-0">
              <Users className="h-7 w-7 text-primary" aria-hidden />
            </div>
            <div className="space-y-2.5 min-w-0 pt-0.5">
              <h1 className="text-3xl font-bold tracking-tight">Customer Dues</h1>
              <p className="text-muted-foreground text-base leading-relaxed max-w-2xl">
                Gross due, prepaid advance, and net position.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 lg:pl-4">
            <Button variant="default" size="sm" onClick={() => setOpeningOpen(true)} className="whitespace-nowrap">
              <PlusCircle className="h-4 w-4 mr-2" />
              Opening balance
            </Button>
            <Button variant="outline" size="sm" onClick={() => refetch()} className="whitespace-nowrap gap-2">
              <RefreshCw className="h-4 w-4" />
              Refresh
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={openingOpen} onOpenChange={setOpeningOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record opening customer due</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmitOpeningDue} className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Use this for balances carried over from before go-live (no invoice in the system). Amounts add to Customer Dues and the customer ledger.
            </p>
            <div className="space-y-2">
              <Label>Customer</Label>
              <Select value={openingCustomerId} onValueChange={setOpeningCustomerId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select customer" />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {[...customersForOpening]
                    .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
                    .map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                        {c.phone ? ` — ${c.phone}` : ''}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="opening-amt">Amount owed (৳)</Label>
              <Input
                id="opening-amt"
                type="number"
                min="0"
                step="0.01"
                value={openingAmount}
                onChange={(e) => setOpeningAmount(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="opening-notes">Notes (optional)</Label>
              <Textarea
                id="opening-notes"
                value={openingNotes}
                onChange={(e) => setOpeningNotes(e.target.value)}
                placeholder="e.g. Legacy ledger balance as of …"
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpeningOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={openingSubmitting}>
                {openingSubmitting ? 'Saving…' : 'Save'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Summary Card */}
      <Card>
        <CardHeader>
          <CardTitle>Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-sm text-muted-foreground">Net owed (after advance)</p>
              <p className="text-2xl font-bold text-red-600">{formatCurrency(totalNetOwed)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Advance on deposit</p>
              <p className="text-2xl font-bold text-emerald-700">{formatCurrency(totalAdvancePool)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Customers listed</p>
              <p className="text-2xl font-bold">{customerDues?.length || 0}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Open invoices (count)</p>
              <p className="text-2xl font-bold">
                {customerDues?.reduce((sum, due) => sum + due.invoice_count, 0) || 0}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Customer Dues Table */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Customer dues and advance</CardTitle>
              <CardDescription>
                {customerDues
                  ? `${filteredDues.length} of ${customerDues.length} customer(s) with due and/or advance`
                  : 'Loading...'}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search customers..."
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="pl-10 w-64"
                />
              </div>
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
          ) : paginatedDues && paginatedDues.length > 0 ? (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Customer Name</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead className="text-right">Gross due</TableHead>
                      <TableHead className="text-right">Advance</TableHead>
                      <TableHead className="text-right">Net owed</TableHead>
                      <TableHead className="text-right">Credit</TableHead>
                      <TableHead>Invoices</TableHead>
                      <TableHead>Last Payment</TableHead>
                      <TableHead>Last Sale</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedDues.map((due) => (
                    <TableRow key={due.customer_id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          <User className="h-4 w-4 text-muted-foreground" />
                          {due.customer_name}
                        </div>
                      </TableCell>
                      <TableCell>{due.customer_phone || 'N/A'}</TableCell>
                      <TableCell className="text-right">
                        <span className="font-semibold text-red-600">{formatCurrency(due.total_due)}</span>
                      </TableCell>
                      <TableCell className="text-right text-emerald-700">
                        {formatCurrency(due.advance_balance ?? 0)}
                      </TableCell>
                      <TableCell className="text-right">
                        <span className="font-semibold text-red-600">
                          {formatCurrency(due.net_owed ?? due.total_due)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right text-emerald-700">
                        {formatCurrency(due.credit_balance ?? 0)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{due.invoice_count}</Badge>
                      </TableCell>
                      <TableCell>
                        {due.last_payment_date
                          ? formatBackendDateTime(due.last_payment_date, 'dd MMM yyyy')
                          : 'Never'}
                      </TableCell>
                      <TableCell>
                        {due.last_sale_date
                          ? formatBackendDateTime(due.last_sale_date, 'dd MMM yyyy')
                          : 'N/A'}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2 flex-wrap">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenLedger(due)}
                          >
                            <History className="h-4 w-4 mr-2" />
                            View Ledger
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => handleRecordPayment(due)}
                            disabled={(due.net_owed ?? due.total_due) <= 0}
                          >
                            <DollarSign className="h-4 w-4 mr-2" />
                            Record Payment
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {totalPages > 1 && (
                <div className="mt-4 flex items-center justify-between">
                  <div className="text-sm text-muted-foreground">
                    Showing {startIndex + 1} to {Math.min(endIndex, filteredDues.length)} of {filteredDues.length} customers
                  </div>
                  <Pagination>
                    <PaginationContent>
                      <PaginationItem>
                        <PaginationPrevious
                          onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                          className={currentPage === 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                        />
                      </PaginationItem>
                      {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                        <PaginationItem key={page}>
                          <PaginationLink
                            onClick={() => setCurrentPage(page)}
                            isActive={currentPage === page}
                            className="cursor-pointer"
                          >
                            {page}
                          </PaginationLink>
                        </PaginationItem>
                      ))}
                      <PaginationItem>
                        <PaginationNext
                          onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                          className={currentPage === totalPages ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                        />
                      </PaginationItem>
                    </PaginationContent>
                  </Pagination>
                </div>
              )}
            </>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              <User className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>
                {searchTerm
                  ? 'No customers found matching your search.'
                  : 'No customers with outstanding dues or advance on deposit.'}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Payment Dialog */}
      <Dialog open={paymentDialogOpen} onOpenChange={setPaymentDialogOpen}>
        <DialogContent className="max-w-3xl w-[90vw] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold">Record Payment</DialogTitle>
          </DialogHeader>
          {selectedCustomer && (
              <PaymentForm
              customerId={selectedCustomer.customer_id}
              customerName={selectedCustomer.customer_name}
              maxAmount={selectedCustomer.net_owed ?? selectedCustomer.total_due}
              onSuccess={handlePaymentSuccess}
              onCancel={() => {
                setPaymentDialogOpen(false);
                setSelectedCustomer(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Ledger Dialog */}
      <Dialog open={ledgerDialogOpen} onOpenChange={(open) => {
        setLedgerDialogOpen(open);
        if (!open) {
          setLedger(null);
          setSelectedCustomer(null);
        }
      }}>
        <DialogContent className="max-w-6xl w-[min(96vw,72rem)] max-h-[92vh] flex flex-col gap-0 p-0 overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-3 shrink-0 border-b bg-muted/30">
            <DialogTitle className="text-xl sm:text-2xl pr-8">
              Ledger — {selectedCustomer?.customer_name || 'Customer'}
            </DialogTitle>
          </DialogHeader>
          {ledgerLoading ? (
            <div className="py-12 text-center text-muted-foreground px-6">Loading ledger...</div>
          ) : ledger && ledger.customer ? (
            <div className="flex flex-col flex-1 min-h-0 overflow-hidden px-6 pb-6 pt-4 gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Net balance (due)</p>
                    <p className={`text-2xl font-semibold ${ledger.customer?.balance && ledger.customer.balance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                      {formatCurrencyValue(ledger.customer?.balance || 0)}
                    </p>
                    {ledger.customer.gross_due != null &&
                      Math.abs(ledger.customer.gross_due - (ledger.customer.balance ?? 0)) > 0.001 && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Gross receivable (before netting advance): {formatCurrencyValue(ledger.customer.gross_due)}
                      </p>
                    )}
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Advance on deposit</p>
                    <p className="text-2xl font-semibold text-emerald-700">
                      {formatCurrencyValue(ledger.customer?.advance_balance ?? 0)}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Total transactions</p>
                    <p className="text-2xl font-semibold">{ledger.transactions?.length ?? 0}</p>
                  </CardContent>
                </Card>
              </div>
              {ledger.transactions && ledger.transactions.length > 0 ? (
                <div className="min-h-0 flex-1 flex flex-col rounded-md border bg-card overflow-hidden">
                  <div className="overflow-auto max-h-[min(52vh,520px)] overscroll-contain">
                    <Table className="min-w-[880px] text-sm">
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm whitespace-nowrap w-[150px] border-b font-semibold">
                            {'Date & time'}
                          </TableHead>
                          <TableHead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm whitespace-nowrap w-[140px] border-b font-semibold">
                            Type
                          </TableHead>
                          <TableHead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm whitespace-nowrap w-[130px] border-b font-semibold">
                            Reference
                          </TableHead>
                          <TableHead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm min-w-[220px] border-b font-semibold">
                            Description
                          </TableHead>
                          <TableHead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm text-right whitespace-nowrap w-[120px] border-b font-semibold">
                            Amount
                          </TableHead>
                          <TableHead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm text-right whitespace-nowrap w-[130px] border-b font-semibold">
                            Net due
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {ledger.transactions.map((transaction) => {
                          const isAllocation =
                            transaction.transaction_type === 'PAYMENT_ALLOCATION' ||
                            transaction.transaction_type === 'ADVANCE_PAYMENT';
                          const isAdvancePool =
                            transaction.transaction_type === 'advance_deposit' ||
                            transaction.transaction_type === 'advance_allocation';
                          const netAfter =
                            transaction.net_balance_after != null && transaction.net_balance_after !== undefined
                              ? transaction.net_balance_after
                              : transaction.balance_after || 0;
                          return (
                          <TableRow key={transaction.id} className={isAllocation || isAdvancePool ? 'bg-blue-50/80' : ''}>
                            <TableCell className="whitespace-nowrap align-top text-muted-foreground tabular-nums">
                              {formatBackendDateTime(transaction.created_at, 'dd MMM yyyy, HH:mm')}
                            </TableCell>
                            <TableCell className="align-top">
                              {isAllocation ? (
                                <Badge variant="outline" className="bg-blue-100 text-blue-800 whitespace-nowrap">
                                  {transaction.transaction_type === 'PAYMENT_ALLOCATION' ? 'Allocation' : 'Advance'}
                                </Badge>
                              ) : isAdvancePool ? (
                                <Badge variant="outline" className="bg-emerald-100 text-emerald-900 whitespace-nowrap">
                                  {transaction.transaction_type === 'advance_deposit' ? 'Advance deposit' : 'Advance applied'}
                                </Badge>
                              ) : (
                                <span className="capitalize">{transaction.transaction_type.replace(/_/g, ' ')}</span>
                              )}
                            </TableCell>
                            <TableCell className="align-top font-mono text-xs sm:text-sm break-all max-w-[160px]">
                              {transaction.reference_id || '—'}
                            </TableCell>
                            <TableCell className={`align-top break-words max-w-[min(360px,40vw)] ${isAllocation ? 'font-medium' : ''}`}>
                              {transaction.description || '—'}
                            </TableCell>
                            <TableCell className={`text-right align-top whitespace-nowrap tabular-nums font-medium ${transaction.amount < 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                              {transaction.amount < 0 ? '-' : ''}{formatCurrencyValue(Math.abs(transaction.amount))}
                            </TableCell>
                            <TableCell className="text-right align-top whitespace-nowrap tabular-nums text-muted-foreground font-medium px-4">
                              {formatCurrencyValue(netAfter)}
                            </TableCell>
                          </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No ledger lines for this customer yet.</p>
              )}
              <p className="text-xs text-muted-foreground shrink-0">
                Rows are newest first. &quot;Net due&quot; is amount owed after prepaid advance at that point in time (chronological order).
              </p>
            </div>
          ) : (
            <div className="py-12 text-center text-muted-foreground px-6">
              No ledger data available.
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AccountsCustomerDuesPage;

