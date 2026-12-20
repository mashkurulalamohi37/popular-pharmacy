import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { apiClient, Customer } from '@/integrations/api/client';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Skeleton } from '@/components/ui/skeleton';
import PaymentForm from '@/components/accounts/PaymentForm';
import { toast } from 'sonner';

const AccountsRecordPaymentPage = () => {
  const navigate = useNavigate();
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');

  const { data: customers, isLoading: customersLoading } = useQuery<Customer[]>({
    queryKey: ['customers'],
    queryFn: () => apiClient.getCustomers(),
  });

  const { data: customerDues } = useQuery({
    queryKey: ['customerDues'],
    queryFn: () => apiClient.getCustomerDues(),
  });

  const selectedCustomer = customers?.find(c => c.id === selectedCustomerId);
  const customerDue = customerDues?.find(d => d.customer_id === selectedCustomerId);
  const totalDue = customerDue ? (customerDue.net_owed ?? customerDue.total_due) : 0;

  const handlePaymentSuccess = () => {
    toast.success('Payment recorded successfully!');
    setSelectedCustomerId('');
    // Refetch data
    window.location.reload();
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
            <h1 className="text-3xl font-bold">Record Payment</h1>
            <p className="text-muted-foreground">Record a customer payment</p>
          </div>
        </div>
      </div>

      {/* Customer Selection */}
      <Card>
        <CardHeader>
          <CardTitle>Select Customer</CardTitle>
          <CardDescription>Choose the customer who is making the payment</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="customer-select">Customer *</Label>
              <Select value={selectedCustomerId} onValueChange={setSelectedCustomerId}>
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
                        {customerDues?.find(d => d.customer_id === customer.id) && (
                          <span className="text-red-600 ml-2">
                            - Net due: ৳
                            {(customerDues.find(d => d.customer_id === customer.id)?.net_owed ??
                              customerDues.find(d => d.customer_id === customer.id)?.total_due ??
                              0
                            ).toFixed(2)}
                          </span>
                        )}
                      </SelectItem>
                    ))
                  ) : (
                    <SelectItem value="no-customers" disabled>No customers found</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>

            {selectedCustomer && (
              <div className="p-4 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground mb-1">Customer Information</p>
                <p className="font-semibold">{selectedCustomer.name}</p>
                {selectedCustomer.phone && <p className="text-sm text-muted-foreground">{selectedCustomer.phone}</p>}
                {totalDue > 0 && (
                  <p className="text-sm text-red-600 font-semibold mt-2">
                    Outstanding Due: ৳{totalDue.toFixed(2)}
                  </p>
                )}
                {totalDue === 0 && (
                  <p className="text-sm text-green-600 font-semibold mt-2">
                    No outstanding dues
                  </p>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Payment Form */}
      {selectedCustomer && (
        <Card>
          <CardHeader>
            <CardTitle>Payment Details</CardTitle>
            <CardDescription>
              {totalDue > 0 
                ? `Payment will be automatically applied to the oldest unpaid invoice first.`
                : `Recording a payment for a customer with no outstanding dues.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PaymentForm
              customerId={selectedCustomer.id}
              customerName={selectedCustomer.name}
              maxAmount={totalDue > 0 ? totalDue : undefined}
              onSuccess={handlePaymentSuccess}
              onCancel={() => {
                setSelectedCustomerId('');
              }}
            />
          </CardContent>
        </Card>
      )}

      {!selectedCustomerId && (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            <p className="text-lg font-medium mb-2">Select a customer to record payment</p>
            <p className="text-sm">Choose a customer from the dropdown above to proceed.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default AccountsRecordPaymentPage;

