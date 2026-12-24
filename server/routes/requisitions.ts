import express from 'express';
import crypto from 'crypto';
import { query, getClient } from '../config/database.js';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import { getReqTenantId, assertLocationInTenant } from '../lib/tenant-scope.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import { executeRequisitionIssue, executeRequisitionReceive } from '../lib/requisition-issue-flow.js';

const router = express.Router();
router.use(...authenticateWithTenant);

/** Normalize JWT `userId` to `auth.users.id` when it is a UUID string. */
function parseAuthUserUuid(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return null;
  return s;
}

let legacyRequisitionTablesCache: boolean | null = null;

async function hasLegacyRequisitionTables(): Promise<boolean> {
  if (legacyRequisitionTablesCache !== null) return legacyRequisitionTablesCache;
  const r = await query(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'edih_requisition_master'
    ) AS ok`
  );
  legacyRequisitionTablesCache = Boolean(r.rows[0]?.ok);
  return legacyRequisitionTablesCache;
}

function legacyRequisitionUnavailable(): { error: string } {
  return {
    error:
      'Requisition schema is not installed. Run server migration 011_legacy_requisition_tables.sql',
  };
}

/** Requisition is visible only when both stores belong to the caller tenant. */
async function assertRequisitionInTenant(
  requisitionPkNo: number,
  tenantId: string
): Promise<boolean> {
  const result = await query(
    `SELECT 1
     FROM public.edih_requisition_master r
     INNER JOIN public.locations lf ON r.requisition_from_store_uuid = lf.id
     INNER JOIN public.locations lt ON r.requisition_to_store_uuid = lt.id
     WHERE r.requisition_pk_no = $1
       AND lf.tenant_id = $2
       AND lt.tenant_id = $2
     LIMIT 1`,
    [requisitionPkNo, tenantId]
  );
  return result.rows.length > 0;
}

function requisitionIssuesUnavailable(): { error: string } {
  return {
    error:
      'Requisition issue/receive tables are missing. Apply migration 087_requisition_issues_receive.sql (requisition_issues, requisition_issue_lines).',
  };
}

/** Once `requisition_issues` is seen, assume it stays (avoids stale false after migration without restart). */
let requisitionIssuesTableSeen: boolean = false;

async function hasRequisitionIssuesTable(): Promise<boolean> {
  if (requisitionIssuesTableSeen) return true;
  const r = await query(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'requisition_issues'
    ) AS ok`
  );
  const ok = Boolean(r.rows[0]?.ok);
  if (ok) requisitionIssuesTableSeen = true;
  return ok;
}

/** True when `edih_requisition_master` has UUID auth link columns (migration 089). */
let requisitionAuthUserUuidColumnsCache: boolean | null = null;

async function requisitionMasterHasAuthUserUuidColumns(): Promise<boolean> {
  if (requisitionAuthUserUuidColumnsCache !== null) return requisitionAuthUserUuidColumnsCache;
  try {
    const r = await query(
      `SELECT COUNT(*)::int AS c FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'edih_requisition_master'
         AND column_name IN ('entry_by_user_id', 'submit_by_user_id')`
    );
    requisitionAuthUserUuidColumnsCache = Number(r.rows[0]?.c) === 2;
  } catch {
    requisitionAuthUserUuidColumnsCache = false;
  }
  return requisitionAuthUserUuidColumnsCache;
}

function entryByUserSelectSql(hasUserCols: boolean): string {
  return hasUserCols
    ? `json_build_object(
          'email', COALESCE(submit_u.email, entry_u.email),
          'username', COALESCE(
            NULLIF(trim(submit_profile.display_name), ''),
            NULLIF(trim(entry_profile.display_name), ''),
            NULLIF(split_part(COALESCE(submit_u.email, entry_u.email), '@', 1), '')
          )
        ) as entry_by_user`
    : `json_build_object('email', NULL::text, 'username', NULL::text) as entry_by_user`;
}

function entryByUserJoinSql(hasUserCols: boolean): string {
  return hasUserCols
    ? `LEFT JOIN auth.users entry_u ON entry_u.id = r.entry_by_user_id
      LEFT JOIN auth.users submit_u ON submit_u.id = r.submit_by_user_id
      LEFT JOIN public.profiles entry_profile ON entry_profile.user_id = entry_u.id
      LEFT JOIN public.profiles submit_profile ON submit_profile.user_id = submit_u.id`
    : '';
}

// Generate requisition number
function generateRequisitionNumber() {
  const prefix = 'DR';
  const date = new Date();
  const year = date.getFullYear().toString().slice(-2);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const timestamp = Date.now().toString().slice(-10);
  return `${prefix}${year}${month}${day}${timestamp}`;
}

// Helper function to get numeric store ID from UUID location (using hash)
function getStorePkNoFromUuid(locationUuid) {
  if (!locationUuid) return null;
  // Use MD5 hash to convert UUID to consistent bigint
  const hash = crypto.createHash('md5').update(locationUuid).digest('hex');
  // Take first 15 hex digits and convert to bigint, ensure it's positive
  const numericId = parseInt(hash.substring(0, 15), 16) % 9223372036854775807; // Max bigint
  return Math.abs(numericId) || 1;
}

// Helper function to get numeric item ID from UUID medicine (using hash)
function getItemPkNoFromUuid(medicineUuid) {
  if (!medicineUuid) return null;
  const hash = crypto.createHash('md5').update(medicineUuid).digest('hex');
  const numericId = parseInt(hash.substring(0, 15), 16) % 9223372036854775807;
  return Math.abs(numericId) || 1;
}

