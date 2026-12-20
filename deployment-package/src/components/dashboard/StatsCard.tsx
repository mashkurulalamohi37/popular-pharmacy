import { LucideIcon, TrendingUp, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatsCardProps {
  title: string;
  value: string;
  change?: {
    value: string;
    trend: "up" | "down" | "neutral";
  };
  icon: LucideIcon;
  iconColor?: "primary" | "success" | "warning" | "destructive" | "info";
  subtitle?: string;
}

const iconColorClasses = {
  primary: "bg-primary/10 text-primary",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  destructive: "bg-destructive/10 text-destructive",
  info: "bg-info/10 text-info",
};

export function StatsCard({
  title,
  value,
  change,
  icon: Icon,
  iconColor = "primary",
  subtitle,
}: StatsCardProps) {
  return (
    <div className="stat-card animate-fade-in">
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <p className="text-sm font-medium text-muted-foreground">{title}</p>
          <p className="mt-2 text-2xl font-bold text-foreground">{value}</p>
          {(change || subtitle) && (
            <div className="mt-2 flex items-center gap-2">
              {change && (
                <span
                  className={cn(
                    "flex items-center text-xs font-medium",
                    change.trend === "up" && "text-success",
                    change.trend === "down" && "text-destructive",
                    change.trend === "neutral" && "text-muted-foreground"
                  )}
                >
                  {change.trend === "up" && <TrendingUp className="mr-0.5 h-3 w-3" />}
                  {change.trend === "down" && <TrendingDown className="mr-0.5 h-3 w-3" />}
                  {change.value}
                </span>
              )}
              {subtitle && (
                <span className="text-xs text-muted-foreground">{subtitle}</span>
              )}
            </div>
          )}
        </div>
        <div className={cn("flex h-11 w-11 items-center justify-center rounded-lg", iconColorClasses[iconColor])}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}
