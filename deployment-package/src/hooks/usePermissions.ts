import { useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useTenantContext } from '@/contexts/TenantContext';

const PERMISSIONS_KEY = 'mediflow_permissions';

export function storePermissions(codes: string[]) {
  sessionStorage.setItem(PERMISSIONS_KEY, JSON.stringify(codes));
}

export function readStoredPermissions(): string[] {
  try {
    const raw = sessionStorage.getItem(PERMISSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function clearStoredPermissions() {
  sessionStorage.removeItem(PERMISSIONS_KEY);
}

/** SaaS permission codes from login / me (server RBAC). */
export function usePermissions() {
  const { role } = useAuth();
  const { tenant } = useTenantContext();

  const permissions = useMemo(() => readStoredPermissions(), [tenant?.id, role]);

  const hasPermission = (code: string) => {
    if (role === 'admin' || role === 'platform_admin') return true;
    return permissions.includes(code);
  };

  return { permissions, hasPermission };
}
