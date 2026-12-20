import { format } from 'date-fns'

/**
 * Parse datetimes from the API. The backend uses naive UTC (datetime.utcnow);
 * JSON often omits a timezone suffix, so `new Date("...T05:13:00")` is wrongly
 * interpreted as local. Append `Z` so the instant is correct, then format() shows
 * the user's local wall time.
 */
export function parseBackendDate(value: string | Date | null | undefined): Date {
  if (value == null || value === '') {
    return new Date(NaN)
  }
  if (value instanceof Date) {
    return value
  }
  const s = String(value).trim()
  if (!s) {
    return new Date(NaN)
  }
  if (/[zZ]$/.test(s) || /[+-]\d{2}:?\d{2}$/.test(s)) {
    return new Date(s)
  }
  const normalized = s.includes(' ') && !s.includes('T') ? s.replace(' ', 'T') : s
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(normalized)) {
    return new Date(normalized.endsWith('Z') ? normalized : `${normalized}Z`)
  }
  return new Date(s)
}

export function formatBackendDateTime(
  value: string | Date | null | undefined,
  fmt: string,
  empty = '—'
): string {
  const d = parseBackendDate(value)
  if (Number.isNaN(d.getTime())) {
    return empty
  }
  return format(d, fmt)
}
