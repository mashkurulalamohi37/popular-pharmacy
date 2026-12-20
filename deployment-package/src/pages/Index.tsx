import { Navigate, Link } from "react-router-dom";
import { useAuthContext } from "@/contexts/AuthContext";
import { MainLayout } from "@/components/layout/MainLayout";
import { StatsCard } from "@/components/dashboard/StatsCard";
import { AlertsWidget } from "@/components/dashboard/AlertsWidget";
import { RecentSalesWidget } from "@/components/dashboard/RecentSalesWidget";
import { QuickActionsWidget } from "@/components/dashboard/QuickActionsWidget";
import { ExpiryChart } from "@/components/dashboard/ExpiryChart";
import { usePharmacyDashboard } from "@/hooks/usePharmacyDashboard";
import { formatCurrencyWithCommas } from "@/lib/currency";
import {
  ShoppingCart,
  Package,
  Users,
  AlertTriangle,
  Loader2,
} from "lucide-react";

function formatSalesChange(pct: number | null): { value: string; trend: "up" | "down" | "neutral" } {
  if (pct === null) {
    return { value: "—", trend: "neutral" };
  }
  const sign = pct >= 0 ? "+" : "";
  return {
    value: `${sign}${pct.toFixed(1)}%`,
    trend: pct > 0 ? "up" : pct < 0 ? "down" : "neutral",
  };
}

const Index = () => {
  const { role, profile } = useAuthContext();
  const { data, isLoading, isError } = usePharmacyDashboard();

  if (role === "customer") {
    return <Navigate to="/customer/notifications" replace />;
  }

  const displayName = profile?.display_name?.trim() || "there";
  const salesChange = formatSalesChange(data?.sales_change_percent ?? null);

  return (
    <MainLayout
      title="Dashboard"
      subtitle={`Welcome back, ${displayName}. Here's what's happening today.`}
    >
      {isLoading && !data ? (
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center">
          <p className="text-sm text-muted-foreground">
            Could not load dashboard data. Check that the API server is running and refresh.
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 mb-6">
            <StatsCard
              title="Today's Sales"
              value={formatCurrencyWithCommas(data?.today_sales_total ?? 0)}
              change={salesChange}
              subtitle="vs yesterday"
              icon={ShoppingCart}
              iconColor="primary"
            />
            <StatsCard
              title="Total Items"
              value={String(data?.total_medicines ?? 0)}
              change={
                (data?.medicines_added_this_week ?? 0) > 0
                  ? {
                      value: `+${data!.medicines_added_this_week}`,
                      trend: "up" as const,
                    }
                  : undefined
              }
              subtitle="new this week"
              icon={Package}
              iconColor="info"
            />
            <StatsCard
              title="Expiring Soon"
              value={String(data?.expiring_soon_count ?? 0)}
              change={
                (data?.expiring_critical_count ?? 0) > 0
                  ? {
                      value: `${data!.expiring_critical_count} critical`,
                      trend: "down" as const,
                    }
                  : undefined
              }
              icon={AlertTriangle}
              iconColor="warning"
            />
            <StatsCard
              title="Active Patients"
              value={String(data?.active_patients ?? 0)}
              change={
                (data?.patients_added_this_month ?? 0) > 0
                  ? {
                      value: `+${data!.patients_added_this_month}`,
                      trend: "up" as const,
                    }
                  : undefined
              }
              subtitle="this month"
              icon={Users}
              iconColor="success"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-6">
              <RecentSalesWidget sales={data?.recent_sales ?? []} />
              <ExpiryChart buckets={data?.expiry_buckets ?? []} />
            </div>
            <div className="space-y-6">
              <QuickActionsWidget />
              <AlertsWidget alerts={data?.alert_summary ?? []} />
              {(data?.today_sales_count ?? 0) > 0 && (
                <p className="text-xs text-muted-foreground text-center">
                  {data!.today_sales_count} sale{data!.today_sales_count === 1 ? "" : "s"} today ·{" "}
                  <Link to="/sales-history" className="text-primary hover:underline">
                    View sales history
                  </Link>
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </MainLayout>
  );
};

export default Index;
