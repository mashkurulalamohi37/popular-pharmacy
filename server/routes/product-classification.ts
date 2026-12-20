import express from 'express';
import type { PoolClient } from 'pg';
import { query } from '../config/database.js';
import { authenticateToken } from '../middleware/auth.js';
import { getSafeErrorMessage } from '../lib/errors.js';

import { getInventorySchemaCapabilities } from '../lib/inventory-schema-capabilities.js';

const router = express.Router();

/** Validate class / family / segment chain; returns error message or null. */
export async function validateProductClassificationChain(
  product_class_id: string,
  product_family_id: string,
  product_segment_id: string | null | undefined,
  db?: Pick<PoolClient, 'query'>
): Promise<string | null> {
  const runQuery = db ? db.query.bind(db) : query;
  const cr = await runQuery(
    `SELECT id FROM public.product_classes WHERE id = $1 AND is_active = true`,
    [product_class_id]
  );
  if (!cr.rows[0]) return 'Invalid or inactive product class';

  const fr = await runQuery(
    `SELECT id, product_class_id FROM public.product_families WHERE id = $1 AND is_active = true`,
    [product_family_id]
  );
  if (!fr.rows[0]) return 'Invalid or inactive product family';
  if (fr.rows[0].product_class_id !== product_class_id) {
    return 'Selected family does not belong to the selected product class';
  }

  if (product_segment_id) {
    const sr = await runQuery(
      `SELECT id, product_family_id FROM public.product_segments WHERE id = $1 AND is_active = true`,
      [product_segment_id]
    );
    if (!sr.rows[0]) return 'Invalid or inactive product segment';
    if (sr.rows[0].product_family_id !== product_family_id) {
      return 'Selected segment does not belong to the selected product family';
    }
  }
  return null;
}

