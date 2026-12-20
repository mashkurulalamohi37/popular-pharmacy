import { AlertTriangle, Clock, Package, ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export interface DashboardAlert {
  id: string;
  type: "expiry" | "lowStock" | "pending";
  title: string;
  description: string;
  urgency: "critical" | "warning" | "info";
  time: string;
}

interface AlertsWidgetProps {
  alerts: DashboardAlert[];
}

const alertStyles = {
  critical: {
    container:
      "border-l-3 border-l-rose-600 bg-rose-50/70 border border-rose-200/80 dark:bg-rose-950/30 dark:border-rose-900",
    iconBox: "bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300",
    badge: "bg-rose-200 text-rose-800 dark:bg-rose-900 dark:text-rose-200",
    btnColor: "text-rose-700 hover:text-rose-900",
  },
  warning: {
    container:
      "border-l-3 border-l-amber-500 bg-amber-50/70 border border-amber-200/80 dark:bg-amber-950/30 dark:border-amber-900",
    iconBox: "bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300",
    badge: "bg-amber-200 text-amber-800 dark:bg-amber-900 dark:text-amber-200",
    btnColor: "text-amber-700 hover:text-amber-900",
  },
  info: {
    container:
      "border-l-3 border-l-[#3484bf] bg-blue-50/70 border border-blue-200/80 dark:bg-blue-950/30 dark:border-blue-900",
    iconBox: "bg-[#daf5fc] text-[#1b6b9e] dark:bg-blue-900/60 dark:text-blue-300",
    badge: "bg-blue-200 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
    btnColor: "text-blue-700 hover:text-blue-900",
  },
};

const alertIcons = {
  expiry: Clock,
  lowStock: Package,
  pending: AlertTriangle,
};

const alertLinks: Record<DashboardAlert["type"], string> = {
  expiry: "/alerts",
  lowStock: "/alerts",
  pending: "/prescriptions",
};

export function AlertsWidget({ alerts }: AlertsWidgetProps) {
  const criticalCount = alerts.filter((a) => a.urgency === "critical").length;

  return (
    <div className="bg-white dark:bg-card rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 shadow-2xs">
      <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-1.5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Active Alerts</h3>
          {criticalCount > 0 && (
            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-rose-500 text-white">
              {criticalCount} Critical
            </span>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs font-semibold text-[#3484bf] hover:text-[#286b9c] hover:bg-[#daf5fc]/50 gap-0.5 px-2"
          asChild
        >
          <Link to="/alerts">
            View All
            <ArrowRight className="h-3 w-3" />
          </Link>
        </Button>
      </div>

      {alerts.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-5 text-center">
          <ShieldCheck className="h-6 w-6 text-emerald-600 mb-1" />
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            No active alerts
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {alerts.map((alert) => {
            const Icon = alertIcons[alert.type] || AlertTriangle;
            const styles = alertStyles[alert.urgency] || alertStyles.warning;

            return (
              <div
                key={alert.id}
                className={cn(
                  "p-2.5 rounded-md text-xs",
                  styles.container
                )}
              >
                <div className="flex items-start gap-2">
                  <div
                    className={cn(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded mt-0.5",
                      styles.iconBox
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        {alert.title}
                      </p>
                      <span className="text-[10px] font-medium text-slate-500 shrink-0">
                        {alert.time}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-1 mt-0.5">
                      {alert.description}
                    </p>
                    <div className="mt-1.5 flex justify-end">
                      <Link
                        to={alertLinks[alert.type]}
                        className={cn(
                          "inline-flex items-center gap-0.5 text-[10px] font-bold",
                          styles.btnColor
                        )}
                      >
                        Action <ArrowRight className="h-2.5 w-2.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
