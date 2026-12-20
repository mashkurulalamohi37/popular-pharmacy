import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useLocation } from "react-router-dom";
import { NavLink } from "@/components/NavLink";
import { useAuthContext } from "@/contexts/AuthContext";
import { useSidebarCollapse } from "@/contexts/SidebarCollapseContext";
import { LogOut, ChevronDown, ChevronRight, ChevronLeft, Clock } from "lucide-react";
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
import { isSidebarNavActive, sidebarParentHasActiveChild } from "@/lib/nav-active";
import { isOrganizationAccountPath } from "@/lib/org-account-paths";
import { isMotherAccountRole } from "@/lib/mother-account";
import { resolveTenantLogoSrc, DEFAULT_TENANT_LOGO_PATH } from "@/lib/tenant-logo";

type NavItem = RegistryNavItem;

// Module-level persistent cache — survives React re-mounts so sidebar never jumps
let cachedSidebarScrollTop = 0;
let cachedOpenSubmenus: Record<string, boolean> | null = null;

/** True when this child href is a prefix of a sibling (e.g. /accounts vs /accounts/customer-dues). */
function navChildNeedsExactEnd(href: string | undefined, siblings: NavItem[]): boolean {
  if (!href) return false;
  return siblings.some(
    (s) => s.href && s.href !== href && s.href.startsWith(`${href}/`)
  );
}

/** Animated submenu using CSS max-height — no layout reflow. */
function SubMenu({ isOpen, children }: { isOpen: boolean; children: React.ReactNode }) {
  return (
    <div
      style={{
        maxHeight: isOpen ? "1000px" : "0px",
        overflow: "hidden",
        transition: "max-height 0.22s ease",
      }}
    >
      {children}
    </div>
  );
}

