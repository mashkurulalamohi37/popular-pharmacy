import { useQuery } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TablePaginationBar } from '@/components/ui/table-pagination-bar';
import { useListPagination } from '@/hooks/useListPagination';
import { apiClient } from '@/lib/api-client';
import { ArrowLeft, DollarSign, RefreshCw, User, History } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Fragment, useState } from 'react';
import PaymentForm from '@/components/accounts/PaymentForm';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';
import { useAccountsEnabled } from '@/hooks/useAccountsEnabled';
import { AccountsTenantGate } from '@/components/accounts/AccountsTenantGate';

interface CustomerDue {
  customer_id: string;
  customer_name: string;
  customer_phone: string;
  total_due: number;
  invoice_count: number;
  last_payment_date?: string;
  last_sale_date?: string;
}

interface CustomerLedger {
  customer: {
    customer_id: string;
    customer_name: string;
    balance: number;
  };
  transactions: Array<{
    id: string;
    date: string;
    created_at: string;
    transaction_type: string;
    amount: number;
    description: string;
    reference_id?: string;
  }>;
}

const AccountsCustomerDuesPage = () => {
  const navigate = useNavigate();
  const { enabled } = useAccountsEnabled();
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerDue | null>(null);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [ledgerDialogOpen, setLedgerDialogOpen] = useState(false);
  const [ledger, setLedger] = useState<CustomerLedger | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);

  const { data: customerDues, isLoading, refetch } = useQuery<CustomerDue[]>({
    queryKey: ['customerDues'],
    queryFn: () => apiClient.getCustomerDues(),
    enabled,
  });

  const duesList = customerDues ?? [];
  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: pageDues,
    totalCount: duesListCount,
    showingFrom,
    showingTo,
  } = useListPagination(duesList, 10, [customerDues?.length]);

  const formatCurrency = (amount: number | undefined | null) => {
    const safeAmount = Number(amount || 0);
    if (isNaN(safeAmount) || !isFinite(safeAmount)) {
      return '৳0.00';
    }
    return `৳${safeAmount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  };

  const formatCurrencyValue = (value: number | undefined | null) => {
    if (value === null || value === undefined || isNaN(value) || !isFinite(value)) {
      return '৳0.00';
    }
    return `৳${Number(value || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  };

  const handleRecordPayment = (customer: CustomerDue) => {
    setSelectedCustomer(customer);
    setPaymentDialogOpen(true);
  };

  const handlePaymentSuccess = () => {
    setPaymentDialogOpen(false);
    setSelectedCustomer(null);
    refetch();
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

  const totalDues = customerDues?.reduce((sum, due) => sum + due.total_due, 0) || 0;

  return (
    <AccountsTenantGate title="Customer Dues" subtitle="Outstanding customer balances">
    <MainLayout title="Customer Dues" subtitle="Outstanding customer balances">
      <div className="space-y-6">
        {/* Summary Card */}
        <Card>
          <CardHeader>
            <CardTitle>Summary</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <p className="text-sm text-muted-foreground">Total Outstanding</p>
                <p className="text-2xl font-bold text-red-600">{formatCurrency(totalDues)}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Customers</p>
                <p className="text-2xl font-bold">{customerDues?.length || 0}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Invoices</p>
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
            <CardTitle>Customers with Outstanding Dues</CardTitle>
            <CardDescription>
              {customerDues ? `${customerDues.length} customer(s) with outstanding balances` : 'Loading...'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : customerDues && customerDues.length > 0 ? (
              <Fragment>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Customer Name</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Total Due</TableHead>
                      <TableHead>Invoice Count</TableHead>
                      <TableHead>Last Payment</TableHead>
                      <TableHead>Last Sale</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pageDues.map((due) => (
                      <TableRow key={due.customer_id}>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-2">
                            <User className="h-4 w-4 text-muted-foreground" />
                            {due.customer_name}
                          </div>
                        </TableCell>
                        <TableCell>{due.customer_phone || 'N/A'}</TableCell>
                        <TableCell>
                          <span className="font-semibold text-red-600">
                            {formatCurrency(due.total_due)}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{due.invoice_count}</Badge>
                        </TableCell>
                        <TableCell>
                          {due.last_payment_date
                            ? format(new Date(due.last_payment_date), 'dd MMM yyyy')
                            : 'Never'}
                        </TableCell>
                        <TableCell>
                          {due.last_sale_date
                            ? format(new Date(due.last_sale_date), 'dd MMM yyyy')
                            : 'N/A'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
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
              {duesListCount > 0 && (
                <TablePaginationBar
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                  showingFrom={showingFrom}
                  showingTo={showingTo}
                  totalCount={duesListCount}
                />
              )}
              </Fragment>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <User className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>No customers with outstanding dues.</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Payment Dialog */}
        <Dialog open={paymentDialogOpen} onOpenChange={setPaymentDialogOpen}>
          <DialogContent className="max-w-3xl w-[90vw] max-h-[90vh] overflow-hidden flex flex-col p-0">
            <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30 flex-shrink-0">
              <DialogTitle className="text-xl font-semibold">Record Payment</DialogTitle>
            </DialogHeader>
            <div className="px-6 py-6 overflow-y-auto flex-1 min-h-0">
            {selectedCustomer && (
              <PaymentForm
                customerId={selectedCustomer.customer_id}
                customerName={selectedCustomer.customer_name}
                maxAmount={selectedCustomer.total_due}
                onSuccess={handlePaymentSuccess}
                onCancel={() => {
                  setPaymentDialogOpen(false);
                  setSelectedCustomer(null);
                }}
              />
            )}
            </div>
            <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20 flex-shrink-0">
              <Button variant="outline" onClick={() => setPaymentDialogOpen(false)} className="h-11 text-base">
                Cancel
              </Button>
            </DialogFooter>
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
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col p-0">
            <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/50 bg-muted/30 flex-shrink-0">
              <DialogTitle className="text-xl font-semibold">
                Ledger - {selectedCustomer?.customer_name || 'Customer'}
              </DialogTitle>
            </DialogHeader>
            <div className="px-6 py-4 overflow-y-auto flex-1">
            {ledgerLoading ? (
              <div className="py-12 text-center text-muted-foreground">Loading ledger...</div>
            ) : ledger && ledger.transactions && ledger.transactions.length > 0 ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Card>
                    <CardContent className="p-4">
                      <p className="text-sm text-muted-foreground">Current Balance (Due)</p>
                      <p className={`text-2xl font-semibold ${ledger.customer?.balance && ledger.customer.balance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                        {formatCurrencyValue(ledger.customer?.balance || 0)}
                      </p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <p className="text-sm text-muted-foreground">Total Transactions</p>
                      <p className="text-2xl font-semibold">{ledger.transactions.length}</p>
                    </CardContent>
                  </Card>
                </div>
                <ScrollArea className="max-h-80 rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Reference</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {ledger.transactions.map((transaction) => (
                        <TableRow key={transaction.id}>
                          <TableCell>{format(new Date(transaction.date || transaction.created_at), 'PPp')}</TableCell>
                          <TableCell className="capitalize">{transaction.transaction_type.replace('_', ' ')}</TableCell>
                          <TableCell>{transaction.reference_id || '—'}</TableCell>
                          <TableCell>{transaction.description || '—'}</TableCell>
                          <TableCell className={`text-right ${transaction.amount < 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                            {transaction.amount < 0 ? '-' : ''}{formatCurrencyValue(Math.abs(transaction.amount))}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ScrollArea>
              </div>
            ) : (
              <div className="py-12 text-center text-muted-foreground">
                No ledger data available.
              </div>
            )}
            </div>
            <DialogFooter className="px-6 py-4 border-t border-border/50 bg-muted/20 flex-shrink-0">
              <Button variant="outline" onClick={() => setLedgerDialogOpen(false)} className="h-11 text-base">
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
    </AccountsTenantGate>
  );
};

export default AccountsCustomerDuesPage;
