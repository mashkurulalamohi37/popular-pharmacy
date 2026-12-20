import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAccountsEnabled } from '@/hooks/useAccountsEnabled';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiClient } from '@/lib/api-client';
import { RefreshCw, TrendingUp, TrendingDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

interface ProfitLoss {
  total_revenue: number;
  cost_of_goods_sold: number;
  gross_profit: number;
  total_expenses: number;
  net_profit: number;
  opening_balance: number;
  closing_balance: number;
  period_start: string;
  period_end: string;
}

const AccountsProfitLossPage = () => {
  const navigate = useNavigate();
  const { enabled, organizationInToken, authLoading } = useAccountsEnabled();
  const [fromDate, setFromDate] = useState<string>(
    format(new Date(new Date().getFullYear(), new Date().getMonth(), 1), 'yyyy-MM-dd')
  );
  const [toDate, setToDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));

  const { data: profitLoss, isLoading, refetch } = useQuery<ProfitLoss>({
    queryKey: ['profitLoss', fromDate, toDate],
    queryFn: async () => {
      const raw = await apiClient.getProfitLoss(fromDate, toDate);
      return {
        total_revenue: Number(raw?.total_revenue ?? 0),
        cost_of_goods_sold: Number(raw?.cost_of_goods_sold ?? 0),
        gross_profit: Number(raw?.gross_profit ?? 0),
        total_expenses: Number(raw?.total_expenses ?? 0),
        net_profit: Number(raw?.net_profit ?? 0),
        opening_balance: Number(raw?.opening_balance ?? 0),
        closing_balance: Number(raw?.closing_balance ?? 0),
        period_start: String(raw?.period_start ?? fromDate),
        period_end: String(raw?.period_end ?? toDate),
      };
    },
    enabled: !!fromDate && !!toDate && enabled,
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const formatCurrency = (amount: number | undefined | null) => {
    const safeAmount = Number(amount || 0);
    if (isNaN(safeAmount) || !isFinite(safeAmount)) {
      return '৳0.00';
    }
    return `৳${safeAmount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  };

  const handleQuickDateRange = (range: 'month' | 'quarter' | 'year') => {
    const now = new Date();
    let from: string;
    let to: string;

    switch (range) {
      case 'month':
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
        from = format(monthStart, 'yyyy-MM-dd');
        to = format(now, 'yyyy-MM-dd');
        break;
      case 'quarter':
        const quarterStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
        from = format(quarterStart, 'yyyy-MM-dd');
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

  const chartData = profitLoss
    ? [
        {
          name: 'Revenue',
          value: profitLoss.total_revenue,
          color: '#22c55e',
        },
        {
          name: 'COGS',
          value: profitLoss.cost_of_goods_sold,
          color: '#ef4444',
        },
        {
          name: 'Gross Profit',
          value: profitLoss.gross_profit,
          color: '#3b82f6',
        },
        {
          name: 'Expenses',
          value: profitLoss.total_expenses,
          color: '#f59e0b',
        },
        {
          name: 'Net Profit',
          value: profitLoss.net_profit,
          color: profitLoss.net_profit >= 0 ? '#22c55e' : '#ef4444',
        },
      ]
    : [];

  return (
    <MainLayout title="Profit & Loss Report" subtitle="Financial performance analysis">
      <div className="space-y-6">
        {/* Date Range Filters */}
        <Card>
          <CardHeader>
            <CardTitle>Period Selection</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-2">
                <Label htmlFor="from-date">From Date *</Label>
                <Input
                  id="from-date"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="to-date">To Date *</Label>
                <Input
                  id="to-date"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>Quick Filters</Label>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleQuickDateRange('month')}
                  >
                    This Month
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleQuickDateRange('year')}
                  >
                    This Year
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : profitLoss ? (
          <>
            {/* Summary Cards */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Revenue</CardTitle>
                  <TrendingUp className="h-4 w-4 text-green-600" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-green-600">
                    {formatCurrency(profitLoss.total_revenue)}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Cost of Goods Sold</CardTitle>
                  <TrendingDown className="h-4 w-4 text-red-600" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-red-600">
                    {formatCurrency(profitLoss.cost_of_goods_sold)}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Gross Profit</CardTitle>
                  <TrendingUp className="h-4 w-4 text-blue-600" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-blue-600">
                    {formatCurrency(profitLoss.gross_profit)}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Margin: {Number(profitLoss.total_revenue || 0) > 0
                      ? Number(Number(((Number(profitLoss.gross_profit || 0) / Number(profitLoss.total_revenue || 1)) * 100) || 0)).toFixed(2)
                      : 0}%
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Net Profit</CardTitle>
                  {profitLoss.net_profit >= 0 ? (
                    <TrendingUp className="h-4 w-4 text-green-600" />
                  ) : (
                    <TrendingDown className="h-4 w-4 text-red-600" />
                  )}
                </CardHeader>
                <CardContent>
                  <div
                    className={`text-2xl font-bold ${
                      profitLoss.net_profit >= 0 ? 'text-green-600' : 'text-red-600'
                    }`}
                  >
                    {formatCurrency(profitLoss.net_profit)}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {profitLoss.net_profit >= 0 ? 'Profit' : 'Loss'}
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Detailed Breakdown */}
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Income Statement</CardTitle>
                  <CardDescription>
                    {format(new Date(profitLoss.period_start), 'dd MMM yyyy')} -{' '}
                    {format(new Date(profitLoss.period_end), 'dd MMM yyyy')}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Total Revenue</span>
                      <span className="font-semibold text-green-600">
                        {formatCurrency(profitLoss.total_revenue)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Cost of Goods Sold</span>
                      <span className="font-semibold text-red-600">
                        -{formatCurrency(profitLoss.cost_of_goods_sold)}
                      </span>
                    </div>
                    <div className="border-t pt-2 flex justify-between items-center">
                      <span className="font-medium">Gross Profit</span>
                      <span className="font-bold text-blue-600">
                        {formatCurrency(profitLoss.gross_profit)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Total Expenses</span>
                      <span className="font-semibold text-red-600">
                        -{formatCurrency(profitLoss.total_expenses)}
                      </span>
                    </div>
                    <div className="border-t pt-2 flex justify-between items-center">
                      <span className="font-bold">Net Profit / Loss</span>
                      <span
                        className={`font-bold text-lg ${
                          profitLoss.net_profit >= 0 ? 'text-green-600' : 'text-red-600'
                        }`}
                      >
                        {formatCurrency(profitLoss.net_profit)}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Cash Flow</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Opening Balance</span>
                      <span className="font-semibold">
                        {formatCurrency(profitLoss.opening_balance)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm">Net Profit / Loss</span>
                      <span
                        className={`font-semibold ${
                          profitLoss.net_profit >= 0 ? 'text-green-600' : 'text-red-600'
                        }`}
                      >
                        {profitLoss.net_profit >= 0 ? '+' : ''}
                        {formatCurrency(profitLoss.net_profit)}
                      </span>
                    </div>
                    <div className="border-t pt-2 flex justify-between items-center">
                      <span className="font-bold">Closing Balance</span>
                      <span className="font-bold text-lg">
                        {formatCurrency(profitLoss.closing_balance)}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Chart */}
            <Card>
              <CardHeader>
                <CardTitle>Financial Overview Chart</CardTitle>
                <CardDescription>Visual representation of financial metrics</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={400}>
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip
                      formatter={(value: number) => formatCurrency(value)}
                    />
                    <Legend />
                    <Bar dataKey="value" fill="#3b82f6" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </>
        ) : (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground">
              Please select a date range to view the profit & loss report.
            </CardContent>
          </Card>
        )}
      </div>
    </MainLayout>
  );
};

export default AccountsProfitLossPage;
