/** Matches server DEFAULT_PLATFORM_OPERATOR_EMAIL — dual admin + super-admin for this account. */
export const DEFAULT_PLATFORM_OPERATOR_EMAIL = "admin@mediflow.com";

export function isDefaultPlatformOperatorEmail(email: string | null | undefined): boolean {
  return String(email || "").trim().toLowerCase() === DEFAULT_PLATFORM_OPERATOR_EMAIL;
}
