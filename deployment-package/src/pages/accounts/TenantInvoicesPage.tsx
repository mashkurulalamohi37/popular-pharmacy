import { useQuery } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { apiClient } from "@/lib/api-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Loader2, FileText } from "lucide-react";

function statusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "paid") return "default";
  if (status === "overdue") return "destructive";
  if (status === "pending") return "outline";
  return "secondary";
}

export default function TenantInvoicesPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["tenant-billing-subscription"],
    queryFn: () => apiClient.getTenantBillingSubscription(),
  });

  const invoices = data?.subscription_invoices ?? [];

  return (
    <MainLayout title="Invoices" subtitle="Subscription invoices issued to your organization">
      {isLoading ? (
        <Loader2 className="h-8 w-8 animate-spin mx-auto mt-8" />
      ) : (
        <Card className="max-w-5xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              All invoices
            </CardTitle>
          </CardHeader>
          <CardContent>
            {invoices.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">
                No invoices yet. Invoices are created when your platform provider allocates a paid
                package.
              </p>
            ) : (
              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice #</TableHead>
                      <TableHead>Issued</TableHead>
                      <TableHead>Due</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Paid</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invoices.map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell className="font-mono text-sm">{inv.invoice_number}</TableCell>
                        <TableCell className="text-xs">
                          {new Date(inv.issued_at).toLocaleDateString()}
                        </TableCell>
                        <TableCell className="text-xs">
                          {inv.due_date ? new Date(inv.due_date).toLocaleDateString() : "—"}
                        </TableCell>
                        <TableCell>
                          {inv.amount} {inv.currency}
                        </TableCell>
                        <TableCell>
                          <Badge variant={statusVariant(inv.status)} className="capitalize">
                            {inv.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">
                          {inv.paid_at ? new Date(inv.paid_at).toLocaleDateString() : "—"}
                        </TableCell>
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
