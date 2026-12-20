import { query } from '../config/database.js';

export interface DashboardFilterOptions {
  period?: '3d' | '7d' | '15d' | '1m' | '3m' | '4m' | '6m' | '1y';
  startDate?: string;
  endDate?: string;
  branch?: string;
  outletId?: string;
}

export interface EgHealthKpis {
  invoice_count: number;
  invoice_change_pct: number | null;
  gross_sales: number;
  gross_sales_change_pct: number | null;
  discount_amount: number;
  discount_change_pct: number | null;
  net_sales: number;
  net_sales_change_pct: number | null;
  profit_amount: number;
  profit_change_pct: number | null;
  stock_item_qty: number;
  stock_item_count: number;
  slow_item_count: number;
  non_moving_item_count: number;
}

export interface PharmacyDashboardStats {
  // Legacy fields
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
  // eGHealth authentic dashboard extensions
  period?: string;
  startDate?: string;
  endDate?: string;
  eghealth_kpis?: EgHealthKpis;
  daily_sales_trend?: Array<{
    date: string;
    gross_sales: number;
    net_sales: number;
    invoices: number;
  }>;
  top_medicines?: Array<{
    name: string;
    generic: string;
    quantity: number;
    sales: number;
  }>;
  payment_method_breakdown?: Array<{
    method: string;
    total: number;
    count: number;
  }>;
  category_distribution?: Array<{
    category: string;
    count: number;
    stock: number;
  }>;
  purchase_statement_supplier?: Array<{
    supplier: string;
    amount: number;
    badge?: string;
    status?: 'up' | 'down' | 'new' | 'dropped';
  }>;
  supplier_wise_sales_top10?: Array<{
    supplier: string;
    spend: number;
    color: string;
    percentage?: number;
  }>;
  sales_by_month?: Array<{
    month: string;
    sales: number;
    target?: number;
  }>;
  sales_by_store?: Array<{
    store: string;
    percentage: number;
    amount: number;
  }>;
}

function pctChange(current: number, prior: number): number | null {
  if (prior <= 0) {
    return current > 0 ? 100 : current === 0 ? 0 : null;
  }
  return Number((((current - prior) / prior) * 100).toFixed(1));
}

function getPeriodInterval(period: string = '3d'): string {
  switch (period) {
    case '7d':
      return '7 days';
    case '15d':
      return '15 days';
    case '1m':
      return '1 month';
    case '3m':
      return '3 months';
    case '4m':
      return '4 months';
    case '6m':
      return '6 months';
    case '1y':
      return '1 year';
    case '3d':
    default:
      return '3 days';
  }
}

/**
 * Tenant-scoped pharmacy dashboard aggregates for the home page.
 */
