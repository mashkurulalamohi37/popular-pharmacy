import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient } from "@/lib/api-client";
import { useAccountsEnabled } from "@/hooks/useAccountsEnabled";
import {
  ArrowLeft,
  RefreshCw,
  Wallet,
  CreditCard,
  Receipt,
  Search,
  PlusCircle,
  Loader2,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { toast } from "sonner";
import { useListPagination } from "@/hooks/useListPagination";
import { TablePaginationBar } from "@/components/ui/table-pagination-bar";
import { formatAmountForInput } from "@/utils/amountInput";

const NO_PO_LINK = "__none__";

interface SupplierAccountSummary {
  supplier_id: string;
  supplier_name: string;
  supplier_phone?: string;
  supplier_email?: string;
  balance?: number;
  total_purchases?: number;
  total_payments?: number;
  opening_payable?: number;
  last_transaction_at?: string;
}

interface LedgerRow {
  id?: string;
  date?: string;
  created_at?: string;
  transaction_type?: string;
  description?: string;
  amount?: number;
}

function formatCurrency(amount: number | undefined | null) {
  const n = Number(amount ?? 0);
  return `৳${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Display in amount inputs: integers without decimals, otherwise 2 decimal places. */
function formatAmountForInput(value: number | string | undefined | null): string {
  const n = typeof value === "string" ? parseFloat(value.replace(/,/g, "")) : Number(value);
  if (!Number.isFinite(n) || n < 0) return "";
  const rounded = Math.round(n * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2);
}

function sanitizeAmountWhileTyping(raw: string): string {
  let cleaned = raw.replace(/[^\d.]/g, "");
  const dot = cleaned.indexOf(".");
  if (dot !== -1) {
    cleaned = cleaned.slice(0, dot + 1) + cleaned.slice(dot + 1).replace(/\./g, "");
    const [intPart, decPart = ""] = cleaned.split(".");
    cleaned = intPart + "." + decPart.slice(0, 2);
  }
  return cleaned;
}

function formatLedgerDateTime(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return format(d, "dd MMM yyyy, HH:mm");
}

function ledgerTypeBadgeClass(transactionType: string | undefined) {
  const t = (transactionType || "").toUpperCase();
  if (t.includes("PAYMENT")) {
    return "bg-emerald-50 text-emerald-900 border-emerald-200";
  }
  if (t.includes("RETURN") || t.includes("CREDIT")) {
    return "bg-amber-50 text-amber-900 border-amber-200";
  }
  if (t.includes("OPENING")) {
    return "bg-violet-50 text-violet-900 border-violet-200";
  }
  return "bg-slate-50 text-slate-800 border-slate-200";
}

function formatLedgerTypeLabel(transactionType: string | undefined) {
  return (transactionType || "—").replace(/_/g, " ");
}

function formatLedgerAmount(amount: number | undefined | null) {
  const n = Number(amount ?? 0);
  const abs = Math.abs(n);
  const formatted = abs.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (n < 0) return `-৳${formatted}`;
  return `৳${formatted}`;
}

const SupplierAccountManagementPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { enabled: accountsEnabled } = useAccountsEnabled();
  const [searchTerm, setSearchTerm] = useState("");
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [openingOpen, setOpeningOpen] = useState(false);
  const [selected, setSelected] = useState<SupplierAccountSummary | null>(null);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState("");
  const [purchaseOrders, setPurchaseOrders] = useState<
    { id: string; po_number?: string; amount_due?: number }[]
  >([]);
  const [loadingPos, setLoadingPos] = useState(false);
  const [openingSupplierId, setOpeningSupplierId] = useState("");
  const [openingAmount, setOpeningAmount] = useState("");
  const [openingNotes, setOpeningNotes] = useState("");
  const [openingSubmitting, setOpeningSubmitting] = useState(false);

  const { data: accounts = [], isLoading, refetch, isFetching } = useQuery<SupplierAccountSummary[]>({
    queryKey: ["supplierAccounts"],
    queryFn: () => apiClient.getSupplierAccounts(),
    enabled: accountsEnabled,
  });

  const { data: suppliersForOpening = [] } = useQuery({
    queryKey: ["suppliers", "opening"],
    queryFn: () => apiClient.getSuppliers(),
    enabled: accountsEnabled && openingOpen,
  });

  const filtered = useMemo(() => {
    if (!searchTerm.trim()) return accounts;
    const q = searchTerm.toLowerCase();
    return accounts.filter(
      (a) =>
        (a.supplier_name || "").toLowerCase().includes(q) ||
        (a.supplier_phone || "").toLowerCase().includes(q) ||
        (a.supplier_email || "").toLowerCase().includes(q)
    );
  }, [accounts, searchTerm]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: pageAccounts,
    totalCount,
    showingFrom,
    showingTo,
  } = useListPagination(filtered, 10, [filtered.length, searchTerm]);

  const totalDue = accounts.reduce((s, a) => s + (a.balance || 0), 0);
  const totalPurchases = accounts.reduce((s, a) => s + (a.total_purchases || 0), 0);
  const totalPayments = accounts.reduce((s, a) => s + (a.total_payments || 0), 0);
  const suppliersWithDue = accounts.filter((a) => (a.balance || 0) > 0).length;

  const openLedger = async (account: SupplierAccountSummary) => {
    setSelected(account);
    setLedgerOpen(true);
    setLedgerLoading(true);
    try {
      const rows = await apiClient.getSupplierLedger(account.supplier_id);
      setLedger(Array.isArray(rows) ? rows : []);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to load ledger");
    } finally {
      setLedgerLoading(false);
    }
  };

  const openPayment = async (account: SupplierAccountSummary) => {
    setSelected(account);
    setPaymentAmount("");
    setPaymentReference("");
    setPaymentNotes("");
    setSelectedPoId("");
    setPaymentOpen(true);
    setLoadingPos(true);
    try {
      const all = await apiClient.getPurchaseOrders({ status: "all" });
      const unpaid = (all || []).filter(
        (po: { supplier_id?: string; amount_due?: number }) =>
          po.supplier_id === account.supplier_id && (po.amount_due || 0) > 0
      );
      setPurchaseOrders(unpaid);
    } catch {
      setPurchaseOrders([]);
    } finally {
      setLoadingPos(false);
    }
  };

  const handleOpeningSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(openingAmount);
    if (!openingSupplierId || !Number.isFinite(amt) || amt <= 0) {
      toast.error("Select a supplier and enter a valid amount");
      return;
    }
    setOpeningSubmitting(true);
    try {
      await apiClient.postSupplierOpeningDue({
        supplier_id: openingSupplierId,
        amount: amt,
        notes: openingNotes.trim() || undefined,
      });
      toast.success("Opening supplier due recorded");
      setOpeningOpen(false);
      setOpeningSupplierId("");
      setOpeningAmount("");
      setOpeningNotes("");
      await queryClient.invalidateQueries({ queryKey: ["supplierAccounts"] });
      refetch();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setOpeningSubmitting(false);
    }
  };

  const selectedPo = useMemo(
    () => purchaseOrders.find((p) => p.id === selectedPoId) ?? null,
    [purchaseOrders, selectedPoId]
  );

  const paymentMaxAmount = useMemo(() => {
    if (selectedPoId && selectedPo) {
      return Number(selectedPo.amount_due ?? 0);
    }
    return Number(selected?.balance ?? 0);
  }, [selectedPoId, selectedPo, selected?.balance]);

  const handleRecordPayment = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selected) return;
    const amount = parseFloat(paymentAmount.replace(/,/g, ""));
    if (!amount || amount <= 0) {
      toast.error("Enter a valid payment amount");
      return;
    }
    if ((selected.balance || 0) <= 0) {
      toast.error("No outstanding balance for this supplier");
      return;
    }
    if (selectedPoId) {
      const po = purchaseOrders.find((p) => p.id === selectedPoId);
      if (po && amount > (po.amount_due || 0) + 0.0001) {
        toast.error(`Amount cannot exceed PO due of ${formatCurrency(po.amount_due)}`);
        return;
      }
    } else if (amount > (selected.balance || 0) + 0.0001) {
      toast.error(`Amount cannot exceed total due of ${formatCurrency(selected.balance)}`);
      return;
    }
    setPaymentSubmitting(true);
    try {
      await apiClient.recordSupplierPayment({
        supplier_id: selected.supplier_id,
        amount,
        reference_id: paymentReference.trim() || undefined,
        notes: paymentNotes.trim() || undefined,
        purchase_order_id: selectedPoId || undefined,
      });
      toast.success("Supplier payment recorded. Cash balance and payable updated.");
      setPaymentOpen(false);
      setSelected(null);
      setPaymentAmount("");
      setPaymentReference("");
      setPaymentNotes("");
      setSelectedPoId("");
      await queryClient.invalidateQueries({ queryKey: ["supplierAccounts"] });
      await queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      await queryClient.invalidateQueries({ queryKey: ["accountTransactions"] });
      refetch();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Payment failed");
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const fillPaymentFullDue = () => {
    if (paymentMaxAmount > 0) {
      setPaymentAmount(formatAmountForInput(paymentMaxAmount));
    }
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, setCurrentPage]);

  return (
    <MainLayout
      title="Supplier Account Management"
      subtitle="Track supplier balances, payments, and outstanding dues"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate("/accounts")}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            Accounts
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setOpeningOpen(true)}>
              <PlusCircle className="h-4 w-4 mr-2" />
              Opening balance
            </Button>
            <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-6 flex items-center gap-4">
              <div className="p-3 rounded-full bg-blue-100 text-blue-600">
                <CreditCard className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Suppliers with Due</p>
                <p className="text-2xl font-semibold">{suppliersWithDue}</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 flex items-center gap-4">
              <div className="p-3 rounded-full bg-emerald-100 text-emerald-600">
                <Receipt className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Purchases</p>
                <p className="text-2xl font-semibold">{formatCurrency(totalPurchases)}</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 flex items-center gap-4">
              <div className="p-3 rounded-full bg-purple-100 text-purple-600">
                <RefreshCw className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Payments</p>
                <p className="text-2xl font-semibold">{formatCurrency(totalPayments)}</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 flex items-center gap-4">
              <div className="p-3 rounded-full bg-red-100 text-red-600">
                <Wallet className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Outstanding Due</p>
                <p className="text-2xl font-semibold text-red-600">{formatCurrency(totalDue)}</p>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <span>Supplier Accounts</span>
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="Search by supplier name, phone, or email..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Balance (Due)</TableHead>
                  <TableHead>Total Purchases</TableHead>
                  <TableHead>Total Payments</TableHead>
                  <TableHead>Last Activity</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                      Loading…
                    </TableCell>
                  </TableRow>
                ) : pageAccounts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                      No suppliers found.
                    </TableCell>
                  </TableRow>
                ) : (
                  pageAccounts.map((account) => {
                    const due = account.balance || 0;
                    const contact = [account.supplier_phone, account.supplier_email]
                      .filter(Boolean)
                      .join(" • ");
                    return (
                      <TableRow key={account.supplier_id}>
                        <TableCell className="font-medium">{account.supplier_name}</TableCell>
                        <TableCell>{contact || "—"}</TableCell>
                        <TableCell>
                          <Badge variant={due > 0 ? "destructive" : "outline"}>
                            {formatCurrency(due)}
                          </Badge>
                        </TableCell>
                        <TableCell>{formatCurrency(account.total_purchases)}</TableCell>
                        <TableCell>{formatCurrency(account.total_payments)}</TableCell>
                        <TableCell>
                          {account.last_transaction_at
                            ? format(new Date(account.last_transaction_at), "PPP")
                            : "—"}
                        </TableCell>
                        <TableCell className="text-right space-x-2">
                          <Button variant="outline" size="sm" onClick={() => openLedger(account)}>
                            View Ledger
                          </Button>
                          <Button
                            size="sm"
                            className="bg-green-600 hover:bg-green-700 text-white"
                            disabled={due <= 0}
                            onClick={() => openPayment(account)}
                          >
                            Record Payment
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
            <TablePaginationBar
              currentPage={currentPage}
              totalPages={totalPages}
              totalCount={totalCount}
              showingFrom={showingFrom}
              showingTo={showingTo}
              onPageChange={setCurrentPage}
            />
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={openingOpen}
        onOpenChange={(open) => {
          setOpeningOpen(open);
          if (!open) {
            setOpeningSupplierId("");
            setOpeningAmount("");
            setOpeningNotes("");
          }
        }}
      >
        <DialogContent className="sm:max-w-lg p-0 gap-0 overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-4 border-b bg-muted/30 shrink-0">
            <DialogTitle className="text-xl pr-8">Record opening supplier due</DialogTitle>
            <DialogDescription className="text-left pt-1 leading-relaxed">
              Use this for amounts you owed the supplier before go-live (no purchase order in the
              system). It adds to supplier payable and appears in the ledger; cash is not affected
              until you record a supplier payment.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleOpeningSubmit} className="flex flex-col min-h-0">
            <div className="px-6 py-5 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="opening-supplier">Supplier</Label>
              <Select value={openingSupplierId} onValueChange={setOpeningSupplierId}>
                <SelectTrigger id="opening-supplier" className="h-11">
                  <SelectValue placeholder="Select supplier" />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {(suppliersForOpening as { id: string; company_name?: string; name?: string; phone?: string }[])
                    .slice()
                    .sort((a, b) =>
                      (a.company_name || a.name || "").localeCompare(b.company_name || b.name || "")
                    )
                    .map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.company_name || s.name || s.id}
                        {s.phone ? ` — ${s.phone}` : ""}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="opening-amt">Amount owed (৳)</Label>
              <Input
                id="opening-amt"
                className="h-11"
                type="number"
                min={0}
                step="0.01"
                placeholder="0.00"
                value={openingAmount}
                onChange={(e) => setOpeningAmount(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="opening-notes">Notes (optional)</Label>
              <Textarea
                id="opening-notes"
                rows={3}
                placeholder="e.g. Legacy payable as of …"
                value={openingNotes}
                onChange={(e) => setOpeningNotes(e.target.value)}
                className="resize-none"
              />
            </div>
            </div>
            <DialogFooter className="px-6 py-4 border-t bg-muted/20 gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => setOpeningOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" className="h-11 min-w-[100px]" disabled={openingSubmitting}>
                {openingSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Saving…
                  </>
                ) : (
                  "Save"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={ledgerOpen}
        onOpenChange={(open) => {
          setLedgerOpen(open);
          if (!open) {
            setLedger([]);
            setSelected(null);
          }
        }}
      >
        <DialogContent className="max-w-6xl w-[min(96vw,80rem)] max-h-[92vh] flex flex-col gap-0 p-0 overflow-hidden sm:rounded-lg">
          <DialogHeader className="px-6 pt-6 pb-3 shrink-0 border-b bg-muted/30">
            <DialogTitle className="text-xl sm:text-2xl pr-8">
              Ledger — {selected?.supplier_name || "Supplier"}
            </DialogTitle>
            <DialogDescription className="text-left font-normal pt-1">
              Outstanding payable and payment history. Newest entries appear first.
            </DialogDescription>
          </DialogHeader>
          {ledgerLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-muted-foreground px-6">
              <Loader2 className="h-8 w-8 animate-spin" />
              <p className="text-sm">Loading ledger…</p>
            </div>
          ) : ledger.length > 0 ? (
            <div className="flex flex-col flex-1 min-h-0 overflow-hidden px-6 pb-6 pt-4 gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 shrink-0">
                <Card className="shadow-sm border-primary/10 bg-primary/[0.03]">
                  <CardContent className="p-4 sm:p-5">
                    <p className="text-sm text-muted-foreground">Current balance (due)</p>
                    <p
                      className={cn(
                        "text-2xl sm:text-3xl font-semibold tabular-nums mt-1",
                        (selected?.balance ?? 0) > 0 ? "text-red-600" : "text-emerald-600"
                      )}
                    >
                      {formatCurrency(selected?.balance)}
                    </p>
                  </CardContent>
                </Card>
                <Card className="shadow-sm">
                  <CardContent className="p-4 sm:p-5">
                    <p className="text-sm text-muted-foreground">Total transactions</p>
                    <p className="text-2xl sm:text-3xl font-semibold tabular-nums mt-1">
                      {ledger.length}
                    </p>
                  </CardContent>
                </Card>
              </div>
              <div className="min-h-0 flex-1 flex flex-col rounded-lg border bg-card shadow-sm overflow-hidden">
                <ScrollArea className="h-[min(58vh,640px)]">
                  <Table className="min-w-[640px] text-sm">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm whitespace-nowrap w-[170px] border-b font-semibold">
                          Date & time
                        </TableHead>
                        <TableHead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm whitespace-nowrap w-[160px] border-b font-semibold">
                          Type
                        </TableHead>
                        <TableHead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm min-w-[260px] border-b font-semibold">
                          Description
                        </TableHead>
                        <TableHead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm text-right whitespace-nowrap w-[130px] border-b font-semibold">
                          Amount
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {ledger.map((row, idx) => {
                        const amt = Number(row.amount ?? 0);
                        return (
                          <TableRow key={row.id ?? `l-${idx}`} className="hover:bg-muted/40">
                            <TableCell className="whitespace-nowrap align-top text-muted-foreground tabular-nums">
                              {formatLedgerDateTime(row.created_at || row.date)}
                            </TableCell>
                            <TableCell className="align-top">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "font-medium uppercase text-[10px] tracking-wide",
                                  ledgerTypeBadgeClass(row.transaction_type)
                                )}
                              >
                                {formatLedgerTypeLabel(row.transaction_type)}
                              </Badge>
                            </TableCell>
                            <TableCell className="align-top break-words max-w-[min(420px,48vw)] text-foreground/90">
                              {row.description ?? "—"}
                            </TableCell>
                            <TableCell
                              className={cn(
                                "text-right align-top whitespace-nowrap tabular-nums font-medium",
                                amt < 0 ? "text-emerald-600" : "text-red-600"
                              )}
                            >
                              {formatLedgerAmount(amt)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </ScrollArea>
              </div>
              <p className="text-xs text-muted-foreground shrink-0 leading-relaxed">
                Scroll horizontally if the table is wider than your screen. Reference numbers are
                hidden for a cleaner view; full detail stays in the description where provided.
              </p>
            </div>
          ) : (
            <div className="py-16 text-center text-muted-foreground px-6 pb-10">
              No ledger data available for this supplier.
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={paymentOpen}
        onOpenChange={(open) => {
          setPaymentOpen(open);
          if (!open) {
            setPaymentAmount("");
            setPaymentReference("");
            setPaymentNotes("");
            setSelectedPoId("");
            setPurchaseOrders([]);
            if (!ledgerOpen) setSelected(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg w-[min(calc(100vw-2rem),32rem)] max-h-[min(92vh,720px)] p-0 gap-0 flex flex-col overflow-hidden [&>button]:z-20">
          <DialogHeader className="px-6 py-4 border-b bg-muted/30 shrink-0 space-y-0">
            <div className="flex items-center gap-3 pr-8">
              <div className="p-2 rounded-full bg-emerald-500/10 shrink-0">
                <CreditCard className="h-5 w-5 text-emerald-700" aria-hidden />
              </div>
              <DialogTitle className="text-xl leading-snug">Record supplier payment</DialogTitle>
            </div>
            <DialogDescription className="sr-only">
              Record supplier payment form
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRecordPayment} className="flex flex-col min-h-0 flex-1 overflow-hidden">
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-6 py-5 space-y-5">
              <Card className="shadow-sm border-primary/10 bg-primary/[0.03]">
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Supplier
                    </p>
                    <p className="text-lg font-semibold truncate mt-0.5">
                      {selected?.supplier_name || "—"}
                    </p>
                    {selected?.supplier_phone ? (
                      <p className="text-sm text-muted-foreground">{selected.supplier_phone}</p>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1 border-t border-border/60">
                    <div>
                      <p className="text-xs text-muted-foreground">Total payable (due)</p>
                      <p
                        className={cn(
                          "text-xl font-semibold tabular-nums mt-0.5",
                          (selected?.balance ?? 0) > 0 ? "text-red-600" : "text-emerald-600"
                        )}
                      >
                        {formatCurrency(selected?.balance)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Unpaid POs</p>
                      <p className="text-xl font-semibold tabular-nums mt-0.5">
                        {loadingPos ? "…" : purchaseOrders.length}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {!selectedPoId && (selected?.balance ?? 0) > 0 && (
                <div className="rounded-lg border border-sky-200 bg-sky-50/80 px-4 py-3 text-sm text-sky-950">
                  <p className="font-medium mb-1">Automatic allocation</p>
                  <p className="text-xs leading-relaxed text-sky-900/90">
                    If you do not link a purchase order, this payment is applied to the oldest
                    unpaid PO or opening balance first, then any remainder to the next oldest due.
                  </p>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="pay-po">Link to purchase order (optional)</Label>
                {loadingPos ? (
                  <div className="flex items-center gap-2 h-11 px-3 rounded-md border bg-muted/40 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    Loading unpaid purchase orders…
                  </div>
                ) : purchaseOrders.length > 0 ? (
                  <>
                    <Select
                      value={selectedPoId || NO_PO_LINK}
                      onValueChange={(val) => {
                        if (val === NO_PO_LINK) {
                          setSelectedPoId("");
                          return;
                        }
                        setSelectedPoId(val);
                        const po = purchaseOrders.find((p) => p.id === val);
                        if (po) setPaymentAmount(formatAmountForInput(po.amount_due));
                      }}
                    >
                      <SelectTrigger id="pay-po" className="h-11">
                        <SelectValue placeholder="No PO — auto-allocate to oldest dues" />
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        <SelectItem value={NO_PO_LINK}>
                          No PO — apply to opening balance / oldest dues
                        </SelectItem>
                        {purchaseOrders.map((po) => (
                          <SelectItem key={po.id} value={po.id}>
                            <span className="font-medium">{po.po_number}</span>
                            <span className="text-muted-foreground">
                              {" "}
                              — Due {formatCurrency(po.amount_due)}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Choosing a PO limits this payment to that order&apos;s due amount.
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground rounded-md border bg-muted/30 px-3 py-2.5">
                    No unpaid purchase orders. Payment will reduce opening or legacy payable on the
                    supplier account.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="pay-amt">Amount paid (৳) *</Label>
                  {paymentMaxAmount > 0 && (
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0 text-xs text-primary"
                      onClick={fillPaymentFullDue}
                    >
                      Pay full {selectedPoId ? "PO due" : "balance"} (
                      {formatCurrency(paymentMaxAmount)})
                    </Button>
                  )}
                </div>
                <Input
                  id="pay-amt"
                  className="h-11 text-base tabular-nums"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0 or 0.00"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(sanitizeAmountWhileTyping(e.target.value))}
                  onBlur={(e) => {
                    const normalized = formatAmountForInput(e.target.value);
                    if (normalized !== e.target.value) setPaymentAmount(normalized);
                  }}
                  required
                />
                {paymentMaxAmount > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Maximum for this payment: {formatCurrency(paymentMaxAmount)}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="pay-ref">Reference / receipt no. (optional)</Label>
                <Input
                  id="pay-ref"
                  className="h-11"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="e.g. Bank transfer ref, cheque no."
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="pay-notes">Notes (optional)</Label>
                <Textarea
                  id="pay-notes"
                  rows={3}
                  className="resize-none"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder="e.g. Partial payment for March stock"
                />
              </div>
            </div>

            <DialogFooter className="px-6 py-4 border-t bg-muted/20 gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={paymentSubmitting}
                onClick={() => setPaymentOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="h-11 min-w-[120px] bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={paymentSubmitting || (selected?.balance ?? 0) <= 0}
              >
                {paymentSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Saving…
                  </>
                ) : (
                  "Save payment"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

    </MainLayout>
  );
};

export default SupplierAccountManagementPage;
