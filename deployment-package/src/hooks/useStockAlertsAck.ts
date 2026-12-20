import { useCallback, useEffect, useState } from 'react';
import type { StockAlert } from '@/hooks/useStockAlerts';
import {
  acknowledgeStockAlerts,
  areStockAlertsAcknowledged,
  STOCK_ALERTS_ACK_CHANGED,
} from '@/lib/stock-alerts-ack';

/**
 * Tracks when the user has opened Stock Alerts so the bell/sidebar badge can clear.
 * Re-shows the badge when the underlying alert fingerprint changes (new expiry, etc.).
 */
export function useStockAlertsAck() {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const onAckChanged = () => setRevision((n) => n + 1);
    window.addEventListener(STOCK_ALERTS_ACK_CHANGED, onAckChanged);
    return () => window.removeEventListener(STOCK_ALERTS_ACK_CHANGED, onAckChanged);
  }, []);

  const acknowledge = useCallback((alerts: StockAlert[]) => {
    acknowledgeStockAlerts(alerts);
  }, []);

  const isAcknowledged = useCallback(
    (alerts: StockAlert[]) => {
      void revision;
      return areStockAlertsAcknowledged(alerts);
    },
    [revision]
  );

  return { acknowledge, isAcknowledged, revision };
}
