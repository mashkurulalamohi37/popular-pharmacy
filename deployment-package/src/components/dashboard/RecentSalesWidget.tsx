import { ArrowRight, Receipt, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { formatCurrencyWithCommas } from "@/lib/currency";

export interface DashboardRecentSale {
  id: string;
  invoice_number: string;
  customer_name: string | null;
  item_count: number;
  grand_total: number;
  payment_method: string;
  created_at: string;
}

interface RecentSalesWidgetProps {
  sales: DashboardRecentSale[];
  isLoading?: boolean;
}

const paymentBadges: Record<string, string> = {
  cash: "bg-success/10 text-success",
  card: "bg-info/10 text-info",
  mobile: "bg-primary/10 text-primary",
  upi: "bg-primary/10 text-primary",
  insurance: "bg-warning/10 text-warning",
};

function normalizePayment(method: string): string {
  const m = method.toLowerCase();
  if (m === "mobile") return "mobile";
  if (paymentBadges[m]) return m;
  return "cash";
}

export function RecentSalesWidget({ sales, isLoading }: RecentSalesWidgetProps) {
  return (
    <div className="card-elevated p-5 animate-fade-in">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-base font-semibold text-foreground">Recent Sales</h3>
          <p className="text-sm text-muted-foreground">Latest transactions</p>
        </div>
        <Button variant="ghost" size="sm" className="text-primary hover:text-primary/80" asChild>
          <Link to="/sales-history">
            View All
            <ArrowRight className="ml-1 h-4 w-4" />
          </Link>
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : sales.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">
          No sales yet.{" "}
          <Link to="/pos" className="text-primary hover:underline">
            Create your first sale
          </Link>
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="table-header text-left pb-3">Invoice</th>
                <th className="table-header text-left pb-3">Customer</th>
                <th className="table-header text-center pb-3">Items</th>
                <th className="table-header text-right pb-3">Total</th>
                <th className="table-header text-center pb-3">Payment</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((sale) => {
                const pay = normalizePayment(sale.payment_method);
                let timeLabel = "";
                try {
                  timeLabel = formatDistanceToNow(new Date(sale.created_at), { addSuffix: true });
                } catch {
                  timeLabel = "";
                }
                return (
                  <tr key={sale.id} className="table-row">
                    <td className="py-3">
                      <div className="flex items-center gap-2">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted">
                          <Receipt className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-foreground">{sale.invoice_number}</p>
                          <p className="text-xs text-muted-foreground">{timeLabel}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3">
                      <p className="text-sm text-foreground">
                        {sale.customer_name?.trim() || "Walk-in"}
                      </p>
                    </td>
                    <td className="py-3 text-center">
                      <span className="text-sm text-muted-foreground">{sale.item_count}</span>
                    </td>
                    <td className="py-3 text-right">
                      <span className="text-sm font-semibold text-foreground">
                        {formatCurrencyWithCommas(sale.grand_total)}
                      </span>
                    </td>
                    <td className="py-3 text-center">
                      <span
                        className={`px-2 py-1 rounded-full text-xs font-medium capitalize ${
                          paymentBadges[pay] ?? paymentBadges.cash
                        }`}
                      >
                        {pay}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
