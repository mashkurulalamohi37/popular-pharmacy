import { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { apiClient, PaymentCreate, Sale } from '@/integrations/api/client';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';

const paymentSchema = z.object({
  amount: z.number().min(0.01, 'Amount must be greater than 0'),
  payment_method: z.string().min(1, 'Payment method is required'),
  payment_date: z.string().optional(),
  description: z.string().optional(),
  reference_number: z.string().optional(),
});

interface PaymentFormProps {
  customerId: string;
  customerName: string;
  maxAmount?: number;
  onSuccess: () => void;
  onCancel: () => void;
  showAllocationInfo?: boolean;
}

const PaymentForm = ({ customerId, customerName, maxAmount, onSuccess, onCancel, showAllocationInfo = true }: PaymentFormProps) => {
  const queryClient = useQueryClient();
  const [pendingInvoices, setPendingInvoices] = useState<Sale[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setValue,
    watch,
  } = useForm<z.infer<typeof paymentSchema>>({
    resolver: zodResolver(paymentSchema),
    defaultValues: {
      payment_date: new Date().toISOString().split('T')[0],
      payment_method: 'cash',
    },
  });

  // Fetch pending invoices for this customer
  useEffect(() => {
    const fetchPendingInvoices = async () => {
      try {
        setLoadingInvoices(true);
        const allSales = await apiClient.getSales();
        const customerInvoices = allSales.filter(
          sale => sale.customer_id === customerId && (sale.amount_due || 0) > 0
        );
        setPendingInvoices(customerInvoices);
        setSelectedInvoiceId(''); // reset selection when reloading
        // Reset amount until an invoice is chosen
        setValue('amount', undefined as unknown as number, { shouldValidate: false });
      } catch (error: any) {
        console.error('Error fetching pending invoices:', error);
        toast.error('Failed to load pending invoices');
      } finally {
        setLoadingInvoices(false);
      }
    };

    if (customerId) {
      fetchPendingInvoices();
    }
  }, [customerId]);

  const paymentMutation = useMutation({
    mutationFn: (data: PaymentCreate) => apiClient.recordPayment(data),
    onSuccess: (response) => {
      // Show detailed success message with allocation info
      if (response.allocations && response.allocations.length > 0) {
        const totalAllocated = response.allocations.reduce((sum, alloc) => sum + alloc.amount_applied, 0);
        const invoiceCount = response.allocations.length;
        toast.success(
          `Payment of ৳${totalAllocated.toFixed(2)} recorded successfully! Applied to ${invoiceCount} invoice(s).`,
          { duration: 5000 }
        );
      } else {
        toast.success('Payment recorded successfully!');
      }
      queryClient.invalidateQueries({ queryKey: ['customerDues'] });
      queryClient.invalidateQueries({ queryKey: ['accountsSummary'] });
      queryClient.invalidateQueries({ queryKey: ['accountTransactions'] });
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      onSuccess();
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Failed to record payment');
    },
  });

  const onSubmit = (data: z.infer<typeof paymentSchema>) => {
    if (!data.amount || data.amount <= 0) {
      toast.error('Enter a valid payment amount');
      return;
    }
    if (maxAmount !== undefined && maxAmount > 0 && data.amount > maxAmount) {
      toast.error(`Amount cannot exceed outstanding due of ৳${maxAmount.toFixed(2)}`);
      return;
    }

    // Require linking to a sales order if there are pending invoices
    if (pendingInvoices.length > 0 && !selectedInvoiceId) {
      toast.error('Select a sales order to link this payment.');
      return;
    }

    // Validate against selected invoice due
    let finalInvoiceIds: string[] | undefined = undefined;
    if (selectedInvoiceId) {
      finalInvoiceIds = [selectedInvoiceId];
      const invoice = pendingInvoices.find(inv => inv.id === selectedInvoiceId);
      const invoiceDue = invoice?.amount_due || 0;
      if (invoiceDue > 0 && data.amount > invoiceDue + 0.0001) {
        toast.error(`Amount cannot exceed invoice due of ৳${invoiceDue.toFixed(2)}`);
        return;
      }
    } else if (pendingInvoices.length === 0) {
      toast.error('No pending invoices available to link. Nothing to pay.');
      return;
    }

    const paymentData: PaymentCreate = {
      customer_id: customerId,
      amount: data.amount,
      payment_method: data.payment_method,
      payment_date: data.payment_date ? new Date(data.payment_date).toISOString() : undefined,
      description: data.description,
      reference_number: data.reference_number,
      invoice_ids: finalInvoiceIds,
    };

    paymentMutation.mutate(paymentData);
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div className="p-4 bg-muted rounded-lg">
        <p className="text-sm text-muted-foreground">Customer</p>
        <p className="font-semibold">{customerName}</p>
        {maxAmount !== undefined && maxAmount > 0 && (
          <p className="text-sm text-muted-foreground mt-1">
            Outstanding Due: ৳{maxAmount.toFixed(2)}
          </p>
        )}
        {maxAmount !== undefined && maxAmount === 0 && (
          <p className="text-sm text-green-600 font-semibold mt-1">
            No outstanding dues
          </p>
        )}
      </div>

      {showAllocationInfo && maxAmount !== undefined && maxAmount > 0 && (
        <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
          <p className="text-sm font-semibold text-blue-900 mb-2">Automatic Payment Allocation</p>
          <p className="text-xs text-blue-800">
            This payment will be automatically applied to the oldest unpaid invoice first. 
            If the payment amount exceeds the oldest invoice due, the remaining amount will be applied to the next oldest invoice, and so on.
          </p>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="amount">Amount *</Label>
        <Input
          id="amount"
          type="number"
          step="0.01"
          {...register('amount', { valueAsNumber: true })}
          placeholder="0.00"
          disabled={pendingInvoices.length > 0 && !selectedInvoiceId}
        />
        {errors.amount && (
          <p className="text-sm text-red-500">{errors.amount.message}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="payment_method">Payment Method *</Label>
        <Select
          value={watch('payment_method')}
          onValueChange={(value) => setValue('payment_method', value)}
        >
          <SelectTrigger id="payment_method">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="cash">Cash</SelectItem>
            <SelectItem value="card">Card</SelectItem>
            <SelectItem value="bkash">bKash</SelectItem>
            <SelectItem value="upay">Upay</SelectItem>
            <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
          </SelectContent>
        </Select>
        {errors.payment_method && (
          <p className="text-sm text-red-500">{errors.payment_method.message}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="payment_date">Payment Date</Label>
        <Input
          id="payment_date"
          type="date"
          {...register('payment_date')}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="reference_number">Reference Number</Label>
        <Input
          id="reference_number"
          {...register('reference_number')}
          placeholder="Transaction ID, Check Number, etc."
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Description</Label>
        <Textarea
          id="description"
          {...register('description')}
          placeholder="Optional notes about this payment"
          rows={3}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="invoiceId">Link to Sales Order (Required for payment)</Label>
        {loadingInvoices ? (
          <div className="text-sm text-muted-foreground">Loading invoices...</div>
        ) : pendingInvoices.length > 0 ? (
          <Select
            value={selectedInvoiceId}
            onValueChange={(val) => {
              setSelectedInvoiceId(val);
              const invoice = pendingInvoices.find(inv => inv.id === val);
              if (invoice) {
                setValue('amount', Number(invoice.amount_due || 0), { shouldValidate: true, shouldDirty: true });
              }
            }}
          >
            <SelectTrigger id="invoiceId">
              <SelectValue placeholder="Select a sales order" />
            </SelectTrigger>
            <SelectContent>
              {pendingInvoices.map((invoice) => (
                <SelectItem key={invoice.id} value={invoice.id}>
                  {invoice.sale_number || invoice.id.substring(0, 8)} - Due: ৳{(invoice.amount_due || 0).toFixed(2)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <div className="text-sm text-muted-foreground">No pending invoices found for this customer.</div>
        )}
        <p className="text-xs text-muted-foreground">
          {pendingInvoices.length > 0 
            ? 'Select a sales order to link this payment. Amount will auto-fill with the invoice due.'
            : 'No pending invoices available for this customer.'}
        </p>
      </div>

      <div className="flex justify-end gap-2 pt-4">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={
            isSubmitting ||
            (pendingInvoices.length > 0 && !selectedInvoiceId)
          }
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Recording...
            </>
          ) : (
            'Record Payment'
          )}
        </Button>
      </div>
    </form>
  );
};

export default PaymentForm;

