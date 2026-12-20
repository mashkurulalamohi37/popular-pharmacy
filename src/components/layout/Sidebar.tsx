import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useLocation } from "react-router-dom";
import { NavLink } from "@/components/NavLink";
import { useAuthContext } from "@/contexts/AuthContext";
import { useSidebarCollapse } from "@/contexts/SidebarCollapseContext";
import { useActiveLocation } from "@/hooks/useActiveLocation";
import { LogOut, ChevronDown, ChevronRight, ChevronLeft, Clock, Building2 } from "lucide-react";
import { AppRole } from "@/hooks/useAuth";
import {
  mainNavigation,
  preSystemNavigation,
  systemNavigation,
  getMenuKey,
  type RegistryNavItem,
} from "@/lib/navigation-registry";
import { useMenuAccess } from "@/hooks/useMenuAccess";
import { useStockAlerts } from "@/hooks/useStockAlerts";
import { useStockAlertsAck } from "@/hooks/useStockAlertsAck";
import { useTenantContext } from "@/contexts/TenantContext";
import { isModuleEnabledForPath } from "@/lib/tenant-modules";
import { sidebarParentHasActiveChild } from "@/lib/nav-active";
import { isOrganizationAccountPath } from "@/lib/org-account-paths";
import { isMotherAccountRole } from "@/lib/mother-account";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type NavItem = RegistryNavItem;

// Module-level persistent cache — survives React re-mounts so sidebar never jumps
let cachedSidebarScrollTop = 0;
let cachedOpenSubmenus: Record<string, boolean> | null = null;

/** Animated submenu using CSS max-height — no layout reflow. */
function SubMenu({ isOpen, children }: { isOpen: boolean; children: React.ReactNode }) {
  return (
    <div
      style={{
        maxHeight: isOpen ? "1200px" : "0px",
        overflow: "hidden",
        transition: "max-height 0.22s ease",
      }}
    >
      {children}
    </div>
  );
}

