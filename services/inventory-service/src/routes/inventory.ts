import { Router } from 'express';
import { query } from '../../common/src/db.js';
import { getCachedJson, setCachedJson } from '../../common/src/redis.js';
import { authenticateToken, AuthenticatedRequest } from '../../common/src/middleware.js';

export const inventoryRouter = Router();

inventoryRouter.use(authenticateToken);

/**
 * GET /api/inventory/locations - List active branch stores
 */
inventoryRouter.get('/locations', async (req: AuthenticatedRequest, res) => {
  try {
    const tenantId = req.tenantId || req.user?.tenant_id;
    const cacheKey = `locations:${tenantId || 'global'}`;

    // Try cache first
    const cached = await getCachedJson(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const sql = `
      SELECT id, name, code, is_active, tenant_id 
      FROM locations 
      WHERE is_active = true 
      ${tenantId ? 'AND (tenant_id = $1 OR tenant_id IS NULL)' : ''}
      ORDER BY name ASC
    `;
    const params = tenantId ? [tenantId] : [];
    const result = await query(sql, params);

    // Cache locations for 10 minutes
    await setCachedJson(cacheKey, result.rows, 600);

    res.json(result.rows);
  } catch (error: any) {
    console.error('[InventoryService Error] getLocations:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch locations' });
  }
});

/**
 * GET /api/inventory/batches - Search and list active batches by branch/store
 */
inventoryRouter.get('/batches', async (req: AuthenticatedRequest, res) => {
  try {
    const tenantId = req.tenantId || req.user?.tenant_id;
    const locationId = (req.query.location_id as string) || req.branchId;
    const availableOnly = req.query.available_only !== 'false';

    let sql = `
      SELECT 
        b.id,
        b.batch_number,
        b.expiry_date,
        b.quantity,
        b.mrp,
        b.trade_price as cp,
        b.location_id,
        m.id as medicine_id,
        m.name as medicine_name,
        m.generic_name,
        m.category,
        m.barcode,
        l.name as location_name
      FROM batches b
      JOIN medicines m ON b.medicine_id = m.id
      JOIN locations l ON b.location_id = l.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (tenantId) {
      params.push(tenantId);
      sql += ` AND (b.tenant_id = $${params.length} OR b.tenant_id IS NULL)`;
    }

    if (locationId) {
      params.push(locationId);
      sql += ` AND b.location_id = $${params.length}`;
    }

    if (availableOnly) {
      sql += ` AND b.quantity > 0`;
    }

    sql += ` ORDER BY m.name ASC, b.expiry_date ASC LIMIT 500`;

    const result = await query(sql, params);

    const formatted = result.rows.map((row) => ({
      id: row.id,
      batch_number: row.batch_number,
      expiry_date: row.expiry_date,
      quantity: row.quantity,
      mrp: Number(row.mrp || 0),
      cp: Number(row.cp || 0),
      location_id: row.location_id,
      location_name: row.location_name,
      medicines: {
        id: row.medicine_id,
        name: row.medicine_name,
        generic_name: row.generic_name,
        category: row.category,
        barcode: row.barcode,
      },
    }));

    res.json(formatted);
  } catch (error: any) {
    console.error('[InventoryService Error] getBatches:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch inventory batches' });
  }
});
