import { query } from '../config/database.js';

export interface PharmacyDashboardStats {
  today_sales_total: number;
  today_sales_count: number;
  yesterday_sales_total: number;
  sales_change_percent: number | null;
  total_medicines: number;
  medicines_added_this_week: number;
  expiring_soon_count: number;
  expiring_critical_count: number;
  active_patients: number;
  patients_added_this_month: number;
  pending_prescriptions: number;
  low_stock_count: number;
  expiry_buckets: Array<{ name: string; value: number }>;
  recent_sales: Array<{
    id: string;
    invoice_number: string;
    customer_name: string | null;
    item_count: number;
    grand_total: number;
    payment_method: string;
    created_at: string;
  }>;
  alert_summary: Array<{
    id: string;
    type: 'expiry' | 'lowStock' | 'pending';
    title: string;
    description: string;
    urgency: 'critical' | 'warning' | 'info';
    time: string;
  }>;
}

function pctChange(today: number, yesterday: number): number | null {
  if (yesterday <= 0) {
    return today > 0 ? 100 : null;
  }
  return ((today - yesterday) / yesterday) * 100;
}

/**
 * Tenant-scoped pharmacy dashboard aggregates for the home page.
 */
export async function getPharmacyDashboardStats(
  tenantId: string
): Promise<PharmacyDashboardStats> {
  const salesRow = await query(
    `SELECT
       COALESCE(SUM(CASE WHEN s.created_at >= date_trunc('day', now()) THEN s.grand_total ELSE 0 END), 0)::float AS today_total,
       COUNT(*) FILTER (WHERE s.created_at >= date_trunc('day', now()))::int AS today_count,
       COALESCE(SUM(CASE
         WHEN s.created_at >= date_trunc('day', now() - interval '1 day')
          AND s.created_at < date_trunc('day', now())
         THEN s.grand_total ELSE 0 END), 0)::float AS yesterday_total
     FROM public.sales s
     WHERE s.tenant_id = $1
       AND COALESCE(s.status, 'completed') NOT IN ('cancelled', 'refunded')`,
    [tenantId]
  );

  const medRow = await query(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE m.created_at >= date_trunc('week', now()))::int AS week_new
     FROM public.medicines m
     WHERE m.tenant_id = $1
       AND (m.is_active = true OR m.is_active IS NULL)`,
    [tenantId]
  );

  const patientRow = await query(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE p.created_at >= date_trunc('month', now()))::int AS month_new
     FROM public.patients p
     WHERE p.tenant_id = $1`,
    [tenantId]
  );

  let pendingRx = 0;
  try {
    const rxRow = await query(
      `SELECT COUNT(*)::int AS c
       FROM public.prescriptions
       WHERE tenant_id = $1 AND lower(status) IN ('pending', 'partial')`,
      [tenantId]
    );
    pendingRx = Number(rxRow.rows[0]?.c ?? 0);
  } catch {
    pendingRx = 0;
  }

  const expiryRow = await query(
    `SELECT
       COUNT(*) FILTER (
         WHERE b.quantity > 0 AND b.expiry_date IS NOT NULL AND b.expiry_date < CURRENT_DATE
       )::int AS expired,
       COUNT(*) FILTER (
         WHERE b.quantity > 0 AND b.expiry_date IS NOT NULL
           AND b.expiry_date >= CURRENT_DATE
           AND b.expiry_date <= CURRENT_DATE + interval '30 days'
       )::int AS within_30,
       COUNT(*) FILTER (
         WHERE b.quantity > 0 AND b.expiry_date IS NOT NULL
           AND b.expiry_date > CURRENT_DATE + interval '30 days'
           AND b.expiry_date <= CURRENT_DATE + interval '60 days'
       )::int AS within_60,
       COUNT(*) FILTER (
         WHERE b.quantity > 0 AND b.expiry_date IS NOT NULL
           AND b.expiry_date > CURRENT_DATE + interval '60 days'
           AND b.expiry_date <= CURRENT_DATE + interval '90 days'
       )::int AS within_90,
       COUNT(*) FILTER (
         WHERE b.quantity > 0
           AND (b.expiry_date IS NULL OR b.expiry_date > CURRENT_DATE + interval '90 days')
       )::int AS safe_90_plus
     FROM public.batches b
     INNER JOIN public.medicines m ON m.id = b.medicine_id
     WHERE m.tenant_id = $1
       AND (m.is_active = true OR m.is_active IS NULL)`,
    [tenantId]
  );

  const lowStockRow = await query(
    `SELECT COUNT(*)::int AS c FROM (
       SELECT m.id
       FROM public.medicines m
       LEFT JOIN public.batches b ON b.medicine_id = m.id AND b.quantity > 0
       WHERE m.tenant_id = $1
         AND (m.is_active = true OR m.is_active IS NULL)
         AND COALESCE(m.reorder_level, 0) > 0
       GROUP BY m.id, m.reorder_level
       HAVING COALESCE(SUM(b.quantity), 0) > 0
          AND COALESCE(SUM(b.quantity), 0) <= m.reorder_level
     ) x`,
    [tenantId]
  );

  const recentSales = await query(
    `SELECT
       s.id,
       s.invoice_number,
       s.customer_name,
       s.grand_total::float AS grand_total,
       s.payment_method,
       s.created_at,
       (SELECT COUNT(*)::int FROM public.sale_items si WHERE si.sale_id = s.id) AS item_count
     FROM public.sales s
     WHERE s.tenant_id = $1
       AND COALESCE(s.status, 'completed') NOT IN ('cancelled', 'refunded')
     ORDER BY s.created_at DESC
     LIMIT 8`,
    [tenantId]
  );

  const todayTotal = Number(salesRow.rows[0]?.today_total ?? 0);
  const yesterdayTotal = Number(salesRow.rows[0]?.yesterday_total ?? 0);
  const exp = expiryRow.rows[0] as Record<string, number> | undefined;
  const expired = Number(exp?.expired ?? 0);
  const within30 = Number(exp?.within_30 ?? 0);
  const expiringSoon = expired + within30;
  const critical = expired + within30;
  const lowStock = Number(lowStockRow.rows[0]?.c ?? 0);

  const alert_summary: PharmacyDashboardStats['alert_summary'] = [];
  if (expiringSoon > 0) {
    alert_summary.push({
      id: 'expiry',
      type: 'expiry',
      title: `${expiringSoon} batch${expiringSoon === 1 ? '' : 'es'} need attention`,
      description:
        critical > 0
          ? `${expired} expired, ${within30} expiring within 30 days`
          : `${within30} expiring within 30 days`,
      urgency: expired > 0 ? 'critical' : 'warning',
      time: 'Stock alerts',
    });
  }
  if (lowStock > 0) {
    alert_summary.push({
      id: 'low-stock',
      type: 'lowStock',
      title: `${lowStock} item${lowStock === 1 ? '' : 's'} below reorder level`,
      description: 'Review inventory and reorder stock',
      urgency: 'warning',
      time: 'Inventory',
    });
  }
  if (pendingRx > 0) {
    alert_summary.push({
      id: 'pending-rx',
      type: 'pending',
      title: `${pendingRx} pending prescription${pendingRx === 1 ? '' : 's'}`,
      description: 'Awaiting verification or dispensing',
      urgency: 'info',
      time: 'Today',
    });
  }

  return {
    today_sales_total: todayTotal,
    today_sales_count: Number(salesRow.rows[0]?.today_count ?? 0),
    yesterday_sales_total: yesterdayTotal,
    sales_change_percent: pctChange(todayTotal, yesterdayTotal),
    total_medicines: Number(medRow.rows[0]?.total ?? 0),
    medicines_added_this_week: Number(medRow.rows[0]?.week_new ?? 0),
    expiring_soon_count: expiringSoon,
    expiring_critical_count: critical,
    active_patients: Number(patientRow.rows[0]?.total ?? 0),
    patients_added_this_month: Number(patientRow.rows[0]?.month_new ?? 0),
    pending_prescriptions: pendingRx,
    low_stock_count: lowStock,
    expiry_buckets: [
      { name: 'Expired', value: expired },
      { name: '0-30 days', value: within30 },
      { name: '31-60 days', value: Number(exp?.within_60 ?? 0) },
      { name: '61-90 days', value: Number(exp?.within_90 ?? 0) },
      { name: '90+ days', value: Number(exp?.safe_90_plus ?? 0) },
    ],
    recent_sales: recentSales.rows.map((r) => ({
      id: String(r.id),
      invoice_number: String(r.invoice_number ?? ''),
      customer_name: r.customer_name != null ? String(r.customer_name) : null,
      item_count: Number(r.item_count ?? 0),
      grand_total: Number(r.grand_total ?? 0),
      payment_method: String(r.payment_method ?? 'cash'),
      created_at: String(r.created_at),
    })),
    alert_summary,
  };
}
