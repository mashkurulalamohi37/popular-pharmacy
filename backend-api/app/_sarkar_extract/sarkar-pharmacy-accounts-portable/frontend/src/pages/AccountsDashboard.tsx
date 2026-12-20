import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { apiClient, AccountsSummary } from '@/integrations/api/client';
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
  Calendar,
  FileText
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { toast } from 'sonner';

const AccountsDashboard = () => {
  const navigate = useNavigate();
  const [dateRange, setDateRange] = useState<{ from?: string; to?: string }>({});

  const { data: summary, isLoading, refetch } = useQuery<AccountsSummary>({
    queryKey: ['accountsSummary', dateRange.from, dateRange.to],
    queryFn: () => apiClient.getAccountsSummary(dateRange.from, dateRange.to),
  });

  const formatCurrency = (amount: number) => {
    return `৳${amount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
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

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Accounts</h1>
            <p className="text-muted-foreground">Financial overview and management</p>
          </div>
        </div>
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
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Accounts</h1>
          <p className="text-muted-foreground">Financial overview and management</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
        </div>
      </div>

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
              variant="outline"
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
              Sales: {summary ? formatCurrency(summary.total_sales) : '৳0.00'}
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
              Purchases: {summary ? formatCurrency(summary.total_purchases) : '৳0.00'}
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
              {summary && summary.profit_loss >= 0 ? 'Profit' : 'Loss'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Additional Metrics */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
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
            <CardDescription>Total payments received</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {summary ? formatCurrency(summary.total_customer_payments) : '৳0.00'}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Accounts Payable</CardTitle>
            <CardDescription>Outstanding supplier credits</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {summary ? formatCurrency(summary.total_accounts_payable) : '৳0.00'}
            </div>
          </CardContent>
        </Card>
      </div>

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
    </div>
  );
};

export default AccountsDashboard;

