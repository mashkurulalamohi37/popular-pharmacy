import {
  ShoppingCart,
  Package,
  FileText,
  ClipboardList,
  Boxes,
  AlertTriangle,
} from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

interface QuickAction {
  name: string;
  description: string;
  icon: React.ElementType;
  href: string;
  hotkey: string;
  badge?: number;
  color: "primary" | "teal" | "success" | "warning" | "indigo" | "danger";
}

interface QuickActionsWidgetProps {
  pendingPrescriptions?: number;
  lowStockCount?: number;
}

const colorMap = {
  primary: "bg-[#daf5fc] text-[#1b6b9e] border-[#bce3f7]",
  teal: "bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300",
  success: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300",
  warning: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300",
  indigo: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300",
  danger: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300",
};

export function QuickActionsWidget({
  pendingPrescriptions = 0,
  lowStockCount = 0,
}: QuickActionsWidgetProps) {
  const actions: QuickAction[] = [
    {
      name: "New Sale",
      description: "POS billing counter",
      icon: ShoppingCart,
      href: "/pos",
      hotkey: "F10",
      color: "primary",
    },
    {
      name: "Prescriptions",
      description: "Doctor order queue",
      icon: FileText,
      href: "/prescriptions",
      hotkey: "F8",
      badge: pendingPrescriptions > 0 ? pendingPrescriptions : undefined,
      color: "teal",
    },
    {
      name: "Receive Stock",
      description: "GRN & intake",
      icon: Package,
      href: "/receive-entry",
      hotkey: "F4",
      color: "success",
    },
    {
      name: "Requisition",
      description: "Store indent order",
      icon: ClipboardList,
      href: "/requisition-entry",
      hotkey: "F6",
      color: "warning",
    },
    {
      name: "Drug Catalog",
      description: "Stock & pricing",
      icon: Boxes,
      href: "/inventory",
      hotkey: "F2",
      color: "indigo",
    },
    {
      name: "Stock Alerts",
      description: "Expiry ledger",
      icon: AlertTriangle,
      href: "/alerts",
      hotkey: "F3",
      badge: lowStockCount > 0 ? lowStockCount : undefined,
      color: "danger",
    },
  ];

  return (
    <div className="bg-white dark:bg-card rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 shadow-2xs">
      <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-slate-100 dark:border-slate-800">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Quick Actions</h3>
        <span className="text-[10px] font-mono text-slate-500 font-semibold">Shortcuts Active</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {actions.map((action) => {
          const iconCls = colorMap[action.color];
          return (
            <Link
              key={action.name}
              to={action.href}
              className="flex items-center justify-between p-2 rounded-md border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30 hover:bg-white dark:hover:bg-slate-900 hover:border-[#3484bf]/50 transition-all"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded border",
                    iconCls
                  )}
                >
                  <action.icon className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {action.name}
                    </p>
                    {action.badge !== undefined && (
                      <span className="text-[9px] font-bold px-1 rounded-full bg-rose-500 text-white">
                        {action.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {action.description}
                  </p>
                </div>
              </div>
              <kbd className="hidden sm:inline-block shrink-0 px-1 py-0.2 text-[9px] font-mono font-bold text-slate-500 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">
                {action.hotkey}
              </kbd>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
