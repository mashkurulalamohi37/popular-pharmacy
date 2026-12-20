import { AlertTriangle, Clock, Package, ArrowRight } from "lucide-react";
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
    container: "border-l-destructive bg-destructive/5",
    icon: "text-destructive",
    badge: "badge-danger",
  },
  warning: {
    container: "border-l-warning bg-warning/5",
    icon: "text-warning",
    badge: "badge-warning",
  },
  info: {
    container: "border-l-info bg-info/5",
    icon: "text-info",
    badge: "badge-info",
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
  return (
    <div className="card-elevated p-5 animate-fade-in">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-base font-semibold text-foreground">Active Alerts</h3>
          <p className="text-sm text-muted-foreground">Issues requiring attention</p>
        </div>
        <Button variant="ghost" size="sm" className="text-primary hover:text-primary/80" asChild>
          <Link to="/alerts">
            View All
            <ArrowRight className="ml-1 h-4 w-4" />
          </Link>
        </Button>
      </div>

      {alerts.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">No active alerts right now.</p>
      ) : (
        <div className="space-y-3">
          {alerts.map((alert) => {
            const Icon = alertIcons[alert.type];
            const styles = alertStyles[alert.urgency];

            return (
              <Link
                key={alert.id}
                to={alertLinks[alert.type]}
                className={cn(
                  "flex items-start gap-3 p-3 rounded-lg border-l-4 transition-all hover:shadow-sm",
                  styles.container
                )}
              >
                <div className={cn("mt-0.5", styles.icon)}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-sm font-medium text-foreground">{alert.title}</p>
                    <span className={styles.badge}>{alert.time}</span>
                  </div>
                  <p className="text-xs text-muted-foreground truncate">{alert.description}</p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