router.get('/product-classification/tree', authenticateToken, async (_req, res) => {
  try {
    const caps = await getInventorySchemaCapabilities();
    if (!caps.hasProductClassesTable) {
      return res.json([]);
    }

    const classes = await query(
      `SELECT id, code, name, description, sort_order, requires_dosage_form
       FROM public.product_classes
       WHERE is_active = true
       ORDER BY sort_order, code`
    );
    const families = await query(
      `SELECT id, product_class_id, code, name, sort_order
       FROM public.product_families
       WHERE is_active = true
       ORDER BY sort_order, code`
    );
    const segments = await query(
      `SELECT id, product_family_id, code, name, sort_order
       FROM public.product_segments
       WHERE is_active = true
       ORDER BY sort_order, code`
    );

    const famByClass = new Map<string, typeof families.rows>();
    for (const f of families.rows) {
      const list = famByClass.get(f.product_class_id) || [];
      list.push(f);
      famByClass.set(f.product_class_id, list);
    }
    const segByFamily = new Map<string, typeof segments.rows>();
    for (const s of segments.rows) {
      const list = segByFamily.get(s.product_family_id) || [];
      list.push(s);
      segByFamily.set(s.product_family_id, list);
    }

    const tree = classes.rows.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      description: c.description,
      sort_order: c.sort_order,
      requires_dosage_form: c.requires_dosage_form,
      families: (famByClass.get(c.id) || []).map((f) => ({
        id: f.id,
        code: f.code,
        name: f.name,
        sort_order: f.sort_order,
        segments: (segByFamily.get(f.id) || []).map((s) => ({
          id: s.id,
          code: s.code,
          name: s.name,
          sort_order: s.sort_order,
        })),
      })),
    }));

    res.json(tree);
  } catch (error) {
    console.error('product-classification tree error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/product-classes', authenticateToken, async (req, res) => {
  try {
    const { code, name, description, sort_order, requires_dosage_form, is_active } = req.body;
    if (!code || !name) {
      return res.status(400).json({ error: 'Code and name are required' });
    }
    const result = await query(
      `INSERT INTO public.product_classes (code, name, description, sort_order, requires_dosage_form, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, COALESCE($4, 0), COALESCE($5, true), COALESCE($6, true), now(), now())
       RETURNING *`,
      [
        String(code).trim(),
        String(name).trim(),
        description ?? null,
        sort_order ?? 0,
        requires_dosage_form !== false,
        is_active !== false,
      ]
    );
    res.status(201).json(result.rows[0]);
  } catch (error: any) {
    if (error.code === '23505') {
      return res.status(400).json({ error: 'Product class code already exists' });
    }
    console.error('Create product class error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.patch('/product-classes', authenticateToken, async (req, res) => {
  try {
    const { id, code, name, description, sort_order, requires_dosage_form, is_active } = req.body;
    if (!id) return res.status(400).json({ error: 'ID is required' });
    const updates: string[] = [];
    const params: unknown[] = [];
    let n = 1;
    if (code !== undefined) {
      updates.push(`code = $${n++}`);
      params.push(String(code).trim());
    }
    if (name !== undefined) {
      updates.push(`name = $${n++}`);
      params.push(String(name).trim());
    }
    if (description !== undefined) {
      updates.push(`description = $${n++}`);
      params.push(description);
    }
    if (sort_order !== undefined) {
      updates.push(`sort_order = $${n++}`);
      params.push(sort_order);
    }
    if (requires_dosage_form !== undefined) {
      updates.push(`requires_dosage_form = $${n++}`);
      params.push(!!requires_dosage_form);
    }
    if (is_active !== undefined) {
      updates.push(`is_active = $${n++}`);
      params.push(!!is_active);
    }
    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });
    updates.push(`updated_at = now()`);
    params.push(id);
    const result = await query(
      `UPDATE public.product_classes SET ${updates.join(', ')} WHERE id = $${n} RETURNING *`,
      params
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Product class not found' });
    res.json(result.rows[0]);
  } catch (error: any) {
    if (error.code === '23505') {
      return res.status(400).json({ error: 'Product class code already exists' });
    }
    console.error('Patch product class error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/product-families', authenticateToken, async (req, res) => {
  try {
    const { product_class_id, code, name, sort_order, is_active } = req.body;
    if (!product_class_id || !code || !name) {
      return res.status(400).json({ error: 'product_class_id, code, and name are required' });
    }
    const result = await query(
      `INSERT INTO public.product_families (product_class_id, code, name, sort_order, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, COALESCE($4, 0), COALESCE($5, true), now(), now())
       RETURNING *`,
      [product_class_id, String(code).trim(), String(name).trim(), sort_order ?? 0, is_active !== false]
    );
    res.status(201).json(result.rows[0]);
  } catch (error: any) {
    if (error.code === '23505') {
      return res.status(400).json({ error: 'Family code already exists for this class' });
    }
    console.error('Create product family error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.patch('/product-families', authenticateToken, async (req, res) => {
  try {
    const { id, product_class_id, code, name, sort_order, is_active } = req.body;
    if (!id) return res.status(400).json({ error: 'ID is required' });
    const updates: string[] = [];
    const params: unknown[] = [];
    let n = 1;
    if (product_class_id !== undefined) {
      updates.push(`product_class_id = $${n++}`);
      params.push(product_class_id);
    }
    if (code !== undefined) {
      updates.push(`code = $${n++}`);
      params.push(String(code).trim());
    }
    if (name !== undefined) {
      updates.push(`name = $${n++}`);
      params.push(String(name).trim());
    }
    if (sort_order !== undefined) {
      updates.push(`sort_order = $${n++}`);
      params.push(sort_order);
    }
    if (is_active !== undefined) {
      updates.push(`is_active = $${n++}`);
      params.push(!!is_active);
    }
    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });
    updates.push(`updated_at = now()`);
    params.push(id);
    const result = await query(
      `UPDATE public.product_families SET ${updates.join(', ')} WHERE id = $${n} RETURNING *`,
      params
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Product family not found' });
    res.json(result.rows[0]);
  } catch (error: any) {
    if (error.code === '23505') {
      return res.status(400).json({ error: 'Family code already exists for this class' });
    }
    console.error('Patch product family error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/product-segments', authenticateToken, async (req, res) => {
  try {
    const { product_family_id, code, name, sort_order, is_active } = req.body;
    if (!product_family_id || !code || !name) {
      return res.status(400).json({ error: 'product_family_id, code, and name are required' });
    }
    const result = await query(
      `INSERT INTO public.product_segments (product_family_id, code, name, sort_order, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, COALESCE($4, 0), COALESCE($5, true), now(), now())
       RETURNING *`,
      [product_family_id, String(code).trim(), String(name).trim(), sort_order ?? 0, is_active !== false]
    );
    res.status(201).json(result.rows[0]);
  } catch (error: any) {
    if (error.code === '23505') {
      return res.status(400).json({ error: 'Segment code already exists for this family' });
    }
    console.error('Create product segment error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.patch('/product-segments', authenticateToken, async (req, res) => {
  try {
    const { id, product_family_id, code, name, sort_order, is_active } = req.body;
    if (!id) return res.status(400).json({ error: 'ID is required' });
    const updates: string[] = [];
    const params: unknown[] = [];
    let n = 1;
    if (product_family_id !== undefined) {
      updates.push(`product_family_id = $${n++}`);
      params.push(product_family_id);
    }
    if (code !== undefined) {
      updates.push(`code = $${n++}`);
      params.push(String(code).trim());
    }
    if (name !== undefined) {
      updates.push(`name = $${n++}`);
      params.push(String(name).trim());
    }
    if (sort_order !== undefined) {
      updates.push(`sort_order = $${n++}`);
      params.push(sort_order);
    }
    if (is_active !== undefined) {
      updates.push(`is_active = $${n++}`);
      params.push(!!is_active);
    }
    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });
    updates.push(`updated_at = now()`);
    params.push(id);
    const result = await query(
      `UPDATE public.product_segments SET ${updates.join(', ')} WHERE id = $${n} RETURNING *`,
      params
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Product segment not found' });
    res.json(result.rows[0]);
  } catch (error: any) {
    if (error.code === '23505') {
      return res.status(400).json({ error: 'Segment code already exists for this family' });
    }
    console.error('Patch product segment error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

export default router;
