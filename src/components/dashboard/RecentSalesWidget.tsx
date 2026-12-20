import { ArrowRight, Receipt, Loader2, ShoppingCart, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { formatCurrencyWithCommas } from "@/lib/currency";
import { cn } from "@/lib/utils";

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

const paymentBadges: Record<
  string,
  { label: string; className: string }
> = {
  cash: {
    label: "Cash",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400",
  },
  card: {
    label: "Card",
    className: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400",
  },
  mobile: {
    label: "bKash/MFS",
    className: "bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/40 dark:text-cyan-400",
  },
  upi: {
    label: "Digital",
    className: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-400",
  },
  insurance: {
    label: "Insurance",
    className: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400",
  },
};

function getPaymentBadge(method: string) {
  const m = (method || "").toLowerCase();
  return (
    paymentBadges[m] || {
      label: method || "Cash",
      className: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300",
    }
  );
}

export function RecentSalesWidget({ sales, isLoading }: RecentSalesWidgetProps) {
  return (
    <div className="bg-white dark:bg-card rounded-lg border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Recent Transactions</h3>
          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            {sales.length}
          </span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs font-semibold text-[#3484bf] hover:text-[#286b9c] hover:bg-[#daf5fc]/50 gap-0.5 px-2"
          asChild
        >
          <Link to="/sales-history">
            View All
            <ArrowRight className="h-3 w-3" />
          </Link>
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="h-5 w-5 animate-spin text-[#3484bf]" />
        </div>
      ) : sales.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 px-4 text-center">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#daf5fc] text-[#3484bf] mb-2">
            <Receipt className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            No sales recorded today
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Transactions processed at the POS terminal will be listed here.
          </p>
          <Button
            size="sm"
            className="mt-3 !bg-[#3484bf] hover:!bg-[#2b6fa3] text-white font-semibold text-xs h-8 px-3 rounded shadow-xs flex items-center gap-1.5"
            style={{ backgroundColor: "#3484bf", backgroundImage: "none" }}
            asChild
          >
            <Link to="/pos">
              <ShoppingCart className="h-3.5 w-3.5" />
              New Sale (F10)
            </Link>
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#daf5fc]/80 dark:bg-slate-900/60 border-b border-[#bce3f7] dark:border-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">
                <th className="py-2 px-3">Invoice #</th>
                <th className="py-2 px-3">Customer</th>
                <th className="py-2 px-3 text-center">Items</th>
                <th className="py-2 px-3 text-right">Total</th>
                <th className="py-2 px-3 text-center">Payment</th>
                <th className="py-2 px-3 text-right">Print</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sales.map((sale) => {
                const badge = getPaymentBadge(sale.payment_method);
                let timeLabel = "";
                try {
                  timeLabel = formatDistanceToNow(new Date(sale.created_at), {
                    addSuffix: true,
                  });
                } catch {
                  timeLabel = "";
                }

                return (
                  <tr
                    key={sale.id}
                    className="hover:bg-[#f0f8fd] dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2 px-3">
                      <Link
                        to={`/sales-history?invoice=${sale.invoice_number}`}
                        className="font-bold text-slate-900 dark:text-white hover:text-[#3484bf]"
                      >
                        {sale.invoice_number}
                      </Link>
                      {timeLabel && (
                        <p className="text-[10px] text-slate-400">{timeLabel}</p>
                      )}
                    </td>
                    <td className="py-2 px-3 font-medium text-slate-700 dark:text-slate-300">
                      {sale.customer_name?.trim() || "Walk-in"}
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-semibold text-slate-600">
                      {sale.item_count}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                      {formatCurrencyWithCommas(sale.grand_total)}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span
                        className={cn(
                          "inline-block px-1.5 py-0.2 rounded text-[10px] font-semibold border",
                          badge.className
                        )}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-slate-500 hover:text-[#3484bf]"
                        asChild
                      >
                        <Link to={`/sales-history?invoice=${sale.invoice_number}`}>
                          <Printer className="h-3 w-3" />
                        </Link>
                      </Button>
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
