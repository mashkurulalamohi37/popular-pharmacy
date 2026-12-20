import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { MainLayout } from "@/components/layout/MainLayout";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BarChart3,
  TrendingUp,
  Calendar,
  DollarSign,
  ShoppingCart,
  RotateCcw,
  Loader2,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { apiClient } from "@/lib/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Period = "today" | "7days" | "30days" | "90days";

function periodToRange(period: Period): { from: string; to: string } {
  const end = new Date();
  const to = format(end, "yyyy-MM-dd");
  let start: Date;
  if (period === "today") start = end;
  else if (period === "7days") start = subDays(end, 6);
  else if (period === "30days") start = subDays(end, 29);
  else start = subDays(end, 89);
  const from = format(start, "yyyy-MM-dd");
  return { from, to };
}

export default function Reports() {
  const [period, setPeriod] = useState<Period>("7days");
  const range = useMemo(() => periodToRange(period), [period]);

  const salesQuery = useQuery({
    queryKey: ["reports-sales", range.from, range.to],
    queryFn: () =>
      apiClient.getSales({
        from_date: range.from,
        to_date: range.to,
      }),
  });

  const returnsQuery = useQuery({
    queryKey: ["reports-returns"],
    queryFn: () => apiClient.getSalesReturns(),
  });

  const sales = salesQuery.data ?? [];
  const salesReturns = returnsQuery.data ?? [];

  const metrics = useMemo(() => {
    const gross = sales.reduce((s, x: any) => s + Number(x.grand_total ?? 0), 0);
    const approvedReturnsInRange = salesReturns.filter((r: any) => {
      if (r.status !== "approved") return false;
      const raw = r.created_at || r.approved_at;
      if (!raw) return false;
      const ds = format(new Date(raw), "yyyy-MM-dd");
      return ds >= range.from && ds <= range.to;
    });
    const returnTotal = approvedReturnsInRange.reduce(
      (s, r: any) => s + Number(r.total_amount ?? 0),
      0
    );
    const net = Math.max(0, gross - returnTotal);
    return {
      gross,
      returnTotal,
      net,
      transactions: sales.length,
      returnCount: approvedReturnsInRange.length,
    };
  }, [sales, salesReturns, range.from, range.to]);

  const chartData = useMemo(() => {
    const byDay: Record<string, number> = {};
    for (const row of sales as any[]) {
      const d = row.created_at ? format(new Date(row.created_at), "yyyy-MM-dd") : "";
      if (!d) continue;
      byDay[d] = (byDay[d] || 0) + Number(row.grand_total ?? 0);
    }
    const keys = Object.keys(byDay).sort();
    return keys.map((date) => ({
      date: format(new Date(date + "T12:00:00"), "MMM d"),
      sales: Math.round(byDay[date] * 100) / 100,
    }));
  }, [sales]);

  const topItems = useMemo(() => {
    const map: Record<string, { name: string; units: number; revenue: number }> = {};
    for (const sale of sales as any[]) {
      const items = sale.sale_items || [];
      for (const it of items) {
        const name = it.medicine_name || "Item";
        if (!map[name]) map[name] = { name, units: 0, revenue: 0 };
        map[name].units += Number(it.quantity ?? 0);
        map[name].revenue += Number(it.line_total ?? 0);
      }
    }
    return Object.values(map)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);
  }, [sales]);

  const loading = salesQuery.isLoading || returnsQuery.isLoading;

  return (
    <MainLayout title="Reports & Analytics" subtitle="Live figures from POS sales and approved sales returns">
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
          <SelectTrigger className="w-44">
            <Calendar className="mr-2 h-4 w-4" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="today">Today</SelectItem>
            <SelectItem value="7days">Last 7 days</SelectItem>
            <SelectItem value="30days">Last 30 days</SelectItem>
            <SelectItem value="90days">Last 90 days</SelectItem>
          </SelectContent>
        </Select>
        <span className="text-sm text-muted-foreground">
          {range.from === range.to ? range.from : `${range.from} → ${range.to}`}
        </span>
      </div>

      {loading ? (
        <div className="flex justify-center py-24">
          <Loader2 className="h-10 w-10 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          <div className="mb-6 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Gross sales
                </CardTitle>
                <DollarSign className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">৳{metrics.gross.toFixed(2)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Sales returns (approved)
                </CardTitle>
                <RotateCcw className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-amber-800 dark:text-amber-400">
                  ৳{metrics.returnTotal.toFixed(2)}
                </p>
                <p className="text-xs text-muted-foreground">{metrics.returnCount} return orders</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Net (approx.)
                </CardTitle>
                <TrendingUp className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">৳{metrics.net.toFixed(2)}</p>
                <p className="text-xs text-muted-foreground">Gross − approved returns in period*</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Transactions
                </CardTitle>
                <ShoppingCart className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">{metrics.transactions}</p>
              </CardContent>
            </Card>
          </div>

          <div className="mb-6 grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <BarChart3 className="h-5 w-5" />
                  Daily sales
                </CardTitle>
                <CardDescription>Grand total per calendar day in range</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-72">
                  {chartData.length === 0 ? (
                    <p className="py-12 text-center text-muted-foreground">No sales in this period.</p>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                        <defs>
                          <linearGradient id="repSalesGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="hsl(173, 58%, 39%)" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="hsl(173, 58%, 39%)" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                        <XAxis
                          dataKey="date"
                          tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                          axisLine={{ stroke: "hsl(var(--border))" }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => `৳${Number(v) >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "hsl(var(--card))",
                            border: "1px solid hsl(var(--border))",
                            borderRadius: "8px",
                            fontSize: "12px",
                          }}
                          formatter={(value: number) => [`৳${value.toLocaleString()}`, "Sales"]}
                        />
                        <Area
                          type="monotone"
                          dataKey="sales"
                          stroke="hsl(173, 58%, 39%)"
                          fill="url(#repSalesGrad)"
                          strokeWidth={2}
                          name="Sales"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Top items (period)</CardTitle>
                <CardDescription>By line revenue</CardDescription>
              </CardHeader>
              <CardContent>
                {topItems.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No line data.</p>
                ) : (
                  <ul className="space-y-3">
                    {topItems.map((item, i) => (
                      <li key={item.name} className="flex items-start justify-between gap-2 text-sm">
                        <span className="text-muted-foreground">{i + 1}.</span>
                        <span className="flex-1 font-medium leading-tight">{item.name}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          ৳{item.revenue.toFixed(0)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </MainLayout>
  );
}
