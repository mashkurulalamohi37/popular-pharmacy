import type { StockAlert } from '@/hooks/useStockAlerts';

const STORAGE_KEY = 'mediflow_stock_alerts_ack_fingerprint';
export const STOCK_ALERTS_ACK_CHANGED = 'stock-alerts-ack-changed';

/** Stable signature of the current alert set (new/changed batches reset the badge). */
export function buildStockAlertsFingerprint(alerts: StockAlert[]): string {
  if (alerts.length === 0) return '';
  return alerts
    .map(
      (a) =>
        `${a.type}|${a.batchId ?? ''}|${a.medicineId ?? a.medicineName}|${a.batchNumber ?? ''}|${a.expiryDate ?? ''}`
    )
    .sort()
    .join('\n');
}

export function getAcknowledgedFingerprint(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(STORAGE_KEY);
}

export function acknowledgeStockAlerts(alerts: StockAlert[]): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, buildStockAlertsFingerprint(alerts));
  window.dispatchEvent(new CustomEvent(STOCK_ALERTS_ACK_CHANGED));
}

export function areStockAlertsAcknowledged(alerts: StockAlert[]): boolean {
  if (alerts.length === 0) return true;
  const ack = getAcknowledgedFingerprint();
  if (!ack) return false;
  return ack === buildStockAlertsFingerprint(alerts);
}
