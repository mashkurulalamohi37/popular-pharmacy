import express from 'express';
import { query, getClient } from '../config/database.js';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import { getReqTenantId, pushTenantFilter, assertRowInTenant, assertLocationInTenant, assertMedicineInTenant } from '../lib/tenant-scope.js';
import { assertPlanAllowsLocation } from '../lib/tenant-context.js';
import { getPlan } from '../lib/subscription-plans.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import { v4 as uuidv4 } from 'uuid';
import { validateProductClassificationChain } from './product-classification.js';
import { getInventorySchemaCapabilities } from '../lib/inventory-schema-capabilities.js';

const router = express.Router();
router.use(...authenticateWithTenant);

let medicinesHasItemPkNoCache: boolean | null = null;

async function medicinesHasItemPkNoColumn(): Promise<boolean> {
  if (medicinesHasItemPkNoCache !== null) return medicinesHasItemPkNoCache;
  const r = await query(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'medicines' AND column_name = 'item_pk_no'
    ) AS ok`
  );
  medicinesHasItemPkNoCache = Boolean(r.rows[0]?.ok);
  return medicinesHasItemPkNoCache;
}

/** Join medicines to edi_itemstock_dtl (alias eisd). Uses item_pk_no when migration 024 has run; otherwise barcode. */
async function joinMedicinesToEdiDtlSql(medicineTableAlias: string): Promise<string> {
  if (await medicinesHasItemPkNoColumn()) {
    return `INNER JOIN public.medicines ${medicineTableAlias} ON ${medicineTableAlias}.item_pk_no = eisd.item_pk_no`;
  }
  return `INNER JOIN public.medicines ${medicineTableAlias} ON ${medicineTableAlias}.barcode IS NOT NULL AND eisd.item_barcode IS NOT NULL AND ${medicineTableAlias}.barcode = eisd.item_barcode`;
}

// Get batches for POS/inventory (combining old batches table and new edi_itemstock_dtl)
router.get('/batches', async (req, res) => {
  try {
    // Single source of truth: public.batches.
    //
    // Migration 079_consolidate_stock_to_batches consolidated all stock into
    // public.batches and added a UNIQUE (medicine_id, batch_number,
    // expiry_date, location_id) index so duplicates cannot reappear. We do
    // NOT UNION with edi_itemstock_dtl anymore -- that table is now a
    // legacy mirror, kept in sync by write paths but not used for reads
    // (read it caused the "same batch appears twice with different MRPs"
    // problem the user reported).
    const { quantity_gt, expiry_date_gte, order, medicine_id, location_id, approved_only } =
      req.query;

    const tenantId = getReqTenantId(req);
    const where: string[] = ['b.quantity > 0'];
    const params: any[] = [];
    params.push(tenantId);
    where.push(`m.tenant_id = $${params.length}`);

    if (approved_only === 'true') {
      where.push('m.approved IS TRUE');
    }

    if (medicine_id) {
      params.push(medicine_id);
      where.push(`m.id = $${params.length}`);
    }
    if (location_id) {
      params.push(location_id);
      where.push(`b.location_id = $${params.length}`);
    }
    if (quantity_gt !== undefined) {
      params.push(quantity_gt);
      where.push(`b.quantity > $${params.length}`);
    }
    if (expiry_date_gte) {
      params.push(expiry_date_gte);
      where.push(`b.expiry_date >= $${params.length}`);
    }

    const orderDir =
      order === 'expiry_date' && req.query.orderDir === 'desc' ? 'DESC' : 'ASC';

    const caps = await getInventorySchemaCapabilities();

    const sql = `
      SELECT
        b.id::text          AS id,
        b.batch_number,
        b.expiry_date,
        ${caps.batchesPriceExpr} AS trade_price,
        b.mrp::double precision,
        b.quantity::double precision,
        m.id                AS medicine_id,
        b.location_id,
        json_build_object(
          'id', m.id,
          'name', m.name,
          'generic_name', m.generic_name,
          'barcode', m.barcode,
          'unit', m.unit,
          'category', m.category,
          'reorder_level', m.reorder_level,
          'manufacturer', m.manufacturer
        )                   AS medicines,
        'batches'           AS source
      FROM public.batches b
      INNER JOIN public.medicines m ON m.id = b.medicine_id
      WHERE (m.is_active = true OR m.is_active IS NULL)
        AND ${where.join(' AND ')}
      ORDER BY b.expiry_date ${orderDir} NULLS LAST, b.batch_number ASC
    `;

    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('Get batches error:', error);
    if (message.includes('does not exist')) {
      return res.json([]);
    }
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get locations
// - Default: returns only active locations (for dropdowns in forms)
// - active_only=false: explicitly returns all locations (for master data management)
router.get('/locations', async (req, res) => {
  try {
    console.log('📍 GET /locations - Request received');
    const { active_only } = req.query;
    const filterActive = active_only !== 'false';
    const tenantId = req.tenantId!;
    const conditions: string[] = ['tenant_id = $1'];
    const params: unknown[] = [tenantId];
    if (filterActive) {
      conditions.push('is_active = true');
    }
    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    console.log('📍 GET /locations - Executing query with filterActive:', filterActive);
    const result = await query(
      `SELECT * FROM public.locations ${whereClause} ORDER BY name`,
      params
    );
    console.log('📍 GET /locations - Query successful, returning', result.rows.length, 'locations');
    res.json(result.rows);
  } catch (error) {
    console.error('❌ Get locations error:', error);
    if (error instanceof Error) {
      console.error('Error stack:', error.stack);
    }
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Create location/store
router.post('/locations', async (req, res) => {
  try {
    const { name, address, phone } = req.body;
    const tenantId = req.tenantId!;

    if (!name) {
      return res.status(400).json({ error: 'Name is required' });
    }

    const tenant = await query('SELECT plan_code FROM public.tenants WHERE id = $1', [tenantId]);
    const plan = await getPlan(String(tenant.rows[0]?.plan_code || 'trial'));
    if (plan) {
      await assertPlanAllowsLocation(tenantId, plan);
    }

    const locationId = uuidv4();
    const result = await query(
      `INSERT INTO public.locations (id, name, address, phone, is_active, tenant_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, true, $5, now(), now())
       RETURNING *`,
      [locationId, name, address || null, phone || null, tenantId]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Create location error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Update location/store
router.patch('/locations', async (req, res) => {
  try {
    const { id, name, address, phone, is_active } = req.body;
    const tenantId = req.tenantId!;

    if (!id) {
      return res.status(400).json({ error: 'ID is required' });
    }

    const updates: string[] = [];
    const params: unknown[] = [];
    let paramCount = 1;

    if (name !== undefined) {
      updates.push(`name = $${paramCount}`);
      params.push(name);
      paramCount++;
    }
    if (address !== undefined) {
      updates.push(`address = $${paramCount}`);
      params.push(address);
      paramCount++;
    }
    if (phone !== undefined) {
      updates.push(`phone = $${paramCount}`);
      params.push(phone);
      paramCount++;
    }
    if (is_active !== undefined) {
      updates.push(`is_active = $${paramCount}`);
      params.push(is_active);
      paramCount++;
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    updates.push(`updated_at = now()`);
    params.push(id);
    params.push(tenantId);

    const result = await query(
      `UPDATE public.locations 
       SET ${updates.join(', ')}
       WHERE id = $${paramCount} AND tenant_id = $${paramCount + 1}
       RETURNING *`,
      params
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Location not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Update location error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Delete location/store (soft delete by setting is_active to false)
router.delete('/locations', async (req, res) => {
  try {
    const { id } = req.query;

    if (!id) {
      return res.status(400).json({ error: 'ID is required' });
    }

    // Soft delete by setting is_active to false
    const result = await query(
      `UPDATE public.locations 
       SET is_active = false, updated_at = now()
       WHERE id = $1 AND tenant_id = $2
       RETURNING *`,
      [id, req.tenantId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Location not found' });
    }

    res.json({ message: 'Location deleted successfully', data: result.rows[0] });
  } catch (error) {
    console.error('Delete location error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// --- Rack master ---
router.get('/racks', async (req, res) => {
  try {
    const { search, active_only } = req.query;
    const tenantId = getReqTenantId(req);
    let sql = `
      SELECT id, name, code, notes, is_active, created_at, updated_at
      FROM public.racks
      WHERE tenant_id = $1
    `;
    const params: any[] = [tenantId];
    let n = 2;
    if (active_only !== 'false') {
      sql += ` AND is_active = true`;
    }
    if (search && String(search).trim()) {
      sql += ` AND (name ILIKE $${n} OR COALESCE(code,'') ILIKE $${n})`;
      params.push(`%${String(search).trim()}%`);
      n++;
    }
    sql += ` ORDER BY lower(trim(name))`;
    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Get racks error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/racks', async (req, res) => {
  try {
    const { name, code, notes } = req.body;
    const tenantId = getReqTenantId(req);
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Rack name is required' });
    }
    const result = await query(
      `INSERT INTO public.racks (name, code, notes, is_active, tenant_id, created_at, updated_at)
       VALUES ($1, $2, $3, true, $4, now(), now())
       RETURNING *`,
      [String(name).trim(), code?.trim() || null, notes?.trim() || null, tenantId]
    );
    res.status(201).json(result.rows[0]);
  } catch (error: any) {
    console.error('Create rack error:', error);
    if (error.code === '23505') {
      return res.status(400).json({ error: 'A rack with this name already exists' });
    }
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.patch('/racks/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, code, notes, is_active } = req.body;
    const updates: string[] = [];
    const params: any[] = [];
    let c = 1;
    if (name !== undefined) {
      updates.push(`name = $${c}`);
      params.push(String(name).trim());
      c++;
    }
    if (code !== undefined) {
      updates.push(`code = $${c}`);
      params.push(code);
      c++;
    }
    if (notes !== undefined) {
      updates.push(`notes = $${c}`);
      params.push(notes);
      c++;
    }
    if (is_active !== undefined) {
      updates.push(`is_active = $${c}`);
      params.push(is_active);
      c++;
    }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }
    updates.push(`updated_at = now()`);
    params.push(id);
    params.push(getReqTenantId(req));
    const result = await query(
      `UPDATE public.racks SET ${updates.join(', ')} WHERE id = $${c} AND tenant_id = $${c + 1} RETURNING *`,
      params
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Rack not found' });
    }
    res.json(result.rows[0]);
  } catch (error: any) {
    console.error('Update rack error:', error);
    if (error.code === '23505') {
      return res.status(400).json({ error: 'A rack with this name already exists' });
    }
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.delete('/racks/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await query(
      `UPDATE public.racks SET is_active = false, updated_at = now() WHERE id = $1 AND tenant_id = $2 RETURNING id, name`,
      [id, getReqTenantId(req)]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Rack not found' });
    }
    res.json({ message: 'Rack deactivated', data: result.rows[0] });
  } catch (error) {
    console.error('Delete rack error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// --- Pharma manufacturers master ---
router.get('/pharma-manufacturers', async (req, res) => {
  try {
    const { search, active_only } = req.query;
    const tenantId = getReqTenantId(req);
    let sql = `
      SELECT id, name, is_active, created_at, updated_at
      FROM public.pharma_manufacturers
      WHERE tenant_id = $1
    `;
    const params: any[] = [tenantId];
    let n = 2;
    if (active_only !== 'false') {
      sql += ` AND is_active = true`;
    }
    if (search && String(search).trim()) {
      sql += ` AND name ILIKE $${n}`;
      params.push(`%${String(search).trim()}%`);
      n++;
    }
    sql += ` ORDER BY lower(trim(name))`;
    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Get pharma manufacturers error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/pharma-manufacturers', async (req, res) => {
  try {
    const { name } = req.body;
    const tenantId = getReqTenantId(req);
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Manufacturer name is required' });
    }
    const result = await query(
      `INSERT INTO public.pharma_manufacturers (name, is_active, tenant_id, created_at, updated_at)
       VALUES ($1, true, $2, now(), now())
       RETURNING *`,
      [String(name).trim(), tenantId]
    );
    res.status(201).json(result.rows[0]);
  } catch (error: any) {
    console.error('Create manufacturer error:', error);
    if (error.code === '23505') {
      return res.status(400).json({ error: 'This manufacturer already exists' });
    }
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.patch('/pharma-manufacturers/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, is_active } = req.body;
    const updates: string[] = [];
    const params: any[] = [];
    let c = 1;
    if (name !== undefined) {
      updates.push(`name = $${c}`);
      params.push(String(name).trim());
      c++;
    }
    if (is_active !== undefined) {
      updates.push(`is_active = $${c}`);
      params.push(is_active);
      c++;
    }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }
    updates.push(`updated_at = now()`);
    params.push(id);
    params.push(getReqTenantId(req));
    const result = await query(
      `UPDATE public.pharma_manufacturers SET ${updates.join(', ')} WHERE id = $${c} AND tenant_id = $${c + 1} RETURNING *`,
      params
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Manufacturer not found' });
    }
    res.json(result.rows[0]);
  } catch (error: any) {
    console.error('Update manufacturer error:', error);
    if (error.code === '23505') {
      return res.status(400).json({ error: 'This manufacturer name already exists' });
    }
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.delete('/pharma-manufacturers/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await query(
      `UPDATE public.pharma_manufacturers SET is_active = false, updated_at = now() WHERE id = $1 AND tenant_id = $2 RETURNING id, name`,
      [id, getReqTenantId(req)]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Manufacturer not found' });
    }
    res.json({ message: 'Manufacturer deactivated', data: result.rows[0] });
  } catch (error) {
    console.error('Delete manufacturer error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.get('/medicine-strengths', async (req, res) => {
  try {
    const { search, active_only } = req.query;
    let sql = `
      SELECT id, label, sort_order, is_active, created_at, updated_at
      FROM public.medicine_strengths
      WHERE 1=1
    `;
    const params: any[] = [];
    let n = 1;
    if (active_only !== 'false') {
      sql += ` AND is_active = true`;
    }
    if (search && String(search).trim()) {
      sql += ` AND label ILIKE $${n}`;
      params.push(`%${String(search).trim()}%`);
      n++;
    }
    sql += ` ORDER BY sort_order, lower(trim(label))`;
    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Get strengths error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get medicines - supports filtering for master data
// Uses public.medicines table (main medicines table used throughout the system)
router.get('/medicines', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { active_only, approved_only, search, category_type } = req.query;

    const caps = await getInventorySchemaCapabilities();

    let sql = `
      SELECT 
        m.id,
        COALESCE(m.item_code, m.barcode) AS item_code,
        m.barcode,
        m.name,
        m.generic_name,
        m.generic_name AS generic,
        m.manufacturer,
        ${caps.medicinesManufacturerIdExpr},
        m.category,
        m.unit,
        m.uom_name,
        m.dosage_form,
        m.reorder_level,
        m.re_order_qty,
        m.unit_price,
        m.supplier_id,
        m.demand_flag,
        m.expirable,
        m.is_active,
        m.approved,
        m.pharma_type,
        m.strength,
        m.dar,
        ${caps.medicinesRackFragment.trim()},
        m.min_qty,
        m.max_qty,
        m.vat_type,
        m.vat_value,
        m.discount_required,
        m.medicine_description,
        m.is_vaccine,
        m.other_attributes,
        ${caps.medicinesTradeExpr} AS trade_price,
        m.mrp,
        m.sell_price,
        m.no_of_strips,
        m.free_strips,
        m.formula,
        ${caps.medicinesClassificationFragment.trim()},
        m.created_at,
        m.updated_at
      FROM public.medicines m
      ${caps.medicinesRackJoin.trim()}
      ${caps.medicinesClassificationJoins.trim()}
      WHERE m.tenant_id = $1
    `;
    const params: unknown[] = [tenantId];
    let paramCount = 2;

    if (active_only !== 'false') {
      sql += ` AND m.is_active = true`;
    }

    // Pending = not approved yet (includes NULL legacy rows — `approved = false` excludes NULL in SQL)
    if (approved_only === 'true') {
      sql += ` AND m.approved IS TRUE`;
    } else if (approved_only === 'false') {
      sql += ` AND (m.approved IS NOT TRUE)`;
    }

    if (search) {
      sql += ` AND (m.name ILIKE $${paramCount} OR m.barcode ILIKE $${paramCount} OR m.generic_name ILIKE $${paramCount})`;
      params.push(`%${search}%`);
      paramCount++;
    }

    const catType = String(category_type || '').toLowerCase();
    if (catType === 'misc') {
      sql += ` AND COALESCE(UPPER(TRIM(m.category)), '') <> 'MEDICINE'`;
    } else if (catType === 'medicine') {
      sql += ` AND (m.category IS NULL OR UPPER(TRIM(m.category)) = 'MEDICINE')`;
    }

    sql += ' ORDER BY m.name';

    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Get medicines error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Generate next item code / barcode from dosage_forms.unified_numeric_code
// Format: 9 total characters — dosage segment + fixed-width sequence (e.g. Tab=9 → "09" + 7 digits → "090000001").
// Unified codes 0–99 use a 2-digit dosage segment; 100+ use the full integer as segment (remaining chars = sequence).
router.get('/generate-barcode', async (req, res) => {
  try {
    const dosageFormName = typeof req.query.dosage_form === 'string' ? req.query.dosage_form.trim() : '';
    const dosageFormId = typeof req.query.dosage_form_id === 'string' ? req.query.dosage_form_id.trim() : '';

    if (!dosageFormName && !dosageFormId) {
      return res.status(400).json({ error: 'dosage_form or dosage_form_id is required' });
    }

    let dfRow: { unified_numeric_code: number } | undefined;
    if (dosageFormId) {
      const byId = await query(
        `SELECT unified_numeric_code
         FROM public.dosage_forms
         WHERE id = $1::uuid AND status = 1`,
        [dosageFormId]
      );
      dfRow = byId.rows[0];
    } else {
      const byName = await query(
        `SELECT unified_numeric_code
         FROM public.dosage_forms
         WHERE status = 1 AND lower(trim(name)) = lower($1)`,
        [dosageFormName]
      );
      dfRow = byName.rows[0];
    }

    if (!dfRow || dfRow.unified_numeric_code == null) {
      return res.status(400).json({ error: 'Unknown or inactive dosage form' });
    }

    const unified = Number(dfRow.unified_numeric_code);
    if (!Number.isFinite(unified) || unified < 0) {
      return res.status(400).json({ error: 'Invalid unified_numeric_code on dosage form' });
    }

    let dosePart: string;
    let seqWidth: number;
    if (unified <= 99) {
      dosePart = String(unified).padStart(2, '0');
      seqWidth = 7;
    } else {
      dosePart = String(unified);
      seqWidth = 9 - dosePart.length;
      if (seqWidth < 1 || dosePart.length >= 9) {
        return res.status(400).json({ error: 'Dosage unified code is too large for fixed-width item codes' });
      }
    }

    const pattern = `^${dosePart.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[0-9]{${seqWidth}}$`;
    const suffixStart = dosePart.length + 1;

    const maxRes = await query(
      `SELECT GREATEST(
         COALESCE(
           (SELECT MAX(SUBSTRING(barcode FROM $1)::bigint)
            FROM public.medicines
            WHERE barcode IS NOT NULL AND barcode ~ $2::text),
           0
         ),
         COALESCE(
           (SELECT MAX(SUBSTRING(item_code FROM $1)::bigint)
            FROM public.medicines
            WHERE item_code IS NOT NULL AND item_code ~ $2::text),
           0
         )
       ) AS max_seq`,
      [suffixStart, pattern]
    );

    const maxSeq = Number(maxRes.rows[0]?.max_seq ?? 0);
    const nextSeq = (Number.isFinite(maxSeq) ? maxSeq : 0) + 1;
    const maxAllowed = 10 ** seqWidth - 1;
    if (nextSeq > maxAllowed) {
      return res.status(500).json({ error: 'Item code sequence exhausted for this dosage form' });
    }

    const sequenceStr = String(nextSeq).padStart(seqWidth, '0');
    const newBarcode = `${dosePart}${sequenceStr}`;

    res.json({ barcode: newBarcode });
  } catch (error) {
    console.error('Generate barcode error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Create medicine/item — persists to public.medicines (legacy sgc insert optional)
router.post('/medicines', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const {
      dosage_form,
      item_code,
      name,
      department,
      uom_name,
      generic,
      re_order_qty,
      supplier_id,
      manufacturer,
      foreign_flag,
      single_flag,
      demand_flag,
      edsims_flag,
      expirable,
      exclude_in_adjustment,
      barcode,
      generic_name,
      category,
      unit,
      reorder_level,
      pharma_type,
      strength,
      dar,
      rack_id,
      rack_name: rack_name_in,
      manufacturer_id,
      min_qty,
      max_qty,
      vat_type,
      vat_value,
      discount_required,
      description,
      is_vaccine,
      other_attributes,
      trade_price,
      mrp,
      sell_price,
      no_of_strips,
      free_strips,
      formula,
      product_class_id,
      product_family_id,
      product_segment_id,
    } = req.body;

    if (!item_code || !name) {
      return res.status(400).json({ error: 'Item Code and Item Name are required' });
    }

    if (!product_class_id || !product_family_id) {
      return res.status(400).json({ error: 'Product class and product family are required' });
    }

    const catNorm = category != null && String(category).trim() !== '' ? String(category) : null;
    const treatAsMedicine = !catNorm || catNorm.toUpperCase() === 'MEDICINE';
    if (treatAsMedicine && !dosage_form) {
      return res.status(400).json({ error: 'Dosage Form is required for medicine items' });
    }
    const dosageForDb = treatAsMedicine ? dosage_form : dosage_form || null;

    if (!uom_name) {
      return res.status(400).json({ error: 'UoM Name is required' });
    }

    const item_uid = `ITEM-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const finalBarcode = barcode || item_code;
    const g = generic || generic_name || null;
    const u = uom_name || unit || null;
    const ro = re_order_qty ?? reorder_level ?? 0;
    const otherJson =
      Array.isArray(other_attributes)
        ? JSON.stringify(other_attributes)
        : typeof other_attributes === 'string'
          ? other_attributes
          : '[]';

    const vatTypeNorm =
      vat_type === 'percentage' || vat_type === 'fixed' ? vat_type : null;
    const vatValNorm =
      vatTypeNorm != null && vat_value !== '' && vat_value != null
        ? Number(vat_value)
        : null;

    const client = await getClient();
    try {
      await client.query('BEGIN');

      const chainErr = await validateProductClassificationChain(
        product_class_id,
        product_family_id,
        product_segment_id || null,
        client
      );
      if (chainErr) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: chainErr });
      }

      let rackNameResolved: string | null = rack_name_in ?? null;
      let rackIdResolved: string | null = rack_id || null;
      if (rackIdResolved) {
        const rr = await client.query(
          'SELECT name FROM public.racks WHERE id = $1 AND is_active = true',
          [rackIdResolved]
        );
        if (rr.rows[0]?.name) rackNameResolved = rr.rows[0].name;
      }

      let manufNameResolved: string | null = manufacturer ?? null;
      let manufIdResolved: string | null = manufacturer_id || null;
      if (manufIdResolved) {
        const mr = await client.query(
          'SELECT name FROM public.pharma_manufacturers WHERE id = $1 AND is_active = true',
          [manufIdResolved]
        );
        if (mr.rows[0]?.name) manufNameResolved = mr.rows[0].name;
      }

      const medicinesResult = await client.query(
        `INSERT INTO public.medicines (
          id,
          name, barcode, item_code, generic_name, generic, manufacturer, category, unit, uom_name,
          reorder_level, re_order_qty, dosage_form,
          supplier_id,
          demand_flag, expirable, approved,
          pharma_type, strength, dar,
          rack_id, rack_name, manufacturer_id,
          min_qty, max_qty,
          vat_type, vat_value,
          discount_required, medicine_description, is_vaccine,
          other_attributes, trade_price, mrp, sell_price, no_of_strips, free_strips, formula,
          product_class_id, product_family_id, product_segment_id,
          is_active, tenant_id, created_at, updated_at
        ) VALUES (
          gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9,
          $10, $11, $12,
          $13,
          $14, $15, $16,
          $17, $18, $19,
          $20, $21, $22,
          $23, $24,
          $25, $26,
          $27, $28, $29,
          $30::jsonb, $31, $32, $33, $34, $35, $36,
          $37, $38, $39,
          true, $40, now(), now()
        ) RETURNING *`,
        [
          name,
          finalBarcode,
          item_code,
          g,
          g,
          manufNameResolved,
          category || null,
          u,
          u,
          ro,
          ro,
          dosageForDb,
          supplier_id || null,
          demand_flag !== false,
          expirable !== false,
          false,
          pharma_type || null,
          strength || null,
          dar || null,
          rackIdResolved,
          rackNameResolved,
          manufIdResolved,
          min_qty != null && min_qty !== '' ? parseInt(String(min_qty), 10) : null,
          max_qty != null && max_qty !== '' ? parseInt(String(max_qty), 10) : null,
          vatTypeNorm,
          vatValNorm,
          discount_required === true || discount_required === 'true',
          description || null,
          is_vaccine === true || is_vaccine === 'true',
          otherJson,
          trade_price != null && trade_price !== '' ? Number(trade_price) : null,
          mrp != null && mrp !== '' ? Number(mrp) : null,
          sell_price != null && sell_price !== '' ? Number(sell_price) : null,
          no_of_strips != null && no_of_strips !== '' ? parseInt(String(no_of_strips), 10) : null,
          free_strips != null && free_strips !== '' ? parseInt(String(free_strips), 10) : null,
          formula || null,
          product_class_id,
          product_family_id,
          product_segment_id || null,
          tenantId,
        ]
      );

      const medicineId = medicinesResult.rows[0].id;

      let itemPkNo = medicinesResult.rows[0].item_pk_no;
      if (!itemPkNo) {
        const maxResult = await client.query(
          'SELECT COALESCE(MAX(item_pk_no), 0) + 1 as next_pk FROM public.medicines WHERE item_pk_no IS NOT NULL'
        );
        itemPkNo = maxResult.rows[0].next_pk;
        await client.query('UPDATE public.medicines SET item_pk_no = $1 WHERE id = $2', [itemPkNo, medicineId]);
      }

      try {
        await client.query(
          `INSERT INTO public.sgc_service_item_data (
            item_uid, item_code, item_name, dosage_form, department, uom_name, generic,
            unit_price, re_order_qty, supplier_pk_no, manufacturer,
            foreign_flag, single_flag, demand_flag, edsims_flag, expirable,
            exclude_in_adjustment, barcode, generic_name, category, unit, reorder_level,
            active_stat, approved, status, au_entry_at, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, 1, now(), now(), now()
          ) RETURNING item_pk_no`,
          [
            item_uid,
            item_code,
            name,
            dosageForDb,
            department || null,
            uom_name,
            generic || null,
            0,
            re_order_qty || 0,
            null,
            manufacturer || null,
            foreign_flag ? 1 : 0,
            single_flag ? 1 : 0,
            demand_flag !== false ? 1 : 0,
            edsims_flag !== false ? 1 : 0,
            expirable !== false ? 1 : 0,
            exclude_in_adjustment ? 1 : 0,
            finalBarcode,
            generic || generic_name || null,
            category || null,
            uom_name || unit || null,
            re_order_qty || reorder_level || 0,
            1,
            0,
          ]
        );
      } catch (sgcError: any) {
        if (sgcError.code !== '42P01') {
          throw sgcError;
        }
      }

      await client.query('COMMIT');

      const row = medicinesResult.rows[0];
      res.status(201).json({
        ...row,
        item_code: row.item_code || row.barcode,
        dosageForm: row.dosage_form,
        generic: row.generic || row.generic_name,
        description: row.medicine_description,
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } catch (error: any) {
    console.error('Create medicine error:', error);
    if (error.code === '23505') {
      res.status(400).json({ error: 'Item Code already exists' });
    } else {
      res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
    }
  }
});

