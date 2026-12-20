import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  FileText,
  Users,
  BarChart3,
  Settings,
  Bell,
  Pill,
  ClipboardList,
  ArrowRightLeft,
  History,
  ClipboardCheck,
  Undo2,
  UserCog,
  FileCheck,
  List,
  Database,
  Store,
  Wallet,
  DollarSign,
  RotateCcw,
  Factory,
  Ruler,
  Truck,
  Receipt,
  ShoppingBag,
  Globe,
  Star,
  TrendingUp,
  Warehouse,
  Banknote,
  Building2,
  ListChecks,
  Layers,
  CreditCard,
  Inbox,
  Shield,
  Clock,
  Sparkles,
} from "lucide-react";
import type { AppRole } from "@/hooks/useAuth";

/** Sidebar / route menu item — single source for navigation + role privileges. */
export interface RegistryNavItem {
  name: string;
  href?: string;
  icon: LucideIcon;
  badge?: number | string;
  requiredRoles?: AppRole[];
  platformOperatorOnly?: boolean;
  motherAccountOnly?: boolean;
  children?: RegistryNavItem[];
}

export type MenuSectionId = "main" | "pre_system" | "system";

export interface MenuDefinition {
  menu_key: string;
  label: string;
  href: string | null;
  parent_key: string | null;
  section: MenuSectionId;
  is_group: boolean;
  platform_operator_only: boolean;
  mother_account_only: boolean;
  default_legacy_roles: AppRole[];
}

export function slugifyMenuName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Stable key for privilege storage (href for routes, group:slug for folders). */
export function getMenuKey(item: { name: string; href?: string }, parentKey?: string): string {
  if (item.href) return item.href;
  const slug = slugifyMenuName(item.name);
  return parentKey ? `${parentKey}/${slug}` : `group:${slug}`;
}

