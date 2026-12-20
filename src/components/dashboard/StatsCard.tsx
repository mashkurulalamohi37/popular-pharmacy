import { LucideIcon, TrendingUp, TrendingDown, Minus } from "lucide-react";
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
  badge?: string;
}

const colorMap = {
  primary: {
    topBorder: "border-t-[#3484bf]",
    iconBox: "bg-[#daf5fc] text-[#1b6b9e] border-[#bce3f7]",
  },
  info: {
    topBorder: "border-t-[#0ba4a2]",
    iconBox: "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300",
  },
  warning: {
    topBorder: "border-t-[#f7be57]",
    iconBox: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300",
  },
  destructive: {
    topBorder: "border-t-[#e54d53]",
    iconBox: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300",
  },
  success: {
    topBorder: "border-t-[#3d9a3f]",
    iconBox: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300",
  },
};

export function StatsCard({
  title,
  value,
  change,
  icon: Icon,
  iconColor = "primary",
  subtitle,
  badge,
}: StatsCardProps) {
  const c = colorMap[iconColor] || colorMap.primary;

  return (
    <div
      className={cn(
        "bg-white dark:bg-card rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 shadow-2xs border-t-2 transition-all hover:border-slate-300 dark:hover:border-slate-700",
        c.topBorder
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              {title}
            </span>
            {badge && (
              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300">
                {badge}
              </span>
            )}
          </div>
          <p className="mt-1 text-2xl font-bold font-mono text-slate-900 dark:text-white tracking-tight">
            {value}
          </p>
          {(change || subtitle) && (
            <div className="mt-1.5 flex items-center flex-wrap gap-1.5 text-[11px]">
              {change && (
                <span
                  className={cn(
                    "inline-flex items-center font-bold px-1.5 py-0.2 rounded border text-[11px]",
                    change.trend === "up" &&
                      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400",
                    change.trend === "down" &&
                      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400",
                    change.trend === "neutral" &&
                      "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400"
                  )}
                >
                  {change.trend === "up" && <TrendingUp className="mr-0.5 h-2.5 w-2.5 stroke-[2.5]" />}
                  {change.trend === "down" && <TrendingDown className="mr-0.5 h-2.5 w-2.5 stroke-[2.5]" />}
                  {change.trend === "neutral" && <Minus className="mr-0.5 h-2.5 w-2.5" />}
                  {change.value}
                </span>
              )}
              {subtitle && (
                <span className="text-slate-500 dark:text-slate-400 font-medium">
                  {subtitle}
                </span>
              )}
            </div>
          )}
        </div>
        <div
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border shadow-2xs",
            c.iconBox
          )}
        >
          <Icon className="h-4.5 w-4.5 stroke-[2]" />
        </div>
      </div>
    </div>
  );
}
