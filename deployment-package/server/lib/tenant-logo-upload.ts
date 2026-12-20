const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml']);

/**
 * Validate a data-URL or site-relative logo value before persisting on tenants.logo_url.
 */
export function validateTenantLogoValue(logoUrl: string | null | undefined): string | null {
  if (logoUrl == null || logoUrl === '') return null;
  const trimmed = logoUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    if (trimmed.length > 2048) {
      throw new Error('Logo URL is too long');
    }
    return trimmed;
  }

  if (!trimmed.startsWith('data:image/')) {
    throw new Error('Logo must be a PNG, JPEG, WebP, GIF, or SVG image');
  }

  const comma = trimmed.indexOf(',');
  if (comma < 0) {
    throw new Error('Invalid image data');
  }

  const header = trimmed.slice(0, comma);
  const mimeMatch = header.match(/^data:(image\/[a-z0-9.+-]+);base64$/i);
  if (!mimeMatch || !ALLOWED_MIME.has(mimeMatch[1].toLowerCase())) {
    throw new Error('Logo must be PNG, JPEG, WebP, GIF, or SVG');
  }

  const payload = trimmed.slice(comma + 1);
  const approxBytes = Math.floor((payload.length * 3) / 4);
  if (approxBytes > MAX_LOGO_BYTES) {
    throw new Error('Logo must be 2 MB or smaller');
  }

  return trimmed;
}