export const mainNavigation: RegistryNavItem[] = [
  { name: "Dashboard", href: "/", icon: LayoutDashboard },
  { name: "Point of Sale", href: "/pos", icon: ShoppingCart, requiredRoles: ["cashier", "pharmacist", "admin"] },
  { name: "Prescriptions", href: "/prescriptions", icon: FileText, requiredRoles: ["pharmacist", "admin"] },
  { name: "Dispensing", href: "/dispensing", icon: Pill, requiredRoles: ["pharmacist", "admin"] },
  { name: "Patients", href: "/patients", icon: Users, requiredRoles: ["pharmacist", "admin"] },
  { name: "Sales History", href: "/sales-history", icon: History, requiredRoles: ["cashier", "pharmacist", "admin"] },
  { name: "Inventory", href: "/inventory", icon: Package, requiredRoles: ["pharmacist", "admin"] },
  {
    name: "Opening Stock",
    icon: ClipboardCheck,
    requiredRoles: ["pharmacist", "admin"],
    children: [
      { name: "Quick Stock Setup", href: "/inventory/ready-stock", icon: Sparkles, requiredRoles: ["pharmacist", "admin"] },
      { name: "Opening Stock Entry", href: "/opening-stock/entry", icon: FileCheck, requiredRoles: ["pharmacist", "admin"] },
      { name: "Opening Stock List", href: "/opening-stock/list", icon: List, requiredRoles: ["pharmacist", "admin"] },
      { name: "Opening Stock Approve", href: "/opening-stock/approve", icon: ClipboardCheck, requiredRoles: ["admin"] },
    ],
  },
  {
    name: "Stock Adjustment",
    icon: ArrowRightLeft,
    requiredRoles: ["pharmacist", "admin"],
    children: [
      { name: "Adjust Stock Entry", href: "/adjustment/entry", icon: FileCheck, requiredRoles: ["pharmacist", "admin"] },
      { name: "Adjust Stock List", href: "/adjustment/list", icon: List, requiredRoles: ["pharmacist", "admin"] },
      { name: "Adjust Stock Approve", href: "/adjustment/approve", icon: ClipboardCheck, requiredRoles: ["admin"] },
    ],
  },
  {
    name: "Requisition",
    icon: ClipboardList,
    requiredRoles: ["pharmacist", "admin"],
    children: [
      { name: "Requisition Entry", href: "/requisition-entry", icon: FileCheck, requiredRoles: ["pharmacist", "admin"] },
      { name: "Requisition List", href: "/requisition-list", icon: List, requiredRoles: ["pharmacist", "admin"] },
      { name: "Requisition Issue (store)", href: "/requisition-issue-list", icon: Warehouse, requiredRoles: ["pharmacist", "admin"] },
    ],
  },
  {
    name: "Procurement Management",
    icon: ShoppingCart,
    requiredRoles: ["pharmacist", "admin"],
    children: [
      { name: "Purchase Order Entry", href: "/purchasing/purchase-order-entry", icon: FileCheck, requiredRoles: ["pharmacist", "admin"] },
      { name: "Purchase Order List", href: "/purchasing/purchase-orders", icon: List, requiredRoles: ["pharmacist", "admin"] },
      { name: "Purchase Order Approve", href: "/purchasing/purchase-orders/approve", icon: ClipboardCheck, requiredRoles: ["admin"] },
      { name: "Direct Purchase Order", href: "/purchasing/direct-purchase-order-entry", icon: FileCheck, requiredRoles: ["pharmacist", "admin"] },
      { name: "Direct Purchase Order List", href: "/purchasing/direct-purchase-orders", icon: List, requiredRoles: ["pharmacist", "admin"] },
      { name: "Direct Purchase Order Approve", href: "/purchasing/direct-purchase-orders/approve", icon: ClipboardCheck, requiredRoles: ["admin"] },
      { name: "Purchase Return", href: "/stock/purchase-returns", icon: Undo2, requiredRoles: ["admin"] },
      { name: "Purchase Return List", href: "/stock/purchase-returns/list", icon: List, requiredRoles: ["admin"] },
    ],
  },
  {
    name: "Stock Operations",
    icon: ArrowRightLeft,
    requiredRoles: ["pharmacist", "admin"],
    children: [
      { name: "Receive Entry (GRN)", href: "/receive-entry", icon: Truck, requiredRoles: ["pharmacist", "admin"] },
      { name: "Receive List (GRN)", href: "/receive-list", icon: List, requiredRoles: ["pharmacist", "admin"] },
      { name: "Receive Approve (GRN)", href: "/receive-list/approve", icon: ClipboardCheck, requiredRoles: ["admin"] },
      { name: "Supplier Return Entry", href: "/stock/supplier-returns/entry", icon: Receipt, requiredRoles: ["pharmacist", "admin"] },
      { name: "Supplier Return List", href: "/stock/supplier-returns/list", icon: List, requiredRoles: ["pharmacist", "admin"] },
      { name: "Stock Return Receive Entry", href: "/stock/stock-return-receives/entry", icon: Package, requiredRoles: ["pharmacist", "admin"] },
      { name: "Stock Return Receive List", href: "/stock/stock-return-receives/list", icon: List, requiredRoles: ["pharmacist", "admin"] },
      { name: "Sales Return", href: "/stock/sales-returns", icon: RotateCcw, requiredRoles: ["pharmacist", "admin"] },
      { name: "Sales Return List", href: "/stock/sales-returns/list", icon: List, requiredRoles: ["pharmacist", "admin"] },
    ],
  },
  {
    name: "Report",
    icon: BarChart3,
    requiredRoles: ["pharmacist", "admin"],
    children: [
      { name: "Stock Report", href: "/item-stock-report", icon: BarChart3, requiredRoles: ["pharmacist", "admin"] },
      { name: "Batchwise Stock Report", href: "/batch-stock-report", icon: Layers, requiredRoles: ["pharmacist", "admin"] },
    ],
  },
];

