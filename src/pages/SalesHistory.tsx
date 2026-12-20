import { Fragment, useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { useListPagination } from "@/hooks/useListPagination";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiClient } from "@/lib/api-client";
import { format } from "date-fns";
import {
  Search,
  FileText,
  Loader2,
  Calendar,
  Filter,
  ReceiptText,
  RefreshCw,
  Printer,
} from "lucide-react";
import { toast } from "sonner";

interface SaleItem {
  id: string;
  medicine_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  batch_number: string | null;
}

interface Sale {
  id: string;
  invoice_number: string;
  customer_name: string | null;
  customer_id?: string | null;
  customer_phone?: string | null;
  subtotal: number;
  discount_amount: number;
  tax_amount?: number;
  grand_total: number;
  payment_method: string;
  payment_status?: string | null;
  created_at: string;
  status: string;
  sale_items?: SaleItem[];
  items?: SaleItem[];
  has_sales_return?: boolean;
  amount_due?: number;
  amount_received?: number;
  change_amount?: number;
  advance_applied?: number;
  advance_saved?: number;
  net_amount?: number;
  /** Sum of amount_due > 0 for this customer (live outstanding). */
  customer_total_due_outstanding?: number | null;
}

/** Must match POS `PaymentMethod` values stored on `sales.payment_method` (lowercase). */
const paymentMethods = [
  { value: "all", label: "All Methods" },
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "bkash", label: "bKash" },
  { value: "nagad", label: "Nagad" },
  { value: "rocket", label: "Rocket" },
  { value: "other_mobile", label: "Other Mobile" },
  { value: "insurance", label: "Insurance" },
];

const paymentBadgeStyles: Record<string, string> = {
  cash: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  card: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
  bank_transfer: "bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300",
  bkash: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
  nagad: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
  rocket: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
  other_mobile: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
  insurance: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
};

function paymentLabel(raw: string | null | undefined): string {
  const m = String(raw ?? "").toLowerCase();
  const map: Record<string, string> = {
    cash: "Cash",
    card: "Card",
    bank_transfer: "Bank",
    bkash: "bKash",
    nagad: "Nagad",
    rocket: "Rocket",
    other_mobile: "Mobile",
    insurance: "Insurance",
  };
  return map[m] || (raw ? String(raw) : "—");
}

function money2(n: unknown): string {
  const x = Number(n ?? 0);
  return Number.isFinite(x) ? x.toFixed(2) : "0.00";
}

function saleTotalQty(sale: { sale_items?: SaleItem[] }): number {
  return (sale.sale_items ?? []).reduce((s, i) => s + Number(i.quantity ?? 0), 0);
}

/** Average unit rate from subtotal ÷ total qty (headline “Rate”). */
function saleAvgRate(sale: { subtotal?: number; sale_items?: SaleItem[] }): number {
  const qty = saleTotalQty(sale);
  if (qty <= 0) return 0;
  return Math.round((Number(sale.subtotal ?? 0) / qty) * 100) / 100;
}

function paymentStatusLabel(raw: string | null | undefined): string {
  const m = String(raw ?? "").toLowerCase();
  if (m === "partial") return "Partial";
  if (m === "completed") return "Completed";
  return raw ? String(raw) : "—";
}