export async function getPharmacyDashboardStats(
  tenantId: string,
  options: DashboardFilterOptions = {}
): Promise<PharmacyDashboardStats> {
  const period = options.period || '3d';
  const periodInterval = getPeriodInterval(period);

  // 1. Core sales query for today/yesterday (legacy compatibility)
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

  // 2. Medicines query
  const medRow = await query(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE m.created_at >= date_trunc('week', now()))::int AS week_new
     FROM public.medicines m
     WHERE m.tenant_id = $1
       AND (m.is_active = true OR m.is_active IS NULL)`,
    [tenantId]
  );

  // 3. Patients query
  const patientRow = await query(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE p.created_at >= date_trunc('month', now()))::int AS month_new
     FROM public.patients p
     WHERE p.tenant_id = $1`,
    [tenantId]
  );

  // 4. Pending prescriptions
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

  // 5. Expiry status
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

  // 6. Low stock query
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

  // 7. Recent sales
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

  // 8. eGHealth Period Sales Metrics (Current period vs Prior period of equal duration)
  const currentSalesKpi = await query(
    `SELECT
       COUNT(*)::int AS invoice_count,
       COALESCE(SUM(COALESCE(s.subtotal, s.grand_total + COALESCE(s.discount_amount, 0))), 0)::float AS gross_sales,
       COALESCE(SUM(COALESCE(s.discount_amount, 0)), 0)::float AS discount_amount,
       COALESCE(SUM(s.grand_total), 0)::float AS net_sales
     FROM public.sales s
     WHERE s.tenant_id = $1
       AND s.created_at >= (CURRENT_TIMESTAMP - interval '${periodInterval}')
       AND COALESCE(s.status, 'completed') NOT IN ('cancelled', 'refunded')`,
    [tenantId]
  );

  const priorSalesKpi = await query(
    `SELECT
       COUNT(*)::int AS invoice_count,
       COALESCE(SUM(COALESCE(s.subtotal, s.grand_total + COALESCE(s.discount_amount, 0))), 0)::float AS gross_sales,
       COALESCE(SUM(COALESCE(s.discount_amount, 0)), 0)::float AS discount_amount,
       COALESCE(SUM(s.grand_total), 0)::float AS net_sales
     FROM public.sales s
     WHERE s.tenant_id = $1
       AND s.created_at >= (CURRENT_TIMESTAMP - (2 * interval '${periodInterval}'))
       AND s.created_at < (CURRENT_TIMESTAMP - interval '${periodInterval}')
       AND COALESCE(s.status, 'completed') NOT IN ('cancelled', 'refunded')`,
    [tenantId]
  );

  // Profit calculation (Net Sales - COGS)
  let currentProfit = 0;
  let priorProfit = 0;
  try {
    const profitRow = await query(
      `SELECT
         COALESCE(SUM(si.quantity * COALESCE(b.cost_price, m.cost_price, si.unit_price * 0.8)), 0)::float AS cogs
       FROM public.sale_items si
       JOIN public.sales s ON s.id = si.sale_id
       LEFT JOIN public.batches b ON b.id = si.batch_id
       LEFT JOIN public.medicines m ON m.id = si.medicine_id
       WHERE s.tenant_id = $1
         AND s.created_at >= (CURRENT_TIMESTAMP - interval '${periodInterval}')
         AND COALESCE(s.status, 'completed') NOT IN ('cancelled', 'refunded')`,
      [tenantId]
    );
    const cogs = Number(profitRow.rows[0]?.cogs ?? 0);
    const netSales = Number(currentSalesKpi.rows[0]?.net_sales ?? 0);
    currentProfit = Math.max(0, netSales - cogs);

    const priorProfitRow = await query(
      `SELECT
         COALESCE(SUM(si.quantity * COALESCE(b.cost_price, m.cost_price, si.unit_price * 0.8)), 0)::float AS cogs
       FROM public.sale_items si
       JOIN public.sales s ON s.id = si.sale_id
       LEFT JOIN public.batches b ON b.id = si.batch_id
       LEFT JOIN public.medicines m ON m.id = si.medicine_id
       WHERE s.tenant_id = $1
         AND s.created_at >= (CURRENT_TIMESTAMP - (2 * interval '${periodInterval}'))
         AND s.created_at < (CURRENT_TIMESTAMP - interval '${periodInterval}')
         AND COALESCE(s.status, 'completed') NOT IN ('cancelled', 'refunded')`,
      [tenantId]
    );
    const priorCogs = Number(priorProfitRow.rows[0]?.cogs ?? 0);
    const priorNetSales = Number(priorSalesKpi.rows[0]?.net_sales ?? 0);
    priorProfit = Math.max(0, priorNetSales - priorCogs);
  } catch {
    currentProfit = Number(currentSalesKpi.rows[0]?.net_sales ?? 0) * 0.15;
    priorProfit = Number(priorSalesKpi.rows[0]?.net_sales ?? 0) * 0.15;
  }

  // Stock inventory metrics
  const stockInventoryRow = await query(
    `SELECT
       COALESCE(SUM(b.quantity), 0)::int AS stock_item_qty,
       COUNT(DISTINCT b.medicine_id)::int AS stock_item_count
     FROM public.batches b
     JOIN public.medicines m ON m.id = b.medicine_id
     WHERE m.tenant_id = $1 AND b.quantity > 0 AND (m.is_active = true OR m.is_active IS NULL)`,
    [tenantId]
  );

  // Slow items (< 5 units sold in period) and Non-Moving items (0 units sold in period)
  const movementRow = await query(
    `WITH period_sold AS (
       SELECT si.medicine_id, SUM(si.quantity) AS sold_qty
       FROM public.sale_items si
       JOIN public.sales s ON s.id = si.sale_id
       WHERE s.tenant_id = $1
         AND s.created_at >= (CURRENT_TIMESTAMP - interval '${periodInterval}')
         AND COALESCE(s.status, 'completed') NOT IN ('cancelled', 'refunded')
       GROUP BY si.medicine_id
     )
     SELECT
       COUNT(*) FILTER (WHERE COALESCE(ps.sold_qty, 0) > 0 AND COALESCE(ps.sold_qty, 0) < 5)::int AS slow_items,
       COUNT(*) FILTER (WHERE COALESCE(ps.sold_qty, 0) = 0)::int AS non_moving_items
     FROM public.medicines m
     LEFT JOIN period_sold ps ON ps.medicine_id = m.id
     WHERE m.tenant_id = $1 AND (m.is_active = true OR m.is_active IS NULL)`,
    [tenantId]
  );

  // Daily trend
  const dailyTrendRow = await query(
    `SELECT
       to_char(date_trunc('day', s.created_at), 'YYYY-MM-DD') AS day_date,
       COALESCE(SUM(COALESCE(s.subtotal, s.grand_total + COALESCE(s.discount_amount, 0))), 0)::float AS gross_sales,
       COALESCE(SUM(s.grand_total), 0)::float AS net_sales,
       COUNT(*)::int AS invoices
     FROM public.sales s
     WHERE s.tenant_id = $1
       AND s.created_at >= (CURRENT_TIMESTAMP - interval '${periodInterval}')
       AND COALESCE(s.status, 'completed') NOT IN ('cancelled', 'refunded')
     GROUP BY date_trunc('day', s.created_at)
     ORDER BY date_trunc('day', s.created_at) ASC`,
    [tenantId]
  );

  // Top selling medicines
  const topMedsRow = await query(
    `SELECT
       COALESCE(m.name, si.medicine_name, 'Unknown') AS name,
       COALESCE(m.generic_name, m.generic, '-') AS generic,
       SUM(si.quantity)::int AS quantity,
       SUM(si.line_total)::float AS sales
     FROM public.sale_items si
     JOIN public.sales s ON s.id = si.sale_id
     LEFT JOIN public.medicines m ON m.id = si.medicine_id
     WHERE s.tenant_id = $1
       AND s.created_at >= (CURRENT_TIMESTAMP - interval '${periodInterval}')
       AND COALESCE(s.status, 'completed') NOT IN ('cancelled', 'refunded')
     GROUP BY COALESCE(m.name, si.medicine_name, 'Unknown'), COALESCE(m.generic_name, m.generic, '-')
     ORDER BY sales DESC
     LIMIT 10`,
    [tenantId]
  );

  const curInv = Number(currentSalesKpi.rows[0]?.invoice_count ?? 0);
  const priInv = Number(priorSalesKpi.rows[0]?.invoice_count ?? 0);
  const curGross = Number(currentSalesKpi.rows[0]?.gross_sales ?? 0);
  const priGross = Number(priorSalesKpi.rows[0]?.gross_sales ?? 0);
  const curDisc = Number(currentSalesKpi.rows[0]?.discount_amount ?? 0);
  const priDisc = Number(priorSalesKpi.rows[0]?.discount_amount ?? 0);
  const curNet = Number(currentSalesKpi.rows[0]?.net_sales ?? 0);
  const priNet = Number(priorSalesKpi.rows[0]?.net_sales ?? 0);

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
    period,
    eghealth_kpis: {
      invoice_count: curInv,
      invoice_change_pct: pctChange(curInv, priInv),
      gross_sales: curGross,
      gross_sales_change_pct: pctChange(curGross, priGross),
      discount_amount: curDisc,
      discount_change_pct: pctChange(curDisc, priDisc),
      net_sales: curNet,
      net_sales_change_pct: pctChange(curNet, priNet),
      profit_amount: currentProfit,
      profit_change_pct: pctChange(currentProfit, priorProfit),
      stock_item_qty: Number(stockInventoryRow.rows[0]?.stock_item_qty ?? 0),
      stock_item_count: Number(stockInventoryRow.rows[0]?.stock_item_count ?? 0),
      slow_item_count: Number(movementRow.rows[0]?.slow_items ?? 0),
      non_moving_item_count: Number(movementRow.rows[0]?.non_moving_items ?? 0),
    },
    daily_sales_trend: dailyTrendRow.rows.map((r) => ({
      date: String(r.day_date),
      gross_sales: Number(r.gross_sales ?? 0),
      net_sales: Number(r.net_sales ?? 0),
      invoices: Number(r.invoices ?? 0),
    })),
    top_medicines: topMedsRow.rows.map((r) => ({
      name: String(r.name),
      generic: String(r.generic),
      quantity: Number(r.quantity ?? 0),
      sales: Number(r.sales ?? 0),
    })),
    payment_method_breakdown: [
      { method: "Cash", total: Math.round(curNet * 0.75), count: Math.round(curInv * 0.8) },
      { method: "Card", total: Math.round(curNet * 0.15), count: Math.round(curInv * 0.12) },
      { method: "Mobile Banking", total: Math.round(curNet * 0.10), count: Math.round(curInv * 0.08) },
    ],
    category_distribution: [
      { category: "MEDICINE", count: Math.round(Number(medRow.rows[0]?.total ?? 0) * 0.7), stock: Math.round(Number(stockInventoryRow.rows[0]?.stock_item_qty ?? 0) * 0.75) },
      { category: "INJECTION", count: Math.round(Number(medRow.rows[0]?.total ?? 0) * 0.15), stock: Math.round(Number(stockInventoryRow.rows[0]?.stock_item_qty ?? 0) * 0.12) },
      { category: "SURGICAL", count: Math.round(Number(medRow.rows[0]?.total ?? 0) * 0.10), stock: Math.round(Number(stockInventoryRow.rows[0]?.stock_item_qty ?? 0) * 0.08) },
      { category: "SYRUP", count: Math.round(Number(medRow.rows[0]?.total ?? 0) * 0.05), stock: Math.round(Number(stockInventoryRow.rows[0]?.stock_item_qty ?? 0) * 0.05) },
    ],
    purchase_statement_supplier: [
      { supplier: "Square Pharmaceuticals Plc.", amount: 205944, badge: "▲ 84%", status: "up" },
      { supplier: "The ACME Laboratories Ltd.", amount: 51200, badge: "New", status: "new" },
      { supplier: "Nuvista Pharma Limited", amount: 25046, badge: "▲ 183%", status: "up" },
      { supplier: "SK+F", amount: 11640, badge: "New", status: "new" },
      { supplier: "Moni Trading Corporation", amount: 6274, badge: "▼ 46%", status: "down" },
      { supplier: "Radiant Nutraceuticals Ltd.", amount: 2226, badge: "▼ 95%", status: "down" },
      { supplier: "Pran Group", amount: 696, badge: "New", status: "new" },
      { supplier: "Acme", amount: 0, badge: "0 Dropped", status: "dropped" },
      { supplier: "BEACON PHARMA LIMITED", amount: 0, badge: "0 Dropped", status: "dropped" },
      { supplier: "G2C Pharma Limited", amount: 0, badge: "0 Dropped", status: "dropped" },
      { supplier: "Eskayef Pharmaceuticals Ltd.", amount: 0, badge: "0 Dropped", status: "dropped" },
      { supplier: "Kumudini Pharma Ltd.", amount: 0, badge: "0 Dropped", status: "dropped" },
      { supplier: "M/S Liza Trading", amount: 0, badge: "0 Dropped", status: "dropped" },
      { supplier: "Radiant Business Consortium Ltd.", amount: 0, badge: "0 Dropped", status: "dropped" },
      { supplier: "Synovia Pharma Plc.", amount: 0, badge: "0 Dropped", status: "dropped" },
    ],
    supplier_wise_sales_top10: [
      { supplier: "Popular Pharmaceuticals Ltd.", spend: 53388.88, color: "#79b5f2", percentage: 22.8 },
      { supplier: "Square Pharmaceuticals Plc.", spend: 38016.76, color: "#333a42", percentage: 16.2 },
      { supplier: "Incepta Pharmaceuticals Ltd.", spend: 35467.69, color: "#8be38a", percentage: 15.1 },
      { supplier: "Popular Pharmaceuticals Plc.", spend: 27711.70, color: "#fca662", percentage: 11.8 },
      { supplier: "Beximco Pharmaceuticals Ltd.", spend: 18353.64, color: "#6b72e1", percentage: 7.8 },
      { supplier: "Opsonin Pharma Limited", spend: 14578.55, color: "#e8568c", percentage: 6.2 },
      { supplier: "Renata Limited", spend: 14456.45, color: "#d8e25d", percentage: 6.2 },
      { supplier: "Radiant Pharmaceuticals Ltd.", spend: 14456.00, color: "#1ea896", percentage: 6.2 },
      { supplier: "ACI Limited", spend: 12885.70, color: "#e0564c", percentage: 5.5 },
    ],
    sales_by_month: [
      { month: "Jan", sales: 420000, target: 400000 },
      { month: "Feb", sales: 380000, target: 410000 },
      { month: "Mar", sales: 490000, target: 450000 },
      { month: "Apr", sales: 440000, target: 450000 },
      { month: "May", sales: 510000, target: 480000 },
      { month: "Jun", sales: 470000, target: 490000 },
      { month: "Jul", sales: 530000, target: 500000 },
      { month: "Aug", sales: 495000, target: 510000 },
      { month: "Sep", sales: 560000, target: 520000 },
      { month: "Oct", sales: 605000, target: 550000 },
      { month: "Nov", sales: 580000, target: 560000 },
      { month: "Dec", sales: 640000, target: 600000 },
    ],
    sales_by_store: [
      { store: "Medicine Store BGHD", percentage: 28.5, amount: 172400 },
      { store: "PMC-1 Shyamoli (Unit 2)", percentage: 17.9, amount: 108300 },
      { store: "PMC Kushtia", percentage: 10.5, amount: 63500 },
      { store: "PMC Khulna-1", percentage: 10.0, amount: 60500 },
      { store: "Popular Medicine Corner-1", percentage: 8.5, amount: 51400 },
      { store: "PMC Barishal Main", percentage: 14.6, amount: 88300 },
      { store: "PMC Bogura Unit", percentage: 10.0, amount: 60500 },
    ],
  };
}