/** Requesting store (from) and fulfilling store (to) must differ for a valid transfer. */
function requisitionStoresMustDiffer(reqFrom: unknown, reqTo: unknown): string | null {
  const from = String(reqFrom ?? '').trim();
  const to = String(reqTo ?? '').trim();
  if (from && to && from === to) {
    return 'Requesting store (Req From) and fulfilling store (Req To) must be different locations.';
  }
  return null;
}

// Create requisition
router.post('/', async (req, res) => {
  const { date, reqFrom, reqTo, items, notes, templateName } = req.body;

  if (!date || !reqFrom || !reqTo) {
    return res.status(400).json({ error: 'Date, Req From, and Req To are required' });
  }

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'At least one item is required' });
  }

  const storeErr = requisitionStoresMustDiffer(reqFrom, reqTo);
  if (storeErr) {
    return res.status(400).json({ error: storeErr });
  }

  const tenantId = getReqTenantId(req);
  if (!(await assertLocationInTenant(String(reqFrom), tenantId)) || !(await assertLocationInTenant(String(reqTo), tenantId))) {
    return res.status(400).json({ error: 'Requisition stores must belong to this organization' });
  }

  if (!(await hasLegacyRequisitionTables())) {
    return res.status(503).json(legacyRequisitionUnavailable());
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const requisitionNumber = generateRequisitionNumber();
    const userId = req.user?.userId || null;
    const sessionId = req.headers['x-session-id'] || `session_${Date.now()}`;
    const hospitalPkNo = 1; // Default hospital ID

    // Get numeric store IDs from UUIDs
    const storeFromPkNo = getStorePkNoFromUuid(reqFrom);
    const storeToPkNo = getStorePkNoFromUuid(reqTo);

    const entryByUuid = parseAuthUserUuid(userId);

    // Insert requisition into legacy table
    const requisitionResult = await client.query(
      `INSERT INTO public.edih_requisition_master 
        (requisition_uid, requisition_date, store_pk_no, requisition_from_store_uuid, requisition_to_store_uuid,
         requisition_status, notes, au_entry_by, au_entry_session, au_entry_hospital_pk_no,
         submit_ind, approved_ind, entry_by_user_id)
       VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING requisition_pk_no, requisition_uid`,
      [
        requisitionNumber,
        date,
        storeFromPkNo,
        reqFrom,
        reqTo,
        0, // requisition_status: 0 = draft
        notes || null,
        userId ? 1 : 1, // au_entry_by (numeric legacy column)
        sessionId,
        hospitalPkNo,
        0, // submit_ind: 0 = not submitted
        0, // approved_ind: 0 = not approved
        entryByUuid,
      ]
    );

    const requisition = requisitionResult.rows[0];

    // Insert requisition items into legacy table
    for (const item of items) {
      const itemPkNo = item.medicineId ? getItemPkNoFromUuid(item.medicineId) : null;

      await client.query(
        `INSERT INTO public.edih_requisition_details
          (requisition_pk_no, item_pk_no, item_barcode, item_name, quantity,
           dosage_form, au, category, current_stock, medicine_id_uuid,
           au_entry_by, au_entry_session, au_entry_hospital_pk_no, status)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          requisition.requisition_pk_no,
          itemPkNo || 0,
          item.itemCode || null,
          item.itemName,
          item.requisitionQty || 0,
          item.dosageForm || null,
          item.au || null,
          item.category || null,
          item.currentStock || 0,
          item.medicineId || null,
          userId ? 1 : 1,
          sessionId,
          hospitalPkNo,
          1, // status: 1 = active
        ]
      );
    }

    // Save as template if templateName provided
    if (templateName) {
      await client.query(
        `INSERT INTO public.requisition_templates (name, requisition_from, requisition_to, items, created_by)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (name) DO UPDATE SET items = $4, updated_at = NOW()`,
        [
          templateName,
          reqFrom,
          reqTo,
          JSON.stringify(items),
          req.user?.userId || null,
        ]
      );
    }

    await client.query('COMMIT');
    res.json({ id: requisition.requisition_pk_no.toString(), requisitionNumber: requisition.requisition_uid });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create requisition error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Get all requisitions
router.get('/', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    if (!(await hasLegacyRequisitionTables())) {
      return res.json([]);
    }

    const { req_from, from_date, to_date, status } = req.query;

    const hasIssues = await hasRequisitionIssuesTable();
    const hasUserCols = await requisitionMasterHasAuthUserUuidColumns();
    const issueSelect = hasIssues
      ? `ri.issue_number as issue_number,
        ri.issue_date::text as issue_date`
      : `NULL::text as issue_number,
        NULL::text as issue_date`;
    const issueJoin = hasIssues
      ? `LEFT JOIN public.requisition_issues ri ON ri.requisition_pk_no = r.requisition_pk_no`
      : '';

    let sql = `
      SELECT 
        r.requisition_pk_no as id,
        r.requisition_uid as requisition_number,
        r.requisition_date::text as requisition_date,
        r.requisition_from_store_uuid as requisition_from,
        r.requisition_to_store_uuid as requisition_to,
        CASE 
          WHEN r.requisition_status = 0 THEN 'draft'
          WHEN r.requisition_status = 1 THEN 'submitted'
          WHEN r.requisition_status = 3 THEN 'issued'
          WHEN r.requisition_status = 2 THEN 'received'
          ELSE 'cancelled'
        END as status,
        r.notes,
        r.approved_at,
        r.submit_at,
        ${issueSelect},
        json_build_object('name', lf.name) as requisition_from_location,
        json_build_object('name', lt.name) as requisition_to_location,
        ${entryByUserSelectSql(hasUserCols)}
      FROM public.edih_requisition_master r
      LEFT JOIN public.locations lf ON r.requisition_from_store_uuid = lf.id
      LEFT JOIN public.locations lt ON r.requisition_to_store_uuid = lt.id
      ${entryByUserJoinSql(hasUserCols)}
      ${issueJoin}
      WHERE lf.tenant_id = $1 AND lt.tenant_id = $1
    `;

    const params: unknown[] = [tenantId];
    let paramCount = 2;

    if (req_from) {
      sql += ` AND r.requisition_from_store_uuid = $${paramCount}`;
      params.push(req_from);
      paramCount++;
    }

    if (from_date) {
      sql += ` AND DATE(r.requisition_date) >= $${paramCount}`;
      params.push(from_date);
      paramCount++;
    }

    if (to_date) {
      sql += ` AND DATE(r.requisition_date) <= $${paramCount}`;
      params.push(to_date);
      paramCount++;
    }

    if (status) {
      // Map status string to numeric
      let statusNum = 0;
      if (status === 'draft') statusNum = 0;
      else if (status === 'submitted') statusNum = 1;
      else if (status === 'issued') statusNum = 3;
      else if (status === 'received') statusNum = 2;
      sql += ` AND r.requisition_status = $${paramCount}`;
      params.push(statusNum);
      paramCount++;
    }

    sql += ` ORDER BY r.requisition_date DESC, r.au_entry_at DESC`;

    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Get requisitions error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Template routes must be registered before GET /:id so paths like /templates/list match correctly.
router.get('/templates/list', async (req, res) => {
  try {
    const result = await query(
      `SELECT id, name, requisition_from, requisition_to, created_at
       FROM public.requisition_templates
       ORDER BY name`,
      []
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Get requisition templates error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.get('/templates/id/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await query(
      `SELECT * FROM public.requisition_templates WHERE id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Template not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get template by ID error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.get('/templates/:name', async (req, res) => {
  try {
    const { name } = req.params;
    const result = await query(
      `SELECT * FROM public.requisition_templates WHERE name = $1`,
      [name]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Template not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get template by name error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// --- Issue / receive (register before GET /:id) ---
router.get('/issue-queue', async (req, res) => {
  try {
    if (!(await hasLegacyRequisitionTables())) {
      return res.json([]);
    }
    const { location_id, from_date, to_date } = req.query;
    const hasUserCols = await requisitionMasterHasAuthUserUuidColumns();
    const params: any[] = [];
    let sql = `
      SELECT 
        r.requisition_pk_no as id,
        r.requisition_uid as requisition_number,
        r.requisition_date::text as requisition_date,
        r.requisition_from_store_uuid as requisition_from,
        r.requisition_to_store_uuid as requisition_to,
        json_build_object('name', lf.name) as requisition_from_location,
        json_build_object('name', lt.name) as requisition_to_location,
        ${entryByUserSelectSql(hasUserCols)}
      FROM public.edih_requisition_master r
      LEFT JOIN public.locations lf ON r.requisition_from_store_uuid = lf.id
      LEFT JOIN public.locations lt ON r.requisition_to_store_uuid = lt.id
      ${entryByUserJoinSql(hasUserCols)}
      WHERE r.requisition_status = 1
    `;
    let n = 1;
    if (location_id && String(location_id).trim()) {
      sql += ` AND r.requisition_to_store_uuid = $${n}`;
      params.push(String(location_id).trim());
      n++;
    }
    if (from_date) {
      sql += ` AND DATE(r.requisition_date) >= $${n}`;
      params.push(from_date);
      n++;
    }
    if (to_date) {
      sql += ` AND DATE(r.requisition_date) <= $${n}`;
      params.push(to_date);
      n++;
    }
    sql += ` ORDER BY r.requisition_date ASC, r.requisition_pk_no ASC`;
    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Issue queue error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.get('/issue-history', async (req, res) => {
  try {
    if (!(await hasLegacyRequisitionTables())) {
      return res.json([]);
    }
    if (!(await hasRequisitionIssuesTable())) {
      return res.json([]);
    }
    const { location_id, from_date, to_date } = req.query;
    const hasUserCols = await requisitionMasterHasAuthUserUuidColumns();
    const params: any[] = [];
    let sql = `
      SELECT 
        r.requisition_pk_no as id,
        r.requisition_uid as requisition_number,
        r.requisition_date::text as requisition_date,
        ri.issue_number,
        ri.issue_date::text as issue_date,
        r.requisition_from_store_uuid as requisition_from,
        r.requisition_to_store_uuid as requisition_to,
        json_build_object('name', lf.name) as requisition_from_location,
        json_build_object('name', lt.name) as requisition_to_location,
        (SELECT COALESCE(SUM(il.issue_qty), 0)::float8
           FROM public.requisition_issue_lines il
          WHERE il.issue_id = ri.id) AS "issuedQtyTotal",
        ${entryByUserSelectSql(hasUserCols)},
        CASE 
          WHEN r.requisition_status = 3 THEN 'issued'
          WHEN r.requisition_status = 2 THEN 'received'
          ELSE 'other'
        END as status
      FROM public.requisition_issues ri
      INNER JOIN public.edih_requisition_master r ON r.requisition_pk_no = ri.requisition_pk_no
      LEFT JOIN public.locations lf ON r.requisition_from_store_uuid = lf.id
      LEFT JOIN public.locations lt ON r.requisition_to_store_uuid = lt.id
      ${entryByUserJoinSql(hasUserCols)}
      WHERE 1=1
    `;
    let n = 1;
    if (location_id && String(location_id).trim()) {
      sql += ` AND ri.issuing_location_id = $${n}`;
      params.push(String(location_id).trim());
      n++;
    }
    if (from_date) {
      sql += ` AND ri.issue_date >= $${n}::date`;
      params.push(from_date);
      n++;
    }
    if (to_date) {
      sql += ` AND ri.issue_date <= $${n}::date`;
      params.push(to_date);
      n++;
    }
    sql += ` ORDER BY ri.issue_date DESC NULLS LAST, ri.created_at DESC`;
    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Issue history error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

/**
 * One row per requisition line on the chalan: FIFO batch slices are summed by `requisitiondtl_pk_no`.
 * Optional `requisition_pk_no` returns only that requisition's issue row(s).
 */
router.get('/issue-history/demand-summary', async (req, res) => {
  try {
    if (!(await hasLegacyRequisitionTables())) {
      return res.json([]);
    }
    if (!(await hasRequisitionIssuesTable())) {
      return res.json([]);
    }
    const { location_id, from_date, to_date, requisition_pk_no } = req.query;
    const reqPkRaw =
      requisition_pk_no != null && String(requisition_pk_no).trim() !== ''
        ? String(requisition_pk_no).trim()
        : '';
    const reqPkValid = /^\d+$/.test(reqPkRaw);
    const params: unknown[] = [];
    let n = 1;
    let sql = `
      SELECT
        r.requisition_pk_no::text AS id,
        r.requisition_uid::text AS requisition_number,
        r.requisition_date::text AS requisition_date,
        ri.issue_number,
        ri.issue_date::text AS issue_date,
        COALESCE(lf_from.name, '—') AS requesting_store_name,
        COALESCE(lt_to.name, '—') AS fulfilling_store_name,
        (
          SELECT COALESCE(
            json_agg(
              json_build_object(
                'batch_no', '—',
                'item_code', COALESCE(rd.item_barcode::text, ''),
                'type', COALESCE(
                  NULLIF(trim(COALESCE(rd.dosage_form::text, '')), ''),
                  NULLIF(trim(COALESCE(rd.au::text, '')), ''),
                  ''
                ),
                'item_name', COALESCE(rd.item_name::text, ''),
                'au', COALESCE(rd.au::text, ''),
                'category', COALESCE(NULLIF(trim(COALESCE(rd.category::text, '')), ''), 'MEDICINE'),
                'requisition_qty', rd.quantity,
                'issue_qty', agg.issue_qty_total
              )
              ORDER BY COALESCE(NULLIF(trim(COALESCE(rd.category::text, '')), ''), 'MEDICINE'),
                       rd.item_name::text NULLS LAST
            ),
            '[]'::json
          )
          FROM (
            SELECT il2.requisitiondtl_pk_no, SUM(il2.issue_qty)::float8 AS issue_qty_total
              FROM public.requisition_issue_lines il2
             WHERE il2.issue_id = ri.id
             GROUP BY il2.requisitiondtl_pk_no
          ) agg
          INNER JOIN public.edih_requisition_details rd
            ON rd.requisitiondtl_pk_no = agg.requisitiondtl_pk_no
        ) AS lines
      FROM public.requisition_issues ri
      INNER JOIN public.edih_requisition_master r ON r.requisition_pk_no = ri.requisition_pk_no
      LEFT JOIN public.locations lf_from ON r.requisition_from_store_uuid = lf_from.id
      LEFT JOIN public.locations lt_to ON r.requisition_to_store_uuid = lt_to.id
      WHERE 1=1
    `;
    if (reqPkValid) {
      sql += ` AND r.requisition_pk_no = $${n}::bigint`;
      params.push(reqPkRaw);
      n++;
    } else {
      if (location_id && String(location_id).trim()) {
        sql += ` AND ri.issuing_location_id = $${n}`;
        params.push(String(location_id).trim());
        n++;
      }
      if (from_date) {
        sql += ` AND ri.issue_date >= $${n}::date`;
        params.push(from_date);
        n++;
      }
      if (to_date) {
        sql += ` AND ri.issue_date <= $${n}::date`;
        params.push(to_date);
        n++;
      }
    }
    sql += `
      ORDER BY ri.issue_date DESC NULLS LAST, ri.created_at DESC
    `;
    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Issue history demand-summary error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.get('/:id/issue-data', async (req, res) => {
  try {
    if (!(await hasLegacyRequisitionTables())) {
      return res.status(503).json(legacyRequisitionUnavailable());
    }
    const requisitionPkNo = parseInt(req.params.id, 10);
    if (Number.isNaN(requisitionPkNo)) {
      return res.status(400).json({ error: 'Invalid id' });
    }
    const tenantId = getReqTenantId(req);
    if (!(await assertRequisitionInTenant(requisitionPkNo, tenantId))) {
      return res.status(404).json({ error: 'Requisition not found' });
    }
    const head = await query(
      `SELECT 
        r.requisition_pk_no as id,
        r.requisition_uid as requisition_number,
        r.requisition_date::text as requisition_date,
        r.requisition_from_store_uuid as requisition_from,
        r.requisition_to_store_uuid as requisition_to,
        r.requisition_status,
        json_build_object('name', lf.name) as requisition_from_location,
        json_build_object('name', lt.name) as requisition_to_location
      FROM public.edih_requisition_master r
      LEFT JOIN public.locations lf ON r.requisition_from_store_uuid = lf.id
      LEFT JOIN public.locations lt ON r.requisition_to_store_uuid = lt.id
      WHERE r.requisition_pk_no = $1`,
      [requisitionPkNo]
    );
    if (head.rows.length === 0) {
      return res.status(404).json({ error: 'Requisition not found' });
    }
    const h = head.rows[0];
    const st = Number(h.requisition_status);
    if (st !== 1) {
      const labels: Record<number, string> = { 0: 'draft', 1: 'submitted', 2: 'received', 3: 'issued' };
      const label = labels[st] ?? `status_${st}`;
      let issue_message = '';
      if (st === 0) {
        issue_message =
          'This requisition is still a draft. Open it from the requisition list, complete lines, and submit before issuing.';
      } else if (st === 3) {
        issue_message =
          'This requisition has already been issued. Stock was taken from the fulfilling store; the requesting store should receive the chalan from the requisition list. You can open Issue history / demand summary to review the issue document.';
      } else if (st === 2) {
        issue_message = 'This requisition is fully received and closed. Issuing is not available.';
      } else {
        issue_message = `This requisition cannot be issued (current status: ${label}).`;
      }

      return res.json({
        ...h,
        issuing_location_id: h.requisition_to,
        requesting_location_id: h.requisition_from,
        lines: [],
        can_issue: false,
        requisition_status: st,
        status_label: label,
        issue_message,
      });
    }

    const lines = await query(
      `SELECT 
        rd.requisitiondtl_pk_no,
        rd.medicine_id_uuid as medicine_id,
        rd.item_barcode as item_code,
        rd.item_name,
        rd.dosage_form,
        rd.au,
        rd.category,
        rd.quantity as requisition_qty,
        COALESCE(SUM(eisd.balance_qty), 0)::float8 as stock_at_issuer,
        COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', e.id::text,
              'batch_number', e.batch_no,
              'expiry_date', e.expiry_date,
              'balance_qty', e.balance_qty
            ) ORDER BY e.expiry_date ASC NULLS LAST, e.au_entry_at ASC
          )
          FROM public.edi_itemstock_dtl e
          WHERE e.medicine_id = rd.medicine_id_uuid
            AND e.location_id = $2::uuid
            AND e.status = 1
            AND e.balance_qty > 0
        ), '[]'::jsonb) AS available_batches
      FROM public.edih_requisition_details rd
      LEFT JOIN public.edi_itemstock_dtl eisd
        ON eisd.medicine_id = rd.medicine_id_uuid
       AND eisd.location_id = $2
       AND eisd.status = 1
      WHERE rd.requisition_pk_no = $1
      GROUP BY rd.requisitiondtl_pk_no, rd.medicine_id_uuid, rd.item_barcode, rd.item_name,
               rd.dosage_form, rd.au, rd.category, rd.quantity
      ORDER BY rd.requisitiondtl_pk_no`,
      [requisitionPkNo, h.requisition_to]
    );

    res.json({
      ...h,
      issuing_location_id: h.requisition_to,
      requesting_location_id: h.requisition_from,
      lines: lines.rows,
      can_issue: true,
    });
  } catch (error) {
    console.error('issue-data error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/:id/issue', async (req, res) => {
  try {
    if (!(await hasLegacyRequisitionTables())) {
      return res.status(503).json(legacyRequisitionUnavailable());
    }
    if (!(await hasRequisitionIssuesTable())) {
      return res.status(503).json(requisitionIssuesUnavailable());
    }
    const requisitionPkNo = parseInt(req.params.id, 10);
    if (Number.isNaN(requisitionPkNo)) {
      return res.status(400).json({ error: 'Invalid id' });
    }
    const tenantId = getReqTenantId(req);
    if (!(await assertRequisitionInTenant(requisitionPkNo, tenantId))) {
      return res.status(404).json({ error: 'Requisition not found' });
    }
    const { issue_date, issuing_location_id, lines } = req.body;
    if (!issuing_location_id) {
      return res.status(400).json({ error: 'issuing_location_id is required' });
    }
    if (!(await assertLocationInTenant(String(issuing_location_id), tenantId))) {
      return res.status(400).json({ error: 'Issuing store must belong to this organization' });
    }
    if (!Array.isArray(lines) || lines.length === 0) {
      return res.status(400).json({ error: 'lines[] is required' });
    }
    const userId = req.user?.userId ?? null;
    const out = await executeRequisitionIssue({
      requisitionPkNo,
      issuingLocationId: String(issuing_location_id),
      issueDate: issue_date || new Date().toISOString().slice(0, 10),
      userId,
      lines: lines.map((x: any) => {
        const rawBatches = Array.isArray(x.batches) ? x.batches : [];
        const batches = rawBatches
          .map((b: any) => ({
            batch_id: String(b.batch_id ?? '').trim(),
            issue_qty: Number(b.issue_qty),
          }))
          .filter((b: { batch_id: string; issue_qty: number }) => b.batch_id.length > 0 && Number.isFinite(b.issue_qty) && b.issue_qty > 0);
        return {
          requisitiondtl_pk_no: Number(x.requisitiondtl_pk_no),
          issue_qty: x.issue_qty != null && x.issue_qty !== '' ? Number(x.issue_qty) : undefined,
          batches: batches.length > 0 ? batches : undefined,
        };
      }),
    });
    res.json(out);
  } catch (error: any) {
    console.error('issue error:', error);
    res.status(400).json({ error: error?.message || getSafeErrorMessage(error, 'Issue failed') });
  }
});

router.get('/:id/receive-data', async (req, res) => {
  try {
    if (!(await hasLegacyRequisitionTables())) {
      return res.status(503).json(legacyRequisitionUnavailable());
    }
    if (!(await hasRequisitionIssuesTable())) {
      return res.status(503).json(requisitionIssuesUnavailable());
    }
    const requisitionPkNo = parseInt(req.params.id, 10);
    if (Number.isNaN(requisitionPkNo)) {
      return res.status(400).json({ error: 'Invalid id' });
    }
    const tenantId = getReqTenantId(req);
    if (!(await assertRequisitionInTenant(requisitionPkNo, tenantId))) {
      return res.status(404).json({ error: 'Requisition not found' });
    }
    const head = await query(
      `SELECT 
        r.requisition_pk_no as id,
        r.requisition_uid as requisition_number,
        r.requisition_date::text as requisition_date,
        r.requisition_from_store_uuid as requisition_from,
        r.requisition_to_store_uuid as requisition_to,
        r.requisition_status,
        json_build_object('name', lf.name) as requisition_from_location,
        json_build_object('name', lt.name) as requisition_to_location,
        ri.issue_number,
        ri.issue_date::text as issue_date
      FROM public.edih_requisition_master r
      LEFT JOIN public.locations lf ON r.requisition_from_store_uuid = lf.id
      LEFT JOIN public.locations lt ON r.requisition_to_store_uuid = lt.id
      LEFT JOIN public.requisition_issues ri ON ri.requisition_pk_no = r.requisition_pk_no
      WHERE r.requisition_pk_no = $1`,
      [requisitionPkNo]
    );
    if (head.rows.length === 0) {
      return res.status(404).json({ error: 'Requisition not found' });
    }
    const h = head.rows[0];
    const st = Number(h.requisition_status);
    // Fully received: allow GET so refetch after close does not 400 (client also skips refetch on complete).
    if (st === 2) {
      return res.json({
        ...h,
        requesting_location_id: h.requisition_from,
        issuing_location_id: h.requisition_to,
        lines: [],
        receive_complete: true,
      });
    }
    if (st !== 3) {
      return res.status(400).json({ error: 'Requisition is not awaiting receive' });
    }

    const issueRows = await query(`SELECT id FROM public.requisition_issues WHERE requisition_pk_no = $1`, [
      requisitionPkNo,
    ]);
    if (issueRows.rows.length === 0) {
      return res.status(400).json({ error: 'No issue document found' });
    }
    const issueId = issueRows.rows[0].id;

    const lines = await query(
      `SELECT 
        il.id as issue_line_id,
        il.medicine_id,
        il.batch_id,
        il.issue_qty,
        il.received_qty,
        (il.issue_qty - il.received_qty) as remaining_qty,
        rd.quantity as requisition_qty,
        rd.item_barcode as item_code,
        rd.item_name,
        rd.dosage_form,
        rd.au,
        rd.category,
        eis.batch_no as source_batch_no,
        eis.expiry_date::text as source_expiry_date
      FROM public.requisition_issue_lines il
      INNER JOIN public.edih_requisition_details rd ON rd.requisitiondtl_pk_no = il.requisitiondtl_pk_no
      LEFT JOIN LATERAL (
        SELECT e.batch_no, e.expiry_date
        FROM public.edi_itemstock_dtl e
        WHERE (e.id::text = il.batch_id OR e.stockdtl_pk_no::text = il.batch_id)
          AND e.status = 1
        LIMIT 1
      ) eis ON true
      WHERE il.issue_id = $1
      ORDER BY rd.item_name, il.id`,
      [issueId]
    );

    res.json({
      ...h,
      requesting_location_id: h.requisition_from,
      issuing_location_id: h.requisition_to,
      lines: lines.rows,
    });
  } catch (error) {
    console.error('receive-data error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/:id/receive', async (req, res) => {
  try {
    if (!(await hasLegacyRequisitionTables())) {
      return res.status(503).json(legacyRequisitionUnavailable());
    }
    if (!(await hasRequisitionIssuesTable())) {
      return res.status(503).json(requisitionIssuesUnavailable());
    }
    const requisitionPkNo = parseInt(req.params.id, 10);
    if (Number.isNaN(requisitionPkNo)) {
      return res.status(400).json({ error: 'Invalid id' });
    }
    const tenantId = getReqTenantId(req);
    if (!(await assertRequisitionInTenant(requisitionPkNo, tenantId))) {
      return res.status(404).json({ error: 'Requisition not found' });
    }
    const { requesting_location_id, lines } = req.body;
    if (!requesting_location_id) {
      return res.status(400).json({ error: 'requesting_location_id is required' });
    }
    if (!(await assertLocationInTenant(String(requesting_location_id), tenantId))) {
      return res.status(400).json({ error: 'Requesting store must belong to this organization' });
    }
    if (!Array.isArray(lines) || lines.length === 0) {
      return res.status(400).json({ error: 'lines[] is required' });
    }
    const userId = req.user?.userId ?? null;
    const out = await executeRequisitionReceive({
      requisitionPkNo,
      requestingLocationId: String(requesting_location_id),
      userId,
      lines: lines.map((x: any) => ({
        issue_line_id: String(x.issue_line_id),
        receive_qty: Number(x.receive_qty),
        receiving_batch_no:
          x.receiving_batch_no != null && String(x.receiving_batch_no).trim()
            ? String(x.receiving_batch_no).trim().slice(0, 100)
            : undefined,
      })),
    });
    res.json(out);
  } catch (error: any) {
    console.error('receive error:', error);
    res.status(400).json({ error: error?.message || getSafeErrorMessage(error, 'Receive failed') });
  }
});

// Get requisition by ID
router.get('/:id', async (req, res) => {
  try {
    if (!(await hasLegacyRequisitionTables())) {
      return res.status(503).json(legacyRequisitionUnavailable());
    }

    const { id } = req.params;
    const requisitionPkNo = parseInt(id);
    const tenantId = getReqTenantId(req);
    if (Number.isNaN(requisitionPkNo) || !(await assertRequisitionInTenant(requisitionPkNo, tenantId))) {
      return res.status(404).json({ error: 'Requisition not found' });
    }

    const hasIssues = await hasRequisitionIssuesTable();
    const hasUserCols = await requisitionMasterHasAuthUserUuidColumns();
    const issueSelect = hasIssues
      ? `ri.issue_number,
        ri.issue_date::text as issue_date`
      : `NULL::text as issue_number,
        NULL::text as issue_date`;
    const issueJoin = hasIssues
      ? `LEFT JOIN public.requisition_issues ri ON ri.requisition_pk_no = r.requisition_pk_no`
      : '';

    const requisitionResult = await query(
      `SELECT 
        r.requisition_pk_no as id,
        r.requisition_uid as requisition_number,
        r.requisition_date::text as requisition_date,
        r.requisition_from_store_uuid as requisition_from,
        r.requisition_to_store_uuid as requisition_to,
        CASE 
          WHEN r.requisition_status = 0 THEN 'draft'
          WHEN r.requisition_status = 1 THEN 'submitted'
          WHEN r.requisition_status = 3 THEN 'issued'
          WHEN r.requisition_status = 2 THEN 'received'
          ELSE 'cancelled'
        END as status,
        r.notes,
        r.approved_at,
        r.submit_at,
        r.approved_by,
        r.submit_by,
        ${issueSelect},
        json_build_object('name', lf.name) as requisition_from_location,
        json_build_object('name', lt.name) as requisition_to_location,
        ${entryByUserSelectSql(hasUserCols)}
      FROM public.edih_requisition_master r
      LEFT JOIN public.locations lf ON r.requisition_from_store_uuid = lf.id
      LEFT JOIN public.locations lt ON r.requisition_to_store_uuid = lt.id
      ${entryByUserJoinSql(hasUserCols)}
      ${issueJoin}
      WHERE r.requisition_pk_no = $1`,
      [requisitionPkNo]
    );

    if (requisitionResult.rows.length === 0) {
      return res.status(404).json({ error: 'Requisition not found' });
    }

    const requisition = requisitionResult.rows[0];

    const itemsResult = await query(
      `SELECT 
        rd.requisitiondtl_pk_no as id,
        rd.item_pk_no,
        rd.item_barcode as item_code,
        rd.item_name,
        rd.quantity as requisition_qty,
        rd.quantity as issue_qty,
        rd.dosage_form,
        rd.au,
        rd.category,
        rd.current_stock,
        rd.medicine_id_uuid as medicine_id,
        json_build_object(
          'id', m.id,
          'name', m.name,
          'barcode', m.barcode
        ) as medicine
      FROM public.edih_requisition_details rd
      LEFT JOIN public.medicines m ON rd.medicine_id_uuid = m.id
      WHERE rd.requisition_pk_no = $1
      ORDER BY rd.requisitiondtl_pk_no`,
      [requisitionPkNo]
    );

    // Transform items to match frontend expectations
    requisition.items = itemsResult.rows.map(item => ({
      id: item.id,
      medicineId: item.medicine_id,
      itemCode: item.item_code,
      itemName: item.item_name,
      dosageForm: item.dosage_form,
      au: item.au,
      category: item.category,
      currentStock: item.current_stock || 0,
      requisitionQty: item.requisition_qty || 0,
      issueQty: item.issue_qty || item.requisition_qty || 0,
      medicine: item.medicine,
    }));

    res.json(requisition);
  } catch (error) {
    console.error('Get requisition by ID error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Update requisition (only for draft status)
router.put('/:id', async (req, res) => {
  if (!(await hasLegacyRequisitionTables())) {
    return res.status(503).json(legacyRequisitionUnavailable());
  }

  const client = await getClient();
  try {
    const { id } = req.params;
    const { date, reqFrom, reqTo, items, notes } = req.body;
    const requisitionPkNo = parseInt(id);
    const userId = req.user?.userId || null;
    const sessionId = req.headers['x-session-id'] || `session_${Date.now()}`;
    const tenantId = getReqTenantId(req);

    if (Number.isNaN(requisitionPkNo) || !(await assertRequisitionInTenant(requisitionPkNo, tenantId))) {
      return res.status(404).json({ error: 'Requisition not found' });
    }

    // Check if requisition exists and is in draft status
    const checkResult = await query(
      `SELECT requisition_status FROM public.edih_requisition_master WHERE requisition_pk_no = $1`,
      [requisitionPkNo]
    );

    if (checkResult.rows.length === 0) {
      return res.status(404).json({ error: 'Requisition not found' });
    }

    if (checkResult.rows[0].requisition_status !== 0) {
      return res.status(400).json({ error: 'Only draft requisitions can be edited' });
    }

    if (!date || !reqFrom || !reqTo) {
      return res.status(400).json({ error: 'Date, Req From, and Req To are required' });
    }
    if (!(await assertLocationInTenant(String(reqFrom), tenantId)) || !(await assertLocationInTenant(String(reqTo), tenantId))) {
      return res.status(400).json({ error: 'Requisition stores must belong to this organization' });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one item is required' });
    }

    const storeErr = requisitionStoresMustDiffer(reqFrom, reqTo);
    if (storeErr) {
      return res.status(400).json({ error: storeErr });
    }

    await client.query('BEGIN');

    const storeFromPkNo = getStorePkNoFromUuid(reqFrom);
    const storeToPkNo = getStorePkNoFromUuid(reqTo);

    const entryUuid = parseAuthUserUuid(userId);

    // Update requisition
    await client.query(
      `UPDATE public.edih_requisition_master 
       SET requisition_date = $1::date, store_pk_no = $2, requisition_from_store_uuid = $3, 
           requisition_to_store_uuid = $4, notes = $5, 
           au_update_at = NOW(), au_update_by = $6, au_update_session = $7,
           entry_by_user_id = COALESCE(entry_by_user_id, $8::uuid)
       WHERE requisition_pk_no = $9`,
      [date, storeFromPkNo, reqFrom, reqTo, notes || null, userId ? 1 : 1, sessionId, entryUuid, requisitionPkNo]
    );

    // Delete existing items
    await client.query('DELETE FROM public.edih_requisition_details WHERE requisition_pk_no = $1', [requisitionPkNo]);

    // Insert updated items
    for (const item of items) {
      const itemPkNo = item.medicineId ? getItemPkNoFromUuid(item.medicineId) : null;

      await client.query(
        `INSERT INTO public.edih_requisition_details
          (requisition_pk_no, item_pk_no, item_barcode, item_name, quantity,
           dosage_form, au, category, current_stock, medicine_id_uuid,
           au_entry_by, au_entry_session, au_entry_hospital_pk_no, status)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          requisitionPkNo,
          itemPkNo || 0,
          item.itemCode || null,
          item.itemName,
          item.requisitionQty || 0,
          item.dosageForm || null,
          item.au || null,
          item.category || null,
          item.currentStock || 0,
          item.medicineId || null,
          userId ? 1 : 1,
          sessionId,
          1, // hospital_pk_no
          1, // status
        ]
      );
    }

    await client.query('COMMIT');
    res.json({ success: true, id: requisitionPkNo.toString() });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Update requisition error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Update requisition status (submit, receive, etc.)
router.patch('/:id/status', async (req, res) => {
  if (!(await hasLegacyRequisitionTables())) {
    return res.status(503).json(legacyRequisitionUnavailable());
  }

  const client = await getClient();
  try {
    const { id } = req.params;
    const { status, issue_number, issue_date } = req.body;
    const requisitionPkNo = parseInt(id);
    const userId = req.user?.userId || null;
    const tenantId = getReqTenantId(req);
    if (Number.isNaN(requisitionPkNo) || !(await assertRequisitionInTenant(requisitionPkNo, tenantId))) {
      return res.status(404).json({ error: 'Requisition not found' });
    }

    if (!status) {
      return res.status(400).json({ error: 'Status is required' });
    }

    if (status === 'received') {
      return res.status(400).json({
        error:
          'Use the Receive screen: POST /requisitions/:id/receive records stock into the requesting store.',
      });
    }

    if (status === 'submitted') {
      const existing = await query(
        `SELECT requisition_status,
                requisition_from_store_uuid AS req_from,
                requisition_to_store_uuid AS req_to
         FROM public.edih_requisition_master
         WHERE requisition_pk_no = $1`,
        [requisitionPkNo]
      );
      if (existing.rows.length === 0) {
        return res.status(404).json({ error: 'Requisition not found' });
      }
      if (Number(existing.rows[0].requisition_status) !== 0) {
        return res.status(400).json({ error: 'Only draft requisitions can be submitted' });
      }
      const storeErr = requisitionStoresMustDiffer(existing.rows[0].req_from, existing.rows[0].req_to);
      if (storeErr) {
        return res.status(400).json({ error: storeErr });
      }
    }

    // Map status string to numeric
    let statusNum = 0;
    let submitInd = 0;
    let approvedInd = 0;

    if (status === 'draft') {
      statusNum = 0;
      submitInd = 0;
    } else if (status === 'submitted') {
      statusNum = 1;
      submitInd = 1;
    } else {
      return res.status(400).json({ error: 'Unsupported status' });
    }

    await client.query('BEGIN');

    const updateFields = [
      'requisition_status = $1',
      'submit_ind = $2',
      'approved_ind = $3',
      'au_update_at = NOW()',
      'au_update_by = $4'
    ];
    const params: unknown[] = [statusNum, submitInd, approvedInd, userId ? 1 : 1];
    let paramCount = 5;

    if (status === 'submitted') {
      updateFields.push(`submit_at = NOW()`);
      updateFields.push(`submit_by = $${paramCount}`);
      params.push(userId ? 1 : 1);
      paramCount++;
      const subUuid = parseAuthUserUuid(userId);
      if (subUuid) {
        updateFields.push(`submit_by_user_id = $${paramCount}`);
        params.push(subUuid);
        paramCount++;
      }
    }

    params.push(requisitionPkNo);

    await client.query(
      `UPDATE public.edih_requisition_master 
       SET ${updateFields.join(', ')}
       WHERE requisition_pk_no = $${paramCount}`,
      params
    );

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Update requisition status error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Delete requisition
router.delete('/:id', async (req, res) => {
  if (!(await hasLegacyRequisitionTables())) {
    return res.status(503).json(legacyRequisitionUnavailable());
  }

  const client = await getClient();
  try {
    const { id } = req.params;
    const requisitionPkNo = parseInt(id, 10);
    if (Number.isNaN(requisitionPkNo)) {
      return res.status(400).json({ error: 'Invalid id' });
    }
    const tenantId = getReqTenantId(req);
    if (!(await assertRequisitionInTenant(requisitionPkNo, tenantId))) {
      return res.status(404).json({ error: 'Requisition not found' });
    }

    const checkResult = await query(
      `SELECT requisition_status FROM public.edih_requisition_master WHERE requisition_pk_no = $1`,
      [requisitionPkNo]
    );
    if (checkResult.rows.length === 0) {
      return res.status(404).json({ error: 'Requisition not found' });
    }
    if (Number(checkResult.rows[0].requisition_status) !== 0) {
      return res.status(400).json({
        error:
          'Only draft requisitions can be deleted. Submitted or issued requisitions cannot be removed because stock may already be in transit.',
      });
    }

    await client.query('BEGIN');

    // Delete items first (foreign key constraint with CASCADE should handle this, but being explicit)
    await client.query('DELETE FROM public.edih_requisition_details WHERE requisition_pk_no = $1', [requisitionPkNo]);

    // Delete requisition
    await client.query('DELETE FROM public.edih_requisition_master WHERE requisition_pk_no = $1', [requisitionPkNo]);

    await client.query('COMMIT');
    res.json({ success: true });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete requisition error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

export default router;

