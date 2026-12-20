import { useState, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { RefreshCw, Wallet, CreditCard, Receipt, Search, History, Building2, PlusCircle } from 'lucide-react';
import { formatBackendDateTime } from '@/utils/dateTimeDisplay';
import { toast } from 'sonner';
import {
  apiClient,
  type SupplierAccountSummary,
  type AccountTransaction,
  type SupplierPaymentRequest,
  type PurchaseOrder,
  type Supplier,
} from '@/integrations/api/client';

const NO_PO_LINK = '__none__';

const SupplierAccountManagementPage = () => {
  const queryClient = useQueryClient();
  const [accounts, setAccounts] = useState<SupplierAccountSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<SupplierAccountSummary | null>(null);
  const [ledger, setLedger] = useState<AccountTransaction[]>([]);
  const [isLedgerDialogOpen, setIsLedgerDialogOpen] = useState(false);
  const [isPaymentDialogOpen, setIsPaymentDialogOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [selectedPurchaseOrderId, setSelectedPurchaseOrderId] = useState<string>('');
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [loadingPurchaseOrders, setLoadingPurchaseOrders] = useState(false);
  const [openingOpen, setOpeningOpen] = useState(false);
  const [openingSupplierId, setOpeningSupplierId] = useState('');
  const [openingAmount, setOpeningAmount] = useState('');
  const [openingNotes, setOpeningNotes] = useState('');
  const [openingSubmitting, setOpeningSubmitting] = useState(false);

  const { data: suppliersForOpening = [] } = useQuery<Supplier[]>({
    queryKey: ['suppliers', 'supplier-opening-due'],
    queryFn: () => apiClient.getSuppliers(),
    enabled: openingOpen,
  });

  // Filter and paginate accounts
  const filteredAccounts = useMemo(() => {
    if (!searchTerm.trim()) return accounts;
    const lower = searchTerm.toLowerCase();
    return accounts.filter((account) =>
      (account.supplier_name || '').toLowerCase().includes(lower) ||
      (account.supplier_phone || '').toLowerCase().includes(lower) ||
      (account.supplier_email || '').toLowerCase().includes(lower)
    );
  }, [accounts, searchTerm]);

  const totalPages = Math.ceil(filteredAccounts.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedAccounts = filteredAccounts.slice(startIndex, endIndex);

  // Reset to page 1 when search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm]);

  const fetchAccounts = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getSupplierAccounts();
      setAccounts(data || []);
    } catch (error: any) {
      console.error('Error fetching supplier accounts:', error);
      toast.error(error?.message || 'Failed to load supplier accounts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAccounts();
  }, []);

  const handleOpenLedger = async (account: SupplierAccountSummary) => {
    try {
      setSelectedAccount(account);
      setLedgerLoading(true);
      setIsLedgerDialogOpen(true);
      const transactions = await apiClient.getSupplierLedger(account.supplier_id);
      setLedger(transactions || []);
    } catch (error: any) {
      console.error('Error fetching ledger:', error);
      toast.error(error?.message || 'Failed to load supplier ledger');
    } finally {
      setLedgerLoading(false);
    }
  };

  const handleOpenPayment = async (account: SupplierAccountSummary) => {
    setSelectedAccount(account);
    setPaymentAmount('');
    setPaymentReference('');
    setPaymentNotes('');
    setSelectedPurchaseOrderId('');
    setIsPaymentDialogOpen(true);
    
    // Fetch purchase orders for this supplier
    try {
      setLoadingPurchaseOrders(true);
      const allOrders = await apiClient.getPurchaseOrders();
      const supplierOrders = allOrders.filter(po => po.supplier_id === account.supplier_id && (po.amount_due || 0) > 0);
      setPurchaseOrders(supplierOrders);
    } catch (error: any) {
      console.error('Error fetching purchase orders:', error);
      toast.error('Failed to load purchase orders');
      setPurchaseOrders([]);
    } finally {
      setLoadingPurchaseOrders(false);
    }
  };

  const handleSubmitOpeningDue = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(openingAmount);
    if (!openingSupplierId) {
      toast.error('Select a supplier');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error('Enter a valid amount greater than zero');
      return;
    }
    setOpeningSubmitting(true);
    try {
      await apiClient.postSupplierOpeningDue({
        supplier_id: openingSupplierId,
        amount: amt,
        notes: openingNotes.trim() || undefined,
      });
      toast.success('Opening supplier due recorded');
      setOpeningOpen(false);
      setOpeningSupplierId('');
      setOpeningAmount('');
      setOpeningNotes('');
      fetchAccounts();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setOpeningSubmitting(false);
    }
  };

  const handleRecordPayment = async () => {
    if (!selectedAccount) return;
    const amount = Number(paymentAmount);
    const totalPayable = selectedAccount.balance || 0;

    if (totalPayable <= 0) {
      toast.error('No outstanding balance for this supplier.');
      return;
    }

    if (!paymentAmount || paymentAmount.trim() === '' || !amount || amount <= 0) {
      toast.error('Enter a valid payment amount');
      return;
    }

    if (selectedPurchaseOrderId) {
      const selectedPO = purchaseOrders.find(po => po.id === selectedPurchaseOrderId);
      if (!selectedPO) {
        toast.error('Selected purchase order not found.');
        return;
      }
      const poDue = selectedPO.amount_due || 0;
      if (poDue > 0 && amount > poDue + 0.0001) {
        toast.error(`Amount cannot exceed PO due of ৳${poDue.toFixed(2)}`);
        return;
      }
    } else if (amount > totalPayable + 0.0001) {
      toast.error(`Amount cannot exceed total due of ৳${totalPayable.toFixed(2)}`);
      return;
    }

    try {
      const payment: SupplierPaymentRequest = {
        supplier_id: selectedAccount.supplier_id,
        amount,
        reference_id: paymentReference || undefined,
        notes: paymentNotes || undefined,
        purchase_order_id: selectedPurchaseOrderId || undefined,
      };
      
      await apiClient.recordSupplierPayment(payment);
      toast.success('Supplier payment recorded');
      setIsPaymentDialogOpen(false);
      setSelectedAccount(null);
      setPurchaseOrders([]);
      setSelectedPurchaseOrderId('');
      queryClient.invalidateQueries({ queryKey: ['accountsSummary'] });
      queryClient.invalidateQueries({ queryKey: ['accountTransactions'] });
      queryClient.invalidateQueries({ queryKey: ['supplierAccounts'] });
      fetchAccounts();
    } catch (error: any) {
      console.error('Error recording payment:', error);
      toast.error(error?.message || 'Failed to record payment');
    }
  };

  const totalDue = accounts.reduce((sum, account) => sum + (account.balance || 0), 0);
  const totalPurchases = accounts.reduce((sum, account) => sum + (account.total_purchases || 0), 0);
  const totalPayments = accounts.reduce((sum, account) => sum + (account.total_payments || 0), 0);
  const suppliersWithDue = accounts.filter((account) => (account.balance || 0) > 0).length;

  return (
    <div className="space-y-6 p-8">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-full bg-primary/10">
            <Building2 className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-bold">Supplier Account Management</h1>
            <p className="text-muted-foreground">
              Track supplier balances, payments, and outstanding dues
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="default" size="sm" onClick={() => setOpeningOpen(true)} className="whitespace-nowrap">
            <PlusCircle className="h-4 w-4 mr-2" />
            Opening balance
          </Button>
          <Button variant="outline" onClick={fetchAccounts} disabled={loading} className="gap-2">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      <Dialog open={openingOpen} onOpenChange={setOpeningOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record opening supplier due</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmitOpeningDue} className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Use this for amounts you owed the supplier before go-live (no purchase order in the system). It adds to
              supplier payable and appears in the ledger; cash is not affected until you record a supplier payment.
            </p>
            <div className="space-y-2">
              <Label>Supplier</Label>
              <Select value={openingSupplierId} onValueChange={setOpeningSupplierId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select supplier" />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {[...suppliersForOpening]
                    .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
                    .map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                        {s.phone ? ` — ${s.phone}` : ''}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="supplier-opening-amt">Amount owed (৳)</Label>
              <Input
                id="supplier-opening-amt"
                type="number"
                min="0"
                step="0.01"
                value={openingAmount}
                onChange={(e) => setOpeningAmount(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="supplier-opening-notes">Notes (optional)</Label>
              <Textarea
                id="supplier-opening-notes"
                value={openingNotes}
                onChange={(e) => setOpeningNotes(e.target.value)}
                placeholder="e.g. Legacy payable as of …"
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpeningOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={openingSubmitting}>
                {openingSubmitting ? 'Saving…' : 'Save'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
              <p className="text-2xl font-semibold">৳{totalPurchases.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 flex items-center gap-4">
            <div className="p-3 rounded-full bg-purple-100 text-purple-600">
              <History className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Total Payments</p>
              <p className="text-2xl font-semibold">৳{totalPayments.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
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
              <p className="text-2xl font-semibold text-red-600">
                ৳{totalDue.toLocaleString(undefined, { maximumFractionDigits: 2 })}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <div>
              <span>Supplier Accounts</span>
              <p className="text-sm text-muted-foreground font-normal mt-1">
                {filteredAccounts.length} of {accounts.length} supplier(s)
              </p>
            </div>
            <div className="relative w-72">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by supplier name, phone, or email..."
                className="pl-9"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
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
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                      Loading account data...
                    </TableCell>
                  </TableRow>
                ) : paginatedAccounts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                      {searchTerm ? 'No suppliers found matching your search.' : 'No supplier accounts found.'}
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedAccounts.map((account) => {
                    const contact = [account.supplier_phone, account.supplier_email]
                      .filter(Boolean)
                      .join(' • ');
                    const balancePositive = (account.balance || 0) > 0;
                    return (
                      <TableRow key={account.supplier_id}>
                        <TableCell className="font-medium">{account.supplier_name || 'Unknown Supplier'}</TableCell>
                        <TableCell>{contact || '—'}</TableCell>
                        <TableCell>
                          <Badge variant={balancePositive ? 'destructive' : 'outline'}>
                            ৳{(account.balance || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </Badge>
                        </TableCell>
                        <TableCell>৳{(account.total_purchases || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}</TableCell>
                        <TableCell>৳{(account.total_payments || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}</TableCell>
                        <TableCell>
                          {account.last_transaction_at
                            ? formatBackendDateTime(account.last_transaction_at, 'PPP')
                            : '—'}
                        </TableCell>
                        <TableCell className="text-right space-x-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenLedger(account)}
                          >
                            View Ledger
                          </Button>
                          <Button
                            variant="default"
                            size="sm"
                            className="bg-green-600 hover:bg-green-700 text-white"
                            onClick={() => handleOpenPayment(account)}
                            disabled={!balancePositive}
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
          </div>
          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between">
              <div className="text-sm text-muted-foreground">
                Showing {startIndex + 1} to {Math.min(endIndex, filteredAccounts.length)} of {filteredAccounts.length} suppliers
              </div>
              <Pagination>
                <PaginationContent>
                  <PaginationItem>
                    <PaginationPrevious
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      className={currentPage === 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                    />
                  </PaginationItem>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                    <PaginationItem key={page}>
                      <PaginationLink
                        onClick={() => setCurrentPage(page)}
                        isActive={currentPage === page}
                        className="cursor-pointer"
                      >
                        {page}
                      </PaginationLink>
                    </PaginationItem>
                  ))}
                  <PaginationItem>
                    <PaginationNext
                      onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                      className={currentPage === totalPages ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                    />
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={isLedgerDialogOpen} onOpenChange={(open) => {
        setIsLedgerDialogOpen(open);
        if (!open) {
          setLedger([]);
          setSelectedAccount(null);
        }
      }}>
        <DialogContent className="max-w-6xl w-[min(96vw,80rem)] max-h-[92vh] flex flex-col gap-0 p-0 overflow-hidden sm:rounded-lg">
          <DialogHeader className="px-6 pt-6 pb-3 shrink-0 border-b bg-muted/30">
            <DialogTitle className="text-xl sm:text-2xl pr-8">
              Ledger — {selectedAccount?.supplier_name || 'Supplier'}
            </DialogTitle>
            <p className="text-sm text-muted-foreground font-normal pt-1">
              Outstanding payable and payment history. Newest entries appear first.
            </p>
          </DialogHeader>
          {ledgerLoading ? (
            <div className="py-16 text-center text-muted-foreground px-6">Loading ledger…</div>
          ) : ledger.length > 0 ? (
            <div className="flex flex-col flex-1 min-h-0 overflow-hidden px-6 pb-6 pt-4 gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 shrink-0">
                <Card className="shadow-sm">
                  <CardContent className="p-4 sm:p-5">
                    <p className="text-sm text-muted-foreground">Current balance (due)</p>
                    <p className={`text-2xl sm:text-3xl font-semibold tabular-nums ${selectedAccount?.balance && selectedAccount.balance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                      ৳{(selectedAccount?.balance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                  </CardContent>
                </Card>
                <Card className="shadow-sm">
                  <CardContent className="p-4 sm:p-5">
                    <p className="text-sm text-muted-foreground">Total transactions</p>
                    <p className="text-2xl sm:text-3xl font-semibold tabular-nums">{ledger.length}</p>
                  </CardContent>
                </Card>
              </div>
              <div className="min-h-0 flex-1 flex flex-col rounded-lg border bg-card shadow-sm overflow-hidden">
                <div className="overflow-auto max-h-[min(58vh,640px)] overscroll-contain">
                  <Table className="min-w-[640px] text-sm">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-sm whitespace-nowrap w-[170px] border-b font-semibold">
                          {'Date & time'}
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
                      {ledger.map((transaction) => {
                        const typeLabel = (transaction.transaction_type || '').replace(/_/g, ' ');
                        const isPayment = /payment|payable|refund|credit/i.test(transaction.transaction_type || '');
                        return (
                          <TableRow key={transaction.id} className="hover:bg-muted/40">
                            <TableCell className="whitespace-nowrap align-top text-muted-foreground tabular-nums">
                              {formatBackendDateTime(transaction.created_at, 'dd MMM yyyy, HH:mm')}
                            </TableCell>
                            <TableCell className="align-top">
                              <Badge variant="outline" className={isPayment ? 'bg-emerald-50 text-emerald-900 border-emerald-200' : 'bg-slate-50 text-slate-800'}>
                                <span className="capitalize">{typeLabel}</span>
                              </Badge>
                            </TableCell>
                            <TableCell className="align-top break-words max-w-[min(420px,48vw)] text-foreground/90">
                              {transaction.description || '—'}
                            </TableCell>
                            <TableCell className={`text-right align-top whitespace-nowrap tabular-nums font-medium ${transaction.amount < 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                              {transaction.amount < 0 ? '-' : ''}৳{Math.abs(transaction.amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
              <p className="text-xs text-muted-foreground shrink-0">
                Scroll horizontally if the table is wider than your screen. Reference numbers are hidden for a cleaner view; full detail stays in the description where provided.
              </p>
            </div>
          ) : (
            <div className="py-16 text-center text-muted-foreground px-6 pb-10">
              No ledger data available for this supplier.
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={isPaymentDialogOpen} onOpenChange={(open) => {
        setIsPaymentDialogOpen(open);
        if (!open) {
          setSelectedAccount(null);
          setPurchaseOrders([]);
          setSelectedPurchaseOrderId('');
        }
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Record Payment {selectedAccount ? `- ${selectedAccount.supplier_name}` : ''}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="paymentAmount">Amount *</Label>
              <Input
                id="paymentAmount"
                type="number"
                min="0"
                step="0.01"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="paymentReference">Reference</Label>
              <Input
                id="paymentReference"
                placeholder="Invoice or receipt number"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="paymentNotes">Notes</Label>
              <Input
                id="paymentNotes"
                placeholder="Optional notes"
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="purchaseOrderId">Link to purchase order (optional)</Label>
              {loadingPurchaseOrders ? (
                <div className="text-sm text-muted-foreground">Loading purchase orders...</div>
              ) : purchaseOrders.length > 0 ? (
                <Select
                  value={selectedPurchaseOrderId || NO_PO_LINK}
                  onValueChange={(val) => {
                    if (val === NO_PO_LINK) {
                      setSelectedPurchaseOrderId('');
                      return;
                    }
                    setSelectedPurchaseOrderId(val);
                    const po = purchaseOrders.find(p => p.id === val);
                    if (po) {
                      setPaymentAmount((po.amount_due || 0).toFixed(2));
                    }
                  }}
                >
                  <SelectTrigger id="purchaseOrderId">
                    <SelectValue placeholder="Optional — auto-apply to oldest POs" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_PO_LINK}>
                      No PO selected — apply automatically (oldest first)
                    </SelectItem>
                    {purchaseOrders.map((po) => (
                      <SelectItem key={po.id} value={po.id}>
                        {po.po_number} - Due: ৳{(po.amount_due || 0).toFixed(2)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <div className="text-sm text-muted-foreground">
                  No unpaid purchase orders. Payment will reduce opening / on-account payable only.
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                {purchaseOrders.length > 0
                  ? 'Leave unlinked if you do not have the PO/chalan number; payment is spread across oldest unpaid orders first, then opening balance if any.'
                  : 'Use this to pay down opening balance when there are no open POs.'}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsPaymentDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleRecordPayment} className="bg-green-600 hover:bg-green-700 text-white">
              Save Payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default SupplierAccountManagementPage;

