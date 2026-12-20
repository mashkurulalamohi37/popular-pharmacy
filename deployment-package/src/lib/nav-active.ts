import type { Location } from "react-router-dom";
import { isOrganizationAccountPath } from "@/lib/org-account-paths";

/** Whether a sidebar href matches the current route (pathname + search for tab links). */
export function isSidebarNavActive(href: string, location: Location): boolean {
  if (!href) return false;
  try {
    const url = new URL(href, "http://local");
    // Ledger dashboard `/accounts` must not match org billing routes like `/accounts/subscription`.
    if (url.pathname === "/accounts") {
      if (isOrganizationAccountPath(location.pathname)) return false;
      return location.pathname === "/accounts";
    }
    // Main inventory page `/inventory` must not match nested features like `/inventory/ready-stock`.
    if (url.pathname === "/inventory") {
      return location.pathname === "/inventory";
    }
    const pathMatch =
      location.pathname === url.pathname ||
      (url.pathname !== "/" && location.pathname.startsWith(`${url.pathname}/`));
    if (!pathMatch) return false;
    const tab = url.searchParams.get("tab");
    if (tab) {
      const current = new URLSearchParams(location.search).get("tab");
      return current === tab;
    }
    if (url.search && location.search !== url.search) {
      return location.search === url.search;
    }
    return true;
  } catch {
    return location.pathname === href || location.pathname.startsWith(`${href}/`);
  }
}

/** For parent submenu open state — any child matches current location. */
export function sidebarParentHasActiveChild(
  children: Array<{ href?: string }>,
  location: Location
): boolean {
  return children.some((c) => c.href && isSidebarNavActive(c.href, location));
}
