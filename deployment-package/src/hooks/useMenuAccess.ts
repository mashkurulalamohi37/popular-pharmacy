import { useMemo, useCallback } from "react";
import { useAuthContext } from "@/contexts/AuthContext";
import { useTenantContext } from "@/contexts/TenantContext";
import { isMotherAccountRole } from "@/lib/mother-account";
import { getMenuKey, menuKeysInclude, type RegistryNavItem } from "@/lib/navigation-registry";
import {
  canAccessPath as canAccessPathLib,
  getFirstAllowedPath,
  type MenuPathAccessOptions,
} from "@/lib/menu-route-access";

export function useMenuAccess() {
  const {
    allowedMenuKeys,
    menuAccessUnrestricted,
    tenantRoleName,
    isPlatformOperator,
  } = useAuthContext();
  const { memberRole } = useTenantContext();
  const isMotherAccount = isMotherAccountRole(memberRole);

  const pathAccessOptions: MenuPathAccessOptions = useMemo(
    () => ({ isPlatformOperator, isMotherAccount }),
    [isPlatformOperator, isMotherAccount]
  );

  const canAccessMenuKey = useMemo(() => {
    if (menuAccessUnrestricted || allowedMenuKeys === null) {
      return () => true;
    }
    const keys = allowedMenuKeys ?? [];
    return (menuKey: string) => menuKeysInclude(menuKey, keys);
  }, [allowedMenuKeys, menuAccessUnrestricted]);

  const canAccessNavItem = useMemo(() => {
    return (item: RegistryNavItem, parentKey?: string) => {
      if (menuAccessUnrestricted || allowedMenuKeys === null) {
        return true;
      }
      const key = getMenuKey(item, parentKey);
      if (item.href) {
        return canAccessMenuKey(key);
      }
      if (item.children?.length) {
        return item.children.some((child) =>
          canAccessNavItem(child, key)
        );
      }
      return canAccessMenuKey(key);
    };
  }, [allowedMenuKeys, menuAccessUnrestricted, canAccessMenuKey]);

  const canAccessPath = useCallback(
    (pathname: string) =>
      canAccessPathLib(
        pathname,
        allowedMenuKeys,
        menuAccessUnrestricted,
        pathAccessOptions
      ),
    [allowedMenuKeys, menuAccessUnrestricted, pathAccessOptions]
  );

  const firstAllowedPath = useMemo(() => {
    if (menuAccessUnrestricted || allowedMenuKeys === null) {
      return "/";
    }
    return getFirstAllowedPath(allowedMenuKeys ?? []) ?? "/";
  }, [allowedMenuKeys, menuAccessUnrestricted]);

  return {
    allowedMenuKeys,
    menuAccessUnrestricted,
    tenantRoleName,
    canAccessMenuKey,
    canAccessNavItem,
    canAccessPath,
    firstAllowedPath,
  };
}
