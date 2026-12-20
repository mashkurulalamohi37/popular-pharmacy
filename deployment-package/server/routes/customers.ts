import express from 'express';
import { query } from '../config/database.js';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import { getReqTenantId, pushTenantFilter, assertRowInTenant } from '../lib/tenant-scope.js';

const router = express.Router();
router.use(...authenticateWithTenant);

router.get('/', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { q, search, active_only, limit } = req.query;
    const params: unknown[] = [];
    const where: string[] = [];
    pushTenantFilter(where, params, tenantId, 'customers');

    const searchTerm = q || search;
    if (searchTerm) {
      params.push(`%${searchTerm}%`, `%${searchTerm}%`);
      where.push(
        `(customers.phone ILIKE $${params.length - 1} OR customers.name ILIKE $${params.length})`
      );
    }

    if (active_only === 'true') {
      params.push(true);
      where.push(`customers.is_active = $${params.length}`);
    }

    const limitClause = limit ? ` LIMIT ${Number(limit) || 10}` : '';
    const whereClause = `WHERE ${where.join(' AND ')}`;

    const result = await query(
      `SELECT id, name, phone, email, address, is_active, created_at, updated_at
       FROM public.customers
       ${whereClause}
       ORDER BY created_at DESC
       ${limitClause}`,
      params
    );

    res.json(result.rows);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Get customers error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { name, phone, email, address } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ error: 'Name and phone are required' });
    }

    const existing = await query(
      `SELECT id, name, phone, email, address, is_active
       FROM public.customers
       WHERE phone = $1 AND tenant_id = $2
       LIMIT 1`,
      [phone, tenantId]
    );
    if (existing.rows.length > 0) {
      return res.json(existing.rows[0]);
    }

    const result = await query(
      `INSERT INTO public.customers (id, name, phone, email, address, is_active, tenant_id)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, true, $5)
       RETURNING id, name, phone, email, address, is_active, created_at, updated_at`,
      [name, phone, email || null, address || null, tenantId]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Create customer error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.patch('/', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id, name, phone, email, address, is_active } = req.body;

    if (!id) {
      return res.status(400).json({ error: 'Customer ID is required' });
    }

    if (!(await assertRowInTenant('customers', id, tenantId))) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    const result = await query(
      `UPDATE public.customers
       SET name = COALESCE($2, name),
           phone = COALESCE($3, phone),
           email = COALESCE($4, email),
           address = COALESCE($5, address),
           updated_at = now(),
           is_active = COALESCE($6, is_active)
       WHERE id = $1 AND tenant_id = $7
       RETURNING id, name, phone, email, address, is_active, created_at, updated_at`,
      [id, name || null, phone || null, email || null, address || null, is_active, tenantId]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    if ((error as Error).message === 'TENANT_REQUIRED') {
      return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
    }
    console.error('Update customer error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

export default router;