function effectiveAmountReceived(sale: Sale): number {
  const gt = Number(sale.grand_total ?? 0);
  const due = Number(sale.amount_due ?? 0);
  const stored = sale.amount_received;
  if (stored != null && Number.isFinite(Number(stored))) return Number(stored);
  return Math.max(0, round2(gt - due));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export default function SalesHistory() {
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("all");
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [filterCustomerId, setFilterCustomerId] = useState<string | null>(null);
  const [customerPickSearch, setCustomerPickSearch] = useState("");

  const salesQuery = useQuery({
    queryKey: ["sales-history", dateFrom, dateTo, paymentMethod],
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const data = await apiClient.getSales({
        from_date: dateFrom || undefined,
        to_date: dateTo || undefined,
        payment_method: paymentMethod !== "all" ? paymentMethod : undefined,
        limit: 500,
      });
      const rows = Array.isArray(data) ? data : [];
      return rows.map((sale: Sale) => ({
        ...sale,
        sale_items: sale.sale_items || sale.items || [],
      }));
    },
  });

  const sales = salesQuery.data ?? [];

  const outstandingForDetails = useQuery({
    queryKey: ["customer-outstanding-sales-due", selectedSale?.customer_id],
    queryFn: () =>
      apiClient.getCustomerOutstandingSalesDue(selectedSale!.customer_id!),
    enabled: Boolean(isDetailsOpen && selectedSale?.customer_id),
  });

  const { data: customerPickHits = [] } = useQuery({
    queryKey: ["sales-history-customer-pick", customerPickSearch],
    queryFn: () => apiClient.getCustomers(customerPickSearch.trim()),
    enabled: customerPickSearch.trim().length >= 2,
  });

  const filteredSales = useMemo(() => {
    return sales.filter((sale) => {
      if (filterCustomerId && sale.customer_id !== filterCustomerId) return false;
      if (!searchQuery) return true;
      const q = searchQuery.toLowerCase();
      return (
        (sale.invoice_number?.toLowerCase().includes(q) ?? false) ||
        (sale.customer_name?.toLowerCase().includes(q) ?? false) ||
        (sale.customer_phone?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [sales, searchQuery, filterCustomerId]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: paginatedSales,
    totalCount: salesListCount,
    showingFrom,
    showingTo,
  } = useListPagination(filteredSales, 10, [
    searchQuery,
    dateFrom,
    dateTo,
    paymentMethod,
    filterCustomerId,
    sales.length,
  ]);

  const handleViewDetails = (sale: Sale) => {
    setSelectedSale(sale);
    setIsDetailsOpen(true);
  };

  const totalRevenue = filteredSales.reduce((sum, sale) => sum + Number(sale.grand_total), 0);
  const totalTransactions = filteredSales.length;

  const isLoading = salesQuery.isLoading;

  return (
    <MainLayout title="Sales History" subtitle="Transactions, customer filters, and return indicators">
      <div className="space-y-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Total Transactions
              </CardTitle>
              <ReceiptText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{totalTransactions}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Total Revenue (filtered)
              </CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">৳{Number(totalRevenue || 0).toFixed(2)}</div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Filter className="h-5 w-5" />
              Filters
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-6">
              <div className="space-y-2 lg:col-span-2">
                <Label htmlFor="search">Search</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="search"
                    placeholder="Invoice, customer, phone…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="dateFrom">From Date</Label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="dateFrom"
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="dateTo">To Date</Label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="dateTo"
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Payment Method</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {paymentMethods.map((method) => (
                      <SelectItem key={method.value} value={method.value}>
                        {method.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Customer scope</Label>
                <div className="flex gap-2">
                  <Input
                    placeholder="Find customer…"
                    value={customerPickSearch}
                    onChange={(e) => setCustomerPickSearch(e.target.value)}
                  />
                  {filterCustomerId && (
                    <Button variant="outline" size="sm" onClick={() => setFilterCustomerId(null)}>
                      Clear
                    </Button>
                  )}
                </div>
                {customerPickSearch.trim().length >= 2 && customerPickHits.length > 0 && (
                  <div className="max-h-36 overflow-auto rounded-md border bg-popover text-sm shadow">
                    {customerPickHits.map((c: { id: string; name: string; phone?: string }) => (
                      <button
                        key={c.id}
                        type="button"
                        className="flex w-full flex-col px-3 py-2 text-left hover:bg-muted"
                        onClick={() => {
                          setFilterCustomerId(c.id);
                          setCustomerPickSearch("");
                          toast.info(`Filtering ${c.name}`);
                        }}
                      >
                        <span>{c.name}</span>
                        <span className="text-xs text-muted-foreground">{c.phone}</span>
                      </button>
                    ))}
                  </div>
                )}
                {filterCustomerId && (
                  <p className="text-xs text-muted-foreground">Showing sales for one customer only.</p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle>Transactions</CardTitle>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                title="Open print view — use browser Print → Save as PDF"
                onClick={() => {
                  const qs = new URLSearchParams();
                  if (dateFrom) qs.set("from", dateFrom);
                  if (dateTo) qs.set("to", dateTo);
                  if (paymentMethod !== "all") qs.set("pm", paymentMethod);
                  window.open(`/sales-history/print?${qs.toString()}`, "_blank", "noopener,noreferrer");
                }}
              >
                <Printer className="mr-2 h-4 w-4" />
                Print / PDF
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={salesQuery.isFetching}
                onClick={() => salesQuery.refetch()}
                title="Reload from server"
              >
                <RefreshCw className={`mr-2 h-4 w-4 ${salesQuery.isFetching ? "animate-spin" : ""}`} />
                Refresh
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {salesQuery.isError ? (
              <div className="flex flex-col items-center justify-center py-12 text-destructive">
                <p className="font-medium">Could not load sales</p>
                <p className="text-sm text-muted-foreground">
                  {(salesQuery.error as Error)?.message || "Check that the server is running."}
                </p>
              </div>
            ) : isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              </div>
            ) : filteredSales.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <ReceiptText className="mb-4 h-12 w-12" />
                <p>No transactions found</p>
              </div>
            ) : (
              <Fragment>
              <div className="w-full overflow-x-auto rounded-md border border-border/60">
              <Table>
                <TableHeader>
                  <TableRow className="whitespace-nowrap">
                    <TableHead className="sticky left-0 z-10 min-w-[7rem] bg-card">Sale #</TableHead>
                    <TableHead className="min-w-[8rem]">Customer</TableHead>
                    <TableHead className="min-w-[6.5rem]">Phone</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead>Payment</TableHead>
                    <TableHead>Pay status</TableHead>
                    <TableHead className="text-right">Gross</TableHead>
                    <TableHead className="text-right">Discount</TableHead>
                    <TableHead className="text-right">Tax</TableHead>
                    <TableHead className="text-right">Net</TableHead>
                    <TableHead className="text-right">Paid</TableHead>
                    <TableHead className="text-right">Change</TableHead>
                    <TableHead className="text-right">Advance</TableHead>
                    <TableHead className="text-right">Due</TableHead>
                    <TableHead className="text-right min-w-[6rem]">Total due</TableHead>
                    <TableHead className="min-w-[8rem]">Date</TableHead>
                    <TableHead className="sticky right-0 z-10 min-w-[5.5rem] bg-card text-right">Act</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedSales.map((sale) => {
                    const due = Number(sale.amount_due ?? 0);
                    const qty = saleTotalQty(sale);
                    const rate = saleAvgRate(sale);
                    const gross = Number(sale.subtotal ?? 0);
                    const disc = Number(sale.discount_amount ?? 0);
                    const tax = Number(sale.tax_amount ?? 0);
                    const net = Number(sale.grand_total ?? 0);
                    const paid = effectiveAmountReceived(sale);
                    const chg = Number(sale.change_amount ?? 0);
                    const adv = Number(sale.advance_applied ?? 0);
                    const totalDue =
                      sale.customer_id != null
                        ? Number(sale.customer_total_due_outstanding ?? 0)
                        : null;
                    return (
                      <TableRow key={sale.id} className="whitespace-nowrap text-xs">
                        <TableCell className="sticky left-0 z-10 bg-card font-medium">
                          <div className="flex flex-col gap-0.5">
                            <span>{sale.invoice_number}</span>
                            {sale.has_sales_return && (
                              <Badge variant="secondary" className="h-4 w-fit px-1 text-[9px]">
                                Return
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="max-w-[10rem] truncate" title={sale.customer_name || ""}>
                            {sale.customer_name || "Walk-in"}
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground tabular-nums">
                          {sale.customer_phone || "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{qty}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {qty > 0 ? `৳${money2(rate)}` : "—"}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="secondary"
                            className={
                              paymentBadgeStyles[String(sale.payment_method || "").toLowerCase()] || ""
                            }
                          >
                            {paymentLabel(sale.payment_method)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={
                              String(sale.payment_status ?? "").toLowerCase() === "partial"
                                ? "border-amber-500/60 text-amber-900"
                                : "border-emerald-500/50 text-emerald-800"
                            }
                          >
                            {paymentStatusLabel(sale.payment_status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">৳{money2(gross)}</TableCell>
                        <TableCell className="text-right tabular-nums text-destructive">
                          {disc > 0 ? `-৳${money2(disc)}` : "৳0.00"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {tax > 0 ? `৳${money2(tax)}` : "৳0.00"}
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">৳{money2(net)}</TableCell>
                        <TableCell className="text-right tabular-nums">৳{money2(paid)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {chg > 0.005 ? `৳${money2(chg)}` : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {adv > 0.005 ? `৳${money2(adv)}` : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {due > 0.005 ? (
                            <span className="font-medium text-amber-800">৳{money2(due)}</span>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {totalDue != null && Number.isFinite(totalDue) && totalDue > 0.005 ? (
                            <span className="font-medium text-amber-900">৳{money2(totalDue)}</span>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {format(new Date(sale.created_at), "dd MMM yy HH:mm")}
                        </TableCell>
                        <TableCell className="sticky right-0 z-10 bg-card text-right">
                          <button
                            type="button"
                            className="list-doc-action-btn list-doc-action-btn--view"
                            title="View details"
                            aria-label="View transaction details"
                            onClick={() => handleViewDetails(sale)}
                          >
                            <FileText className="h-4 w-4" />
                          </button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              </div>
              <TablePaginationBar
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                showingFrom={showingFrom}
                showingTo={showingTo}
                totalCount={salesListCount}
              />
              </Fragment>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
        <DialogContent className="flex max-h-[90vh] max-w-3xl flex-col overflow-hidden p-0">
          <DialogHeader className="border-b bg-muted/30 px-6 pb-4 pt-6">
            <DialogTitle className="text-xl">
              Transaction Details — {selectedSale?.invoice_number}
            </DialogTitle>
          </DialogHeader>
          {selectedSale && (
            <div className="flex-1 overflow-y-auto px-6 py-4">
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4 rounded-lg bg-muted/30 p-4">
                  <div className="space-y-1">
                    <span className="text-sm font-medium text-muted-foreground">Date & Time</span>
                    <p className="font-medium">
                      {format(new Date(selectedSale.created_at), "dd MMM yyyy, HH:mm")}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-sm font-medium text-muted-foreground">Customer</span>
                    <p className="font-medium">{selectedSale.customer_name || "Walk-in"}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-sm font-medium text-muted-foreground">Payment Method</span>
                    <p className="font-medium">{paymentLabel(selectedSale.payment_method)}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-sm font-medium text-muted-foreground">Payment status</span>
                    <Badge variant="outline" className="mt-1">
                      {paymentStatusLabel(selectedSale.payment_status)}
                    </Badge>
                  </div>
                  <div className="space-y-1">
                    <span className="text-sm font-medium text-muted-foreground">Sale record</span>
                    <Badge variant="secondary" className="mt-1">
                      {selectedSale.status}
                    </Badge>
                  </div>
                  {selectedSale.has_sales_return && (
                    <div className="space-y-1">
                      <span className="text-sm font-medium text-muted-foreground">Returns</span>
                      <Badge variant="secondary" className="mt-1">
                        Sales return linked
                      </Badge>
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  <h4 className="text-lg font-semibold">
                    Items ({selectedSale.sale_items?.length || 0})
                  </h4>
                  <div className="overflow-hidden rounded-lg border">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-muted/50">
                            <TableHead className="font-semibold">Medicine</TableHead>
                            <TableHead className="font-semibold">Batch</TableHead>
                            <TableHead className="text-center font-semibold">Qty</TableHead>
                            <TableHead className="text-right font-semibold">Unit Price</TableHead>
                            <TableHead className="text-right font-semibold">Total</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(selectedSale.sale_items || []).map((item, index) => (
                            <TableRow
                              key={item.id}
                              className={index % 2 === 0 ? "bg-background" : "bg-muted/20"}
                            >
                              <TableCell className="font-medium">{item.medicine_name}</TableCell>
                              <TableCell className="text-muted-foreground">
                                {item.batch_number || "-"}
                              </TableCell>
                              <TableCell className="text-center">{item.quantity}</TableCell>
                              <TableCell className="text-right">
                                ৳{Number(item.unit_price || 0).toFixed(2)}
                              </TableCell>
                              <TableCell className="text-right font-medium">
                                ৳{Number(item.line_total || 0).toFixed(2)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-lg bg-muted/20 p-4 pt-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-muted-foreground">Gross (subtotal):</span>
                    <span className="font-medium">৳{Number(selectedSale.subtotal || 0).toFixed(2)}</span>
                  </div>
                  {Number(selectedSale.discount_amount) > 0 && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-destructive">Discount:</span>
                      <span className="font-medium text-destructive">
                        -৳{Number(selectedSale.discount_amount || 0).toFixed(2)}
                      </span>
                    </div>
                  )}
                  {Number(selectedSale.tax_amount ?? 0) > 0 && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-muted-foreground">Tax / VAT:</span>
                      <span className="font-medium">৳{Number(selectedSale.tax_amount || 0).toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between border-t border-border pt-2">
                    <span className="text-lg font-semibold">Net (grand total):</span>
                    <span className="text-lg font-bold text-primary">
                      ৳{Number(selectedSale.grand_total || 0).toFixed(2)}
                    </span>
                  </div>
                  {(() => {
                    const dueOnInvoice = Number(selectedSale.amount_due || 0);
                    const received = effectiveAmountReceived(selectedSale);
                    const chg = Number(selectedSale.change_amount ?? 0);
                    const adv = Number(selectedSale.advance_applied ?? 0);
                    return (
                      <>
                        <div className="flex items-center justify-between border-t border-border pt-2 text-sm">
                          <span className="font-medium text-muted-foreground">Amount paid:</span>
                          <span className="font-medium">৳{received.toFixed(2)}</span>
                        </div>
                        {chg > 0.005 && (
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-medium text-muted-foreground">Change:</span>
                            <span className="font-medium">৳{chg.toFixed(2)}</span>
                          </div>
                        )}
                        {adv > 0.005 && (
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-medium text-muted-foreground">Advance applied:</span>
                            <span className="font-medium">৳{adv.toFixed(2)}</span>
                          </div>
                        )}
                        {dueOnInvoice > 0 && (
                          <div className="flex items-center justify-between text-sm font-semibold text-orange-700 dark:text-orange-400">
                            <span>Remaining due (this sale):</span>
                            <span>৳{dueOnInvoice.toFixed(2)}</span>
                          </div>
                        )}
                      </>
                    );
                  })()}
                  {selectedSale.customer_id && (
                    <div className="mt-2 rounded-md border border-amber-300/80 bg-amber-50/80 px-3 py-2 dark:border-amber-700 dark:bg-amber-950/40">
                      <div className="flex items-center justify-between text-sm font-semibold text-amber-950 dark:text-amber-100">
                        <span>Customer total due (all unpaid invoices):</span>
                        <span>
                          {outstandingForDetails.isLoading ? (
                            <Loader2 className="inline h-4 w-4 animate-spin" />
                          ) : (
                            `৳${Number(outstandingForDetails.data?.total_due ?? 0).toFixed(2)}`
                          )}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Current outstanding balance on this customer&apos;s account.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </MainLayout>
  );
}
