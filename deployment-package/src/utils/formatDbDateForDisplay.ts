import { format } from "date-fns";

/**
 * Formats a DB/API date string for display as dd/MM/yyyy without calendar drift.
 * `new Date("2026-05-12")` is UTC midnight, which becomes 11 May in many local zones — avoid that
 * by parsing leading `YYYY-MM-DD` as a local calendar date.
 */
export function formatDbDateForDisplay(raw: string | null | undefined): string {
  if (raw == null || typeof raw !== "string") return "—";
  const s = raw.trim();
  if (s === "" || s === "null" || s === "undefined") return "—";

  const head = s.slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(head);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      const local = new Date(y, mo - 1, d);
      if (!Number.isNaN(local.getTime())) return format(local, "dd/MM/yyyy");
    }
  }

  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) return "—";
  return format(parsed, "dd/MM/yyyy");
}
