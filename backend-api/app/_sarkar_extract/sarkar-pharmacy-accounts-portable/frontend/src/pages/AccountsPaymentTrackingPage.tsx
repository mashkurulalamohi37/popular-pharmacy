import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  apiClient,
  Customer,
  Sale,
  Supplier,
  PurchaseOrder,
  SupplierPaymentRequest,
  type SupplierAccountSummary,
} from '@/integrations/api/client';
import { ArrowLeft, RefreshCw, DollarSign, User, FileText, CheckCircle, Clock, Building2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { formatBackendDateTime } from '@/utils/dateTimeDisplay';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import PaymentForm from '@/components/accounts/PaymentForm';
import { toast } from 'sonner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Textarea } from '@/components/ui/textarea';

const NO_PO_LINK = '__none__';

const AccountsPaymentTrackingPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [trackingType, setTrackingType] = useState<'customer' | 'supplier'>('customer');
  const [selectedCustomer, setSelectedCustomer] = useState<string>('');
  const [selectedSupplier, setSelectedSupplier] = useState<string>('');
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [supplierPaymentDialogOpen, setSupplierPaymentDialogOpen] = useState(false);
  const [selectedCustomerForPayment, setSelectedCustomerForPayment] = useState<{ id: string; name: string; totalDue: number } | null>(null);
  const [selectedSupplierForPayment, setSelectedSupplierForPayment] = useState<{ id: string; name: string; totalDue: number } | null>(null);
  
  // Supplier payment form state
  const [supplierPaymentAmount, setSupplierPaymentAmount] = useState<number>(0);
  const [supplierPaymentNotes, setSupplierPaymentNotes] = useState<string>('');
  const [supplierPaymentReference, setSupplierPaymentReference] = useState<string>('');
  const [selectedSupplierPoId, setSelectedSupplierPoId] = useState<string>('');

  const { data: customers, isLoading: customersLoading } = useQuery<Customer[]>({
    queryKey: ['customers'],
    queryFn: () => apiClient.getCustomers(),
  });

  const { data: suppliers, isLoading: suppliersLoading } = useQuery<Supplier[]>({
    queryKey: ['suppliers'],
    queryFn: () => apiClient.getSuppliers(),
  });

  const { data: sales, isLoading: salesLoading } = useQuery<Sale[]>({
    queryKey: ['sales', selectedCustomer],
    queryFn: () => apiClient.getSales(),
    enabled: true,
  });

  const { data: purchaseOrders, isLoading: purchaseOrdersLoading } = useQuery<PurchaseOrder[]>({
    queryKey: ['purchaseOrders', selectedSupplier],
    queryFn: () => apiClient.getPurchaseOrders(),
    enabled: true,
  });

  const { data: customerDues } = useQuery({
    queryKey: ['customerDues'],
    queryFn: () => apiClient.getCustomerDues(),
  });

  const { data: supplierAccountSummaries } = useQuery<SupplierAccountSummary[]>({
    queryKey: ['supplierAccounts'],
    queryFn: () => apiClient.getSupplierAccounts(),
  });

  const formatCurrency = (amount: number) => {
    return `৳${amount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  };

  // Customer calculations
  const customerSales = selectedCustomer
    ? sales?.filter(sale => sale.customer_id === selectedCustomer) || []
    : [];

  const unpaidInvoices = customerSales.filter(sale => (sale.amount_due || 0) > 0);
  const dueRow = customerDues?.find((d) => d.customer_id === selectedCustomer);
  const customerTotalDue = dueRow
    ? dueRow.net_owed ?? dueRow.total_due
    : unpaidInvoices.reduce((sum, sale) => sum + (sale.amount_due || 0), 0);
  const customerName = customers?.find(c => c.id === selectedCustomer)?.name || 'Select Customer';

  // Supplier calculations
  const supplierPurchaseOrders = selectedSupplier
    ? purchaseOrders?.filter(po => po.supplier_id === selectedSupplier) || []
    : [];

  const unpaidPurchaseOrders = supplierPurchaseOrders.filter(po => (po.amount_due || 0) > 0);
  const supplierTotalDueFromPOs = unpaidPurchaseOrders.reduce((sum, po) => sum + (po.amount_due || 0), 0);
  const supplierTotalDue =
    selectedSupplier && supplierAccountSummaries
      ? (supplierAccountSummaries.find((s) => s.supplier_id === selectedSupplier)?.balance ??
        supplierTotalDueFromPOs)
      : supplierTotalDueFromPOs;
  const supplierName = suppliers?.find(s => s.id === selectedSupplier)?.name || 'Select Supplier';

  const handleRecordPayment = () => {
    if (!selectedCustomer) {
      return;
    }
    setSelectedCustomerForPayment({
      id: selectedCustomer,
      name: customerName,
      totalDue: customerTotalDue,
    });
    setPaymentDialogOpen(true);
  };

  const handleRecordSupplierPayment = () => {
    if (!selectedSupplier) {
      return;
    }
    setSelectedSupplierForPayment({
      id: selectedSupplier,
      name: supplierName,
      totalDue: supplierTotalDue,
    });
    setSupplierPaymentAmount(supplierTotalDue);
    setSelectedSupplierPoId('');
    setSupplierPaymentDialogOpen(true);
  };

  const supplierPaymentMutation = useMutation({
    mutationFn: (data: SupplierPaymentRequest) => apiClient.recordSupplierPayment(data),
    onSuccess: () => {
      toast.success('Supplier payment recorded successfully!');
      queryClient.invalidateQueries({ queryKey: ['purchaseOrders'] });
      queryClient.invalidateQueries({ queryKey: ['supplierAccounts'] });
      queryClient.invalidateQueries({ queryKey: ['accountTransactions'] });
      queryClient.invalidateQueries({ queryKey: ['accountsSummary'] });
      setSupplierPaymentDialogOpen(false);
      setSelectedSupplierForPayment(null);
      setSupplierPaymentAmount(0);
      setSupplierPaymentNotes('');
      setSupplierPaymentReference('');
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Failed to record supplier payment');
    },
  });

  const handleSupplierPaymentSubmit = () => {
    if (!selectedSupplierForPayment) return;

    if (supplierPaymentAmount <= 0) {
      toast.error('Payment amount must be greater than 0');
      return;
    }

    const totalDue =
      selectedSupplierForPayment && supplierAccountSummaries
        ? (supplierAccountSummaries.find((s) => s.supplier_id === selectedSupplierForPayment.id)?.balance ??
          unpaidPurchaseOrders.reduce((sum, po) => sum + (po.amount_due || 0), 0))
        : unpaidPurchaseOrders.reduce((sum, po) => sum + (po.amount_due || 0), 0);

    if (unpaidPurchaseOrders.length === 0 && totalDue <= 0) {
      toast.error('No outstanding balance for this supplier.');
      return;
    }

    if (selectedSupplierPoId) {
      const selectedPo = unpaidPurchaseOrders.find(po => po.id === selectedSupplierPoId);
      if (!selectedPo) {
        toast.error('Selected purchase order not found.');
        return;
      }
      if (supplierPaymentAmount > (selectedPo.amount_due || 0) + 0.0001) {
        toast.error(`Amount cannot exceed PO due of ${formatCurrency(selectedPo.amount_due || 0)}`);
        return;
      }
    } else if (supplierPaymentAmount > totalDue + 0.0001) {
      toast.error(`Amount cannot exceed total due of ${formatCurrency(totalDue)}`);
      return;
    }

    const paymentData: SupplierPaymentRequest = {
      supplier_id: selectedSupplierForPayment.id,
      amount: supplierPaymentAmount,
      notes: supplierPaymentNotes || undefined,
      reference_id: supplierPaymentReference || undefined,
      purchase_order_id: selectedSupplierPoId || undefined,
    };

    supplierPaymentMutation.mutate(paymentData);
  };

  const handlePaymentSuccess = () => {
    setPaymentDialogOpen(false);
    setSelectedCustomerForPayment(null);
    queryClient.invalidateQueries({ queryKey: ['sales'] });
    queryClient.invalidateQueries({ queryKey: ['customerDues'] });
    queryClient.invalidateQueries({ queryKey: ['accountsSummary'] });
    queryClient.invalidateQueries({ queryKey: ['accountTransactions'] });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => navigate('/accounts')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
          <div>
            <h1 className="text-3xl font-bold">Payment Tracking</h1>
            <p className="text-muted-foreground">Track customer and supplier payments and outstanding dues</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => {
            queryClient.invalidateQueries();
            window.location.reload();
          }}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Tabs for Customer/Supplier */}
      <Tabs value={trackingType} onValueChange={(value) => {
        setTrackingType(value as 'customer' | 'supplier');
        setSelectedCustomer('');
        setSelectedSupplier('');
      }}>
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="customer" className="flex items-center gap-2">
            <User className="h-4 w-4" />
            Customer Payments
          </TabsTrigger>
          <TabsTrigger value="supplier" className="flex items-center gap-2">
            <Building2 className="h-4 w-4" />
            Supplier Payments
          </TabsTrigger>
        </TabsList>

        {/* Customer Payment Tracking */}
        <TabsContent value="customer" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Select Customer</CardTitle>
              <CardDescription>Choose a customer to view their payment history and outstanding dues</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="customer-select">Customer</Label>
                  <Select value={selectedCustomer} onValueChange={setSelectedCustomer}>
                    <SelectTrigger id="customer-select">
                      <SelectValue placeholder="Select a customer" />
                    </SelectTrigger>
                    <SelectContent>
                      {customersLoading ? (
                        <SelectItem value="loading" disabled>Loading customers...</SelectItem>
                      ) : customers && customers.length > 0 ? (
                        customers.map((customer) => (
                          <SelectItem key={customer.id} value={customer.id}>
                            {customer.name} {customer.phone ? `(${customer.phone})` : ''}
                          </SelectItem>
                        ))
                      ) : (
                        <SelectItem value="no-customers" disabled>No customers found</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
                {selectedCustomer && (
                  <div className="flex items-end">
                    <Button onClick={handleRecordPayment} disabled={customerTotalDue === 0}>
                      <DollarSign className="h-4 w-4 mr-2" />
                      Record Payment
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {selectedCustomer && (
            <>
              {/* Customer Summary */}
              <Card>
                <CardHeader>
                  <CardTitle>Customer Summary</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-4 md:grid-cols-3">
                    <div>
                      <p className="text-sm text-muted-foreground">Customer Name</p>
                      <p className="text-lg font-semibold">{customerName}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Total Outstanding</p>
                      <p className={`text-lg font-semibold ${customerTotalDue > 0 ? 'text-red-600' : 'text-green-600'}`}>
                        {formatCurrency(customerTotalDue)}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Unpaid Invoices</p>
                      <p className="text-lg font-semibold">{unpaidInvoices.length}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Customer Invoices List */}
              <Card>
                <CardHeader>
                  <CardTitle>Invoices & Payment History</CardTitle>
                  <CardDescription>
                    All invoices for this customer. Payments are automatically applied to oldest dues first.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {salesLoading ? (
                    <div className="space-y-2">
                      {[1, 2, 3].map((i) => (
                        <Skeleton key={i} className="h-16 w-full" />
                      ))}
                    </div>
                  ) : customerSales.length > 0 ? (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Invoice #</TableHead>
                            <TableHead>Date</TableHead>
                            <TableHead className="text-right">Total Amount</TableHead>
                            <TableHead className="text-right">Amount Paid</TableHead>
                            <TableHead className="text-right">Amount Due</TableHead>
                            <TableHead>Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {customerSales
                            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                            .map((sale) => {
                              const isPaid = (sale.amount_due || 0) === 0;
                              const isPartial = (sale.amount_paid || 0) > 0 && (sale.amount_due || 0) > 0;
                              
                              return (
                                <TableRow key={sale.id}>
                                  <TableCell className="font-medium">
                                    <div className="flex items-center gap-2">
                                      <FileText className="h-4 w-4 text-muted-foreground" />
                                      {sale.sale_number || sale.id.substring(0, 8)}
                                    </div>
                                  </TableCell>
                                  <TableCell>
                                    {formatBackendDateTime(sale.created_at, 'dd MMM yyyy')}
                                  </TableCell>
                                  <TableCell className="text-right font-semibold">
                                    {formatCurrency(sale.net_amount || 0)}
                                  </TableCell>
                                  <TableCell className="text-right text-green-600">
                                    {formatCurrency(sale.amount_paid || 0)}
                                  </TableCell>
                                  <TableCell className={`text-right font-semibold ${(sale.amount_due || 0) > 0 ? 'text-red-600' : 'text-green-600'}`}>
                                    {formatCurrency(sale.amount_due || 0)}
                                  </TableCell>
                                  <TableCell>
                                    {isPaid ? (
                                      <Badge className="bg-green-100 text-green-800">
                                        <CheckCircle className="h-3 w-3 mr-1" />
                                        Paid
                                      </Badge>
                                    ) : isPartial ? (
                                      <Badge className="bg-yellow-100 text-yellow-800">
                                        <Clock className="h-3 w-3 mr-1" />
                                        Partial
                                      </Badge>
                                    ) : (
                                      <Badge className="bg-red-100 text-red-800">
                                        Unpaid
                                      </Badge>
                                    )}
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                        </TableBody>
                      </Table>
                    </div>
                  ) : (
                    <div className="text-center py-8 text-muted-foreground">
                      <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
                      <p>No invoices found for this customer.</p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Payment Instructions */}
              {unpaidInvoices.length > 0 && (
                <Card className="bg-blue-50 border-blue-200">
                  <CardHeader>
                    <CardTitle className="text-blue-900">How Payment Allocation Works</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2 text-sm text-blue-800">
                      <p>
                        <strong>Automatic Allocation:</strong> When you record a payment, it automatically applies to the oldest unpaid invoice first.
                      </p>
                      <p>
                        <strong>Example:</strong> If a customer has a 250 ৳ due from Invoice #1 and pays 400 ৳:
                      </p>
                      <ul className="list-disc list-inside ml-4 space-y-1">
                        <li>250 ৳ will be applied to Invoice #1 (clearing the old due)</li>
                        <li>Remaining 150 ৳ will be applied to the next oldest invoice (if any)</li>
                      </ul>
                      <p className="mt-2">
                        <strong>Current Status:</strong> This customer has {unpaidInvoices.length} unpaid invoice(s) with a total due of {formatCurrency(customerTotalDue)}.
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}

          {!selectedCustomer && (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                <User className="h-16 w-16 mx-auto mb-4 opacity-50" />
                <p className="text-lg font-medium mb-2">Select a customer to view payment tracking</p>
                <p className="text-sm">Choose a customer from the dropdown above to see their invoices and payment history.</p>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Supplier Payment Tracking */}
        <TabsContent value="supplier" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Select Supplier</CardTitle>
              <CardDescription>Choose a supplier to view their payment history and outstanding dues</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="supplier-select">Supplier</Label>
                  <Select value={selectedSupplier} onValueChange={setSelectedSupplier}>
                    <SelectTrigger id="supplier-select">
                      <SelectValue placeholder="Select a supplier" />
                    </SelectTrigger>
                    <SelectContent>
                      {suppliersLoading ? (
                        <SelectItem value="loading" disabled>Loading suppliers...</SelectItem>
                      ) : suppliers && suppliers.length > 0 ? (
                        suppliers.map((supplier) => (
                          <SelectItem key={supplier.id} value={supplier.id}>
                            {supplier.name} {supplier.phone ? `(${supplier.phone})` : ''}
                          </SelectItem>
                        ))
                      ) : (
                        <SelectItem value="no-suppliers" disabled>No suppliers found</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
                {selectedSupplier && (
                  <div className="flex items-end">
                    <Button onClick={handleRecordSupplierPayment} disabled={supplierTotalDue === 0}>
                      <DollarSign className="h-4 w-4 mr-2" />
                      Record Payment
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {selectedSupplier && (
            <>
              {/* Supplier Summary */}
              <Card>
                <CardHeader>
                  <CardTitle>Supplier Summary</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-4 md:grid-cols-3">
                    <div>
                      <p className="text-sm text-muted-foreground">Supplier Name</p>
                      <p className="text-lg font-semibold">{supplierName}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Total Outstanding</p>
                      <p className={`text-lg font-semibold ${supplierTotalDue > 0 ? 'text-red-600' : 'text-green-600'}`}>
                        {formatCurrency(supplierTotalDue)}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Unpaid Purchase Orders</p>
                      <p className="text-lg font-semibold">{unpaidPurchaseOrders.length}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Supplier Purchase Orders List */}
              <Card>
                <CardHeader>
                  <CardTitle>Purchase Orders & Payment History</CardTitle>
                  <CardDescription>
                    All purchase orders for this supplier. Track payments and outstanding dues.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {purchaseOrdersLoading ? (
                    <div className="space-y-2">
                      {[1, 2, 3].map((i) => (
                        <Skeleton key={i} className="h-16 w-full" />
                      ))}
                    </div>
                  ) : supplierPurchaseOrders.length > 0 ? (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>PO #</TableHead>
                            <TableHead>Date</TableHead>
                            <TableHead className="text-right">Total Amount</TableHead>
                            <TableHead className="text-right">Amount Paid</TableHead>
                            <TableHead className="text-right">Amount Due</TableHead>
                            <TableHead>Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {supplierPurchaseOrders
                            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                            .map((po) => {
                              const isPaid = (po.amount_due || 0) === 0;
                              const isPartial = (po.amount_paid || 0) > 0 && (po.amount_due || 0) > 0;
                              
                              return (
                                <TableRow key={po.id}>
                                  <TableCell className="font-medium">
                                    <div className="flex items-center gap-2">
                                      <FileText className="h-4 w-4 text-muted-foreground" />
                                      {po.po_number || po.id.substring(0, 8)}
                                    </div>
                                  </TableCell>
                                  <TableCell>
                                    {formatBackendDateTime(po.created_at, 'dd MMM yyyy')}
                                  </TableCell>
                                  <TableCell className="text-right font-semibold">
                                    {formatCurrency(po.total_amount || 0)}
                                  </TableCell>
                                  <TableCell className="text-right text-green-600">
                                    {formatCurrency(po.amount_paid || 0)}
                                  </TableCell>
                                  <TableCell className={`text-right font-semibold ${(po.amount_due || 0) > 0 ? 'text-red-600' : 'text-green-600'}`}>
                                    {formatCurrency(po.amount_due || 0)}
                                  </TableCell>
                                  <TableCell>
                                    {isPaid ? (
                                      <Badge className="bg-green-100 text-green-800">
                                        <CheckCircle className="h-3 w-3 mr-1" />
                                        Paid
                                      </Badge>
                                    ) : isPartial ? (
                                      <Badge className="bg-yellow-100 text-yellow-800">
                                        <Clock className="h-3 w-3 mr-1" />
                                        Partial
                                      </Badge>
                                    ) : (
                                      <Badge className="bg-red-100 text-red-800">
                                        Unpaid
                                      </Badge>
                                    )}
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                        </TableBody>
                      </Table>
                    </div>
                  ) : (
                    <div className="text-center py-8 text-muted-foreground">
                      <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
                      <p>No purchase orders found for this supplier.</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}

          {!selectedSupplier && (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                <Building2 className="h-16 w-16 mx-auto mb-4 opacity-50" />
                <p className="text-lg font-medium mb-2">Select a supplier to view payment tracking</p>
                <p className="text-sm">Choose a supplier from the dropdown above to see their purchase orders and payment history.</p>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Customer Payment Dialog */}
      <Dialog open={paymentDialogOpen} onOpenChange={setPaymentDialogOpen}>
        <DialogContent className="max-w-3xl w-[90vw] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold">Record Customer Payment</DialogTitle>
          </DialogHeader>
          {selectedCustomerForPayment && (
            <PaymentForm
              customerId={selectedCustomerForPayment.id}
              customerName={selectedCustomerForPayment.name}
              maxAmount={selectedCustomerForPayment.totalDue}
              onSuccess={handlePaymentSuccess}
              onCancel={() => {
                setPaymentDialogOpen(false);
                setSelectedCustomerForPayment(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Supplier Payment Dialog */}
      <Dialog open={supplierPaymentDialogOpen} onOpenChange={setSupplierPaymentDialogOpen}>
        <DialogContent className="max-w-3xl w-[90vw] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold">Record Supplier Payment</DialogTitle>
          </DialogHeader>
          {selectedSupplierForPayment && (
            <div className="space-y-4">
              <div className="p-4 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground">Supplier</p>
                <p className="font-semibold">{selectedSupplierForPayment.name}</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Outstanding Due: <span className="font-semibold text-red-600">{formatCurrency(selectedSupplierForPayment.totalDue)}</span>
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="supplier-payment-amount">Payment Amount *</Label>
                <Input
                  id="supplier-payment-amount"
                  type="number"
                  min="0"
                  max={selectedSupplierForPayment.totalDue}
                  step="0.01"
                  value={supplierPaymentAmount || ''}
                  onChange={(e) => setSupplierPaymentAmount(Number(e.target.value))}
                  placeholder="Enter payment amount"
                />
                <p className="text-xs text-muted-foreground">
                  Maximum: {formatCurrency(selectedSupplierForPayment.totalDue)}
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="supplier-payment-reference">Reference Number</Label>
                <Input
                  id="supplier-payment-reference"
                  value={supplierPaymentReference}
                  onChange={(e) => setSupplierPaymentReference(e.target.value)}
                  placeholder="Check number, transaction ID, etc."
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="supplier-po-select">Link to purchase order (optional)</Label>
                {unpaidPurchaseOrders.length > 0 ? (
                  <Select
                    value={selectedSupplierPoId || NO_PO_LINK}
                    onValueChange={(val) => {
                      if (val === NO_PO_LINK) {
                        setSelectedSupplierPoId('');
                        return;
                      }
                      setSelectedSupplierPoId(val);
                      const po = unpaidPurchaseOrders.find(p => p.id === val);
                      if (po) {
                        setSupplierPaymentAmount(po.amount_due || 0);
                      }
                    }}
                  >
                    <SelectTrigger id="supplier-po-select">
                      <SelectValue placeholder="Optional — auto-apply to oldest POs" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_PO_LINK}>
                        No PO selected — apply automatically (oldest first)
                      </SelectItem>
                      {unpaidPurchaseOrders.map((po) => (
                        <SelectItem key={po.id} value={po.id}>
                          {po.po_number || po.id.substring(0, 8)} - Due: {formatCurrency(po.amount_due || 0)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="text-sm text-muted-foreground">
                    No unpaid POs — payment applies to opening / on-account payable only.
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  {unpaidPurchaseOrders.length > 0
                    ? 'Leave unlinked if you do not have the PO number; oldest POs first, then opening balance if any.'
                    : 'Use when the supplier only has an opening balance (no open purchase orders).'}
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="supplier-payment-notes">Notes</Label>
                <Textarea
                  id="supplier-payment-notes"
                  value={supplierPaymentNotes}
                  onChange={(e) => setSupplierPaymentNotes(e.target.value)}
                  placeholder="Additional notes (optional)"
                  rows={3}
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <Button
                  variant="outline"
                  onClick={() => {
                    setSupplierPaymentDialogOpen(false);
                    setSelectedSupplierForPayment(null);
                    setSupplierPaymentAmount(0);
                    setSupplierPaymentNotes('');
                    setSupplierPaymentReference('');
                    setSelectedSupplierPoId('');
                  }}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleSupplierPaymentSubmit}
                  disabled={supplierPaymentMutation.isPending || supplierPaymentAmount <= 0}
                >
                  {supplierPaymentMutation.isPending ? 'Recording...' : 'Record Payment'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AccountsPaymentTrackingPage;
