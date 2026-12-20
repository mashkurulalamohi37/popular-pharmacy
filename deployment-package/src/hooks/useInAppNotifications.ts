import { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { useAuthContext } from '@/contexts/AuthContext';
import {
  useStockAlerts,
  type StockAlert,
  compareStockAlerts,
  formatStockAlertDetail,
} from '@/hooks/useStockAlerts';
import { useStockAlertsAck } from '@/hooks/useStockAlertsAck';

export interface InAppNotificationItem {
  id: string;
  type: 'stock_alert' | 'reminder';
  title: string;
  message: string;
  subtitle?: string;
  createdAt?: string;
  read?: boolean;
  href?: string;
  meta?: Record<string, unknown>;
}

/** Collapse many batch-level alerts into readable bell popover rows. */
function stockAlertsToNotificationItems(alerts: StockAlert[]): InAppNotificationItem[] {
  const sorted = [...alerts].sort(compareStockAlerts);
  const groups = new Map<string, StockAlert[]>();

  for (const alert of sorted) {
    const key = `${alert.type}:${alert.medicineId ?? alert.medicineName}`;
    const list = groups.get(key) ?? [];
    list.push(alert);
    groups.set(key, list);
  }

  const items: InAppNotificationItem[] = [];

  for (const group of groups.values()) {
    const first = group[0];

    if (group.length === 1) {
      items.push({
        id: `stock-${first.batchId ?? `${first.type}-${first.batchNumber}-${first.medicineId}`}`,
        type: 'stock_alert',
        title: first.medicineName,
        message: first.message || formatStockAlertDetail(first),
        subtitle: first.batchNumber ? `Qty: ${first.quantity ?? '—'}` : undefined,
        href: '/alerts',
        meta: {
          alertType: first.type,
          batchNumber: first.batchNumber,
          expiryDate: first.expiryDate,
        },
      });
      continue;
    }

    const groupSummary =
      first.type === 'low_stock'
        ? `${group.length} low-stock alerts`
        : `${group.length} ${first.type === 'expired' ? 'expired' : first.type === 'expiring_soon' ? 'expiring' : 'out-of-stock'} batches`;

    items.push({
      id: `stock-group-${first.type}-${first.medicineId ?? first.medicineName}`,
      type: 'stock_alert',
      title: first.medicineName,
      message: `${groupSummary} — open Stock Alerts for batch details`,
      subtitle: group
        .slice(0, 3)
        .map((a) => a.batchNumber || 'No batch #')
        .filter(Boolean)
        .join(', ')
        .concat(group.length > 3 ? '…' : ''),
      href: '/alerts',
      meta: { alertType: first.type, count: group.length },
    });
  }

  return items.sort((a, b) => {
    const pa = ALERT_PRIORITY(String(a.meta?.alertType ?? ''));
    const pb = ALERT_PRIORITY(String(b.meta?.alertType ?? ''));
    return pa - pb;
  });
}

const ALERT_PRIORITY = (type: string) => {
  switch (type) {
    case 'expired':
      return 0;
    case 'expiring_soon':
      return 1;
    case 'out_of_stock':
      return 2;
    case 'low_stock':
      return 3;
    default:
      return 9;
  }
};

export function useInAppNotifications() {
  const { role } = useAuthContext();
  const queryClient = useQueryClient();
  const isCustomer = role === 'customer';
  const isStaff = role === 'admin' || role === 'pharmacist' || role === 'cashier';

  const stockAlerts = useStockAlerts({ enabled: isStaff });
  const { acknowledge: acknowledgeStockAlerts, isAcknowledged: stockAlertsAcked } =
    useStockAlertsAck();

  const { data: customerReminders = [], isLoading: remindersLoading } = useQuery({
    queryKey: ['my-reminder-notifications'],
    queryFn: () => apiClient.getMyReminderNotifications({ limit: 25 }),
    enabled: isCustomer,
    refetchInterval: 60_000,
  });

  const { data: unreadData } = useQuery({
    queryKey: ['my-reminder-unread-count'],
    queryFn: () => apiClient.getMyReminderUnreadCount(),
    enabled: isCustomer,
    refetchInterval: 60_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => apiClient.markReminderNotificationRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-reminder-notifications'] });
      queryClient.invalidateQueries({ queryKey: ['my-reminder-unread-count'] });
    },
  });

  const groupedStockItems = useMemo(
    () => stockAlertsToNotificationItems(stockAlerts.alerts),
    [stockAlerts.alerts]
  );

  const items = useMemo((): InAppNotificationItem[] => {
    if (isCustomer) {
      return customerReminders.map((n: {
        id: string;
        medicine_name?: string;
        message_sent: string;
        sent_at?: string;
        read_at?: string | null;
      }) => ({
        id: n.id,
        type: 'reminder' as const,
        title: n.medicine_name || 'Medicine reminder',
        message: n.message_sent,
        createdAt: n.sent_at,
        read: Boolean(n.read_at),
        href: '/customer/notifications',
      }));
    }
    return groupedStockItems;
  }, [isCustomer, customerReminders, groupedStockItems]);

  const stockAcknowledged = stockAlertsAcked(stockAlerts.alerts);

  const popoverItems = useMemo(() => {
    if (!isCustomer && stockAcknowledged) return [];
    return items.slice(0, 8);
  }, [items, isCustomer, stockAcknowledged]);

  const unreadCount = isCustomer
    ? unreadData?.count ??
      customerReminders.filter((n: { read_at?: string | null }) => !n.read_at).length
    : stockAcknowledged
      ? 0
      : stockAlerts.count;

  const badgeCount = isCustomer ? unreadCount : stockAcknowledged ? 0 : stockAlerts.count;

  return {
    items: popoverItems,
    allItems: items,
    unreadCount,
    badgeCount,
    isLoading: isCustomer ? remindersLoading : stockAlerts.isLoading,
    markReminderRead: markReadMutation.mutate,
    acknowledgeStockAlerts: () => acknowledgeStockAlerts(stockAlerts.alerts),
    isCustomer,
    isStaff,
    stockAcknowledged,
    totalStockAlerts: stockAlerts.count,
  };
}
