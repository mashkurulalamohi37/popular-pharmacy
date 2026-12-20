/** Organization billing/subscription routes — separate from ledger Accounts menu. */
export const ORG_ACCOUNT_PATH_PREFIXES = [
  "/accounts/subscription",
  "/accounts/billing-history",
  "/accounts/billing",
  "/accounts/invoices",
  "/accounts/pending-payments",
  "/accounts/pending",
  "/accounts/platform-notifications",
  "/accounts/platform",
] as const;

export function isOrganizationAccountPath(pathname: string): boolean {
  return ORG_ACCOUNT_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}
