import { Fragment, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TablePaginationBar } from '@/components/ui/table-pagination-bar';
import { useListPagination } from '@/hooks/useListPagination';
import { apiClient } from '@/lib/api-client';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { useAccountsEnabled } from '@/hooks/useAccountsEnabled';

interface AccountTransaction {
  id: string;
  date: string;
  description: string;
  transaction_type: string;
  amount: number;
  balance_after: number;
  customer_name?: string;
  customer_phone?: string;
  invoice_number?: string;
  order_number?: string;
  grn_number?: string;
  sale_amount?: number;
  reference_id?: string;
  reference_type?: string;
}

const AccountsTransactionsPage = () => {
  const navigate = useNavigate();
  const { enabled } = useAccountsEnabled();
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [transactionType, setTransactionType] = useState<string>('');

  const { data: transactions, isLoading, refetch } = useQuery<AccountTransaction[]>({
    queryKey: ['accountTransactions', fromDate, toDate, transactionType],
    queryFn: () => apiClient.getAccountTransactions({
      from_date: fromDate || undefined,
      to_date: toDate || undefined,
      transaction_type: transactionType && transactionType !== 'all' ? transactionType : undefined,
    }),
    enabled,
  });

  const txList = transactions ?? [];
  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: pageTransactions,
    totalCount: txListCount,
    showingFrom,
    showingTo,
  } = useListPagination(txList, 10, [fromDate, toDate, transactionType, transactions?.length]);

  const formatCurrency = (amount: number | undefined | null) => {
    const safeAmount = Number(amount || 0);
    if (isNaN(safeAmount) || !isFinite(safeAmount)) {
      return '৳0.00';
    }
    return `৳${safeAmount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  };

  const getTransactionTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      'SALE_RECEIPT': 'Sale Receipt',
      'CUSTOMER_PAYMENT': 'Customer Payment',
      'PURCHASE_PAYMENT': 'Purchase Payment',
      'EXPENSE': 'Expense',
      'CAPITAL_IN': 'Capital Deposit',
      'CAPITAL_OUT': 'Capital Withdrawal',
      'ADJUSTMENT': 'Adjustment',
      'ECOMMERCE_ORDER': 'E-commerce Order',
      'ECOMMERCE_PAYMENT': 'E-commerce Payment',
      'advance_deposit': 'Advance deposit',
      advance_allocation: 'Advance applied to sale',
      SUPPLIER_RETURN_CREDIT: 'Supplier return credit',
      STOCK_RETURN_RECEIVE: 'Stock return receive (supplier)',
      SALES_RETURN_REFUND: 'Sales return refund',
    };
    return labels[type] || type;
  };

  const getTransactionTypeColor = (type: string) => {
    if (
      type.includes('PAYMENT') ||
      type === 'SALE_RECEIPT' ||
      type === 'CAPITAL_IN' ||
      type === 'ECOMMERCE_PAYMENT' ||
      type === 'advance_deposit' ||
      type === 'advance_allocation' ||
      type === 'SUPPLIER_RETURN_CREDIT'
    ) {
      return type === 'advance_allocation' ? 'bg-amber-100 text-amber-900' : 'bg-green-100 text-green-800';
    }
    if (type === 'EXPENSE' || type === 'PURCHASE_PAYMENT' || type === 'CAPITAL_OUT') {
      return 'bg-red-100 text-red-800';
    }
    return 'bg-gray-100 text-gray-800';
  };

  const handleQuickDateRange = (range: 'today' | 'week' | 'month' | 'year') => {
    const now = new Date();
    let from: string;
    let to: string;

    switch (range) {
      case 'today':
        from = format(now, 'yyyy-MM-dd');
        to = format(now, 'yyyy-MM-dd');
        break;
      case 'week':
        const weekStart = new Date(now);
        weekStart.setDate(now.getDate() - 7);
        from = format(weekStart, 'yyyy-MM-dd');
        to = format(now, 'yyyy-MM-dd');
        break;
      case 'month':
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        from = format(monthStart, 'yyyy-MM-dd');
        to = format(now, 'yyyy-MM-dd');
        break;
      case 'year':
        const yearStart = new Date(now.getFullYear(), 0, 1);
        from = format(yearStart, 'yyyy-MM-dd');
        to = format(now, 'yyyy-MM-dd');
        break;
    }

    setFromDate(from);
    setToDate(to);
  };

  return (
    <MainLayout title="Transaction Ledger" subtitle="Complete financial transaction history">
      <div className="space-y-6">
        {/* Filters */}
        <Card>
          <CardHeader>
            <CardTitle>Filters</CardTitle>
            <CardDescription>Filter transactions by date range and type</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-2">
                <Label htmlFor="from-date">From Date</Label>
                <Input
                  id="from-date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="to-date">To Date</Label>
                <Input
                  id="to-date"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="transaction-type">Transaction Type</Label>
                <Select value={transactionType} onValueChange={setTransactionType}>
                  <SelectTrigger id="transaction-type">
                    <SelectValue placeholder="All Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="SALE_RECEIPT">Sale Receipt</SelectItem>
                    <SelectItem value="CUSTOMER_PAYMENT">Customer Payment</SelectItem>
                    <SelectItem value="PURCHASE_PAYMENT">Purchase Payment</SelectItem>
                    <SelectItem value="EXPENSE">Expense</SelectItem>
                    <SelectItem value="CAPITAL_IN">Capital Deposit</SelectItem>
                    <SelectItem value="CAPITAL_OUT">Capital Withdrawal</SelectItem>
                    <SelectItem value="ADJUSTMENT">Adjustment</SelectItem>
                    <SelectItem value="ECOMMERCE_ORDER">E-commerce Order</SelectItem>
                    <SelectItem value="ECOMMERCE_PAYMENT">E-commerce Payment</SelectItem>
                    <SelectItem value="advance_deposit">Advance deposit</SelectItem>
                    <SelectItem value="advance_allocation">Advance applied to sale</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Quick Filters</Label>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleQuickDateRange('today')}
                  >
                    Today
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleQuickDateRange('month')}
                  >
                    This Month
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Transactions Table */}
        <Card>
          <CardHeader>
            <CardTitle>Transactions</CardTitle>
            <CardDescription>
              {transactions ? `${transactions.length} transaction(s) found` : 'Loading...'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : transactions && transactions.length > 0 ? (
              <Fragment>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Invoice</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="text-right">Balance After</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pageTransactions.map((transaction) => (
                      <TableRow key={transaction.id}>
                        <TableCell>
                          {format(new Date(transaction.date), 'dd MMM yyyy HH:mm')}
                        </TableCell>
                        <TableCell className="max-w-md">
                          <div className="truncate">{transaction.description}</div>
                          {transaction.reference_id && (
                            <div className="text-xs text-muted-foreground">
                              Ref: {transaction.reference_type} #{transaction.reference_id.substring(0, 8)}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          {transaction.customer_name ? (
                            <div>
                              <div className="font-medium text-sm">{transaction.customer_name}</div>
                              {transaction.customer_phone && (
                                <div className="text-xs text-muted-foreground">{transaction.customer_phone}</div>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-sm">-</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {transaction.invoice_number || transaction.order_number || transaction.grn_number ? (
                            <span className="text-sm font-mono">
                              {transaction.invoice_number || transaction.order_number || transaction.grn_number}
                            </span>
                          ) : (
                            <span className="text-muted-foreground text-sm">-</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge className={getTransactionTypeColor(transaction.transaction_type)}>
                            {getTransactionTypeLabel(transaction.transaction_type)}
                          </Badge>
                        </TableCell>
                        <TableCell className={`text-right font-medium ${
                          transaction.amount >= 0 ? 'text-green-600' : 'text-red-600'
                        }`}>
                          {transaction.amount >= 0 ? '+' : ''}{formatCurrency(transaction.amount)}
                        </TableCell>
                        <TableCell className="text-right font-semibold">
                          {formatCurrency(transaction.balance_after)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {txListCount > 0 && (
                <TablePaginationBar
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                  showingFrom={showingFrom}
                  showingTo={showingTo}
                  totalCount={txListCount}
                />
              )}
              </Fragment>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                No transactions found for the selected filters.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
};

export default AccountsTransactionsPage;
