import express from 'express';
import { query } from '../config/database.js';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import { getReqTenantId } from '../lib/tenant-scope.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import { getInventorySchemaCapabilities } from '../lib/inventory-schema-capabilities.js';
import {
  searchLiveMedex,
  saveToMasterCatalog,
  syncMedicineToTenant,
  type ScrapedMedicine,
} from '../lib/medex-scraper.js';
import { BANGLADESH_ESSENTIAL_MEDICINES } from '../lib/medex-essential-data.js';

const router = express.Router();
router.use(...authenticateWithTenant);

let tableChecked = false;
async function ensureMasterCatalogTable() {
  if (tableChecked) return;
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS public.medex_master_catalog (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        medex_id VARCHAR(64) UNIQUE,
        brand_name TEXT NOT NULL,
        generic_name TEXT,
        strength TEXT,
        dosage_form TEXT,
        manufacturer TEXT,
        unit_price NUMERIC(12, 2) DEFAULT 0.00,
        strip_price NUMERIC(12, 2) DEFAULT 0.00,
        trade_price NUMERIC(12, 2) DEFAULT 0.00,
        pack_size TEXT,
        category TEXT DEFAULT 'Allopathic',
        medex_url TEXT,
        image_url TEXT,
        item_code VARCHAR(64),
        is_verified BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_medex_brand_name ON public.medex_master_catalog (brand_name);
      CREATE INDEX IF NOT EXISTS idx_medex_generic_name ON public.medex_master_catalog (generic_name);
      CREATE INDEX IF NOT EXISTS idx_medex_manufacturer ON public.medex_master_catalog (manufacturer);
      CREATE INDEX IF NOT EXISTS idx_medex_dosage_form ON public.medex_master_catalog (dosage_form);
    `);
    // Heal catalog tables created by older builds that lack newer columns.
    await query(`
      ALTER TABLE public.medex_master_catalog
        ADD COLUMN IF NOT EXISTS medex_id VARCHAR(64),
        ADD COLUMN IF NOT EXISTS generic_name TEXT,
        ADD COLUMN IF NOT EXISTS strength TEXT,
        ADD COLUMN IF NOT EXISTS dosage_form TEXT,
        ADD COLUMN IF NOT EXISTS manufacturer TEXT,
        ADD COLUMN IF NOT EXISTS unit_price NUMERIC(12, 2) DEFAULT 0.00,
        ADD COLUMN IF NOT EXISTS strip_price NUMERIC(12, 2) DEFAULT 0.00,
        ADD COLUMN IF NOT EXISTS trade_price NUMERIC(12, 2) DEFAULT 0.00,
        ADD COLUMN IF NOT EXISTS pack_size TEXT,
        ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'Allopathic',
        ADD COLUMN IF NOT EXISTS medex_url TEXT,
        ADD COLUMN IF NOT EXISTS image_url TEXT,
        ADD COLUMN IF NOT EXISTS item_code VARCHAR(64),
        ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()
    `);

    const countRes = await query(`SELECT COUNT(*) AS total FROM public.medex_master_catalog`);
    const count = parseInt(countRes.rows[0]?.total || '0', 10);
    if (count === 0 && Array.isArray(BANGLADESH_ESSENTIAL_MEDICINES) && BANGLADESH_ESSENTIAL_MEDICINES.length > 0) {
      for (const med of BANGLADESH_ESSENTIAL_MEDICINES) {
        await saveToMasterCatalog(med).catch(() => {});
      }
    }
    tableChecked = true;
  } catch (err) {
    console.error('Failed in ensureMasterCatalogTable:', err);
  }
}

/**
 * GET /api/inventory/medex-catalog
 * Search the pre-seeded MedEx Master Catalog
 */
router.get('/', async (req, res) => {
  try {
    await ensureMasterCatalogTable();
    let tenantId: string | undefined = req.tenantId;
    if (!tenantId) {
      try {
        const defTenant = await query(`SELECT id FROM public.tenants LIMIT 1`);
        tenantId = defTenant.rows[0]?.id ?? undefined;
      } catch {
        tenantId = undefined;
      }
    }

    const search = ((req.query.search || req.query.query || '') as string).trim();
    const dosageForm = ((req.query.dosage_form || '') as string).trim();
    const page = Math.max(1, parseInt((req.query.page as string) || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt((req.query.limit as string) || '50', 10)));
    const offset = (page - 1) * limit;

    const conditions: string[] = ['1=1'];
    const countParams: any[] = [];
    let paramIndex = 1;

    if (search) {
      conditions.push(`(
        c.brand_name ILIKE $${paramIndex} OR
        c.generic_name ILIKE $${paramIndex} OR
        c.manufacturer ILIKE $${paramIndex} OR
        c.strength ILIKE $${paramIndex} OR
        c.item_code ILIKE $${paramIndex}
      )`);
      countParams.push(`%${search}%`);
      paramIndex++;
    }

    if (dosageForm && dosageForm !== 'ALL') {
      conditions.push(`c.dosage_form ILIKE $${paramIndex}`);
      countParams.push(`%${dosageForm}%`);
      paramIndex++;
    }

    const whereClause = conditions.join(' AND ');

    // Get total count
    const countSql = `SELECT COUNT(*) AS total FROM public.medex_master_catalog c WHERE ${whereClause}`;
    const countRes = await query(countSql, countParams);
    const total = parseInt(countRes.rows[0]?.total || '0', 10);

    // Get paginated items with in_store status check for this tenant
    const caps = await getInventorySchemaCapabilities();
    const dataParams = [...countParams];
    dataParams.push(tenantId);
    const tenantParamIdx = paramIndex++;
    dataParams.push(limit);
    const limitParamIdx = paramIndex++;
    dataParams.push(offset);
    const offsetParamIdx = paramIndex++;

    const dataSql = `
      SELECT 
        c.id,
        c.medex_id,
        c.brand_name,
        c.generic_name,
        c.strength,
        c.dosage_form,
        c.manufacturer,
        c.unit_price,
        c.strip_price,
        c.trade_price,
        c.pack_size,
        c.category,
        c.medex_url,
        c.image_url,
        c.item_code,
        c.is_verified,
        c.created_at,
        c.updated_at,
        CASE WHEN m.id IS NOT NULL THEN true ELSE false END AS in_store,
        m.id AS store_medicine_id,
        m.trade_price AS store_cost_price,
        m.mrp AS store_mrp,
        COALESCE(stk.total_stock, 0) AS current_stock
      FROM public.medex_master_catalog c
      LEFT JOIN LATERAL (
        SELECT m.id, ${caps.medicinesTradeExpr} AS trade_price, m.mrp
        FROM public.medicines m
        WHERE lower(trim(m.name)) = lower(trim(c.brand_name))
          AND ($${tenantParamIdx}::uuid IS NULL OR m.tenant_id = $${tenantParamIdx}::uuid)
        LIMIT 1
      ) m ON true
      LEFT JOIN (
        SELECT medicine_id, SUM(balance_qty) AS total_stock
        FROM public.edi_itemstock_dtl
        WHERE status = 1
        GROUP BY medicine_id
      ) stk ON stk.medicine_id = m.id
      WHERE ${whereClause}
      ORDER BY c.brand_name ASC
      LIMIT $${limitParamIdx} OFFSET $${offsetParamIdx}
    `;

    let rows: any[];
    try {
      rows = (await query(dataSql, dataParams)).rows;
    } catch (joinErr) {
      // Store/stock join depends on tenant schema (migrations 080/084/096). Never let it
      // hide the catalog itself — log the real cause and return catalog rows without store status.
      console.error('[medex-catalog] store/stock join failed, returning catalog only:', joinErr);
      const fallbackParams = [...countParams, limit, offset];
      const fallbackSql = `
        SELECT c.*,
          false AS in_store,
          NULL::uuid AS store_medicine_id,
          NULL::numeric AS store_cost_price,
          NULL::numeric AS store_mrp,
          0 AS current_stock
        FROM public.medex_master_catalog c
        WHERE ${whereClause}
        ORDER BY c.brand_name ASC
        LIMIT $${countParams.length + 1} OFFSET $${countParams.length + 2}
      `;
      rows = (await query(fallbackSql, fallbackParams)).rows;
    }

    return res.json({
      success: true,
      data: rows,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Failed in GET /api/inventory/medex-catalog:', error);
    return res.status(500).json({ success: false, message: getSafeErrorMessage(error) });
  }
});

/**
 * GET /api/inventory/medex-catalog/live-search
 * Searches live MedEx website in real-time if a medicine isn't in master catalog
 */
router.get('/live-search', async (req, res) => {
  try {
    const q = ((req.query.q || req.query.query || req.query.search || '') as string).trim();
    if (!q || q.length < 2) {
      return res.status(400).json({ success: false, message: 'Search query must be at least 2 characters' });
    }

    const liveResults = await searchLiveMedex(q);

    // Save found results to master catalog in background for caching
    for (const med of liveResults) {
      saveToMasterCatalog(med).catch(() => {});
    }

    return res.json({
      success: true,
      data: liveResults,
      count: liveResults.length,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: getSafeErrorMessage(error) });
  }
});

/**
 * POST /api/inventory/medex-catalog/import
 * Bulk or single import MedEx catalog medicines into tenant's public.medicines
 */
router.post('/import', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { medex_ids, select_all_top } = req.body;

    let itemsToImport: ScrapedMedicine[] = [];

    if (select_all_top) {
      const topRes = await query(
        `SELECT * FROM public.medex_master_catalog ORDER BY id ASC LIMIT 100`
      );
      itemsToImport = topRes.rows;
    } else if (Array.isArray(medex_ids) && medex_ids.length > 0) {
      const placeholders = medex_ids.map((_, i) => `$${i + 1}`).join(',');
      const rowsRes = await query(
        `SELECT * FROM public.medex_master_catalog WHERE medex_id IN (${placeholders}) OR id::text IN (${placeholders})`,
        medex_ids
      );
      itemsToImport = rowsRes.rows;
    } else {
      return res.status(400).json({ success: false, message: 'Please provide medex_ids array or select_all_top: true' });
    }

    const imported: any[] = [];
    const errors: any[] = [];

    for (const item of itemsToImport) {
      try {
        const synced = await syncMedicineToTenant(item, tenantId);
        imported.push({ ...synced, brand_name: item.brand_name });
      } catch (err: any) {
        errors.push({ brand_name: item.brand_name, error: err.message });
      }
    }

    return res.json({
      success: true,
      message: `Successfully imported ${imported.length} medicines into your store catalog.`,
      importedCount: imported.length,
      imported,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: getSafeErrorMessage(error) });
  }
});

/**
 * POST /api/inventory/medex-catalog/ready-stock
 * Add a medicine directly into active inventory with batch and opening stock quantity
 */
router.post('/ready-stock', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const {
      medex_id,
      catalog_id,
      medicine_id,
      location_id,
      quantity,
      batch_number,
      expiry_date,
      cost_price,
      sell_price,
    } = req.body;

    const qty = Number(quantity);
    if (!qty || qty <= 0) {
      return res.status(400).json({ success: false, message: 'Quantity must be greater than 0' });
    }

    // Resolve store location
    let targetLocationId = location_id;
    if (!targetLocationId) {
      const locRes = await query(
        `SELECT id FROM public.locations WHERE tenant_id = $1 AND is_active = true ORDER BY created_at ASC LIMIT 1`,
        [tenantId]
      );
      targetLocationId = locRes.rows[0]?.id;
    }

    if (!targetLocationId) {
      return res.status(400).json({ success: false, message: 'No active pharmacy store/location found. Please configure a store location first.' });
    }

    let targetMed: ScrapedMedicine | null = null;

    if (medex_id || catalog_id) {
      const catRes = await query(
        `SELECT * FROM public.medex_master_catalog WHERE medex_id = $1 OR id::text = $2 LIMIT 1`,
        [medex_id || '', catalog_id || '']
      );
      if (catRes.rows.length > 0) {
        targetMed = catRes.rows[0];
      }
    } else if (medicine_id) {
      const caps = await getInventorySchemaCapabilities();
      const medRes = await query(
        `SELECT m.name AS brand_name, m.generic_name, m.dosage_form, m.strength, m.manufacturer, m.mrp AS unit_price, ${caps.medicinesTradeExpr} AS trade_price, m.item_code
         FROM public.medicines m WHERE m.id = $1 AND m.tenant_id = $2 LIMIT 1`,
        [medicine_id, tenantId]
      );
      if (medRes.rows.length > 0) {
        targetMed = medRes.rows[0];
      }
    }

    if (!targetMed) {
      return res.status(404).json({ success: false, message: 'Medicine product not found in MedEx catalog or store medicines' });
    }

    const batchNo = (batch_number || '').trim() || `B${Date.now().toString().slice(-6)}`;
    const expDate = expiry_date || '2028-12-31';
    const finalMrp = sell_price !== undefined ? Number(sell_price) : (targetMed.unit_price || 0);
    const finalCost = cost_price !== undefined ? Number(cost_price) : (targetMed.trade_price || Number((finalMrp * 0.892).toFixed(2)));

    // Sync medicine and insert batch stock
    const syncRes = await syncMedicineToTenant(targetMed, tenantId, {
      locationId: targetLocationId,
      quantity: qty,
      batchNumber: batchNo,
      expiryDate: expDate,
      costPrice: finalCost,
      sellPrice: finalMrp,
    });

    return res.json({
      success: true,
      message: `Stock for ${targetMed.brand_name} (${qty} units) successfully added to store!`,
      data: {
        medicineId: syncRes.medicineId,
        brandName: targetMed.brand_name,
        quantity: qty,
        batchNumber: batchNo,
        expiryDate: expDate,
        costPrice: finalCost,
        sellPrice: finalMrp,
        locationId: targetLocationId,
      },
    });
  } catch (error) {
    console.error('Failed in /api/inventory/medex-catalog/ready-stock:', error);
    // Staff-only endpoint: surface the concrete cause so stock setup failures are actionable.
    const detail = error instanceof Error ? error.message : String(error);
    return res.status(500).json({ success: false, message: `Failed to add stock: ${detail}` });
  }
});

export default router;