export function Sidebar() {
  const { profile, role, signOut, hasRole, isPlatformOperator } = useAuthContext();
  const { canAccessNavItem, menuAccessUnrestricted } = useMenuAccess();
  const { tenant, memberRole } = useTenantContext();
  const { isCollapsed, toggle } = useSidebarCollapse();
  const { locations, selectedLocationId, activeBranchName, setLocation } = useActiveLocation();
  const enabledModules = tenant?.enabled_modules;
  const isMotherAccount = isMotherAccountRole(memberRole);
  const isPendingApproval = tenant?.status === "pending_approval";
  const mainNavItems = isPendingApproval ? [] : mainNavigation;
  const preSystemNav = preSystemNavigation;
  const systemNav = systemNavigation;
  const pendingApprovalNav: NavItem[] = isPendingApproval
    ? [
        {
          name: "Approval status",
          href: "/pending-approval",
          icon: Clock,
          requiredRoles: ["admin"],
          motherAccountOnly: true,
        },
      ]
    : [];
  const location = useLocation();
  const navRef = useRef<HTMLElement | null>(null);

  // Restore exact scroll position immediately upon mount before paint
  useLayoutEffect(() => {
    if (navRef.current && cachedSidebarScrollTop > 0) {
      navRef.current.scrollTop = cachedSidebarScrollTop;
    }
  }, []);

  const handleNavScroll = (e: React.UIEvent<HTMLElement>) => {
    cachedSidebarScrollTop = e.currentTarget.scrollTop;
  };

  // Live stock-alerts count
  const { count: stockAlertTotal, alerts: stockAlertRows } = useStockAlerts();
  const { isAcknowledged: stockAlertsAcked } = useStockAlertsAck();
  const stockAlertCount = stockAlertsAcked(stockAlertRows) ? 0 : stockAlertTotal;

  const [openSubmenus, setOpenSubmenus] = useState<Record<string, boolean>>(() => {
    const routeMatched: Record<string, boolean> = {
      "Dashboard": location.pathname === "/" || location.pathname.startsWith("/dashboard") || location.pathname.startsWith("/prescriptions"),
      "Pharmacy":
        location.pathname.startsWith("/pos") ||
        location.pathname.startsWith("/prescriptions") ||
        location.pathname.startsWith("/sales-history") ||
        location.pathname.startsWith("/stock/sales-returns") ||
        location.pathname.startsWith("/pharmacy") ||
        location.pathname.startsWith("/inventory") ||
        location.pathname.startsWith("/reports/pharmacy") ||
        location.pathname.startsWith("/opening-stock") ||
        location.pathname.startsWith("/adjustment") ||
        location.pathname.startsWith("/stock-list") ||
        location.pathname.startsWith("/module/pharmacy"),
      "Billing":
        location.pathname.startsWith("/pos") ||
        location.pathname.startsWith("/sales-history") ||
        location.pathname.startsWith("/stock/sales-returns") ||
        location.pathname.startsWith("/pharmacy/item-return-list"),
      "Pharmacy Services":
        location.pathname.startsWith("/opening-stock") ||
        location.pathname.startsWith("/inventory/reconciliation") ||
        location.pathname.startsWith("/stock-list") ||
        location.pathname.startsWith("/adjustment") ||
        location.pathname.startsWith("/inventory/batch-expire-update") ||
        location.pathname.startsWith("/inventory/ready-stock"),
      "Master Data": location.pathname.startsWith("/master-data"),
      "Accounts":
        location.pathname.startsWith("/accounts") && !isOrganizationAccountPath(location.pathname),
      "Organization Account": isOrganizationAccountPath(location.pathname),
      "Procurement":
        location.pathname.startsWith("/purchasing") ||
        location.pathname.startsWith("/receive") ||
        location.pathname.startsWith("/stock/purchase-returns"),
      "Settings & Security":
        location.pathname.startsWith("/settings"),
      "HR":
        location.pathname.startsWith("/users"),
      "E-commerce": location.pathname.startsWith("/ecommerce"),
      "Super Admin": location.pathname.startsWith("/platform/admin"),
    };

    if (cachedOpenSubmenus) {
      return { ...cachedOpenSubmenus, ...routeMatched };
    }
    cachedOpenSubmenus = routeMatched;
    return routeMatched;
  });

  const getInitials = (name: string | null | undefined) => {
    if (!name) return "U";
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  const filterNavItems = (items: NavItem[], parentKey?: string): NavItem[] => {
    return items
      .map((item) => {
        if (item.children?.length) {
          const groupKey = getMenuKey(item, parentKey);
          const children = filterNavItems(item.children, groupKey);
          if (children.length === 0) return null;
          return { ...item, children };
        }
        return item;
      })
      .filter((item): item is NavItem => {
        if (!item) return false;
        if (item.platformOperatorOnly && !isPlatformOperator) return false;
        if (item.motherAccountOnly && !isMotherAccount) return false;
        if (!canAccessNavItem(item, parentKey)) return false;
        if (
          menuAccessUnrestricted &&
          item.requiredRoles &&
          !hasRole(item.requiredRoles)
        ) {
          return false;
        }
        if (item.href && enabledModules?.length && !isModuleEnabledForPath(enabledModules, item.href)) {
          return false;
        }
        return true;
      });
  };

  const renderNavItemsList = (items: NavItem[], level = 0) =>
    filterNavItems(items).map((item) => {
      if (item.children && item.children.length > 0) {
        const isOpen = openSubmenus[item.name] || false;
        const filteredChildren = filterNavItems(item.children);
        const parentActive = sidebarParentHasActiveChild(filteredChildren, location);

        return (
          <div key={item.name} className="w-full">
            <button
              type="button"
              title={item.name}
              className={cn(
                "w-full flex items-center transition-all duration-150 select-none leading-normal",
                level === 0
                  ? "rounded-lg px-3 py-2.5 text-[13.5px] font-semibold"
                  : "rounded-md px-2.5 py-1.5 text-[13px] font-semibold",
                parentActive
                  ? "bg-[#daf5fc] text-[#1c6499] font-bold shadow-xs"
                  : level === 0
                    ? "text-slate-700 hover:bg-white hover:text-slate-900 hover:shadow-xs active:bg-slate-200/50"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
              )}
              onClick={() => {
                if (isCollapsed) {
                  toggle();
                }
                setOpenSubmenus((prev) => {
                  const updated = { ...prev, [item.name]: !prev[item.name] };
                  cachedOpenSubmenus = updated;
                  return updated;
                });
              }}
            >
              <item.icon
                className={cn(
                  "flex-shrink-0 text-slate-500 mr-2.5",
                  level === 0 ? "h-[18px] w-[18px]" : "h-4 w-4"
                )}
              />
              {!isCollapsed && (
                <>
                  <span className="flex-1 text-left truncate">{item.name}</span>
                  {isOpen ? (
                    <ChevronDown className="h-4 w-4 text-slate-400 flex-shrink-0 transition-transform" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-slate-400 flex-shrink-0 transition-transform" />
                  )}
                </>
              )}
            </button>
            {!isCollapsed && (
              <SubMenu isOpen={isOpen}>
                <div
                  className={cn(
                    "space-y-0.5 my-1",
                    level === 0
                      ? "ml-2.5 pl-2 py-1.5 bg-white/90 rounded-lg border border-slate-200/90 shadow-2xs"
                      : "ml-2 pl-2 border-l border-slate-200"
                  )}
                >
                  {renderNavItemsList(filteredChildren, level + 1)}
                </div>
              </SubMenu>
            )}
          </div>
        );
      }

      const liveBadge = item.name === "Stock Alerts" ? stockAlertCount : item.badge ?? 0;
      return (
        <NavLink
          key={item.name}
          to={item.href!}
          end={item.href === "/"}
          title={item.name}
          className={cn(
            "flex items-center transition-all duration-150 leading-normal",
            level === 0
              ? "rounded-lg px-3 py-2.5 text-[13.5px] text-slate-700 font-semibold hover:bg-white hover:text-slate-900 hover:shadow-xs"
              : level === 1
                ? "rounded-md px-2.5 py-1.5 text-[13px] text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 font-medium"
                : "rounded-md px-2 py-1.5 text-[12.5px] text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 font-medium pl-3",
            isCollapsed ? "justify-center p-2" : "gap-2.5",
            liveBadge > 0 && "relative"
          )}
          activeClassName={cn(
            "bg-[#daf5fc] text-[#1c6499] font-bold shadow-xs",
            level === 0
              ? "border-l-[4px] border-[#3484bf]"
              : "border-l-[3.5px] border-[#3484bf]"
          )}
          onClick={() => {
            if (navRef.current) {
              cachedSidebarScrollTop = navRef.current.scrollTop;
            }
          }}
        >
          <item.icon
            className={cn(
              "flex-shrink-0 text-slate-500",
              level === 0 ? "h-[18px] w-[18px]" : level === 1 ? "h-4 w-4" : "h-3.5 w-3.5"
            )}
          />
          {!isCollapsed && <span className="flex-1 truncate">{item.name}</span>}
          {!isCollapsed && liveBadge > 0 && (
            <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive text-[9px] font-bold text-white px-1">
              {liveBadge > 99 ? "99+" : liveBadge}
            </span>
          )}
          {isCollapsed && liveBadge > 0 && (
            <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-destructive" />
          )}
        </NavLink>
      );
    });

  // On route change: automatically expand active menu groups
  useEffect(() => {
    const checkParents = (items: NavItem[], updates: Record<string, boolean>) => {
      items.forEach((item) => {
        if (item.children && item.children.length > 0) {
          const hasMatch = sidebarParentHasActiveChild(item.children, location);
          if (hasMatch) {
            updates[item.name] = true;
          }
          checkParents(item.children, updates);
        }
      });
    };

    setOpenSubmenus((prev) => {
      const updates: Record<string, boolean> = {};
      checkParents(mainNavItems, updates);
      checkParents(pendingApprovalNav, updates);
      checkParents(preSystemNav, updates);
      checkParents(systemNav, updates);

      if (Object.keys(updates).length === 0) return prev;
      const updated = { ...prev, ...updates };
      cachedOpenSubmenus = updated;
      return updated;
    });
  }, [location.pathname]);

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 z-40 flex h-screen flex-col border-r border-slate-200/90 bg-[#f0f4f9] transition-all duration-300 ease-in-out",
        isCollapsed ? "w-16" : "w-64"
      )}
    >
      {/* Floating collapse toggle — sits on the right border edge, always visible */}
      <button
        onClick={toggle}
        title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        className={cn(
          "absolute -right-3 top-[70px] z-50",
          "flex h-6 w-6 items-center justify-center",
          "rounded-full border border-slate-300 bg-white shadow-md",
          "text-slate-600 hover:text-slate-900 hover:bg-slate-100",
          "transition-all duration-200 hover:scale-110 active:scale-95"
        )}
      >
        <ChevronLeft
          className={cn(
            "h-3.5 w-3.5 transition-transform duration-300",
            isCollapsed && "rotate-180"
          )}
        />
      </button>

      {/* Branding header: Dynamic Organization & Branch Switcher */}
      <div className={cn("shrink-0 border-b border-slate-200 bg-white", isCollapsed ? "px-2 py-3" : "px-3.5 py-3")}>
        <div className={cn("flex min-w-0 items-center", isCollapsed ? "justify-center" : "gap-2.5")}>
          <img
            src="/popular-icon.png"
            alt="Popular Logo"
            className="h-9 w-9 shrink-0 rounded-md object-cover shadow-2xs border border-slate-200/80 bg-white"
          />
          {!isCollapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold leading-tight text-slate-900 tracking-tight">
                {tenant?.name?.trim() || "Popular Diagnostic Centre Ltd"}
              </p>
              <div className="mt-0.5">
                {locations.length > 1 ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className="flex items-center gap-1 group text-left max-w-full hover:opacity-80 transition-opacity"
                        title="Click to switch active branch/store"
                      >
                        <span className="truncate text-[11px] font-bold text-[#0ba4a2] group-hover:underline">
                          {activeBranchName}
                        </span>
                        <ChevronDown className="h-3 w-3 text-[#0ba4a2] shrink-0" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-56 z-50 bg-white">
                      <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                        Active Branch / Store
                      </div>
                      {locations.map((loc) => (
                        <DropdownMenuItem
                          key={loc.id}
                          onClick={() => setLocation(loc.id)}
                          className={cn(
                            "text-xs font-medium cursor-pointer flex items-center justify-between",
                            loc.id === selectedLocationId && "bg-[#daf5fc] text-[#1c6499] font-bold"
                          )}
                        >
                          <span className="truncate">{loc.name}</span>
                          {loc.id === selectedLocationId && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#3484bf]" />
                          )}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : (
                  <p className="truncate text-[11px] font-bold text-[#0ba4a2] leading-tight">
                    {activeBranchName}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Scrollable nav */}
      <nav
        ref={navRef}
        onScroll={handleNavScroll}
        className={cn("flex-1 overflow-y-auto py-3.5 sidebar-scroll", isCollapsed ? "px-2" : "px-3")}
      >
        <div className="space-y-1">
          {renderNavItemsList([...pendingApprovalNav, ...mainNavItems])}
        </div>

        {filterNavItems(
          isPendingApproval
            ? preSystemNav.filter((i) => i.name === "Organization Account")
            : preSystemNav
        ).length > 0 && (
          <div className="mt-6 pt-5 border-t border-slate-200/80">
            <div className="space-y-1">
              {renderNavItemsList(
                isPendingApproval
                  ? preSystemNav.filter((i) => i.name === "Organization Account")
                  : preSystemNav
              )}
            </div>
          </div>
        )}

        {!isPendingApproval && (
          <div className="mt-6 pt-5 border-t border-slate-200/80">
            {!isCollapsed && (
              <p className="px-3 mb-2 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                System
              </p>
            )}
            <div className="space-y-1">{renderNavItemsList(systemNav)}</div>
          </div>
        )}
        {isPendingApproval && isPlatformOperator && (
          <div className="mt-6 pt-5 border-t border-slate-200/80">
            {!isCollapsed && (
              <p className="px-3 mb-2 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                System
              </p>
            )}
            <div className="space-y-1">{renderNavItemsList(systemNav)}</div>
          </div>
        )}
      </nav>

      {/* Footer: Powered by + User card */}
      <div className="shrink-0 border-t border-slate-200/80 bg-[#f0f4f9]">
        {/* Powered by — only shown expanded */}
        <div
          style={{
            maxHeight: isCollapsed ? "0px" : "44px",
            overflow: "hidden",
            transition: "max-height 0.25s ease",
          }}
        >
          <div className="px-3 py-1.5 flex items-center justify-center">
            <a
              href="https://xactpulse.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-slate-200/90 shadow-2xs text-xs font-semibold text-slate-700 transition-all duration-150 hover:border-[#3484bf] hover:shadow-xs group whitespace-nowrap"
            >
              <span className="text-slate-600 font-medium">Powered by</span>
              <span className="font-extrabold text-[#1c6499] group-hover:text-[#0284c7] transition-colors tracking-wide">
                XactPulse
              </span>
            </a>
          </div>
        </div>

        {/* User card: ICT Manager */}
        <div className={cn("border-t border-slate-200/90 bg-white", isCollapsed ? "p-1.5" : "p-2.5")}>
          <div className={cn("flex items-center rounded-md border border-slate-200/80 bg-slate-50/70 p-2 shadow-2xs", isCollapsed ? "justify-center" : "gap-2.5")}>
            <div
              title={profile?.display_name || "admin"}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#daf5fc] text-[#3484bf] font-black text-xs"
            >
              {getInitials(profile?.display_name || "Admin")}
            </div>
            {!isCollapsed && (
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-bold text-slate-900 truncate">
                  {profile?.display_name || "admin"}
                </p>
                <p className="text-[11px] font-semibold text-slate-600 truncate">
                  ICT Manager &gt;
                </p>
              </div>
            )}
            <button
              onClick={signOut}
              title="Sign out"
              className="p-1 rounded text-slate-400 hover:text-rose-600 transition-colors flex-shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
