import express from 'express';
import { query } from '../config/database.js';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import { requirePerm } from '../middleware/require-permission.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import { writeAuditLog } from '../lib/audit-log.js';
import {
  getReqTenantId,
  pushTenantFilter,
  assertRowInTenant,
} from '../lib/tenant-scope.js';

const router = express.Router();
router.use(...authenticateWithTenant);

function tenantError(res: express.Response, err: unknown): express.Response | null {
  if ((err as Error).message === 'TENANT_REQUIRED') {
    return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
  }
  return null;
}

/** List patients for current organization */
router.get('/', requirePerm('patient.read'), async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { search, q } = req.query;
    const params: unknown[] = [];
    const where: string[] = [];
    pushTenantFilter(where, params, tenantId, 'patients');

    const term = (q || search) as string | undefined;
    if (term && String(term).trim()) {
      params.push(`%${String(term).trim()}%`);
      where.push(
        `(patients.name ILIKE $${params.length} OR patients.phone ILIKE $${params.length} OR patients.email ILIKE $${params.length})`
      );
    }

    const result = await query(
      `SELECT id, name, phone, email, date_of_birth, gender, address,
              allergies, medical_conditions, loyalty_points, created_at, updated_at
       FROM public.patients
       WHERE ${where.join(' AND ')}
       ORDER BY created_at DESC`,
      params
    );

    await writeAuditLog({
      tenantId,
      userId: req.user?.userId,
      membershipId: req.membershipId,
      action: 'patient.list',
      resourceType: 'patient',
      metadata: { count: result.rows.length },
      req,
    });

    res.json(result.rows);
  } catch (error) {
    const te = tenantError(res, error);
    if (te) return te;
    console.error('Get patients error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

/** Get one patient */
router.get('/:id', requirePerm('patient.read'), async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;

    const result = await query(
      `SELECT id, name, phone, email, date_of_birth, gender, address,
              allergies, medical_conditions, loyalty_points, created_at, updated_at
       FROM public.patients
       WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Patient not found' });
    }

    await writeAuditLog({
      tenantId,
      userId: req.user?.userId,
      membershipId: req.membershipId,
      action: 'patient.read',
      resourceType: 'patient',
      resourceId: id,
      req,
    });

    res.json(result.rows[0]);
  } catch (error) {
    const te = tenantError(res, error);
    if (te) return te;
    console.error('Get patient error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

/** Create patient */
router.post('/', requirePerm('patient.create'), async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const {
      name,
      phone,
      email,
      date_of_birth,
      gender,
      address,
      allergies,
      medical_conditions,
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'Patient name is required' });
    }

    const result = await query(
      `INSERT INTO public.patients (
        name, phone, email, date_of_birth, gender, address,
        allergies, medical_conditions, tenant_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
      [
        String(name).trim(),
        phone || null,
        email || null,
        date_of_birth || null,
        gender || null,
        address || null,
        Array.isArray(allergies) ? allergies : [],
        Array.isArray(medical_conditions) ? medical_conditions : [],
        tenantId,
      ]
    );

    const row = result.rows[0];
    await writeAuditLog({
      tenantId,
      userId: req.user?.userId,
      membershipId: req.membershipId,
      action: 'patient.create',
      resourceType: 'patient',
      resourceId: String(row.id),
      newValues: { name: row.name, phone: row.phone },
      req,
    });

    res.status(201).json(row);
  } catch (error) {
    const te = tenantError(res, error);
    if (te) return te;
    console.error('Create patient error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

/** Update patient */
router.patch('/:id', requirePerm('patient.update'), async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;

    if (!(await assertRowInTenant('patients', id, tenantId))) {
      return res.status(404).json({ error: 'Patient not found' });
    }

    const fields = [
      'name',
      'phone',
      'email',
      'date_of_birth',
      'gender',
      'address',
      'allergies',
      'medical_conditions',
    ] as const;
    const updates: string[] = [];
    const params: unknown[] = [];
    let n = 1;

    for (const key of fields) {
      if (req.body[key] !== undefined) {
        updates.push(`${key} = $${n}`);
        params.push(req.body[key]);
        n++;
      }
    }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }
    updates.push(`updated_at = now()`);
    params.push(id, tenantId);

    const result = await query(
      `UPDATE public.patients SET ${updates.join(', ')}
       WHERE id = $${n} AND tenant_id = $${n + 1}
       RETURNING *`,
      params
    );

    await writeAuditLog({
      tenantId,
      userId: req.user?.userId,
      membershipId: req.membershipId,
      action: 'patient.update',
      resourceType: 'patient',
      resourceId: id,
      req,
    });

    res.json(result.rows[0]);
  } catch (error) {
    const te = tenantError(res, error);
    if (te) return te;
    console.error('Update patient error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

/** Delete patient (tenant-scoped). Prescriptions keep row with patient_id SET NULL. */
router.delete('/:id', requirePerm('patient.delete'), async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;

    if (!(await assertRowInTenant('patients', id, tenantId))) {
      return res.status(404).json({ error: 'Patient not found' });
    }

    await query(`DELETE FROM public.patients WHERE id = $1 AND tenant_id = $2`, [id, tenantId]);

    await writeAuditLog({
      tenantId,
      userId: req.user?.userId,
      membershipId: req.membershipId,
      action: 'patient.delete',
      resourceType: 'patient',
      resourceId: id,
      req,
    });

    res.json({ success: true });
  } catch (error) {
    const te = tenantError(res, error);
    if (te) return te;
    console.error('Delete patient error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

export default router;