export function Sidebar() {
  const { profile, role, signOut, hasRole, isPlatformOperator, tenantRoleName } = useAuthContext();
  const { canAccessNavItem, menuAccessUnrestricted } = useMenuAccess();
  const { tenant, memberRole } = useTenantContext();
  const { isCollapsed, toggle } = useSidebarCollapse();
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
      "Master Data": location.pathname.startsWith("/master-data"),
      "Accounts":
        location.pathname.startsWith("/accounts") && !isOrganizationAccountPath(location.pathname),
      "Organization Account": isOrganizationAccountPath(location.pathname),
      "Opening Stock":
        location.pathname.startsWith("/opening-stock") ||
        location.pathname.startsWith("/inventory/ready-stock"),
      "Stock Adjustment": location.pathname.startsWith("/adjustment"),
      "Report": location.pathname.startsWith("/item-stock-report") || location.pathname.startsWith("/batch-stock-report"),
      Requisition:
        location.pathname.startsWith("/requisition") ||
        location.pathname.startsWith("/requisitions"),
      "Stock Operations":
        (location.pathname.startsWith("/stock") ||
          location.pathname.startsWith("/receive")) &&
        !location.pathname.startsWith("/stock/purchase-returns"),
      "Procurement Management":
        location.pathname.startsWith("/purchasing") ||
        location.pathname.startsWith("/stock/purchase-returns"),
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

  const getRoleLabel = (role: AppRole | null) => {
    if (!role) return "User";
    return role.charAt(0).toUpperCase() + role.slice(1);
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

  const renderNavItemsList = (items: NavItem[]) =>
    filterNavItems(items).map((item) => {
      if (item.children && item.children.length > 0) {
        const isOpen = openSubmenus[item.name] || false;
        const filteredChildren = filterNavItems(item.children);
        const parentActive = sidebarParentHasActiveChild(filteredChildren, location);

        return (
          <div key={item.name}>
            <button
              type="button"
              title={item.name}
              className={cn(
                "w-full flex items-center rounded-lg text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground transition-all duration-150",
                isCollapsed ? "justify-center p-2.5" : "gap-3 px-3 py-2.5",
                parentActive && "bg-sidebar-accent/80 text-sidebar-foreground font-semibold"
              )}
              onClick={() => {
                // If collapsed, expand sidebar first
                if (isCollapsed) {
                  toggle();
                  setOpenSubmenus((prev) => {
                    const updated = { ...prev, [item.name]: true };
                    cachedOpenSubmenus = updated;
                    return updated;
                  });
                  return;
                }
                setOpenSubmenus((prev) => {
                  const updated = { ...prev, [item.name]: !prev[item.name] };
                  cachedOpenSubmenus = updated;
                  return updated;
                });
              }}
            >
              <item.icon className="h-5 w-5 flex-shrink-0" />
              {!isCollapsed && (
                <>
                  <span className="font-medium flex-1 text-left">{item.name}</span>
                  {isOpen ? (
                    <ChevronDown className="h-4 w-4 flex-shrink-0 transition-transform duration-200" />
                  ) : (
                    <ChevronRight className="h-4 w-4 flex-shrink-0 transition-transform duration-200" />
                  )}
                </>
              )}
            </button>
            {/* Only show submenu when expanded */}
            {!isCollapsed && (
              <SubMenu isOpen={isOpen}>
                <div className="ml-8 mt-1 mb-1 space-y-1">
                  {filteredChildren.map((child) => {
                    const useExactMatch = navChildNeedsExactEnd(child.href, filteredChildren);
                    return (
                      <NavLink
                        key={child.name}
                        to={child.href!}
                        end={useExactMatch}
                        isActive={(_, loc) => isSidebarNavActive(child.href!, loc)}
                        className="sidebar-item"
                        activeClassName="sidebar-item-active"
                        onClick={() => {
                          if (navRef.current) {
                            cachedSidebarScrollTop = navRef.current.scrollTop;
                          }
                        }}
                      >
                        <child.icon className="h-4 w-4 flex-shrink-0" />
                        <span className="font-medium text-sm flex-1">{child.name}</span>
                      </NavLink>
                    );
                  })}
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
            "flex items-center rounded-lg text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground transition-all duration-150",
            isCollapsed ? "justify-center p-2.5" : "gap-3 px-3 py-2.5",
            liveBadge > 0 && "relative"
          )}
          activeClassName="sidebar-item-active"
          onClick={() => {
            if (navRef.current) {
              cachedSidebarScrollTop = navRef.current.scrollTop;
            }
          }}
        >
          <item.icon className="h-5 w-5 flex-shrink-0" />
          {!isCollapsed && <span className="font-medium flex-1">{item.name}</span>}
          {!isCollapsed && liveBadge > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive text-[10px] font-semibold text-destructive-foreground px-1.5">
              {liveBadge > 99 ? "99+" : liveBadge}
            </span>
          )}
          {isCollapsed && liveBadge > 0 && (
            <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-destructive" />
          )}
        </NavLink>
      );
    });

  // On route change: only OPEN the relevant parent if it's not already open.
  useEffect(() => {
    const path = location.pathname;

    setOpenSubmenus((prev) => {
      const updates: Record<string, boolean> = {};

      const checkParents = (items: NavItem[]) => {
        items.forEach((item) => {
          if (item.children && item.children.length > 0) {
            const hasMatch = sidebarParentHasActiveChild(item.children, location);
            if (hasMatch && !prev[item.name]) {
              updates[item.name] = true;
            }
          }
        });
      };

      checkParents(mainNavItems);
      checkParents(pendingApprovalNav);
      checkParents(preSystemNav);
      checkParents(systemNav);

      if (isOrganizationAccountPath(path)) {
        if (!prev["Organization Account"]) updates["Organization Account"] = true;
      }

      if (Object.keys(updates).length === 0) return prev;

      const updated = { ...prev, ...updates };
      cachedOpenSubmenus = updated;
      return updated;
    });
  }, [location.pathname]);

  const tenantLogoSrc = tenant?.logo_url
    ? resolveTenantLogoSrc(tenant.logo_url) ?? tenant.logo_url
    : DEFAULT_TENANT_LOGO_PATH;
  const tenantDisplayName = tenant?.name?.trim() || "MediFlow Pro";

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 z-40 flex h-screen flex-col border-r border-sidebar-border bg-sidebar transition-all duration-300 ease-in-out",
        isCollapsed ? "w-16" : "w-64"
      )}
    >
      {/* Floating collapse toggle — sits on the right border edge, always visible */}
      <button
        onClick={toggle}
        title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        className={cn(
          "absolute -right-3 top-[72px] z-50",
          "flex h-6 w-6 items-center justify-center",
          "rounded-full border-2 border-sidebar-border bg-sidebar shadow-lg",
          "text-sidebar-foreground hover:text-white hover:bg-sidebar-primary hover:border-sidebar-primary",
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
      {/* Branding header */}
      <div className={cn("shrink-0 border-b border-sidebar-border", isCollapsed ? "px-2 py-4" : "px-4 py-4")}>
        <div className={cn("flex min-w-0 items-center", isCollapsed ? "justify-center" : "gap-3")}>
          <img
            src={tenantLogoSrc}
            alt={tenantDisplayName || "Organization Logo"}
            className="h-9 w-9 shrink-0 rounded-lg bg-sidebar-primary/10 object-contain p-1"
            onError={(e) => {
              const el = e.currentTarget;
              el.onerror = null;
              el.src = DEFAULT_TENANT_LOGO_PATH;
            }}
          />
          {!isCollapsed && (
            <p className="truncate text-sm font-semibold leading-snug text-sidebar-foreground">
              {tenantDisplayName}
            </p>
          )}
        </div>
      </div>

      {/* Scrollable nav */}
      <nav
        ref={navRef}
        onScroll={handleNavScroll}
        className={cn("flex-1 overflow-y-auto py-4 sidebar-scroll", isCollapsed ? "px-2" : "px-3")}
      >
        <div className="space-y-1">
          {renderNavItemsList([...pendingApprovalNav, ...mainNavItems])}
        </div>

        {filterNavItems(
          isPendingApproval
            ? preSystemNav.filter((i) => i.name === "Organization Account")
            : preSystemNav
        ).length > 0 && (
          <div className="mt-8 pt-6 border-t border-sidebar-border">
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
          <div className="mt-6 pt-6 border-t border-sidebar-border">
            {!isCollapsed && (
              <p className="px-3 mb-3 text-xs font-semibold text-sidebar-foreground/50 uppercase tracking-wider">
                System
              </p>
            )}
            <div className="space-y-1">{renderNavItemsList(systemNav)}</div>
          </div>
        )}
        {isPendingApproval && isPlatformOperator && (
          <div className="mt-6 pt-6 border-t border-sidebar-border">
            {!isCollapsed && (
              <p className="px-3 mb-3 text-xs font-semibold text-sidebar-foreground/50 uppercase tracking-wider">
                System
              </p>
            )}
            <div className="space-y-1">{renderNavItemsList(systemNav)}</div>
          </div>
        )}
      </nav>

      {/* Footer: Powered by + User card */}
      <div className="shrink-0 border-t border-sidebar-border">
        {/* Powered by — only shown expanded */}
        <div
          style={{
            maxHeight: isCollapsed ? "0px" : "40px",
            overflow: "hidden",
            transition: "max-height 0.25s ease",
          }}
        >
          <div className="px-4 py-2 text-center">
            <a
              href="https://xactpulse.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] tracking-wide text-sidebar-foreground/45 transition-colors hover:text-sidebar-primary whitespace-nowrap"
            >
              Powered by{" "}
              <span className="font-semibold text-sidebar-foreground/70 hover:text-sidebar-primary">
                XactPulse
              </span>
            </a>
          </div>
        </div>

        {/* User card */}
        <div className={cn("border-t border-sidebar-border", isCollapsed ? "p-2" : "p-3")}>
          <div className={cn("flex items-center rounded-lg bg-sidebar-accent/50", isCollapsed ? "justify-center p-2" : "gap-3 p-3")}>
            <div
              title={profile?.display_name || "User"}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-primary/20 text-sidebar-primary font-semibold text-sm"
            >
              {getInitials(profile?.display_name)}
            </div>
            {/* Name + role — hidden when collapsed */}
            <div
              style={{
                maxWidth: isCollapsed ? "0px" : "120px",
                overflow: "hidden",
                transition: "max-width 0.25s ease",
              }}
              className="flex-1 min-w-0"
            >
              <p className="text-sm font-medium text-sidebar-foreground truncate whitespace-nowrap">
                {profile?.display_name || "User"}
              </p>
              <p className="text-xs text-sidebar-foreground/60 whitespace-nowrap">
                {tenantRoleName || getRoleLabel(role)}
              </p>
            </div>
            <button
              onClick={signOut}
              title="Sign out"
              className="p-1.5 rounded-md hover:bg-sidebar-accent text-sidebar-foreground/60 hover:text-sidebar-foreground transition-colors flex-shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
