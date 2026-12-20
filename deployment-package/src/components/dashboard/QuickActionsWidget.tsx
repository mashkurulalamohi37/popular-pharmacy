import { ShoppingCart, Package, FileText, ClipboardList } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

interface QuickAction {
  name: string;
  description: string;
  icon: React.ElementType;
  href: string;
  color: "primary" | "success" | "warning" | "info";
}

/** Links match real routes in navigation-registry / App.tsx */
const quickActions: QuickAction[] = [
  {
    name: "New Sale",
    description: "Start POS transaction",
    icon: ShoppingCart,
    href: "/pos",
    color: "primary",
  },
  {
    name: "Prescriptions",
    description: "View and dispense",
    icon: FileText,
    href: "/prescriptions",
    color: "info",
  },
  {
    name: "Receive Stock",
    description: "GRN / receive entry",
    icon: Package,
    href: "/receive-entry",
    color: "success",
  },
  {
    name: "Requisition",
    description: "Create requisition",
    icon: ClipboardList,
    href: "/requisition-entry",
    color: "warning",
  },
];

const colorClasses = {
  primary: "bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground",
  success: "bg-success/10 text-success group-hover:bg-success group-hover:text-success-foreground",
  warning: "bg-warning/10 text-warning group-hover:bg-warning group-hover:text-warning-foreground",
  info: "bg-info/10 text-info group-hover:bg-info group-hover:text-info-foreground",
};

export function QuickActionsWidget() {
  return (
    <div className="card-elevated p-5 animate-fade-in">
      <div className="mb-4">
        <h3 className="text-base font-semibold text-foreground">Quick Actions</h3>
        <p className="text-sm text-muted-foreground">Frequently used operations</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {quickActions.map((action) => (
          <Link
            key={action.name}
            to={action.href}
            className="group flex items-center gap-3 p-3 rounded-lg border border-border/50 bg-card hover:border-primary/30 hover:shadow-sm transition-all duration-200"
          >
            <div
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-lg transition-colors",
                colorClasses[action.color]
              )}
            >
              <action.icon className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground">{action.name}</p>
              <p className="text-xs text-muted-foreground truncate">{action.description}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