export const preSystemNavigation: RegistryNavItem[] = [
  {
    name: "Accounts",
    icon: Wallet,
    requiredRoles: ["admin"],
    children: [
      { name: "Dashboard", href: "/accounts", icon: LayoutDashboard, requiredRoles: ["admin"] },
      { name: "Customer Dues", href: "/accounts/customer-dues", icon: Users, requiredRoles: ["admin"] },
      { name: "Customer Advance", href: "/accounts/customer-advance", icon: Banknote, requiredRoles: ["admin"] },
      { name: "Supplier Accounts", href: "/accounts/supplier-accounts", icon: Building2, requiredRoles: ["admin"] },
      { name: "Record Payment", href: "/accounts/record-payment", icon: DollarSign, requiredRoles: ["admin"] },
      { name: "Payment Tracking", href: "/accounts/payment-tracking", icon: ListChecks, requiredRoles: ["admin"] },
      { name: "Transactions", href: "/accounts/transactions", icon: FileText, requiredRoles: ["admin"] },
      { name: "Expenses", href: "/accounts/expenses", icon: ShoppingCart, requiredRoles: ["admin"] },
      { name: "Profit & Loss", href: "/accounts/profit-loss", icon: BarChart3, requiredRoles: ["admin"] },
      { name: "Cash Adjustment", href: "/accounts/cash-adjustment", icon: Wallet, requiredRoles: ["admin"] },
    ],
  },
  {
    name: "Organization Account",
    icon: CreditCard,
    requiredRoles: ["admin"],
    motherAccountOnly: true,
    children: [
      { name: "My Subscription", href: "/accounts/subscription", icon: CreditCard, requiredRoles: ["admin"], motherAccountOnly: true },
      { name: "Billing History", href: "/accounts/billing-history", icon: Receipt, requiredRoles: ["admin"], motherAccountOnly: true },
      { name: "Invoices", href: "/accounts/invoices", icon: FileText, requiredRoles: ["admin"], motherAccountOnly: true },
      { name: "Pending Payments", href: "/accounts/pending-payments", icon: Clock, requiredRoles: ["admin"], motherAccountOnly: true },
      { name: "Platform Alerts", href: "/accounts/platform-notifications", icon: Inbox, requiredRoles: ["admin"], motherAccountOnly: true },
    ],
  },
  {
    name: "E-commerce",
    icon: ShoppingBag,
    requiredRoles: ["admin"],
    children: [
      { name: "Settings", href: "/ecommerce/settings", icon: Settings, requiredRoles: ["admin"] },
      { name: "Product Catalog", href: "/ecommerce/products", icon: Package, requiredRoles: ["admin"] },
      { name: "Orders", href: "/ecommerce/orders", icon: ShoppingCart, requiredRoles: ["admin"] },
      { name: "Review Moderation", href: "/ecommerce/reviews", icon: Star, requiredRoles: ["admin"] },
      { name: "Delivery Executives", href: "/ecommerce/delivery-executives", icon: Truck, requiredRoles: ["admin"] },
      { name: "Analytics", href: "/ecommerce/analytics", icon: TrendingUp, requiredRoles: ["admin"] },
      { name: "Customer Store", href: "/ecommerce/store", icon: Globe, requiredRoles: ["admin"] },
    ],
  },
];

