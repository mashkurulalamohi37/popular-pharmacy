import type { AppRole } from "@/hooks/useAuth";

/** Align JWT tenant_role with sidebar ProtectedRoute roles. */
export function resolveAppRoleForUi(
  legacyRole?: string | null,
  tenantRole?: string | null,
  tenantStatus?: string | null
): AppRole {
  const lr = String(legacyRole || "").toLowerCase().trim();
  if (lr === "platform_admin") return "platform_admin";

  const tr = String(tenantRole || "").toLowerCase().trim();
  const ts = String(tenantStatus || "").toLowerCase().trim();
  if (ts === "active" && tr === "owner") return "platform_admin";

  if (tr === "platform_admin") return "platform_admin";
  if (tr === "customer") return "customer";
  if (["owner", "tenant_admin", "branch_manager"].includes(tr)) return "admin";
  if (["pharmacist", "viewer", "auditor"].includes(tr)) return "pharmacist";
  if (tr === "cashier") return "cashier";

  const legacy = String(legacyRole || "cashier").toLowerCase().trim();
  if (
    legacy === "platform_admin" ||
    legacy === "admin" ||
    legacy === "pharmacist" ||
    legacy === "cashier" ||
    legacy === "customer"
  ) {
    return legacy as AppRole;
  }
  return "cashier";
}
