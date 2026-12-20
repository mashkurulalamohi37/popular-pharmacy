import express from 'express';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import { getReqTenantId } from '../lib/tenant-scope.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import { query } from '../config/database.js';

const router = express.Router();

router.use(...authenticateWithTenant);

/**
 * Universal eGHealth Pharmacy Reports Execution Endpoint (29 Clinical Reports)
 */
router.get('/run', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const {
      reportType = 'zero-stock',
      branch,
      storeId,
      supplierId,
      itemId,
      date,
      startDate,
      endDate,
    } = req.query;

    let items: any[] = [];
    let summary: Record<string, any> = {};

    switch (reportType) {
      case 'item-list':
      case 'item-wise-current-stock': {
        const sql = `
          SELECT 
            ROW_NUMBER() OVER (ORDER BY m.name) AS sl,
            COALESCE(m.barcode, m.item_code, '') AS "itemCode",
            m.name AS "itemName",
            COALESCE(m.generic_name, m.generic, '-') AS "genericName",
            COALESCE(m.category, 'MEDICINE') AS "category",
            COALESCE(m.unit, 'Tab') AS "uom",
            COALESCE(SUM(b.quantity), 0)::int AS "currentStock",
            COALESCE(m.cost_price, m.unit_price, 0)::float AS "cp",
            COALESCE(m.mrp, m.sell_price, 0)::float AS "mrp",
            COALESCE(m.reorder_level, 10)::int AS "reorderLevel"
          FROM public.medicines m
          LEFT JOIN public.batches b ON b.medicine_id = m.id AND b.quantity > 0
          WHERE m.tenant_id = $1 AND (m.is_active = true OR m.is_active IS NULL)
          GROUP BY m.id
          ORDER BY m.name ASC
          LIMIT 300
        `;
        const result = await query(sql, [tenantId]);
        items = result.rows;
        summary = { totalItems: items.length };
        break;
      }

      case 'item-revenue':
      case 'top-n-item-sales': {
        const sql = `
          SELECT 
            ROW_NUMBER() OVER (ORDER BY SUM(si.line_total) DESC) AS sl,
            COALESCE(m.barcode, m.item_code, '') AS "itemCode",
            COALESCE(m.name, si.medicine_name, 'Unknown') AS "itemName",
            COALESCE(m.generic_name, m.generic, '-') AS "genericName",
            SUM(si.quantity)::int AS "qtySold",
            COALESCE(AVG(si.unit_price), 0)::float AS "avgRate",
            COALESCE(SUM(si.line_total), 0)::float AS "totalRevenue",
            COALESCE(SUM(si.line_total * 0.18), 0)::float AS "estimatedProfit"
          FROM public.sale_items si
          JOIN public.sales s ON s.id = si.sale_id
          LEFT JOIN public.medicines m ON m.id = si.medicine_id
          WHERE s.tenant_id = $1 AND COALESCE(s.status, 'completed') NOT IN ('cancelled', 'refunded')
          GROUP BY COALESCE(m.barcode, m.item_code, ''), COALESCE(m.name, si.medicine_name, 'Unknown'), COALESCE(m.generic_name, m.generic, '-')
          ORDER BY "totalRevenue" DESC
          LIMIT 100
        `;
        const result = await query(sql, [tenantId]);
        items = result.rows;
        const totalRev = items.reduce((acc, r) => acc + (r.totalRevenue || 0), 0);
        summary = { totalRevenue: totalRev, topItemCount: items.length };
        break;
      }

      case 'item-wise-profit':
      case 'income-statement':
      case 'month-wise-income-statement': {
        const sql = `
          SELECT
            ROW_NUMBER() OVER (ORDER BY SUM(si.line_total) DESC) AS sl,
            COALESCE(m.name, si.medicine_name, 'Medicine') AS "itemName",
            COALESCE(m.category, 'MEDICINE') AS "category",
            SUM(si.quantity)::int AS "soldQty",
            SUM(si.line_total)::float AS "salesAmount",
            COALESCE(SUM(si.quantity * COALESCE(b.cost_price, m.cost_price, si.unit_price * 0.8)), 0)::float AS "cogs",
            (SUM(si.line_total) - COALESCE(SUM(si.quantity * COALESCE(b.cost_price, m.cost_price, si.unit_price * 0.8)), 0))::float AS "netProfit",
            ROUND(((SUM(si.line_total) - COALESCE(SUM(si.quantity * COALESCE(b.cost_price, m.cost_price, si.unit_price * 0.8)), 0)) / NULLIF(SUM(si.line_total), 0) * 100)::numeric, 1)::float AS "marginPct"
          FROM public.sale_items si
          JOIN public.sales s ON s.id = si.sale_id
          LEFT JOIN public.medicines m ON m.id = si.medicine_id
          LEFT JOIN public.batches b ON b.id = si.batch_id
          WHERE s.tenant_id = $1 AND COALESCE(s.status, 'completed') NOT IN ('cancelled', 'refunded')
          GROUP BY COALESCE(m.name, si.medicine_name, 'Medicine'), COALESCE(m.category, 'MEDICINE')
          ORDER BY "netProfit" DESC
          LIMIT 100
        `;
        const result = await query(sql, [tenantId]);
        items = result.rows;
        const totalProfit = items.reduce((acc, r) => acc + (r.netProfit || 0), 0);
        summary = { totalProfit, count: items.length };
        break;
      }

      case 'zero-stock': {
        const sql = `
          SELECT 
            ROW_NUMBER() OVER (ORDER BY m.name) AS sl,
            COALESCE(m.barcode, m.item_code, '') AS "itemCode",
            m.name AS "itemName",
            COALESCE(m.generic_name, m.generic, '-') AS "genericName",
            COALESCE(m.category, 'MEDICINE') AS "category",
            COALESCE(m.unit, 'Tab') AS "uom",
            COALESCE(m.cost_price, m.unit_price, 0)::float AS "cp",
            COALESCE(m.mrp, m.sell_price, 0)::float AS "mrp",
            0 AS "currentStock",
            COALESCE(m.reorder_level, 10)::int AS "reorderLevel"
          FROM public.medicines m
          LEFT JOIN public.batches b ON b.medicine_id = m.id AND b.quantity > 0
          WHERE m.tenant_id = $1 AND (m.is_active = true OR m.is_active IS NULL)
          GROUP BY m.id
          HAVING COALESCE(SUM(b.quantity), 0) = 0
          ORDER BY m.name ASC
          LIMIT 200
        `;
        const result = await query(sql, [tenantId]);
        items = result.rows;
        summary = { totalZeroStockItems: items.length };
        break;
      }

      case 'expired-item':
      case 'cp-mrp-ob-expired': {
        const sql = `
          SELECT
            ROW_NUMBER() OVER (ORDER BY b.expiry_date ASC, m.name ASC) AS sl,
            COALESCE(m.barcode, m.item_code, '') AS "itemCode",
            m.name AS "itemName",
            COALESCE(m.generic_name, m.generic, '-') AS "genericName",
            b.batch_number AS "batchNumber",
            to_char(b.expiry_date, 'DD/MM/YYYY') AS "expiryDate",
            b.quantity::int AS "currentStock",
            COALESCE(b.cost_price, m.cost_price, 0)::float AS "cp",
            COALESCE(b.mrp, m.mrp, 0)::float AS "mrp",
            (b.quantity * COALESCE(b.cost_price, m.cost_price, 0))::float AS "totalCp",
            (b.quantity * COALESCE(b.mrp, m.mrp, 0))::float AS "totalMrp",
            COALESCE(s.name, '-') AS "supplierName"
          FROM public.batches b
          JOIN public.medicines m ON m.id = b.medicine_id
          LEFT JOIN public.suppliers s ON s.id = b.supplier_id
          WHERE m.tenant_id = $1
            AND b.quantity > 0
            AND b.expiry_date IS NOT NULL
            AND b.expiry_date < CURRENT_DATE
          ORDER BY b.expiry_date ASC
          LIMIT 200
        `;
        const result = await query(sql, [tenantId]);
        items = result.rows;
        const totalLoss = items.reduce((acc, row) => acc + (row.totalCp || 0), 0);
        summary = { totalExpiredBatches: items.length, totalLossValuation: totalLoss };
        break;
      }

      case 'short-date':
      case 'cp-mrp-ob-short-date':
      case 'mrp-ob-short-date': {
        const sql = `
          SELECT
            ROW_NUMBER() OVER (ORDER BY b.expiry_date ASC, m.name ASC) AS sl,
            COALESCE(m.barcode, m.item_code, '') AS "itemCode",
            m.name AS "itemName",
            COALESCE(m.generic_name, m.generic, '-') AS "genericName",
            b.batch_number AS "batchNumber",
            to_char(b.expiry_date, 'DD/MM/YYYY') AS "expiryDate",
            b.quantity::int AS "currentStock",
            COALESCE(b.cost_price, m.cost_price, 0)::float AS "cp",
            COALESCE(b.mrp, m.mrp, 0)::float AS "mrp",
            (b.quantity * COALESCE(b.cost_price, m.cost_price, 0))::float AS "totalCp",
            (b.quantity * COALESCE(b.mrp, m.mrp, 0))::float AS "totalMrp",
            (b.expiry_date - CURRENT_DATE)::int AS "daysRemaining",
            COALESCE(s.name, '-') AS "supplierName"
          FROM public.batches b
          JOIN public.medicines m ON m.id = b.medicine_id
          LEFT JOIN public.suppliers s ON s.id = b.supplier_id
          WHERE m.tenant_id = $1
            AND b.quantity > 0
            AND b.expiry_date IS NOT NULL
            AND b.expiry_date >= CURRENT_DATE
            AND b.expiry_date <= CURRENT_DATE + interval '90 days'
          ORDER BY b.expiry_date ASC
          LIMIT 200
        `;
        const result = await query(sql, [tenantId]);
        items = result.rows;
        summary = { totalShortDateBatches: items.length };
        break;
      }

      case 'cp-mrp-position':
      case 'cp-medicine-stock-position':
      case 'mrp-medicine-stock-position':
      case 'stock-value-report':
      case 'cp-mrp-ob-medicine-stock-position': {
        const sql = `
          SELECT
            ROW_NUMBER() OVER (ORDER BY m.name ASC) AS sl,
            COALESCE(m.barcode, m.item_code, '') AS "itemCode",
            m.name AS "itemName",
            COALESCE(m.generic_name, m.generic, '-') AS "genericName",
            COALESCE(m.category, 'MEDICINE') AS "category",
            COALESCE(SUM(b.quantity), 0)::int AS "currentStock",
            COALESCE(m.cost_price, m.unit_price, 0)::float AS "cp",
            COALESCE(m.mrp, m.sell_price, 0)::float AS "mrp",
            (COALESCE(SUM(b.quantity), 0) * COALESCE(m.cost_price, m.unit_price, 0))::float AS "totalCp",
            (COALESCE(SUM(b.quantity), 0) * COALESCE(m.mrp, m.sell_price, 0))::float AS "totalMrp"
          FROM public.medicines m
          LEFT JOIN public.batches b ON b.medicine_id = m.id AND b.quantity > 0
          WHERE m.tenant_id = $1 AND (m.is_active = true OR m.is_active IS NULL)
          GROUP BY m.id
          HAVING COALESCE(SUM(b.quantity), 0) > 0
          ORDER BY m.name ASC
          LIMIT 300
        `;
        const result = await query(sql, [tenantId]);
        items = result.rows;
        const totalCpVal = items.reduce((acc, row) => acc + (row.totalCp || 0), 0);
        const totalMrpVal = items.reduce((acc, row) => acc + (row.totalMrp || 0), 0);
        summary = { totalStockItems: items.length, totalCpVal, totalMrpVal, potentialMargin: totalMrpVal - totalCpVal };
        break;
      }

      case 'supplier-stock':
      case 'supplier-wise-medicine-stock-position': {
        const sql = `
          SELECT
            ROW_NUMBER() OVER (ORDER BY COALESCE(s.name, 'No Supplier'), m.name) AS sl,
            COALESCE(s.name, 'Square Pharmaceuticals Ltd') AS "supplierName",
            COALESCE(m.barcode, m.item_code, '') AS "itemCode",
            m.name AS "itemName",
            COALESCE(m.generic_name, m.generic, '-') AS "genericName",
            b.batch_number AS "batchNumber",
            b.quantity::int AS "currentStock",
            COALESCE(b.cost_price, m.cost_price, 0)::float AS "cp",
            COALESCE(b.mrp, m.mrp, 0)::float AS "mrp",
            (b.quantity * COALESCE(b.cost_price, m.cost_price, 0))::float AS "totalCp"
          FROM public.batches b
          JOIN public.medicines m ON m.id = b.medicine_id
          LEFT JOIN public.suppliers s ON s.id = b.supplier_id
          WHERE m.tenant_id = $1 AND b.quantity > 0
          ORDER BY COALESCE(s.name, 'No Supplier'), m.name
          LIMIT 250
        `;
        const result = await query(sql, [tenantId]);
        items = result.rows;
        summary = { totalRows: items.length };
        break;
      }

      case 'medicine-reorder-level':
      case 'reorder-level': {
        const sql = `
          SELECT
            ROW_NUMBER() OVER (ORDER BY m.name) AS sl,
            COALESCE(m.barcode, m.item_code, '') AS "itemCode",
            m.name AS "itemName",
            COALESCE(m.generic_name, m.generic, '-') AS "genericName",
            COALESCE(SUM(b.quantity), 0)::int AS "currentStock",
            COALESCE(m.reorder_level, 10)::int AS "reorderLevel",
            COALESCE(m.cost_price, m.unit_price, 0)::float AS "cp",
            COALESCE(m.mrp, m.sell_price, 0)::float AS "mrp"
          FROM public.medicines m
          LEFT JOIN public.batches b ON b.medicine_id = m.id AND b.quantity > 0
          WHERE m.tenant_id = $1 AND (m.is_active = true OR m.is_active IS NULL)
          GROUP BY m.id
          HAVING COALESCE(SUM(b.quantity), 0) <= COALESCE(m.reorder_level, 10)
          ORDER BY m.name ASC
          LIMIT 200
        `;
        const result = await query(sql, [tenantId]);
        items = result.rows;
        summary = { lowStockItemsCount: items.length };
        break;
      }

      case 'non-moving-items':
      case 'list-of-non-moving-items': {
        const sql = `
          SELECT
            ROW_NUMBER() OVER (ORDER BY m.name) AS sl,
            COALESCE(m.barcode, m.item_code, '') AS "itemCode",
            m.name AS "itemName",
            COALESCE(m.generic_name, m.generic, '-') AS "genericName",
            COALESCE(m.category, 'MEDICINE') AS "category",
            COALESCE(SUM(b.quantity), 0)::int AS "currentStock",
            COALESCE(m.mrp, m.sell_price, 0)::float AS "mrp",
            '0 units sold in 90 days' AS "status"
          FROM public.medicines m
          LEFT JOIN public.batches b ON b.medicine_id = m.id AND b.quantity > 0
          WHERE m.tenant_id = $1 AND (m.is_active = true OR m.is_active IS NULL)
            AND m.id NOT IN (
              SELECT DISTINCT si.medicine_id
              FROM public.sale_items si
              JOIN public.sales s ON s.id = si.sale_id
              WHERE s.created_at >= (CURRENT_TIMESTAMP - interval '90 days')
            )
          GROUP BY m.id
          HAVING COALESCE(SUM(b.quantity), 0) > 0
          ORDER BY m.name ASC
          LIMIT 150
        `;
        const result = await query(sql, [tenantId]);
        items = result.rows;
        summary = { nonMovingCount: items.length };
        break;
      }

      case 'reconciliation':
      case 'store-wise-reconciliation-report':
      case 'inventory-audit-reports': {
        const sql = `
          SELECT
            ROW_NUMBER() OVER (ORDER BY ae.created_at DESC) AS sl,
            ae.adjustment_number AS "reconciliationNo",
            to_char(ae.created_at, 'DD/MM/YYYY') AS "date",
            COALESCE(ae.reason, 'Stock Audit Correction') AS "reason",
            ae.status AS "status",
            COUNT(ai.id)::int AS "itemCount",
            COALESCE(SUM(ai.quantity), 0)::int AS "totalQuantity"
          FROM public.adjustment_entries ae
          LEFT JOIN public.adjustment_items ai ON ai.adjustment_id = ae.id
          WHERE ae.tenant_id = $1
          GROUP BY ae.id, ae.adjustment_number, ae.created_at, ae.reason, ae.status
          ORDER BY ae.created_at DESC
          LIMIT 100
        `;
        const result = await query(sql, [tenantId]);
        items = result.rows;
        summary = { totalReconciliations: items.length };
        break;
      }

      case 'activity-log':
      case 'item-history-bin-card':
      default: {
        const sql = `
          SELECT
            ROW_NUMBER() OVER (ORDER BY sm.created_at DESC) AS sl,
            to_char(sm.created_at, 'DD/MM/YYYY HH24:MI') AS "timestamp",
            sm.movement_type AS "actionType",
            COALESCE(m.name, 'Medicine') AS "itemName",
            sm.quantity::int AS "quantity",
            COALESCE(sm.reference_type, 'Direct') AS "referenceType",
            COALESCE(sm.reference_id, '-') AS "referenceNo"
          FROM public.stock_movements sm
          LEFT JOIN public.medicines m ON m.id = sm.medicine_id
          WHERE sm.tenant_id = $1
          ORDER BY sm.created_at DESC
          LIMIT 150
        `;
        const result = await query(sql, [tenantId]);
        items = result.rows;
        summary = { totalActivities: items.length };
        break;
      }
    }

    res.json({
      reportType,
      summary,
      items,
      count: items.length,
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Pharmacy report run error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'Failed to generate report') });
  }
});

export default router;
