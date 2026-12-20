import { useQuery } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { apiClient } from "@/lib/api-client";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Receipt } from "lucide-react";

export default function TenantBillingHistoryPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["tenant-billing-subscription"],
    queryFn: () => apiClient.getTenantBillingSubscription(),
  });

  const orders = data?.subscription_orders ?? [];

  return (
    <MainLayout
      title="Subscription billing history"
      subtitle="Package purchases and renewals for your organization"
    >
      {isLoading ? (
        <Loader2 className="h-8 w-8 animate-spin mx-auto mt-8" />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5" />
              Purchase history
            </CardTitle>
          </CardHeader>
          <CardContent>
            {orders.length === 0 ? (
              <p className="text-muted-foreground text-sm py-4 text-center">
                No subscription purchases recorded yet. Contact your platform provider to activate a
                package.
              </p>
            ) : (
              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Package</TableHead>
                      <TableHead>Period</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Valid until</TableHead>
                      <TableHead>Reference</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {orders.map((o) => (
                      <TableRow key={o.id}>
                        <TableCell className="text-xs">
                          {new Date(o.created_at).toLocaleDateString()}
                        </TableCell>
                        <TableCell>{o.plan_name ?? o.plan_code}</TableCell>
                        <TableCell>{o.period_months} mo</TableCell>
                        <TableCell>
                          {o.amount} {o.currency}
                        </TableCell>
                        <TableCell className="text-xs">
                          {new Date(o.valid_until).toLocaleDateString()}
                        </TableCell>
                        <TableCell className="text-xs">{o.reference_no || "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </MainLayout>
  );
}
