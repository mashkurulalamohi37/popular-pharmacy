/**
 * Label for requisition "Entry by" / "Submitted by": show profile username only
 * (server sends `username` from `profiles.display_name`, with safe fallbacks — never full email).
 */
export function entryByUserLabel(entry?: { username?: string | null } | null): string {
  const u = entry?.username?.trim();
  if (u) return u;
  return "—";
}
