import { Fragment, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TablePaginationBar } from '@/components/ui/table-pagination-bar';
import { useListPagination } from '@/hooks/useListPagination';
import { apiClient } from '@/lib/api-client';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { useAccountsEnabled } from '@/hooks/useAccountsEnabled';

const PAYMENT_TYPES = new Set([
  'CUSTOMER_PAYMENT',
  'PURCHASE_PAYMENT',
  'advance_deposit',
  'advance_allocation',
  'SALE_RECEIPT',
  'SALES_RETURN_REFUND',
  'SALES_RETURN_REFUND_REVERSAL',
  'SUPPLIER_RETURN_CREDIT',
  'PURCHASE_RETURN_CREDIT',
  'PURCHASE_RETURN_CREDIT_REVERSAL',
  'EXPENSE',
  'CAPITAL_IN',
  'CAPITAL_OUT',
]);

interface AccountTransaction {
  id: string;
  date: string;
  description: string;
  transaction_type: string;
  amount: number;
  balance_after: number;
  customer_name?: string;
  customer_phone?: string;
}

const AccountsPaymentTrackingPage = () => {
  const navigate = useNavigate();
  const { enabled } = useAccountsEnabled();
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const { data: raw, isLoading, refetch } = useQuery<AccountTransaction[]>({
    queryKey: ['accountTransactions', 'payment-tracking', fromDate, toDate],
    queryFn: () =>
      apiClient.getAccountTransactions({
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        limit: 500,
        offset: 0,
      }),
    enabled,
  });

  const filtered = useMemo(() => {
    const list = raw ?? [];
    return list.filter((t) => PAYMENT_TYPES.has(String(t.transaction_type || '')));
  }, [raw]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    pageItems: pageRows,
    totalCount,
    showingFrom,
    showingTo,
  } = useListPagination(filtered, 15, [fromDate, toDate, filtered.length]);

  const label = (type: string) => {
    const map: Record<string, string> = {
      CUSTOMER_PAYMENT: 'Customer payment',
      PURCHASE_PAYMENT: 'Supplier payment',
      advance_deposit: 'Advance deposit',
      advance_allocation: 'Advance applied',
      SALE_RECEIPT: 'Sale receipt',
      SALES_RETURN_REFUND: 'Sales return refund',
      SALES_RETURN_REFUND_REVERSAL: 'Sales return refund reversal',
      SUPPLIER_RETURN_CREDIT: 'Supplier return credit',
      PURCHASE_RETURN_CREDIT: 'Purchase return credit',
      PURCHASE_RETURN_CREDIT_REVERSAL: 'Purchase return reversal',
      EXPENSE: 'Expense',
      CAPITAL_IN: 'Capital in',
      CAPITAL_OUT: 'Capital out',
    };
    return map[type] || type;
  };

  return (
    <MainLayout title="Payment tracking" subtitle="Customer payments, supplier payments, advances, and sale receipts">
      <div className="space-y-6">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => navigate('/accounts')}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            Dashboard
          </Button>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="h-4 w-4 mr-1" />
            Refresh
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Filters</CardTitle>
            <CardDescription>Date range applies to the loaded ledger slice (last 500 rows).</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="pt-from">From</Label>
              <Input id="pt-from" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pt-to">To</Label>
              <Input id="pt-to" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Payments & receipts</CardTitle>
            <CardDescription>{filtered.length} matching entries</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : filtered.length > 0 ? (
              <Fragment>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead>Customer</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pageRows.map((t) => (
                        <TableRow key={t.id}>
                          <TableCell className="whitespace-nowrap">
                            {format(new Date(t.date), 'dd MMM yyyy HH:mm')}
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary">{label(t.transaction_type)}</Badge>
                          </TableCell>
                          <TableCell className="max-w-md truncate">{t.description}</TableCell>
                          <TableCell>{t.customer_name ?? '—'}</TableCell>
                          <TableCell className="text-right tabular-nums">৳{Number(t.amount || 0).toFixed(2)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <TablePaginationBar
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                  totalCount={totalCount}
                  showingFrom={showingFrom}
                  showingTo={showingTo}
                />
              </Fragment>
            ) : (
              <p className="text-sm text-muted-foreground">No matching transactions in this range.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
};

export default AccountsPaymentTrackingPage;