export const systemNavigation: RegistryNavItem[] = [
  {
    name: "Super Admin",
    icon: Shield,
    requiredRoles: ["admin"],
    platformOperatorOnly: true,
    children: [
      { name: "Companies", href: "/platform/admin/companies", icon: Building2, requiredRoles: ["admin"], platformOperatorOnly: true },
      { name: "Users", href: "/platform/admin/users", icon: Users, requiredRoles: ["admin"], platformOperatorOnly: true },
      { name: "Packages", href: "/platform/admin/packages", icon: Package, requiredRoles: ["admin"], platformOperatorOnly: true },
      { name: "Notifications", href: "/platform/admin/notifications", icon: Bell, requiredRoles: ["admin"], platformOperatorOnly: true },
    ],
  },
  { name: "Customer Reminders", href: "/customer-reminders", icon: Bell, requiredRoles: ["admin"] },
  { name: "Stock Alerts", href: "/alerts", icon: Bell, requiredRoles: ["pharmacist", "admin"] },
  {
    name: "Master Data",
    icon: Database,
    requiredRoles: ["admin"],
    children: [
      { name: "Quick Stock Setup", href: "/inventory/ready-stock", icon: Sparkles, requiredRoles: ["admin"] },
      { name: "Store Setup", href: "/master-data/stores", icon: Store, requiredRoles: ["admin"] },
      { name: "Customer Setup", href: "/master-data/customers", icon: Users, requiredRoles: ["admin"] },
      { name: "Supplier Setup", href: "/master-data/suppliers", icon: Factory, requiredRoles: ["admin"] },
      { name: "Product classification", href: "/master-data/product-classification", icon: Layers, requiredRoles: ["admin"] },
      { name: "Medicine Item Setup", href: "/master-data/medicine-items", icon: Pill, requiredRoles: ["admin"] },
      { name: "Misc Items Setup", href: "/master-data/misc-items", icon: Package, requiredRoles: ["admin"] },
      { name: "Medicine List", href: "/master-data/medicine-list", icon: List, requiredRoles: ["admin"] },
      { name: "Misc Items List", href: "/master-data/misc-items-list", icon: List, requiredRoles: ["admin"] },
      { name: "Dosage Form Setup", href: "/master-data/dosage-forms", icon: Pill, requiredRoles: ["admin"] },
      { name: "UOM Setup", href: "/master-data/uom", icon: Ruler, requiredRoles: ["admin"] },
      { name: "Rack Setup", href: "/master-data/racks", icon: Warehouse, requiredRoles: ["admin"] },
      { name: "Manufacturer Setup", href: "/master-data/manufacturers", icon: Factory, requiredRoles: ["admin"] },
    ],
  },
  { name: "User Management", href: "/users", icon: UserCog, requiredRoles: ["admin"] },
  { name: "Settings", href: "/settings", icon: Settings, requiredRoles: ["admin"] },
];

const SECTION_LABELS: Record<MenuSectionId, string> = {
  main: "Operations",
  pre_system: "Finance & E-commerce",
  system: "System & Setup",
};

function walkItems(
  items: RegistryNavItem[],
  section: MenuSectionId,
  parentKey: string | null,
  out: MenuDefinition[]
): void {
  for (const item of items) {
    const key = getMenuKey(item, parentKey ?? undefined);
    const isGroup = Boolean(item.children?.length && !item.href);
    out.push({
      menu_key: key,
      label: item.name,
      href: item.href ?? null,
      parent_key: parentKey,
      section,
      is_group: isGroup,
      platform_operator_only: Boolean(item.platformOperatorOnly),
      mother_account_only: Boolean(item.motherAccountOnly),
      default_legacy_roles: item.requiredRoles ?? [],
    });
    if (item.children?.length) {
      walkItems(item.children, section, key, out);
    }
  }
}

/** Flat menu catalog for role privilege UI (auto-derived from sidebar navigation). */
export function flattenMenuDefinitions(): MenuDefinition[] {
  const out: MenuDefinition[] = [];
  walkItems(mainNavigation, "main", null, out);
  walkItems(preSystemNavigation, "pre_system", null, out);
  walkItems(systemNavigation, "system", null, out);
  return out;
}

export function getMenuSectionLabel(section: MenuSectionId): string {
  return SECTION_LABELS[section];
}

/** Default menu keys for a legacy app role (admin / pharmacist / cashier). */
export function defaultMenuKeysForLegacyRole(role: AppRole): string[] {
  const all = flattenMenuDefinitions();
  return all
    .filter((m) => {
      if (m.platform_operator_only) return role === "platform_admin" || role === "admin";
      if (m.mother_account_only) return false;
      if (!m.default_legacy_roles.length) return role === "admin";
      return m.default_legacy_roles.includes(role);
    })
    .map((m) => m.menu_key);
}

export function allMenuKeys(): string[] {
  return flattenMenuDefinitions().map((m) => m.menu_key);
}

export function menuKeysInclude(menuKey: string, allowed: string[]): boolean {
  if (allowed.includes("*")) return true;
  return allowed.some((grant) => {
    if (grant === menuKey) return true;
    if (menuKey.startsWith(`${grant}/`)) return true;
    if (grant.startsWith("group:") && menuKey.startsWith(grant)) return true;
    return false;
  });
}
