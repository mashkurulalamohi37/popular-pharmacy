import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RefreshCw, Wallet, CreditCard, Receipt, Search, History, Building2 } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import {
  apiClient,
  type SupplierAccountSummary,
  type AccountTransaction,
  type SupplierPaymentRequest,
  type PurchaseOrder,
} from '@/integrations/api/client';

const SupplierAccountManagementPage = () => {
  const [accounts, setAccounts] = useState<SupplierAccountSummary[]>([]);
  const [filteredAccounts, setFilteredAccounts] = useState<SupplierAccountSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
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

  const fetchAccounts = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getSupplierAccounts();
      setAccounts(data || []);
      setFilteredAccounts(data || []);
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

  useEffect(() => {
    if (!searchTerm) {
      setFilteredAccounts(accounts);
      return;
    }
    const lower = searchTerm.toLowerCase();
    setFilteredAccounts(
      accounts.filter((account) =>
        (account.supplier_name || '').toLowerCase().includes(lower) ||
        (account.supplier_phone || '').toLowerCase().includes(lower) ||
        (account.supplier_email || '').toLowerCase().includes(lower)
      )
    );
  }, [accounts, searchTerm]);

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

  const handleRecordPayment = async () => {
    if (!selectedAccount) return;
    const amount = Number(paymentAmount);

    // Require linking to a purchase order when there is outstanding due
    if (purchaseOrders.length === 0) {
      toast.error('No unpaid purchase orders available for this supplier.');
      return;
    }
    if (!selectedPurchaseOrderId) {
      toast.error('Select a purchase order to link this payment.');
      return;
    }

    const selectedPO = purchaseOrders.find(po => po.id === selectedPurchaseOrderId);
    if (!selectedPO) {
      toast.error('Selected purchase order not found.');
      return;
    }

    const poDue = selectedPO.amount_due || 0;

    if (!paymentAmount || paymentAmount.trim() === '' || !amount || amount <= 0) {
      toast.error('Enter a valid payment amount');
      return;
    }
    if (poDue > 0 && amount > poDue) {
      toast.error(`Amount cannot exceed PO due of ৳${poDue.toFixed(2)}`);
      return;
    }

    try {
      const purchaseOrderId = selectedPurchaseOrderId;
      
      const payment: SupplierPaymentRequest = {
        supplier_id: selectedAccount.supplier_id,
        amount,
        reference_id: paymentReference || undefined,
        notes: paymentNotes || undefined,
        purchase_order_id: purchaseOrderId,
      };
      
      await apiClient.recordSupplierPayment(payment);
      toast.success('Supplier payment recorded');
      setIsPaymentDialogOpen(false);
      setSelectedAccount(null);
      setPurchaseOrders([]);
      setSelectedPurchaseOrderId('');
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
        <Button variant="outline" onClick={fetchAccounts} disabled={loading} className="gap-2">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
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
            <span>Supplier Accounts</span>
            <div className="relative w-72">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by supplier name, phone, or email..."
                className="pl-9"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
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
                ) : filteredAccounts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                      No supplier accounts found.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredAccounts.map((account) => {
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
                            ? format(new Date(account.last_transaction_at), 'PPP')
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
        </CardContent>
      </Card>

      <Dialog open={isLedgerDialogOpen} onOpenChange={(open) => {
        setIsLedgerDialogOpen(open);
        if (!open) {
          setLedger([]);
          setSelectedAccount(null);
        }
      }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Ledger - {selectedAccount?.supplier_name || 'Supplier'}
            </DialogTitle>
          </DialogHeader>
          {ledgerLoading ? (
            <div className="py-12 text-center text-muted-foreground">Loading ledger...</div>
          ) : ledger.length > 0 ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Current Balance (Due)</p>
                    <p className={`text-2xl font-semibold ${selectedAccount?.balance && selectedAccount.balance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                      ৳{(selectedAccount?.balance || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Total Transactions</p>
                    <p className="text-2xl font-semibold">{ledger.length}</p>
                  </CardContent>
                </Card>
              </div>
              <ScrollArea className="max-h-80 rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ledger.map((transaction) => (
                      <TableRow key={transaction.id}>
                        <TableCell>{format(new Date(transaction.created_at), 'PPp')}</TableCell>
                        <TableCell className="capitalize">{transaction.transaction_type.replace('_', ' ')}</TableCell>
                        <TableCell>{transaction.reference_id || '—'}</TableCell>
                        <TableCell>{transaction.description || '—'}</TableCell>
                        <TableCell className={`text-right ${transaction.amount < 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                          {transaction.amount < 0 ? '-' : ''}৳{Math.abs(transaction.amount).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            </div>
          ) : (
            <div className="py-12 text-center text-muted-foreground">
              No ledger data available.
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={isPaymentDialogOpen} onOpenChange={(open) => {
        setIsPaymentDialogOpen(open);
        if (!open) {
          setSelectedAccount(null);
          setPurchaseOrders([]);
          setSelectedPurchaseOrderId('none');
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
                disabled={purchaseOrders.length > 0 && !selectedPurchaseOrderId}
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
              <Label htmlFor="purchaseOrderId">Link to Purchase Order (Required)</Label>
              {loadingPurchaseOrders ? (
                <div className="text-sm text-muted-foreground">Loading purchase orders...</div>
              ) : purchaseOrders.length > 0 ? (
                <Select
                  value={selectedPurchaseOrderId}
                  onValueChange={(val) => {
                    setSelectedPurchaseOrderId(val);
                    const po = purchaseOrders.find(p => p.id === val);
                    if (po) {
                      setPaymentAmount((po.amount_due || 0).toFixed(2));
                    }
                  }}
                >
                  <SelectTrigger id="purchaseOrderId">
                    <SelectValue placeholder="Select a purchase order" />
                  </SelectTrigger>
                  <SelectContent>
                    {purchaseOrders.map((po) => (
                      <SelectItem key={po.id} value={po.id}>
                        {po.po_number} - Due: ৳{(po.amount_due || 0).toFixed(2)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <div className="text-sm text-muted-foreground">
                  No unpaid purchase orders found for this supplier.
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                {purchaseOrders.length > 0 
                  ? 'Select a purchase order to link this payment. Amount auto-fills with its due.'
                  : 'No unpaid purchase orders available.'}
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