// Approve medicine (UUID id)
router.patch('/medicines/:id/approve', async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = getReqTenantId(req);
    if (!(await assertMedicineInTenant(id, tenantId))) {
      return res.status(404).json({ error: 'Medicine not found' });
    }
    const result = await query(
      `UPDATE public.medicines SET approved = true, updated_at = now() WHERE id = $1 AND tenant_id = $2 RETURNING *`,
      [id, tenantId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Medicine not found' });
    }
    const row = result.rows[0];
    res.json({
      ...row,
      item_code: row.item_code || row.barcode,
      dosageForm: row.dosage_form,
      generic: row.generic || row.generic_name,
      description: row.medicine_description,
    });
  } catch (error) {
    console.error('Approve medicine error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Update medicine/item (public.medicines)
router.patch('/medicines', async (req, res) => {
  try {
    const {
      id,
      dosage_form,
      item_code,
      name,
      department,
      uom_name,
      generic,
      re_order_qty,
      supplier_id,
      manufacturer,
      demand_flag,
      expirable,
      is_active,
      approved,
      barcode,
      generic_name,
      category,
      unit,
      reorder_level,
      pharma_type,
      strength,
      dar,
      rack_id,
      rack_name,
      manufacturer_id,
      min_qty,
      max_qty,
      vat_type,
      vat_value,
      discount_required,
      description,
      is_vaccine,
      other_attributes,
      trade_price,
      mrp,
      sell_price,
      no_of_strips,
      free_strips,
      formula,
      product_class_id,
      product_family_id,
      product_segment_id,
    } = req.body;

    if (!id) {
      return res.status(400).json({ error: 'ID is required' });
    }

    const tenantId = getReqTenantId(req);
    if (!(await assertMedicineInTenant(id, tenantId))) {
      return res.status(404).json({ error: 'Medicine not found' });
    }

    const touchesClassification =
      product_class_id !== undefined ||
      product_family_id !== undefined ||
      product_segment_id !== undefined;

    if (touchesClassification) {
      const curRow = await query(
        `SELECT product_class_id, product_family_id, product_segment_id FROM public.medicines WHERE id = $1`,
        [id]
      );
      if (curRow.rows.length === 0) {
        return res.status(404).json({ error: 'Medicine not found' });
      }
      const cur = curRow.rows[0] as {
        product_class_id: string | null;
        product_family_id: string | null;
        product_segment_id: string | null;
      };
      const mClass =
        product_class_id !== undefined ? product_class_id || null : cur.product_class_id;
      const mFamily =
        product_family_id !== undefined ? product_family_id || null : cur.product_family_id;
      const mSeg =
        product_segment_id !== undefined ? product_segment_id || null : cur.product_segment_id;
      if (!mClass || !mFamily) {
        return res
          .status(400)
          .json({ error: 'Product class and product family are required for classification' });
      }
      const chainErr = await validateProductClassificationChain(mClass, mFamily, mSeg);
      if (chainErr) {
        return res.status(400).json({ error: chainErr });
      }
    }

    const updates: string[] = [];
    const params: any[] = [];
    let paramCount = 1;

    if (dosage_form !== undefined) {
      updates.push(`dosage_form = $${paramCount}`);
      params.push(dosage_form);
      paramCount++;
    }
    if (item_code !== undefined) {
      updates.push(`item_code = $${paramCount}`, `barcode = $${paramCount}`);
      params.push(item_code);
      paramCount++;
    }
    if (name !== undefined) {
      updates.push(`name = $${paramCount}`);
      params.push(name);
      paramCount++;
    }
    if (department !== undefined) {
      updates.push(`department = $${paramCount}`);
      params.push(department);
      paramCount++;
    }
    if (uom_name !== undefined) {
      updates.push(`uom_name = $${paramCount}`, `unit = $${paramCount}`);
      params.push(uom_name);
      paramCount++;
    }
    if (generic !== undefined || generic_name !== undefined) {
      const g = generic !== undefined ? generic : generic_name;
      updates.push(`generic = $${paramCount}`, `generic_name = $${paramCount}`);
      params.push(g);
      paramCount++;
    }
    if (unit !== undefined && uom_name === undefined) {
      updates.push(`unit = $${paramCount}`);
      params.push(unit);
      paramCount++;
    }
    if (re_order_qty !== undefined) {
      updates.push(`re_order_qty = $${paramCount}`, `reorder_level = $${paramCount}`);
      params.push(re_order_qty);
      paramCount++;
    }
    if (reorder_level !== undefined && re_order_qty === undefined) {
      updates.push(`reorder_level = $${paramCount}`);
      params.push(reorder_level);
      paramCount++;
    }
    if (supplier_id !== undefined) {
      updates.push(`supplier_id = $${paramCount}`);
      params.push(supplier_id || null);
      paramCount++;
    }
    if (manufacturer !== undefined && manufacturer_id === undefined) {
      updates.push(`manufacturer = $${paramCount}`);
      params.push(manufacturer);
      paramCount++;
    }
    if (manufacturer_id !== undefined) {
      if (!manufacturer_id) {
        updates.push(`manufacturer_id = NULL`, `manufacturer = NULL`);
      } else {
        updates.push(
          `manufacturer_id = $${paramCount}`,
          `manufacturer = (SELECT name FROM public.pharma_manufacturers WHERE id = $${paramCount})`
        );
        params.push(manufacturer_id);
        paramCount++;
      }
    }
    if (demand_flag !== undefined) {
      updates.push(`demand_flag = $${paramCount}`);
      params.push(demand_flag);
      paramCount++;
    }
    if (expirable !== undefined) {
      updates.push(`expirable = $${paramCount}`);
      params.push(expirable);
      paramCount++;
    }
    if (is_active !== undefined) {
      updates.push(`is_active = $${paramCount}`);
      params.push(is_active);
      paramCount++;
    }
    if (approved !== undefined) {
      updates.push(`approved = $${paramCount}`);
      params.push(approved);
      paramCount++;
    }
    if (barcode !== undefined && item_code === undefined) {
      updates.push(`barcode = $${paramCount}`);
      params.push(barcode);
      paramCount++;
    }
    if (category !== undefined) {
      updates.push(`category = $${paramCount}`);
      params.push(category);
      paramCount++;
    }
    if (pharma_type !== undefined) {
      updates.push(`pharma_type = $${paramCount}`);
      params.push(pharma_type);
      paramCount++;
    }
    if (strength !== undefined) {
      updates.push(`strength = $${paramCount}`);
      params.push(strength);
      paramCount++;
    }
    if (dar !== undefined) {
      updates.push(`dar = $${paramCount}`);
      params.push(dar);
      paramCount++;
    }
    if (rack_name !== undefined && rack_id === undefined) {
      updates.push(`rack_name = $${paramCount}`);
      params.push(rack_name);
      paramCount++;
    }
    if (rack_id !== undefined) {
      if (!rack_id) {
        updates.push(`rack_id = NULL`, `rack_name = NULL`);
      } else {
        updates.push(
          `rack_id = $${paramCount}`,
          `rack_name = (SELECT name FROM public.racks WHERE id = $${paramCount})`
        );
        params.push(rack_id);
        paramCount++;
      }
    }
    if (min_qty !== undefined) {
      updates.push(`min_qty = $${paramCount}`);
      params.push(min_qty === '' || min_qty === null ? null : parseInt(String(min_qty), 10));
      paramCount++;
    }
    if (max_qty !== undefined) {
      updates.push(`max_qty = $${paramCount}`);
      params.push(max_qty === '' || max_qty === null ? null : parseInt(String(max_qty), 10));
      paramCount++;
    }
    if (vat_type !== undefined) {
      const vt =
        vat_type === 'percentage' || vat_type === 'fixed'
          ? vat_type
          : vat_type === '' || vat_type === null
            ? null
            : null;
      updates.push(`vat_type = $${paramCount}`);
      params.push(vt);
      paramCount++;
    }
    if (vat_value !== undefined) {
      updates.push(`vat_value = $${paramCount}`);
      params.push(
        vat_value === '' || vat_value === null ? null : Number(vat_value)
      );
      paramCount++;
    }
    if (discount_required !== undefined) {
      updates.push(`discount_required = $${paramCount}`);
      params.push(discount_required);
      paramCount++;
    }
    if (description !== undefined) {
      updates.push(`medicine_description = $${paramCount}`);
      params.push(description);
      paramCount++;
    }
    if (is_vaccine !== undefined) {
      updates.push(`is_vaccine = $${paramCount}`);
      params.push(is_vaccine);
      paramCount++;
    }
    if (other_attributes !== undefined) {
      const otherJson = Array.isArray(other_attributes)
        ? JSON.stringify(other_attributes)
        : typeof other_attributes === 'string'
          ? other_attributes
          : '[]';
      updates.push(`other_attributes = $${paramCount}::jsonb`);
      params.push(otherJson);
      paramCount++;
    }
    if (trade_price !== undefined) {
      updates.push(`trade_price = $${paramCount}`);
      params.push(trade_price === '' || trade_price === null ? null : Number(trade_price));
      paramCount++;
    }
    if (mrp !== undefined) {
      updates.push(`mrp = $${paramCount}`);
      params.push(mrp === '' || mrp === null ? null : Number(mrp));
      paramCount++;
    }
    if (sell_price !== undefined) {
      updates.push(`sell_price = $${paramCount}`);
      params.push(sell_price === '' || sell_price === null ? null : Number(sell_price));
      paramCount++;
    }
    if (no_of_strips !== undefined) {
      updates.push(`no_of_strips = $${paramCount}`);
      params.push(no_of_strips === '' || no_of_strips === null ? null : parseInt(String(no_of_strips), 10));
      paramCount++;
    }
    if (free_strips !== undefined) {
      updates.push(`free_strips = $${paramCount}`);
      params.push(free_strips === '' || free_strips === null ? null : parseInt(String(free_strips), 10));
      paramCount++;
    }
    if (formula !== undefined) {
      updates.push(`formula = $${paramCount}`);
      params.push(formula);
      paramCount++;
    }
    if (product_class_id !== undefined) {
      updates.push(`product_class_id = $${paramCount}`);
      params.push(product_class_id || null);
      paramCount++;
    }
    if (product_family_id !== undefined) {
      updates.push(`product_family_id = $${paramCount}`);
      params.push(product_family_id || null);
      paramCount++;
    }
    if (product_segment_id !== undefined) {
      updates.push(`product_segment_id = $${paramCount}`);
      params.push(product_segment_id || null);
      paramCount++;
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    updates.push(`updated_at = now()`);
    params.push(id);
    params.push(tenantId);

    const result = await query(
      `UPDATE public.medicines SET ${updates.join(', ')} WHERE id = $${paramCount} AND tenant_id = $${paramCount + 1} RETURNING *`,
      params
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Medicine not found' });
    }

    const row = result.rows[0];
    res.json({
      ...row,
      item_code: row.item_code || row.barcode,
      dosageForm: row.dosage_form,
      generic: row.generic || row.generic_name,
      description: row.medicine_description,
    });
  } catch (error: any) {
    console.error('Update medicine error:', error);
    if (error.code === '23505') {
      res.status(400).json({ error: 'Item Code already exists' });
    } else {
      res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
    }
  }
});

// Delete medicine/item (soft delete) - uses sgc_service_item_data table
// Delete medicine (soft delete - sets is_active to false)
router.delete('/medicines/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = getReqTenantId(req);

    if (!id) {
      return res.status(400).json({ error: 'ID is required' });
    }

    if (!(await assertMedicineInTenant(id, tenantId))) {
      return res.status(404).json({ error: 'Medicine not found' });
    }

    const result = await query(
      `UPDATE public.medicines 
       SET is_active = false, updated_at = now()
       WHERE id = $1 AND tenant_id = $2
       RETURNING id, name, barcode, is_active`,
      [id, tenantId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Medicine not found' });
    }

    res.json({ message: 'Medicine deleted successfully', data: result.rows[0] });
  } catch (error) {
    console.error('❌ Delete medicine error:', error);
    if (error instanceof Error) {
      console.error('Error message:', error.message);
      console.error('Error stack:', error.stack);
    }
    res.status(500).json({ error: getSafeErrorMessage(error, 'Failed to delete medicine') });
  }
});

// Get batch-wise stock report (individual batches, not aggregated)
// Sum of batch quantities for an item should match the item stock quantity
router.get('/batch-stock-report', async (req, res) => {
  console.log('=== BATCH STOCK REPORT ENDPOINT HIT ===');
  console.log('Request path:', req.path);
  console.log('Request URL:', req.url);
  console.log('Request originalUrl:', req.originalUrl);
  try {
    const { location_id, item_code, item_name, category, dosage_form, exp_from, exp_to } = req.query;
    const reorderOnly =
      req.query.reorder_only === 'true' ||
      req.query.reorder_only === '1' ||
      String(req.query.reorder_only || '').toLowerCase() === 'yes';

    const params: any[] = [];
    let paramCount = 1;
    const tenantId = getReqTenantId(req);
    params.push(tenantId);
    const tenantParam = paramCount;
    paramCount++;

    /** Batches branch appears first in SQL — bind location before other filters so $1,$2,… order matches. */
    let batchLocationFilter = '';
    if (location_id && String(location_id).trim()) {
      batchLocationFilter = ` AND b.location_id = $${paramCount}::uuid`;
      params.push(String(location_id).trim());
      paramCount++;
    }

    // Build WHERE conditions - show all medicines, including those with 0 stock
    // Medicine-level filters
    let medicineWhereConditions = ['m.is_active = true'];

    if (item_code && String(item_code).length >= 1) {
      medicineWhereConditions.push(
        `(COALESCE(m.item_code, '') ILIKE $${paramCount} OR COALESCE(m.barcode, '') ILIKE $${paramCount})`
      );
      params.push(`%${item_code}%`);
      paramCount++;
    }

    if (item_name && String(item_name).length >= 1) {
      medicineWhereConditions.push(`m.name ILIKE $${paramCount}`);
      params.push(`%${item_name}%`);
      paramCount++;
    }

    if (category) {
      medicineWhereConditions.push(`m.category = $${paramCount}`);
      params.push(category);
      paramCount++;
    }

    if (dosage_form) {
      medicineWhereConditions.push(`m.unit = $${paramCount}`);
      params.push(dosage_form);
      paramCount++;
    }

    const medicineWhereClause = medicineWhereConditions.length > 0 ? `AND ${medicineWhereConditions.join(' AND ')}` : '';

    let expiryClause = '';
    if (exp_from && String(exp_from).trim()) {
      expiryClause += ` AND n.expiry_date >= $${paramCount}::date`;
      params.push(String(exp_from).trim());
      paramCount++;
    }
    if (exp_to && String(exp_to).trim()) {
      expiryClause += ` AND n.expiry_date <= $${paramCount}::date`;
      params.push(String(exp_to).trim());
      paramCount++;
    }

    // Single source of truth: public.batches (migration 079).
    // We no longer UNION with edi_itemstock_dtl -- that would re-introduce
    // the duplicate-row bug the inventory page used to show.
    let sql = `
      WITH combined_batches AS (
        SELECT 
          b.batch_number AS batch_no,
          b.expiry_date,
          b.quantity::double precision,
          b.id::text AS batch_id,
          m.id AS medicine_id
        FROM public.batches b
        INNER JOIN public.medicines m ON m.id = b.medicine_id
        WHERE m.is_active = true
          AND m.tenant_id = $${tenantParam}
          AND b.quantity > 0
          AND b.batch_number IS NOT NULL
          AND b.batch_number != ''
          ${batchLocationFilter}
      ),
      base AS (
        SELECT
          TRIM(cb.batch_no) AS batch_no_trim,
          cb.expiry_date,
          cb.quantity,
          cb.batch_id,
          cb.medicine_id,
          COALESCE(NULLIF(TRIM(m.item_code), ''), NULLIF(TRIM(m.barcode), ''), '') AS ic,
          COALESCE(m.unit, 'Tab') AS dosage_form_val,
          m.name AS item_name_val,
          COALESCE(m.unit, 'Nos') AS au_val,
          COALESCE(m.category, 'MEDICINE') AS category_val
        FROM combined_batches cb
        INNER JOIN public.medicines m ON m.id = cb.medicine_id
        WHERE 1=1
        ${medicineWhereClause}
      ),
      norm AS (
        SELECT
          b.*,
          UPPER(REPLACE(b.batch_no_trim, ' ', '')) AS batch_u,
          UPPER(REPLACE(b.ic, ' ', '')) AS ic_u
        FROM base b
      ),
      labeled AS (
        SELECT
          n.*,
          CASE
            WHEN COALESCE(n.ic, '') = '' THEN n.batch_no_trim
            WHEN n.ic_u <> '' AND n.batch_u LIKE n.ic_u || '%'
                 AND CHAR_LENGTH(n.batch_no_trim) > CHAR_LENGTH(TRIM(n.ic))
              THEN n.batch_no_trim
            WHEN n.expiry_date IS NOT NULL THEN n.ic_u || TO_CHAR(n.expiry_date::date, 'MMYY')
            ELSE n.batch_no_trim
          END AS display_base
        FROM norm n
      ),
      numbered AS (
        SELECT
          l.*,
          ROW_NUMBER() OVER (PARTITION BY l.medicine_id, l.display_base ORDER BY l.batch_id) AS disp_rn
        FROM labeled l
      ),
      med_agg AS (
        SELECT
          b.medicine_id,
          SUM(b.quantity::double precision) AS total_stock,
          COALESCE(
            NULLIF(MAX(m.re_order_qty), 0),
            NULLIF(MAX(m.reorder_level), 0),
            50
          )::double precision AS rthresh
        FROM base b
        INNER JOIN public.medicines m ON m.id = b.medicine_id
        GROUP BY b.medicine_id
      )
      SELECT
        ROW_NUMBER() OVER (ORDER BY n.item_name_val, n.display_base, n.batch_id) AS sl,
        n.display_base || CASE WHEN n.disp_rn > 1 THEN '-' || n.disp_rn::text ELSE '' END AS batch,
        n.batch_no_trim AS "rawBatch",
        COALESCE(NULLIF(n.ic, ''), '') AS "itemCode",
        n.dosage_form_val AS "dosageForm",
        n.item_name_val AS "itemName",
        n.au_val AS au,
        n.expiry_date AS "expiryDate",
        n.category_val AS "itemCategory",
        n.quantity AS "balanceQty",
        n.batch_id AS "batchId",
        n.medicine_id AS "medicineId",
        ma.rthresh AS "reorderLevel"
      FROM numbered n
      INNER JOIN med_agg ma ON ma.medicine_id = n.medicine_id
      WHERE 1=1
      ${expiryClause}
      ${reorderOnly ? 'AND ma.total_stock <= ma.rthresh' : ''}
      ORDER BY n.item_name_val, n.display_base, n.batch_id
    `;

    console.log('Batch stock report SQL:', sql);
    console.log('Batch stock report params:', params);
    const result = await query(sql, params);
    console.log('Batch stock report result count:', result.rows.length);
    res.json(result.rows);
  } catch (error) {
    console.error('Get batch stock report error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get item stock report (aggregated stock by medicine and location)
router.get('/stock-report', async (req, res) => {
  try {
    const { location_id, item_code, item_name, category, dosage_form } = req.query;
    const reorderOnly =
      req.query.reorder_only === 'true' ||
      req.query.reorder_only === '1' ||
      String(req.query.reorder_only || '').toLowerCase() === 'yes';

    const params: any[] = [];
    let paramCount = 1;
    const tenantId = getReqTenantId(req);
    params.push(tenantId);
    const tenantParam = paramCount;
    paramCount++;

    // Single source of truth: public.batches (migration 079).
    let batchLocationFilter = '';
    if (location_id) {
      batchLocationFilter = ` AND b.location_id = $${paramCount}`;
      params.push(location_id);
      paramCount++;
    }

    // LEFT JOIN against batches so medicines with zero stock still appear
    // (with stockQty = 0). No more UNION with edi_itemstock_dtl -- post
    // migration 079, public.batches contains every real stock row.
    let sql = `
      SELECT 
        ROW_NUMBER() OVER (ORDER BY m.name) AS sl,
        COALESCE(m.barcode, '') AS "itemCode",
        COALESCE(m.unit, 'Tab') AS "dosageForm",
        m.name AS "itemName",
        COALESCE(m.unit, 'Nos') AS au,
        COALESCE(m.category, 'MEDICINE') AS "itemCategory",
        COALESCE(SUM(b.quantity)::double precision, 0) AS "stockQty",
        COALESCE(
          NULLIF(m.re_order_qty, 0),
          NULLIF(m.reorder_level, 0),
          50
        )::double precision AS "reorderLevel"
      FROM public.medicines m
      LEFT JOIN public.batches b
        ON b.medicine_id = m.id
       AND b.quantity > 0
       ${batchLocationFilter}
      WHERE m.is_active = true
        AND m.tenant_id = $${tenantParam}
    `;

    if (item_code && String(item_code).length >= 1) {
      sql += ` AND m.barcode ILIKE $${paramCount}`;
      params.push(`%${item_code}%`);
      paramCount++;
    }

    if (item_name && String(item_name).length >= 1) {
      sql += ` AND m.name ILIKE $${paramCount}`;
      params.push(`%${item_name}%`);
      paramCount++;
    }

    if (category) {
      sql += ` AND m.category = $${paramCount}`;
      params.push(category);
      paramCount++;
    }

    if (dosage_form) {
      sql += ` AND m.unit = $${paramCount}`;
      params.push(dosage_form);
      paramCount++;
    }

    sql += `
      GROUP BY m.id, m.barcode, m.name, m.unit, m.category, m.reorder_level, m.re_order_qty
    `;

    if (reorderOnly) {
      sql += ` HAVING COALESCE(SUM(b.quantity)::double precision, 0) <= COALESCE(NULLIF(m.re_order_qty, 0), NULLIF(m.reorder_level, 0), 50)`;
    }

    sql += ` ORDER BY m.name`;

    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Get stock report error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// ==================== DOSAGE FORMS ROUTES ====================

// Get all dosage forms
router.get('/dosage-forms', async (req, res) => {
  try {
    const { active_only } = req.query;

    let sql = `
      SELECT id, name, code, unified_numeric_code, description, is_active, status, created_at, updated_at
      FROM public.dosage_forms
      WHERE status = 1
    `;

    if (active_only !== 'false') {
      sql += ` AND is_active = true`;
    }

    sql += ' ORDER BY unified_numeric_code, name';

    const result = await query(sql);
    res.json(result.rows);
  } catch (error) {
    console.error('Get dosage forms error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Create dosage form
router.post('/dosage-forms', async (req, res) => {
  try {
    const { name, code, description, is_active, unified_numeric_code } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Name is required' });
    }

    let uni: number;
    if (unified_numeric_code !== undefined && unified_numeric_code !== '' && unified_numeric_code != null) {
      uni = Number(unified_numeric_code);
      if (!Number.isFinite(uni) || uni < 0 || uni > 32767) {
        return res.status(400).json({ error: 'unified_numeric_code must be a number between 0 and 32767' });
      }
    } else {
      const mx = await query(
        `SELECT COALESCE(MAX(unified_numeric_code), 119) AS m FROM public.dosage_forms WHERE COALESCE(status, 1) = 1`
      );
      uni = Number(mx.rows[0].m) + 1;
    }

    const result = await query(
      `INSERT INTO public.dosage_forms (name, code, unified_numeric_code, description, is_active, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, 1, now(), now())
       RETURNING id, name, code, unified_numeric_code, description, is_active, status, created_at, updated_at`,
      [name.trim(), code || null, uni, description || null, is_active !== false]
    );

    res.status(201).json(result.rows[0]);
  } catch (error: any) {
    console.error('Create dosage form error:', error);
    if (error.code === '23505') {
      // Unique violation
      res.status(400).json({ error: 'Dosage form name or unified code already exists' });
    } else {
      res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
    }
  }
});

// Update dosage form
router.patch('/dosage-forms', async (req, res) => {
  try {
    const { id, name, code, description, is_active, unified_numeric_code } = req.body;

    if (!id) {
      return res.status(400).json({ error: 'ID is required' });
    }

    const updates: string[] = [];
    const params: any[] = [];
    let paramCount = 1;

    if (name !== undefined) {
      updates.push(`name = $${paramCount++}`);
      params.push(name.trim());
    }
    if (code !== undefined) {
      updates.push(`code = $${paramCount++}`);
      params.push(code || null);
    }
    if (unified_numeric_code !== undefined) {
      const uni = Number(unified_numeric_code);
      if (!Number.isFinite(uni) || uni < 0 || uni > 32767) {
        return res.status(400).json({ error: 'unified_numeric_code must be a number between 0 and 32767' });
      }
      updates.push(`unified_numeric_code = $${paramCount++}`);
      params.push(uni);
    }
    if (description !== undefined) {
      updates.push(`description = $${paramCount++}`);
      params.push(description || null);
    }
    if (is_active !== undefined) {
      updates.push(`is_active = $${paramCount++}`);
      params.push(is_active);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    updates.push(`updated_at = now()`);
    params.push(id);

    const result = await query(
      `UPDATE public.dosage_forms
       SET ${updates.join(', ')}
       WHERE id = $${paramCount} AND status = 1
       RETURNING id, name, code, unified_numeric_code, description, is_active, status, created_at, updated_at`,
      params
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Dosage form not found' });
    }

    res.json(result.rows[0]);
  } catch (error: any) {
    console.error('Update dosage form error:', error);
    if (error.code === '23505') {
      // Unique violation
      res.status(400).json({ error: 'Dosage form name or unified code already exists' });
    } else {
      res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
    }
  }
});

// Delete dosage form (soft delete)
router.delete('/dosage-forms', async (req, res) => {
  try {
    const { id } = req.query;

    if (!id) {
      return res.status(400).json({ error: 'ID is required' });
    }

    const result = await query(
      `UPDATE public.dosage_forms
       SET status = 0, is_active = false, updated_at = now()
       WHERE id = $1 AND status = 1
       RETURNING id, name`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Dosage form not found' });
    }

    res.json({ message: 'Dosage form deleted successfully', data: result.rows[0] });
  } catch (error) {
    console.error('Delete dosage form error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// ==================== UOM (UNIT OF MEASURE) ROUTES ====================

// Get all UOM
router.get('/uom', async (req, res) => {
  try {
    const { active_only } = req.query;

    let sql = `
      SELECT id, name, abbreviation, description, is_active, status, created_at, updated_at
      FROM public.uom
      WHERE status = 1
    `;

    if (active_only !== 'false') {
      sql += ` AND is_active = true`;
    }

    sql += ' ORDER BY name';

    const result = await query(sql);
    res.json(result.rows);
  } catch (error) {
    console.error('Get UOM error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Seed standard UOM values (safe to run multiple times)
router.post('/uom/seed-defaults', async (req, res) => {
  try {
    const { seedDefaultUoms } = await import('../lib/default-uom-seed.js');
    const result = await seedDefaultUoms();
    res.json({
      success: true,
      message:
        result.inserted > 0
          ? `Added ${result.inserted} default unit(s) of measure`
          : 'All default units already exist',
      ...result,
    });
  } catch (error) {
    console.error('Seed default UOM error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'Failed to seed default UOM') });
  }
});

// Misc item categories (defaults + tenant catalog)
router.get('/misc-categories', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { listMiscCategories } = await import('../lib/misc-categories.js');
    const categories = await listMiscCategories(tenantId);
    res.json(categories);
  } catch (error) {
    console.error('List misc categories error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'Failed to load categories') });
  }
});

// Create UOM
router.post('/uom', async (req, res) => {
  try {
    const { name, abbreviation, description, is_active } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Name is required' });
    }

    const result = await query(
      `INSERT INTO public.uom (name, abbreviation, description, is_active, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 1, now(), now())
       RETURNING id, name, abbreviation, description, is_active, status, created_at, updated_at`,
      [name.trim(), abbreviation || null, description || null, is_active !== false]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Create UOM error:', error);
    if (error.code === '23505') { // Unique violation
      res.status(400).json({ error: 'UOM name already exists' });
    } else {
      res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
    }
  }
});

// Update UOM
router.patch('/uom', async (req, res) => {
  try {
    const { id, name, abbreviation, description, is_active } = req.body;

    if (!id) {
      return res.status(400).json({ error: 'ID is required' });
    }

    const updates: string[] = [];
    const params: any[] = [];
    let paramCount = 1;

    if (name !== undefined) {
      updates.push(`name = $${paramCount++}`);
      params.push(name.trim());
    }
    if (abbreviation !== undefined) {
      updates.push(`abbreviation = $${paramCount++}`);
      params.push(abbreviation || null);
    }
    if (description !== undefined) {
      updates.push(`description = $${paramCount++}`);
      params.push(description || null);
    }
    if (is_active !== undefined) {
      updates.push(`is_active = $${paramCount++}`);
      params.push(is_active);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    updates.push(`updated_at = now()`);
    params.push(id);

    const result = await query(
      `UPDATE public.uom
       SET ${updates.join(', ')}
       WHERE id = $${paramCount} AND status = 1
       RETURNING id, name, abbreviation, description, is_active, status, created_at, updated_at`,
      params
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'UOM not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Update UOM error:', error);
    if (error.code === '23505') { // Unique violation
      res.status(400).json({ error: 'UOM name already exists' });
    } else {
      res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
    }
  }
});

// Delete UOM (soft delete)
router.delete('/uom', async (req, res) => {
  try {
    const { id } = req.query;

    if (!id) {
      return res.status(400).json({ error: 'ID is required' });
    }

    const result = await query(
      `UPDATE public.uom
       SET status = 0, is_active = false, updated_at = now()
       WHERE id = $1 AND status = 1
       RETURNING id, name`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'UOM not found' });
    }

    res.json({ message: 'UOM deleted successfully', data: result.rows[0] });
  } catch (error) {
    console.error('Delete UOM error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// ==================== GENERIC NAMES API (External) ====================

// Test route to verify routing works
router.get('/generic-names-test', async (req, res) => {
  console.log('=== TEST ROUTE HIT ===');
  res.json({ message: 'Test route works!', path: req.path, originalUrl: req.originalUrl });
});

// Get generic names (external API when configured, else tenant medicine catalog)
router.get('/generic-names', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { search, limit, skip } = req.query;
    const opts = {
      search: search as string | undefined,
      limit: limit ? parseInt(limit as string, 10) : 100,
      skip: skip ? parseInt(skip as string, 10) : 0,
    };

    const { fetchGenericNames, isApiConfigured } = await import('../lib/generic-medical-api.js');
    const { fetchLocalGenericNames } = await import('../lib/local-generic-names.js');

    if (isApiConfigured()) {
      try {
        const external = await fetchGenericNames({
          ...opts,
          status: 1,
        });
        if (external.items?.length > 0) {
          return res.json({ ...external, source: 'external', configured: true });
        }
      } catch (externalErr) {
        console.warn('External generic names API failed, using local catalog:', externalErr);
      }
    }

    const local = await fetchLocalGenericNames(tenantId, opts);
    res.json({
      ...local,
      configured: isApiConfigured(),
    });
  } catch (error) {
    console.error('Get generic names error:', error);
    res.status(500).json({
      error: getSafeErrorMessage(error, 'Failed to fetch generic names'),
    });
  }
});

// Get specific generic name by ID from external API
router.get('/generic-names/:id', async (req, res) => {
  try {
    // Import the function dynamically
    const { fetchGenericNameById, isApiConfigured } = await import('../lib/generic-medical-api.js');
    
    // Check if API is configured
    if (!isApiConfigured()) {
      return res.status(503).json({ 
        error: 'Generic Medical API is not configured. Please set either GENERIC_MEDICAL_API_TOKEN or both GENERIC_MEDICAL_API_EMAIL and GENERIC_MEDICAL_API_PASSWORD in environment variables.',
        configured: false
      });
    }
    
    const { id } = req.params;
    const genericNameId = parseInt(id);
    
    if (isNaN(genericNameId)) {
      return res.status(400).json({ error: 'Invalid generic name ID' });
    }
    
    const result = await fetchGenericNameById(genericNameId);
    
    res.json(result);
  } catch (error) {
    console.error('Get generic name by ID error:', error);
    if (error instanceof Error && error.message.includes('not found')) {
      res.status(404).json({ error: error.message });
    } else {
      res.status(500).json({ 
        error: getSafeErrorMessage(error, 'Failed to fetch generic name from external API') 
      });
    }
  }
});

export default router;

