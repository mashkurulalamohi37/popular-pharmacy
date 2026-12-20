import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { apiClient, AccountTransaction } from '@/integrations/api/client';
import { ArrowLeft, Download, RefreshCw, Calendar } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { formatBackendDateTime } from '@/utils/dateTimeDisplay';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';

const AccountsTransactionsPage = () => {
  const navigate = useNavigate();
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [transactionType, setTransactionType] = useState<string>('');

  const { data: transactions, isLoading, refetch } = useQuery<AccountTransaction[]>({
    queryKey: ['accountTransactions', fromDate, toDate, transactionType],
    queryFn: () => apiClient.getAccountTransactions(fromDate, toDate, transactionType && transactionType !== 'all' ? transactionType : undefined),
  });

  const formatCurrency = (amount: number) => {
    return `৳${amount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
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
    };
    return labels[type] || type;
  };

  const getTransactionTypeColor = (type: string) => {
    if (type.includes('PAYMENT') || type === 'SALE_RECEIPT' || type === 'CAPITAL_IN') {
      return 'bg-green-100 text-green-800';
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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => navigate('/accounts')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
          <div>
            <h1 className="text-3xl font-bold">Transaction Ledger</h1>
            <p className="text-muted-foreground">Complete financial transaction history</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
        </div>
      </div>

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
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Balance After</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {transactions.map((transaction) => (
                    <TableRow key={transaction.id}>
                      <TableCell>
                        {formatBackendDateTime(transaction.date, 'dd MMM yyyy HH:mm')}
                      </TableCell>
                      <TableCell className="max-w-md truncate">
                        {transaction.description}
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
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              No transactions found for the selected filters.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default AccountsTransactionsPage;

