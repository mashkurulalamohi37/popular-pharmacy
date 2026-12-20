import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { apiClient } from "@/lib/api-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Loader2, Clock } from "lucide-react";

export default function TenantPendingPaymentsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["tenant-billing-subscription"],
    queryFn: () => apiClient.getTenantBillingSubscription(),
  });

  const pending = data?.pending_payments ?? [];
  const total = data?.pending_payments_total ?? 0;

  return (
    <MainLayout title="Pending payments" subtitle="Outstanding subscription charges for your organization">
      {isLoading ? (
        <Loader2 className="h-8 w-8 animate-spin mx-auto mt-8" />
      ) : (
        <div className="grid gap-6 max-w-4xl">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5" />
                Amount due
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{total.toLocaleString()} BDT</p>
              <p className="text-sm text-muted-foreground mt-1">
                {pending.length} pending item{pending.length === 1 ? "" : "s"}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Pending items</CardTitle>
              <Button variant="outline" size="sm" asChild>
                <Link to="/accounts/invoices">View invoices</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {pending.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">
                  No pending subscription payments.
                </p>
              ) : (
                <div className="rounded-md border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Package</TableHead>
                        <TableHead>Invoice #</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pending.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="text-xs">
                            {new Date(p.created_at).toLocaleDateString()}
                          </TableCell>
                          <TableCell>{p.plan_name ?? p.plan_code}</TableCell>
                          <TableCell className="font-mono text-xs">
                            {p.invoice_number ?? "—"}
                          </TableCell>
                          <TableCell>
                            {p.amount} {p.currency}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-amber-600">
                              pending
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </MainLayout>
  );
}
