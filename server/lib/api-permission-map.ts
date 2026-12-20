/**
 * Maps HTTP method + API path to SaaS permission codes (saas_role_permissions).
 * Unmapped tenant-scoped routes are allowed (legacy); add rules as modules grow.
 */
export function resolveApiPermission(method: string, originalUrl: string): string | null {
  const path = originalUrl.split('?')[0];
  const m = method.toUpperCase();

  if (path.includes('/approve')) {
    if (
      path.startsWith('/api/purchasing') ||
      path.startsWith('/api/stock') ||
      path.startsWith('/api/requisitions')
    ) {
      return 'purchasing.approve';
    }
  }

  if (path.startsWith('/api/sales')) {
    return m === 'GET' || m === 'HEAD' ? 'sales.read' : 'sales.create';
  }
  if (path.startsWith('/api/customers')) {
    return m === 'GET' || m === 'HEAD' ? 'sales.read' : 'sales.create';
  }
  if (path.startsWith('/api/patients')) {
    if (m === 'GET' || m === 'HEAD') return 'patient.read';
    if (m === 'POST') return 'patient.create';
    if (m === 'DELETE') return 'patient.delete';
    if (m === 'PATCH' || m === 'PUT') return 'patient.update';
  }
  if (path.startsWith('/api/prescriptions')) {
    return m === 'GET' || m === 'HEAD' ? 'prescriptions.read' : 'prescriptions.write';
  }
  if (path.startsWith('/api/purchasing')) {
    return m === 'GET' || m === 'HEAD' ? 'purchasing.read' : 'purchasing.write';
  }
  if (path.startsWith('/api/stock') || path.startsWith('/api/inventory')) {
    return m === 'GET' || m === 'HEAD' ? 'inventory.read' : 'inventory.write';
  }
  if (path.startsWith('/api/requisitions')) {
    return m === 'GET' || m === 'HEAD' ? 'inventory.read' : 'inventory.write';
  }
  if (path.startsWith('/api/accounts')) {
    return m === 'GET' || m === 'HEAD' ? 'accounts.read' : 'accounts.write';
  }
  if (path.startsWith('/api/users') || path.startsWith('/api/profiles')) {
    return 'users.manage';
  }
  if (path.startsWith('/api/tenants/current')) {
    return 'settings.manage';
  }
  if (path.startsWith('/api/billing')) {
    return 'settings.manage';
  }
  if (path.startsWith('/api/reminders')) {
    return 'patient.read';
  }

  return null;
}
