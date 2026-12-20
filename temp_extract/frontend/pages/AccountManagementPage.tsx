import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Label } from '@/components/ui/label';
import { RefreshCw, Wallet, CreditCard, Receipt, Search, History } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import {
  apiClient,
  type CustomerAccountSummary,
  type CustomerLedgerResponse,
} from '@/integrations/api/client';

const AccountManagementPage = () => {
  const [accounts, setAccounts] = useState<CustomerAccountSummary[]>([]);
  const [filteredAccounts, setFilteredAccounts] = useState<CustomerAccountSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<CustomerAccountSummary | null>(null);
  const [ledger, setLedger] = useState<CustomerLedgerResponse | null>(null);
  const [isLedgerDialogOpen, setIsLedgerDialogOpen] = useState(false);
  const [isPaymentDialogOpen, setIsPaymentDialogOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');

  const fetchAccounts = async () => {
    try {
      setLoading(true);
      const data = await apiClient.getCustomerAccounts();
      setAccounts(data || []);
      setFilteredAccounts(data || []);
    } catch (error: any) {
      console.error('Error fetching customer accounts:', error);
      toast.error(error?.message || 'Failed to load customer accounts');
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
        (account.customer_name || '').toLowerCase().includes(lower) ||
        (account.customer_phone || '').toLowerCase().includes(lower) ||
        (account.customer_email || '').toLowerCase().includes(lower)
      )
    );
  }, [accounts, searchTerm]);

  const handleOpenLedger = async (account: CustomerAccountSummary) => {
    try {
      setSelectedAccount(account);
      setLedgerLoading(true);
      setIsLedgerDialogOpen(true);
      const response = await apiClient.getCustomerLedger(account.customer_id);
      setLedger(response);
    } catch (error: any) {
      console.error('Error fetching ledger:', error);
      toast.error(error?.message || 'Failed to load customer ledger');
    } finally {
      setLedgerLoading(false);
    }
  };

  const handleOpenPayment = (account: CustomerAccountSummary) => {
    setSelectedAccount(account);
    setPaymentAmount(account.balance > 0 ? account.balance.toFixed(2) : '');
    setPaymentReference('');
    setPaymentNotes('');
    setIsPaymentDialogOpen(true);
  };

  const handleRecordPayment = async () => {
    if (!selectedAccount) return;
    const amount = Number(paymentAmount);
    if (!amount || amount <= 0) {
      toast.error('Enter a valid payment amount');
      return;
    }

    try {
      await apiClient.recordCustomerPayment({
        customer_id: selectedAccount.customer_id,
        amount,
        reference_id: paymentReference || undefined,
        notes: paymentNotes || undefined,
      });
      toast.success('Customer payment recorded');
      setIsPaymentDialogOpen(false);
      setSelectedAccount(null);
      fetchAccounts();
    } catch (error: any) {
      console.error('Error recording payment:', error);
      toast.error(error?.message || 'Failed to record payment');
    }
  };

  const totalDue = accounts.reduce((sum, account) => sum + (account.balance || 0), 0);
  const totalSales = accounts.reduce((sum, account) => sum + (account.total_sales || 0), 0);
  const totalPayments = accounts.reduce((sum, account) => sum + (account.total_payments || 0), 0);
  const customersWithDue = accounts.filter((account) => (account.balance || 0) > 0).length;

  return (
    <div className="space-y-6 p-8">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-full bg-primary/10">
            <Wallet className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-bold">Account Management</h1>
            <p className="text-muted-foreground">
              Track customer balances, payments, and outstanding dues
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
              <p className="text-sm text-muted-foreground">Customers with Due</p>
              <p className="text-2xl font-semibold">{customersWithDue}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 flex items-center gap-4">
            <div className="p-3 rounded-full bg-emerald-100 text-emerald-600">
              <Receipt className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Total Sales</p>
              <p className="text-2xl font-semibold">৳{totalSales.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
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
            <span>Customer Accounts</span>
            <div className="relative w-72">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by customer name, phone, or email..."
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
                  <TableHead>Customer</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Balance</TableHead>
                  <TableHead>Total Sales</TableHead>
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
                      No customer accounts found.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredAccounts.map((account) => {
                    const contact = [account.customer_phone, account.customer_email]
                      .filter(Boolean)
                      .join(' • ');
                    const balancePositive = (account.balance || 0) > 0;
                    return (
                      <TableRow key={account.customer_id}>
                        <TableCell className="font-medium">{account.customer_name || 'Unknown Customer'}</TableCell>
                        <TableCell>{contact || '—'}</TableCell>
                        <TableCell>
                          <Badge variant={balancePositive ? 'destructive' : 'outline'}>
                            ৳{(account.balance || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </Badge>
                        </TableCell>
                        <TableCell>৳{(account.total_sales || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}</TableCell>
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
          setLedger(null);
          setSelectedAccount(null);
        }
      }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Ledger - {selectedAccount?.customer_name || 'Customer'}
            </DialogTitle>
          </DialogHeader>
          {ledgerLoading ? (
            <div className="py-12 text-center text-muted-foreground">Loading ledger...</div>
          ) : ledger ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Current Balance</p>
                    <p className={`text-2xl font-semibold ${ledger.customer.balance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                      ৳{ledger.customer.balance.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Total Transactions</p>
                    <p className="text-2xl font-semibold">{ledger.transactions.length}</p>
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
                      <TableHead className="text-right">Balance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ledger.transactions.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                          No ledger entries yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      ledger.transactions.map((transaction) => (
                        <TableRow key={transaction.id}>
                          <TableCell>{format(new Date(transaction.created_at), 'PPp')}</TableCell>
                          <TableCell className="capitalize">{transaction.transaction_type}</TableCell>
                          <TableCell>{transaction.reference_id || '—'}</TableCell>
                          <TableCell>{transaction.description || '—'}</TableCell>
                          <TableCell className={`text-right ${transaction.amount < 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                            {transaction.amount < 0 ? '-' : ''}৳{Math.abs(transaction.amount).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </TableCell>
                          <TableCell className="text-right">
                            ৳{transaction.balance_after.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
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
        }
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Record Payment {selectedAccount ? `- ${selectedAccount.customer_name}` : ''}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="paymentAmount">Amount *</Label>
              <Input
                id="paymentAmount"
                type="number"
                min="0"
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

export default AccountManagementPage;

