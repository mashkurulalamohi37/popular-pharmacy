/** Organization mother account — billing & subscription owner (not staff admins). */
export const MOTHER_ACCOUNT_ROLES = ["owner"] as const;

export function isMotherAccountRole(memberRole: string | null | undefined): boolean {
  const r = String(memberRole || "").toLowerCase();
  return MOTHER_ACCOUNT_ROLES.includes(r as (typeof MOTHER_ACCOUNT_ROLES)[number]);
}
