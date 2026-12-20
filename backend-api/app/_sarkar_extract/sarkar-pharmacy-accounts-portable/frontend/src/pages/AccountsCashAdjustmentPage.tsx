import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { apiClient, CashAdjustmentCreate, Customer } from '@/integrations/api/client';
import { ArrowLeft, Save, Loader2, TrendingUp, TrendingDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

const adjustmentSchema = z.object({
  amount: z.number().min(0.01, 'Amount must be greater than 0'),
  description: z.string().min(1, 'Description is required'),
  adjustment_type: z.enum(['deposit', 'withdrawal']),
  date: z.string().optional(),
  customer_id: z.string().optional(),
});

const getDefaultAdjustmentValues = (): z.infer<typeof adjustmentSchema> => ({
  date: new Date().toISOString().split('T')[0],
  adjustment_type: 'deposit',
  customer_id: '',
  amount: 0,
  description: '',
});

const AccountsCashAdjustmentPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: customers, isLoading: customersLoading } = useQuery<Customer[]>({
    queryKey: ['customers'],
    queryFn: () => apiClient.getCustomers(),
  });

  const { data: customerDues } = useQuery({
    queryKey: ['customerDues'],
    queryFn: () => apiClient.getCustomerDues(),
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
    setValue,
    watch,
  } = useForm<z.infer<typeof adjustmentSchema>>({
    resolver: zodResolver(adjustmentSchema),
    defaultValues: getDefaultAdjustmentValues(),
  });

  const adjustmentMutation = useMutation({
    mutationFn: (data: CashAdjustmentCreate) => apiClient.recordCashAdjustment(data),
    onSuccess: () => {
      toast.success('Cash adjustment recorded successfully');
      queryClient.invalidateQueries({ queryKey: ['accountsSummary'] });
      queryClient.invalidateQueries({ queryKey: ['accountTransactions'] });
      queryClient.invalidateQueries({ queryKey: ['customerDues'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      reset(getDefaultAdjustmentValues());
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Failed to record cash adjustment');
    },
  });

  const onSubmit = (data: z.infer<typeof adjustmentSchema>) => {
    const adjustmentData: CashAdjustmentCreate = {
      amount: data.amount,
      description: data.description,
      adjustment_type: data.adjustment_type,
      date: data.date ? new Date(data.date).toISOString() : undefined,
    };
    const cid = (data.customer_id || '').trim();
    if (cid) {
      adjustmentData.customer_id = cid;
    }

    adjustmentMutation.mutate(adjustmentData);
  };

  const adjustmentType = watch('adjustment_type');
  const customerId = watch('customer_id') || '';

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
            <h1 className="text-3xl font-bold">Cash Adjustment</h1>
            <p className="text-muted-foreground">Record cash deposit or withdrawal</p>
          </div>
        </div>
      </div>

      {/* Form */}
      <Card>
        <CardHeader>
          <CardTitle>Cash Adjustment Details</CardTitle>
          <CardDescription>
            Record when cash is added to or withdrawn from the business. Optionally link a customer on deposits to
            track cash-in in accounts summary and customer balance.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="customer_id">Customer (optional)</Label>
              <Select
                value={customerId || '__none__'}
                onValueChange={(value) =>
                  setValue('customer_id', value === '__none__' ? '' : value, { shouldDirty: true })
                }
              >
                <SelectTrigger id="customer_id">
                  <SelectValue placeholder="General / no customer" />
                </SelectTrigger>
                <SelectContent className="max-h-[280px]">
                  <SelectItem value="__none__">General (no customer)</SelectItem>
                  {customersLoading ? (
                    <SelectItem value="__loading__" disabled>
                      Loading customers…
                    </SelectItem>
                  ) : (
                    (customers || []).map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                        {c.phone ? ` (${c.phone})` : ''}
                        {customerDues?.find((d) => d.customer_id === c.id) ? (
                          <span className="text-muted-foreground">
                            {' '}
                            — Due ৳
                            {customerDues.find((d) => d.customer_id === c.id)?.total_due.toFixed(2)}
                          </span>
                        ) : null}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                <strong>Deposit + customer:</strong> counts as customer payment (total income & customer payments) and
                updates customer ledger. <strong>Withdrawal + customer:</strong> stored on the transaction for reference
                only.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="adjustment_type">Adjustment Type *</Label>
              <Select
                value={adjustmentType}
                onValueChange={(value: 'deposit' | 'withdrawal') => setValue('adjustment_type', value)}
              >
                <SelectTrigger id="adjustment_type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="deposit">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-green-600" />
                      Deposit (Cash In)
                    </div>
                  </SelectItem>
                  <SelectItem value="withdrawal">
                    <div className="flex items-center gap-2">
                      <TrendingDown className="h-4 w-4 text-red-600" />
                      Withdrawal (Cash Out)
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
              {errors.adjustment_type && (
                <p className="text-sm text-red-500">{errors.adjustment_type.message}</p>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="amount">Amount *</Label>
                <Input
                  id="amount"
                  type="number"
                  step="0.01"
                  {...register('amount', { valueAsNumber: true })}
                  placeholder="0.00"
                />
                {errors.amount && (
                  <p className="text-sm text-red-500">{errors.amount.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="date">Date</Label>
                <Input
                  id="date"
                  type="date"
                  {...register('date')}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Description *</Label>
              <Textarea
                id="description"
                {...register('description')}
                placeholder={
                  adjustmentType === 'deposit'
                    ? 'e.g., Additional capital injection by owner'
                    : 'e.g., Cash withdrawal for personal use'
                }
                rows={4}
              />
              {errors.description && (
                <p className="text-sm text-red-500">{errors.description.message}</p>
              )}
            </div>

            <div className="p-4 bg-muted rounded-lg">
              <p className="text-sm font-medium mb-1">
                {adjustmentType === 'deposit' ? 'Deposit' : 'Withdrawal'} Impact:
              </p>
              <p className="text-sm text-muted-foreground">
                {adjustmentType === 'deposit'
                  ? 'This will increase your cash balance.'
                  : 'This will decrease your cash balance.'}
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate('/accounts')}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Recording...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4 mr-2" />
                    Record {adjustmentType === 'deposit' ? 'Deposit' : 'Withdrawal'}
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default AccountsCashAdjustmentPage;

