import { useQuery } from "@tanstack/react-query";
import { MainLayout } from "@/components/layout/MainLayout";
import { apiClient } from "@/lib/api-client";
import { SubscriptionPlanCards } from "@/components/subscription/SubscriptionPlanCards";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Loader2, CalendarDays, Package, Users, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useTenantContext } from "@/contexts/TenantContext";

export default function TenantSubscriptionPage() {
  const { tenant } = useTenantContext();
  const { data, isLoading, error } = useQuery({
    queryKey: ["tenant-billing-subscription"],
    queryFn: () => apiClient.getTenantBillingSubscription(),
  });
  const { data: allPlans = [] } = useQuery({
    queryKey: ["public-subscription-plans"],
    queryFn: () => apiClient.getPublicSubscriptionPlans(),
  });

  const summary = data?.subscription_summary;
  const plan = data?.plan;
  const days = summary?.days_remaining;
  const progress =
    days != null && summary?.valid_until
      ? Math.min(100, Math.max(0, (days / 30) * 100))
      : 0;

  return (
    <MainLayout
      title="My Subscription"
      subtitle="Organization mother account — packages, renewal, and limits"
    >
      {isLoading ? (
        <Loader2 className="h-8 w-8 animate-spin mx-auto mt-8" />
      ) : error ? (
        <p className="text-destructive text-center mt-8">
          {error instanceof Error ? error.message : "Failed to load subscription"}
        </p>
      ) : (
        <div className="grid gap-8 max-w-6xl">
          {tenant?.status === "pending_approval" && (
            <Card className="border-amber-500/40 bg-amber-500/10">
              <CardContent className="py-4 text-sm">
                Your workspace is awaiting platform approval. Full pharmacy modules unlock after
                approval.
              </CardContent>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Package className="h-5 w-5" />
                  Active package
                </CardTitle>
                <CardDescription>
                  {plan?.name ?? summary?.plan_code ?? "—"}
                  {summary?.is_trial ? (
                    <Badge className="ml-2" variant="secondary">
                      Trial
                    </Badge>
                  ) : null}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-3">
                  <CalendarDays className="h-8 w-8 text-muted-foreground" />
                  <div>
                    <p className="text-sm text-muted-foreground">Days remaining</p>
                    <p className="text-2xl font-bold">
                      {days != null ? `${days} day${days === 1 ? "" : "s"}` : "—"}
                    </p>
                    {summary?.valid_until ? (
                      <p className="text-xs text-muted-foreground">
                        Valid until {new Date(summary.valid_until).toLocaleDateString()}
                      </p>
                    ) : null}
                  </div>
                </div>
                {days != null ? <Progress value={progress} className="h-2" /> : null}
                <div className="flex flex-wrap gap-2">
                  {(data?.pending_payments_total ?? 0) > 0 && (
                    <Button variant="default" asChild>
                      <Link to="/accounts/pending-payments">
                        Pending: {data?.pending_payments_total} BDT
                      </Link>
                    </Button>
                  )}
                  <Button variant="outline" asChild>
                    <Link to="/accounts/invoices">Invoices</Link>
                  </Button>
                  <Button variant="outline" asChild>
                    <Link to="/accounts/billing-history">Purchase history</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Usage</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-3 rounded-lg border p-3">
                  <Users className="h-6 w-6 text-muted-foreground" />
                  <div>
                    <p className="text-xs text-muted-foreground">Users</p>
                    <p className="font-semibold">
                      {data?.usage.users ?? 0}
                      {plan && plan.max_users >= 0 ? ` / ${plan.max_users}` : " / ∞"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-lg border p-3">
                  <MapPin className="h-6 w-6 text-muted-foreground" />
                  <div>
                    <p className="text-xs text-muted-foreground">Stores</p>
                    <p className="font-semibold">
                      {data?.usage.locations ?? 0}
                      {plan && plan.max_locations >= 0 ? ` / ${plan.max_locations}` : " / ∞"}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div>
            <h2 className="text-lg font-semibold mb-1">Available packages</h2>
            <p className="text-sm text-muted-foreground mb-4">
              Contact your platform provider to upgrade. Your current plan is highlighted.
            </p>
            <SubscriptionPlanCards
              plans={allPlans}
              currentPlanCode={summary?.plan_code ?? tenant?.plan_code}
            />
          </div>
        </div>
      )}
    </MainLayout>
  );
}
