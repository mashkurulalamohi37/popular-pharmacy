import {
  flattenMenuDefinitions,
  menuKeysInclude,
  type MenuDefinition,
} from "@/lib/navigation-registry";

/** Paths that skip menu-key checks (onboarding, auth, pending flows). */
export const MENU_GUARD_EXEMPT_PREFIXES = [
  "/auth",
  "/login",
  "/membership-pending",
  "/customer-portal-pending",
  "/pending-approval",
  "/onboarding",
  "/customer/",
] as const;

export interface PathMenuMeta {
  menu_key: string;
  href: string;
  platform_operator_only: boolean;
  mother_account_only: boolean;
}

let hrefMatchersCache: PathMenuMeta[] | null = null;

function getHrefMatchers(): PathMenuMeta[] {
  if (!hrefMatchersCache) {
    hrefMatchersCache = flattenMenuDefinitions()
      .filter((m): m is MenuDefinition & { href: string } => Boolean(m.href))
      .map((m) => ({
        menu_key: m.menu_key,
        href: m.href!,
        platform_operator_only: m.platform_operator_only,
        mother_account_only: m.mother_account_only,
      }))
      .sort((a, b) => b.href.length - a.href.length);
  }
  return hrefMatchersCache;
}

export function normalizeRoutePath(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  return pathname.replace(/\/+$/, "") || "/";
}

export function isMenuGuardExempt(pathname: string): boolean {
  const path = normalizeRoutePath(pathname);
  return MENU_GUARD_EXEMPT_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(prefix)
  );
}

/** Longest registered sidebar href that matches this path (for sub-routes / print views). */
export function resolvePathMenuMeta(pathname: string): PathMenuMeta | null {
  const path = normalizeRoutePath(pathname);
  for (const m of getHrefMatchers()) {
    if (path === m.href || (m.href !== "/" && path.startsWith(`${m.href}/`))) {
      return m;
    }
  }
  return null;
}

export interface MenuPathAccessOptions {
  isPlatformOperator?: boolean;
  isMotherAccount?: boolean;
}

/**
 * Whether the user may open this URL based on tenant role menu grants.
 * When unrestricted is true, always allows (legacy role checks apply elsewhere).
 */
export function canAccessPath(
  pathname: string,
  allowedMenuKeys: string[] | null,
  unrestricted: boolean,
  options: MenuPathAccessOptions = {}
): boolean {
  if (unrestricted || allowedMenuKeys === null) {
    return true;
  }
  if (isMenuGuardExempt(pathname)) {
    return true;
  }

  const path = normalizeRoutePath(pathname);
  const keys = allowedMenuKeys ?? [];

  const meta = resolvePathMenuMeta(pathname);
  if (meta) {
    if (meta.platform_operator_only && !options.isPlatformOperator) {
      return false;
    }
    if (meta.mother_account_only && !options.isMotherAccount) {
      return false;
    }
    if (menuKeysInclude(meta.menu_key, keys)) {
      return true;
    }
    if (menuKeysInclude(meta.href, keys)) {
      return true;
    }
  }

  if (menuKeysInclude(path, keys)) {
    return true;
  }

  return keys.some((grant) => {
    if (grant.startsWith("group:")) return false;
    return path === grant || path.startsWith(`${grant}/`);
  });
}

/** First sidebar href the user is allowed to open (fallback after deny). */
export function getFirstAllowedPath(allowedMenuKeys: string[]): string | null {
  if (allowedMenuKeys.includes("*")) {
    return "/";
  }
  const defs = flattenMenuDefinitions().filter((m) => m.href);
  for (const m of defs) {
    if (menuKeysInclude(m.menu_key, allowedMenuKeys) || menuKeysInclude(m.href!, allowedMenuKeys)) {
      return m.href;
    }
  }
  for (const grant of allowedMenuKeys) {
    if (!grant.startsWith("group:")) {
      return grant;
    }
  }
  return null;
}
