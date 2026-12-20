import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/lib/api-client';
import { 
  DollarSign, 
  TrendingUp, 
  TrendingDown, 
  Wallet, 
  Receipt, 
  ShoppingCart,
  Users,
  ArrowRight,
  RefreshCw,
  FileText
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';

interface AccountsSummary {
  current_balance: number;
  initial_capital: number;
  total_income: number;
  total_expenses: number;
  total_sales: number;
  total_purchases: number;
  total_customer_payments: number;
  total_supplier_payments?: number;
  total_accounts_receivable: number;
  total_accounts_payable: number;
  total_customer_advance?: number;
  total_advance_deposits?: number;
  total_sales_return_refunds?: number;
  total_supplier_return_credits?: number;
  total_purchase_return_credits?: number;
  net_period_flow?: number;
  profit_loss: number;
  period_start?: string;
  period_end?: string;
  transaction_count?: number;
  period_cash_from_sales?: number;
  ledger_income?: number;
  total_sales_receipts?: number;
  total_customer_cash_received?: number;
}

function normalizeAccountsSummary(raw: Record<string, unknown> | null | undefined): AccountsSummary {
  const n = (key: keyof AccountsSummary) => Number(raw?.[key] ?? 0) || 0;
  return {
    current_balance: n('current_balance'),
    initial_capital: n('initial_capital'),
    total_income: n('total_income'),
    total_expenses: n('total_expenses'),
    total_sales: n('total_sales'),
    total_purchases: n('total_purchases'),
    total_customer_payments: n('total_customer_payments'),
    total_supplier_payments: n('total_supplier_payments'),
    total_accounts_receivable: n('total_accounts_receivable'),
    total_accounts_payable: n('total_accounts_payable'),
    total_customer_advance: n('total_customer_advance'),
    total_advance_deposits: n('total_advance_deposits'),
    total_sales_return_refunds: n('total_sales_return_refunds'),
    total_supplier_return_credits: n('total_supplier_return_credits'),
    total_purchase_return_credits: n('total_purchase_return_credits'),
    net_period_flow: n('net_period_flow'),
    profit_loss: n('profit_loss'),
    period_start: raw?.period_start as string | undefined,
    period_end: raw?.period_end as string | undefined,
    transaction_count: Number(raw?.transaction_count ?? 0) || 0,
    period_cash_from_sales: Number(raw?.period_cash_from_sales ?? 0) || 0,
    ledger_income: Number(raw?.ledger_income ?? 0) || 0,
    total_sales_receipts: Number(raw?.total_sales_receipts ?? 0) || 0,
    total_customer_cash_received: Number(raw?.total_customer_cash_received ?? 0) || 0,
  };
}

const AccountsDashboard = () => {
  const navigate = useNavigate();
  const { organizationInToken, isLoading: authLoading } = useAuth();
  const [dateRange, setDateRange] = useState<{ from?: string; to?: string }>(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: format(monthStart, 'yyyy-MM-dd'), to: format(now, 'yyyy-MM-dd') };
  });

  const accountsEnabled = organizationInToken && !authLoading;

  const {
    data: summary,
    isLoading,
    isError: summaryError,
    error: summaryErrorDetail,
    refetch,
  } = useQuery<AccountsSummary>({
    queryKey: ['accountsSummary', dateRange.from, dateRange.to],
    queryFn: async () => {
      const raw = await apiClient.getAccountsSummary(dateRange.from, dateRange.to);
      const sync = raw?.ledger_sync as { inserted?: number; repaired?: number } | undefined;
      if (sync?.inserted && sync.inserted > 0) {
        toast.success(
          `Linked ${sync.inserted} POS sale(s) to accounts. Totals are now up to date.`
        );
      } else if (sync?.repaired && sync.repaired > 0) {
        toast.success(`Updated ${sync.repaired} sale ledger record(s) for your pharmacy.`);
      }
      return normalizeAccountsSummary(raw as Record<string, unknown>);
    },
    enabled: accountsEnabled,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: accountsEnabled ? 30000 : false,
  });

  // Fetch recent transactions
  const { data: recentTransactions = [], isLoading: transactionsLoading } = useQuery({
    queryKey: ['recentTransactions', dateRange.from, dateRange.to],
    queryFn: () =>
      apiClient.getAccountTransactions({
        limit: 15,
        from_date: dateRange.from,
        to_date: dateRange.to,
      }),
    enabled: accountsEnabled,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: accountsEnabled ? 30000 : false,
  });

  const queryClient = useQueryClient();

  const backfillMutation = useMutation({
    mutationFn: () => apiClient.backfillSalesTransactions(),
    onSuccess: (data) => {
      toast.success(`Backfill completed: ${data.inserted} transactions added, ${data.skipped} skipped`);
      queryClient.invalidateQueries({ queryKey: ['accountsSummary'] });
      queryClient.invalidateQueries({ queryKey: ['recentTransactions'] });
    },
    onError: (err: any) => toast.error(err?.message || 'Backfill failed'),
  });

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
      SUPPLIER_RETURN_CREDIT: 'Supplier return credit',
      PURCHASE_RETURN_CREDIT: 'Purchase return credit',
      PURCHASE_RETURN_CREDIT_REVERSAL: 'Purchase return reversal',
      STOCK_RETURN_RECEIVE: 'Stock return receive (supplier)',
      SALES_RETURN_REFUND: 'Sales return refund',
      SALES_RETURN_REFUND_REVERSAL: 'Sales return refund reversal',
      advance_deposit: 'Advance deposit',
      advance_allocation: 'Advance applied',
    };
    return labels[type] || type;
  };

  const getTransactionTypeColor = (type: string) => {
    if (
      type.includes('PAYMENT') ||
      type === 'SALE_RECEIPT' ||
      type === 'CAPITAL_IN' ||
      type === 'ECOMMERCE_PAYMENT' ||
      type === 'SUPPLIER_RETURN_CREDIT' ||
      type === 'PURCHASE_RETURN_CREDIT' ||
      type === 'SALES_RETURN_REFUND_REVERSAL' ||
      type === 'advance_deposit'
    ) {
      return 'bg-green-100 text-green-800';
    }
    if (
      type === 'EXPENSE' ||
      type === 'PURCHASE_PAYMENT' ||
      type === 'CAPITAL_OUT' ||
      type === 'SALES_RETURN_REFUND' ||
      type === 'PURCHASE_RETURN_CREDIT_REVERSAL'
    ) {
      return 'bg-red-100 text-red-800';
    }
    return 'bg-gray-100 text-gray-800';
  };

  const handleDateRangeChange = (range: 'today' | 'week' | 'month' | 'year' | 'all') => {
    const now = new Date();
    let from: string | undefined;
    let to: string | undefined;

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
      case 'all':
        from = undefined;
        to = undefined;
        break;
    }

    setDateRange({ from, to });
  };

  if (!authLoading && !organizationInToken) {
    return (
      <MainLayout title="Accounts" subtitle="Financial overview and management">
        <Card className="border-amber-300/60 bg-amber-50/50 dark:bg-amber-950/20">
          <CardContent className="pt-6 text-sm">
            Sign in with your <strong>company ID</strong> on the login page so accounts data loads for your
            pharmacy only. Without a workspace in your session, totals cannot be calculated.
          </CardContent>
        </Card>
      </MainLayout>
    );
  }

  if (isLoading) {
    return (
      <MainLayout title="Accounts" subtitle="Financial overview and management">
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Card key={i}>
                <CardHeader>
                  <Skeleton className="h-4 w-24" />
                </CardHeader>
                <CardContent>
                  <Skeleton className="h-8 w-32" />
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout title="Accounts" subtitle="Financial overview and management">
      <div className="space-y-6">
        {/* Date Range Filters */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Period</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              <Button
                variant={!dateRange.from && !dateRange.to ? 'default' : 'outline'}
                size="sm"
                onClick={() => handleDateRangeChange('all')}
              >
                All Time
              </Button>
              <Button
                variant={dateRange.from === format(new Date(), 'yyyy-MM-dd') ? 'default' : 'outline'}
                size="sm"
                onClick={() => handleDateRangeChange('today')}
              >
                Today
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleDateRangeChange('week')}
              >
                Last 7 Days
              </Button>
              <Button
                variant={
                  dateRange.from === format(new Date(new Date().getFullYear(), new Date().getMonth(), 1), 'yyyy-MM-dd')
                    ? 'default'
                    : 'outline'
                }
                size="sm"
                onClick={() => handleDateRangeChange('month')}
              >
                This Month
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleDateRangeChange('year')}
              >
                This Year
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Current Balance</CardTitle>
              <Wallet className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {summary ? formatCurrency(summary.current_balance) : '৳0.00'}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Initial Capital: {summary ? formatCurrency(summary.initial_capital) : '৳0.00'}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Income</CardTitle>
              <TrendingUp className="h-4 w-4 text-green-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-green-600">
                {summary ? formatCurrency(summary.total_income) : '৳0.00'}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Sales receipts:{' '}
                {summary
                  ? formatCurrency(
                      summary.total_sales_receipts ??
                        summary.period_cash_from_sales ??
                        summary.total_sales
                    )
                  : '৳0.00'}
                {summary && (summary.total_customer_payments ?? 0) > 0
                  ? ` · Due collections: ${formatCurrency(summary.total_customer_payments)}`
                  : ''}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Expenses</CardTitle>
              <TrendingDown className="h-4 w-4 text-red-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-600">
                {summary ? formatCurrency(summary.total_expenses) : '৳0.00'}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Supplier payments: {summary ? formatCurrency(summary.total_supplier_payments) : '৳0.00'}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Profit / Loss</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className={`text-2xl font-bold ${summary && summary.profit_loss >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                {summary ? formatCurrency(summary.profit_loss) : '৳0.00'}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Net cash flow in period:{' '}
                {summary ? formatCurrency(summary.net_period_flow ?? summary.profit_loss) : '৳0.00'}
              </p>
            </CardContent>
          </Card>
        </div>

        {summaryError && (
          <Card className="border-destructive">
            <CardContent className="pt-6 text-sm text-destructive">
              Could not load accounts summary:{' '}
              {summaryErrorDetail instanceof Error ? summaryErrorDetail.message : 'Unknown error'}
            </CardContent>
          </Card>
        )}

        {/* Additional Metrics */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">Accounts Receivable</CardTitle>
              <CardDescription>Outstanding customer dues</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {summary ? formatCurrency(summary.total_accounts_receivable) : '৳0.00'}
              </div>
              <Button
                variant="link"
                className="p-0 mt-2"
                onClick={() => navigate('/accounts/customer-dues')}
              >
                View Details <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">Customer Payments</CardTitle>
              <CardDescription>Cash from customers in this period</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {summary
                  ? formatCurrency(
                      summary.total_customer_cash_received ??
                        (summary.total_sales_receipts ?? 0) +
                          (summary.total_customer_payments ?? 0) +
                          (summary.total_advance_deposits ?? 0)
                    )
                  : '৳0.00'}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                POS receipts:{' '}
                {summary
                  ? formatCurrency(
                      summary.total_sales_receipts ?? summary.period_cash_from_sales ?? 0
                    )
                  : '৳0.00'}
                {' · '}
                Due collections:{' '}
                {summary ? formatCurrency(summary.total_customer_payments) : '৳0.00'}
              </p>
              <Button
                variant="link"
                className="p-0 mt-2"
                onClick={() => navigate('/accounts/record-payment')}
              >
                Record due payment <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">Accounts Payable</CardTitle>
              <CardDescription>Amount owed to suppliers (live)</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {summary ? formatCurrency(summary.total_accounts_payable) : '৳0.00'}
              </div>
              <Button
                variant="link"
                className="p-0 mt-2"
                onClick={() => navigate('/accounts/supplier-accounts')}
              >
                View supplier accounts <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">Customer Advance</CardTitle>
              <CardDescription>Prepaid balances held</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {summary ? formatCurrency(summary.total_customer_advance) : '৳0.00'}
              </div>
              <Button
                variant="link"
                className="p-0 mt-2"
                onClick={() => navigate('/accounts/customer-advance')}
              >
                Manage advance <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </CardContent>
          </Card>
        </div>

        {summary && (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium">Period activity (ledger)</CardTitle>
              <CardDescription>
                {summary.transaction_count ?? 0} main-cash transactions in selected period
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
                <div>
                  <p className="text-muted-foreground">Sales return refunds</p>
                  <p className="font-semibold text-red-600">
                    {formatCurrency(summary.total_sales_return_refunds)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Supplier return credits</p>
                  <p className="font-semibold text-green-600">
                    {formatCurrency(summary.total_supplier_return_credits)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Purchase return credits</p>
                  <p className="font-semibold text-green-600">
                    {formatCurrency(summary.total_purchase_return_credits)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Advance deposits</p>
                  <p className="font-semibold">{formatCurrency(summary.total_advance_deposits)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">POS sales receipts</p>
                  <p className="font-semibold text-green-600">
                    {formatCurrency(summary.total_sales_receipts ?? 0)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Customer due payments</p>
                  <p className="font-semibold text-green-600">
                    {formatCurrency(summary.total_customer_payments)}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Quick Actions */}
        <Card>
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
            <CardDescription>Common accounts operations</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Button
                variant="outline"
                className="h-auto flex-col py-4"
                onClick={() => navigate('/accounts/transactions')}
              >
                <Receipt className="h-6 w-6 mb-2" />
                <span>View Ledger</span>
              </Button>
              <Button
                variant="outline"
                className="h-auto flex-col py-4"
                onClick={() => navigate('/accounts/customer-dues')}
              >
                <Users className="h-6 w-6 mb-2" />
                <span>Customer Dues</span>
              </Button>
              <Button
                variant="outline"
                className="h-auto flex-col py-4"
                onClick={() => navigate('/accounts/record-payment')}
              >
                <DollarSign className="h-6 w-6 mb-2" />
                <span>Record Payment</span>
              </Button>
              <Button
                variant="outline"
                className="h-auto flex-col py-4"
                onClick={() => navigate('/accounts/expenses')}
              >
                <ShoppingCart className="h-6 w-6 mb-2" />
                <span>Record Expense</span>
              </Button>
              <Button
                variant="outline"
                className="h-auto flex-col py-4"
                onClick={() => navigate('/accounts/cash-adjustment')}
              >
                <Wallet className="h-6 w-6 mb-2" />
                <span>Cash Adjustment</span>
              </Button>
              <Button
                variant="outline"
                className="h-auto flex-col py-4"
                onClick={() => navigate('/accounts/profit-loss')}
              >
                <TrendingUp className="h-6 w-6 mb-2" />
                <span>Profit & Loss</span>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Recent Transactions */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  Recent Transactions
                  {(isLoading || transactionsLoading) && (
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  )}
                </CardTitle>
                <CardDescription>
                  Latest account transactions from POS and other sources
                  {summary && (
                    <span className="ml-2 text-xs">
                      (Auto-refreshes every 30s)
                    </span>
                  )}
                </CardDescription>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    refetch();
                    queryClient.refetchQueries({ queryKey: ['recentTransactions'] });
                    toast.success('Accounts data refreshed');
                  }}
                  disabled={isLoading || transactionsLoading}
                >
                  <RefreshCw className={`h-4 w-4 mr-2 ${(isLoading || transactionsLoading) ? 'animate-spin' : ''}`} />
                  Refresh
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => backfillMutation.mutate()}
                  disabled={backfillMutation.isPending}
                >
                  {backfillMutation.isPending ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4 mr-2" />
                  )}
                  Backfill Sales
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/accounts/transactions')}
                >
                  View All
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {transactionsLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : recentTransactions.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentTransactions.map((transaction: any) => (
                    <TableRow key={transaction.id}>
                      <TableCell className="text-sm">
                        {format(new Date(transaction.date), 'dd MMM yyyy HH:mm')}
                      </TableCell>
                      <TableCell className="max-w-xs truncate text-sm">
                        {transaction.description}
                      </TableCell>
                      <TableCell className="text-sm">
                        {transaction.customer_name ? (
                          <div>
                            <div>{transaction.customer_name}</div>
                            {transaction.customer_phone && (
                              <div className="text-xs text-muted-foreground">{transaction.customer_phone}</div>
                            )}
                          </div>
                        ) : (
                          '-'
                        )}
                      </TableCell>
                      <TableCell className="text-sm font-mono">
                        {transaction.invoice_number || transaction.order_number || transaction.grn_number || '-'}
                      </TableCell>
                      <TableCell>
                        <Badge className={getTransactionTypeColor(transaction.transaction_type)}>
                          {getTransactionTypeLabel(transaction.transaction_type)}
                        </Badge>
                      </TableCell>
                      <TableCell className={`text-right font-medium text-sm ${
                        transaction.amount >= 0 ? 'text-green-600' : 'text-red-600'
                      }`}>
                        {transaction.amount >= 0 ? '+' : ''}{formatCurrency(transaction.amount)}
                      </TableCell>
                      <TableCell className="text-right font-semibold text-sm">
                        {formatCurrency(transaction.balance_after)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>No transactions found</p>
                <p className="text-sm mt-2">
                  Transactions from POS sales will appear here automatically
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={() => backfillMutation.mutate()}
                  disabled={backfillMutation.isPending}
                >
                  {backfillMutation.isPending ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4 mr-2" />
                  )}
                  Backfill Existing Sales
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
};

export default AccountsDashboard;
