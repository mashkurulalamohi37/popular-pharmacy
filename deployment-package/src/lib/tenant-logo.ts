/** Default logo served from the Vite public folder when tenant has no logo or remote URL fails. */
export const DEFAULT_TENANT_LOGO_PATH = "/pulse-pharma-logo.svg";

/**
 * Resolve tenant logo for <img src>. Supports absolute URLs, site-relative paths, and data URIs.
 */
export function resolveTenantLogoSrc(logoUrl: string | null | undefined): string | null {
  if (!logoUrl?.trim()) return null;
  const trimmed = logoUrl.trim();
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("/")
  ) {
    return trimmed;
  }
  return `/${trimmed.replace(/^\/+/, "")}`;
}
