import express from 'express';
import type { PoolClient } from 'pg';
import { query, getClient } from '../config/database.js';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import {
  getReqTenantId,
  pushTenantFilter,
  assertRowInTenant,
  assertLocationInTenant,
  assertSupplierInTenant,
  assertMedicineInTenant,
} from '../lib/tenant-scope.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import { generateBatchNumber } from '../lib/batch-number-generator.js';
import {
  hasPurchaseOrderTables,
  buildPoNotes,
  fetchPurchaseOrderById,
  listPurchaseOrders,
  normalizePoLineItem,
  generatePoNumber,
  resolvePurchaseOrderUserId,
  insertPurchaseOrderHeader,
  insertPurchaseOrderItem,
} from '../lib/purchase-order-flow.js';

const router = express.Router();
router.use(...authenticateWithTenant);

let supplierContactPersonsTableCache: boolean | null = null;

async function hasSupplierContactPersonsTable(): Promise<boolean> {
  if (supplierContactPersonsTableCache !== null) return supplierContactPersonsTableCache;
  const r = await query(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'supplier_contact_persons'
    ) AS ok`
  );
  supplierContactPersonsTableCache = Boolean(r.rows[0]?.ok);
  return supplierContactPersonsTableCache;
}

// Get suppliers with contact persons
router.get('/suppliers', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { is_active, order, search } = req.query;
    const params: unknown[] = [];
    const whereParts: string[] = [];
    pushTenantFilter(whereParts, params, tenantId, 's');
    
    if (is_active !== undefined) {
      params.push(String(is_active) === 'true');
      whereParts.push(`s.is_active = $${params.length}`);
    }

    if (search) {
      params.push(`%${search}%`);
      whereParts.push(
        `(s.company_name ILIKE $${params.length} OR s.phone ILIKE $${params.length} OR s.email ILIKE $${params.length})`
      );
    }

    const whereClause = whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : '';

    let orderBy = 's.company_name';
    // Whitelist allowed order fields to prevent SQL injection
    const allowedOrderFields = ['company_name', 'created_at', 'updated_at'];
    if (order && allowedOrderFields.includes(String(order))) {
      orderBy = `s.${String(order)}`;
    }

    const withContacts = await hasSupplierContactPersonsTable();

    const sql = withContacts
      ? `SELECT 
        s.*,
        COALESCE(
          json_agg(
            json_build_object(
              'id', scp.id,
              'name', scp.name,
              'phone', scp.phone,
              'email', scp.email,
              'designation', scp.designation,
              'is_primary', scp.is_primary,
              'notes', scp.notes
            ) ORDER BY scp.is_primary DESC, scp.name
          ) FILTER (WHERE scp.id IS NOT NULL),
          '[]'::json
        ) as contact_persons
      FROM public.suppliers s
      LEFT JOIN public.supplier_contact_persons scp ON s.id = scp.supplier_id
      ${whereClause}
      GROUP BY s.id
      ORDER BY ${orderBy}`
      : `SELECT s.*, '[]'::json as contact_persons
      FROM public.suppliers s
      ${whereClause}
      ORDER BY ${orderBy}`;

    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Get suppliers error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get single supplier with contact persons
router.get('/suppliers/:id', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    if (!(await assertRowInTenant('suppliers', id, tenantId))) {
      return res.status(404).json({ error: 'Supplier not found' });
    }
    const withContacts = await hasSupplierContactPersonsTable();

    const sql = withContacts
      ? `SELECT 
        s.*,
        COALESCE(
          json_agg(
            json_build_object(
              'id', scp.id,
              'name', scp.name,
              'phone', scp.phone,
              'email', scp.email,
              'designation', scp.designation,
              'is_primary', scp.is_primary,
              'notes', scp.notes
            ) ORDER BY scp.is_primary DESC, scp.name
          ) FILTER (WHERE scp.id IS NOT NULL),
          '[]'::json
        ) as contact_persons
      FROM public.suppliers s
      LEFT JOIN public.supplier_contact_persons scp ON s.id = scp.supplier_id
      WHERE s.id = $1
      GROUP BY s.id`
      : `SELECT s.*, '[]'::json as contact_persons
      FROM public.suppliers s
      WHERE s.id = $1`;

    const result = await query(sql, [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Supplier not found' });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get supplier error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Create supplier with contact persons
router.post('/suppliers', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    await client.query('BEGIN');
    const userId = req.user!.userId;

    const {
      company_name,
      email,
      phone,
      address,
      city,
      state,
      postal_code,
      country,
      tax_id,
      website,
      notes,
      contact_persons = []
    } = req.body;

    if (!company_name || !company_name.trim()) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Company name is required' });
    }

    // Insert supplier
    const supplierResult = await client.query(
      `INSERT INTO public.suppliers (
        company_name, email, phone, address, city, state, postal_code, 
        country, tax_id, website, notes, is_active, tenant_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true, $12)
      RETURNING *`,
      [company_name, email || null, phone || null, address || null, city || null, 
       state || null, postal_code || null, country || null, tax_id || null, 
       website || null, notes || null, tenantId]
    );

    const supplier = supplierResult.rows[0];

    if (await hasSupplierContactPersonsTable()) {
      // Insert contact persons if any
      if (Array.isArray(contact_persons) && contact_persons.length > 0) {
        for (const contact of contact_persons) {
          if (contact.name && contact.name.trim()) {
            await client.query(
              `INSERT INTO public.supplier_contact_persons (
              supplier_id, name, phone, email, designation, is_primary, notes
            ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
              [
                supplier.id,
                contact.name,
                contact.phone || null,
                contact.email || null,
                contact.designation || null,
                contact.is_primary || false,
                contact.notes || null
              ]
            );
          }
        }
      }
    }

    await client.query('COMMIT');
    res.status(201).json(supplier);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create supplier error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Update supplier with contact persons
router.patch('/suppliers', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    await client.query('BEGIN');

    const {
      id,
      company_name,
      email,
      phone,
      address,
      city,
      state,
      postal_code,
      country,
      tax_id,
      website,
      notes,
      is_active,
      contact_persons
    } = req.body;

    if (!id) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Supplier ID is required' });
    }
    if (!(await assertRowInTenant('suppliers', String(id), tenantId))) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Supplier not found' });
    }

    // Update supplier
    const updates: string[] = [];
    const params: any[] = [];
    let paramCount = 1;

    if (company_name !== undefined) {
      updates.push(`company_name = $${paramCount}`);
      params.push(company_name);
      paramCount++;
    }
    if (email !== undefined) {
      updates.push(`email = $${paramCount}`);
      params.push(email);
      paramCount++;
    }
    if (phone !== undefined) {
      updates.push(`phone = $${paramCount}`);
      params.push(phone);
      paramCount++;
    }
    if (address !== undefined) {
      updates.push(`address = $${paramCount}`);
      params.push(address);
      paramCount++;
    }
    if (city !== undefined) {
      updates.push(`city = $${paramCount}`);
      params.push(city);
      paramCount++;
    }
    if (state !== undefined) {
      updates.push(`state = $${paramCount}`);
      params.push(state);
      paramCount++;
    }
    if (postal_code !== undefined) {
      updates.push(`postal_code = $${paramCount}`);
      params.push(postal_code);
      paramCount++;
    }
    if (country !== undefined) {
      updates.push(`country = $${paramCount}`);
      params.push(country);
      paramCount++;
    }
    if (tax_id !== undefined) {
      updates.push(`tax_id = $${paramCount}`);
      params.push(tax_id);
      paramCount++;
    }
    if (website !== undefined) {
      updates.push(`website = $${paramCount}`);
      params.push(website);
      paramCount++;
    }
    if (notes !== undefined) {
      updates.push(`notes = $${paramCount}`);
      params.push(notes);
      paramCount++;
    }
    if (is_active !== undefined) {
      updates.push(`is_active = $${paramCount}`);
      params.push(is_active);
      paramCount++;
    }

    if (updates.length > 0) {
      updates.push(`updated_at = now()`);
      params.push(id);
      await client.query(
        `UPDATE public.suppliers SET ${updates.join(', ')} WHERE id = $${paramCount}`,
        params
      );
    }

    if (contact_persons !== undefined && Array.isArray(contact_persons)) {
      if (await hasSupplierContactPersonsTable()) {
        await client.query(
          'DELETE FROM public.supplier_contact_persons WHERE supplier_id = $1',
          [id]
        );

        for (const contact of contact_persons) {
          if (contact.name && contact.name.trim()) {
            await client.query(
              `INSERT INTO public.supplier_contact_persons (
              supplier_id, name, phone, email, designation, is_primary, notes
            ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
              [
                id,
                contact.name,
                contact.phone || null,
                contact.email || null,
                contact.designation || null,
                contact.is_primary || false,
                contact.notes || null
              ]
            );
          }
        }
      }
    }

    await client.query('COMMIT');
    res.json({ message: 'Supplier updated successfully' });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Update supplier error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Delete supplier (hard delete - permanently removes supplier and contact persons)
router.delete('/suppliers', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { id } = req.query;
    if (!id) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Supplier ID is required' });
    }

    // First check if supplier exists
    const checkResult = await client.query(
      'SELECT id FROM public.suppliers WHERE id = $1',
      [id]
    );

    if (checkResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Supplier not found' });
    }

    if (await hasSupplierContactPersonsTable()) {
      await client.query(
        'DELETE FROM public.supplier_contact_persons WHERE supplier_id = $1',
        [id]
      );
    }

    // Delete supplier
    const result = await client.query(
      'DELETE FROM public.suppliers WHERE id = $1 RETURNING *',
      [id]
    );

    await client.query('COMMIT');
    res.json({ message: 'Supplier deleted successfully', data: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete supplier error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Delete contact person
router.delete('/suppliers/contact-persons/:id', async (req, res) => {
  try {
    const { id } = req.params;

    if (!(await hasSupplierContactPersonsTable())) {
      return res.status(503).json({
        error:
          'supplier_contact_persons table is missing. Run migration 020_suppliers_and_contact_persons.sql',
      });
    }

    const result = await query(
      'DELETE FROM public.supplier_contact_persons WHERE id = $1 RETURNING *',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Contact person not found' });
    }

    res.json({ message: 'Contact person deleted successfully', data: result.rows[0] });
  } catch (error) {
    console.error('Delete contact person error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// --- Classic purchase orders (formal PO workflow) ---

router.get('/purchase-orders', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    if (!(await hasPurchaseOrderTables())) {
      return res.status(503).json({
        error: 'purchase_orders tables missing. Run base purchasing migrations.',
      });
    }
    const { status, supplier_id, location_id, po_number, date_from, date_to } = req.query;
    const rows = await listPurchaseOrders({
      tenant_id: tenantId,
      status: status ? String(status) : undefined,
      supplier_id: supplier_id ? String(supplier_id) : undefined,
      location_id: location_id ? String(location_id) : undefined,
      po_number: po_number ? String(po_number) : undefined,
      date_from: date_from ? String(date_from) : undefined,
      date_to: date_to ? String(date_to) : undefined,
    });
    res.json(rows);
  } catch (error) {
    console.error('List purchase orders error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.get('/purchase-orders/:id', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    if (!(await hasPurchaseOrderTables())) {
      return res.status(503).json({
        error: 'purchase_orders tables missing. Run base purchasing migrations.',
      });
    }
    const po = await fetchPurchaseOrderById(req.params.id, tenantId);
    if (!po) {
      return res.status(404).json({ error: 'Purchase order not found' });
    }
    res.json(po);
  } catch (error) {
    console.error('Get purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/purchase-orders', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    if (!(await hasPurchaseOrderTables())) {
      return res.status(503).json({
        error: 'purchase_orders tables missing. Run base purchasing migrations.',
      });
    }

    const userId = (req.user as { userId?: string })?.userId ?? null;
    const {
      supplier_id,
      location_id,
      po_date,
      delivery_date,
      po_expire_date,
      purchase_type,
      payment_method,
      amount_paid,
      notes,
      items,
    } = req.body;

    if (!supplier_id || !location_id) {
      return res.status(400).json({ error: 'Supplier and location are required' });
    }
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one item is required' });
    }

    if (!(await assertSupplierInTenant(String(supplier_id), tenantId))) {
      return res.status(404).json({ error: 'Supplier not found' });
    }
    if (!(await assertLocationInTenant(String(location_id), tenantId))) {
      return res.status(404).json({ error: 'Location not found' });
    }

    const normalized = items.map((raw: Record<string, unknown>) => normalizePoLineItem(raw));
    for (const line of normalized) {
      if (!line.medicine_id) {
        return res.status(400).json({ error: 'Each line must include medicine_id' });
      }
      if (line.quantity_ordered <= 0) {
        return res.status(400).json({ error: 'Each line must have quantity_ordered > 0' });
      }
      if (!(await assertMedicineInTenant(String(line.medicine_id), tenantId))) {
        return res.status(404).json({ error: `Medicine ${line.medicine_id} not found` });
      }
    }

    const total_amount = Number(
      normalized.reduce((sum, line) => sum + line.line_total, 0).toFixed(2)
    );

    const expected_date = delivery_date ? String(delivery_date) : null;
    const initialPaid = Math.max(
      0,
      Math.min(total_amount, parseFloat(String(amount_paid ?? 0)) || 0)
    );

    const composedNotes = buildPoNotes(notes, {
      po_date: po_date ? String(po_date) : null,
      delivery_date: delivery_date ? String(delivery_date) : null,
      po_expire_date: po_expire_date ? String(po_expire_date) : null,
      purchase_type: purchase_type ? String(purchase_type) : null,
      payment_method: payment_method ? String(payment_method) : null,
    });

    await client.query('BEGIN');
    const po_number = await generatePoNumber(client);
    const poUserId = await resolvePurchaseOrderUserId(client, userId);

    const orderId = await insertPurchaseOrderHeader(client, {
      po_number,
      supplier_id: String(supplier_id),
      location_id: String(location_id),
      tenant_id: tenantId,
      total_amount,
      notes: composedNotes,
      expected_date,
      user_id: poUserId,
      amount_paid: initialPaid,
    });

    for (const line of normalized) {
      await insertPurchaseOrderItem(client, orderId, line);
    }

    if (initialPaid > 0) {
      const supName = await client.query(
        `SELECT COALESCE(NULLIF(TRIM(company_name), ''), 'Supplier') AS name FROM public.suppliers WHERE id = $1`,
        [supplier_id]
      );
      const name = String(supName.rows[0]?.name ?? 'Supplier');
      const { recordSupplierCashOut } = await import('../lib/supplier-payment-ledger.js');
      await recordSupplierCashOut(client, {
        supplier_id: String(supplier_id),
        amount: initialPaid,
        purchase_order_id: orderId,
        description: `Initial payment on PO ${po_number} — ${name}`,
        created_by: userId,
      });
    }

    await client.query('COMMIT');
    const created = await fetchPurchaseOrderById(orderId, tenantId);
    res.status(201).json(created);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

router.put('/purchase-orders/:id', async (req, res) => {
  const client = await getClient();
  try {
    if (!(await hasPurchaseOrderTables())) {
      return res.status(503).json({
        error: 'purchase_orders tables missing. Run base purchasing migrations.',
      });
    }
    const { id } = req.params;
    const {
      supplier_id,
      location_id,
      po_date,
      delivery_date,
      po_expire_date,
      purchase_type,
      payment_method,
      amount_paid,
      notes,
      items,
      status,
      expected_date,
    } = req.body;

    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const existing = await client.query(
      'SELECT id, status FROM public.purchase_orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE',
      [id, tenantId]
    );
    if (existing.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Purchase order not found' });
    }
    if (String(existing.rows[0].status).toLowerCase() !== 'draft') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Only draft purchase orders can be edited' });
    }

    if (items !== undefined) {
      if (!supplier_id || !location_id) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Supplier and location are required' });
      }
      if (!Array.isArray(items) || items.length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'At least one item is required' });
      }

      const supplierCheck = await client.query(
        'SELECT id FROM public.suppliers WHERE id = $1',
        [supplier_id]
      );
      if (supplierCheck.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Supplier not found' });
      }
      const locationCheck = await client.query(
        'SELECT id FROM public.locations WHERE id = $1',
        [location_id]
      );
      if (locationCheck.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Location not found' });
      }

      const normalized = items.map((raw: Record<string, unknown>) => normalizePoLineItem(raw));
      for (const line of normalized) {
        if (!line.medicine_id) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Each line must include medicine_id' });
        }
        if (line.quantity_ordered <= 0) {
          await client.query('ROLLBACK');
          return res.status(400).json({ error: 'Each line must have quantity_ordered > 0' });
        }
        const med = await client.query('SELECT id FROM public.medicines WHERE id = $1', [
          line.medicine_id,
        ]);
        if (med.rows.length === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({ error: `Medicine ${line.medicine_id} not found` });
        }
      }

      const total_amount = Number(
        normalized.reduce((sum, line) => sum + line.line_total, 0).toFixed(2)
      );
      const exp = delivery_date ? String(delivery_date) : null;
      const paidOnSave = Math.max(
        0,
        Math.min(total_amount, parseFloat(String(amount_paid ?? 0)) || 0)
      );
      const dueOnSave = Math.max(0, Number((total_amount - paidOnSave).toFixed(4)));

      const composedNotes = buildPoNotes(notes, {
        po_date: po_date ? String(po_date) : null,
        delivery_date: delivery_date ? String(delivery_date) : null,
        po_expire_date: po_expire_date ? String(po_expire_date) : null,
        purchase_type: purchase_type ? String(purchase_type) : null,
        payment_method: payment_method ? String(payment_method) : null,
      });

      await client.query(
        `UPDATE public.purchase_orders SET
          supplier_id = $1,
          location_id = $2,
          total_amount = $3,
          notes = $4,
          expected_date = $5,
          amount_paid = $6,
          amount_due = $7,
          updated_at = now()
        WHERE id = $8`,
        [
          supplier_id,
          location_id,
          total_amount,
          composedNotes,
          exp,
          paidOnSave,
          dueOnSave,
          id,
        ]
      );

      await client.query(
        'DELETE FROM public.purchase_order_items WHERE purchase_order_id = $1',
        [id]
      );
      for (const line of normalized) {
        await insertPurchaseOrderItem(client, id, line);
      }

      await client.query('COMMIT');
      const po = await fetchPurchaseOrderById(id, tenantId);
      return res.json(po);
    }

    const updates: string[] = [];
    const params: unknown[] = [];
    let n = 1;
    if (status !== undefined) {
      updates.push(`status = $${n}`);
      params.push(String(status));
      n++;
    }
    if (notes !== undefined) {
      updates.push(`notes = $${n}`);
      params.push(notes);
      n++;
    }
    const exp = expected_date ?? delivery_date;
    if (exp !== undefined) {
      updates.push(`expected_date = $${n}`);
      params.push(exp || null);
      n++;
    }
    if (updates.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'No fields to update' });
    }
    updates.push('updated_at = now()');
    params.push(id);
    await client.query(
      `UPDATE public.purchase_orders SET ${updates.join(', ')} WHERE id = $${n}`,
      params
    );
    await client.query('COMMIT');
    const po = await fetchPurchaseOrderById(id, tenantId);
    res.json(po);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Update purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

router.delete('/purchase-orders/:id', async (req, res) => {
  try {
    if (!(await hasPurchaseOrderTables())) {
      return res.status(503).json({
        error: 'purchase_orders tables missing. Run base purchasing migrations.',
      });
    }
    const { id } = req.params;
    const existing = await query(
      'SELECT id, status FROM public.purchase_orders WHERE id = $1',
      [id]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Purchase order not found' });
    }
    if (String(existing.rows[0].status).toLowerCase() !== 'draft') {
      return res.status(400).json({ error: 'Only draft purchase orders can be deleted' });
    }
    await query('DELETE FROM public.purchase_orders WHERE id = $1', [id]);
    res.json({ message: 'Purchase order deleted successfully' });
  } catch (error) {
    console.error('Delete purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/purchase-orders/:id/submit', async (req, res) => {
  try {
    if (!(await hasPurchaseOrderTables())) {
      return res.status(503).json({
        error: 'purchase_orders tables missing. Run base purchasing migrations.',
      });
    }
    const { id } = req.params;
    const head = await query(
      'SELECT id, status FROM public.purchase_orders WHERE id = $1',
      [id]
    );
    if (head.rows.length === 0) {
      return res.status(404).json({ error: 'Purchase order not found' });
    }
    if (String(head.rows[0].status).toLowerCase() !== 'draft') {
      return res.status(400).json({
        error: 'Only draft purchase orders can be submitted',
      });
    }
    const itemCount = await query(
      'SELECT COUNT(*)::int AS c FROM public.purchase_order_items WHERE purchase_order_id = $1',
      [id]
    );
    if ((itemCount.rows[0]?.c ?? 0) < 1) {
      return res.status(400).json({ error: 'Cannot submit purchase order without items' });
    }
    await query(
      `UPDATE public.purchase_orders SET status = 'submitted', updated_at = now() WHERE id = $1`,
      [id]
    );
    const tenantId = getReqTenantId(req);
    const po = await fetchPurchaseOrderById(id, tenantId);
    res.json(po);
  } catch (error) {
    console.error('Submit purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/purchase-orders/:id/approve', async (req, res) => {
  try {
    if (!(await hasPurchaseOrderTables())) {
      return res.status(503).json({
        error: 'purchase_orders tables missing. Run base purchasing migrations.',
      });
    }
    const { id } = req.params;
    const head = await query(
      'SELECT id, status FROM public.purchase_orders WHERE id = $1',
      [id]
    );
    if (head.rows.length === 0) {
      return res.status(404).json({ error: 'Purchase order not found' });
    }
    if (String(head.rows[0].status).toLowerCase() !== 'submitted') {
      return res.status(400).json({
        error: 'Only submitted purchase orders can be approved',
      });
    }
    await query(
      `UPDATE public.purchase_orders SET status = 'approved', updated_at = now() WHERE id = $1`,
      [id]
    );
    const tenantId = getReqTenantId(req);
    const po = await fetchPurchaseOrderById(id, tenantId);
    res.json(po);
  } catch (error) {
    console.error('Approve purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/purchase-orders/:id/reject', async (req, res) => {
  try {
    if (!(await hasPurchaseOrderTables())) {
      return res.status(503).json({
        error: 'purchase_orders tables missing. Run base purchasing migrations.',
      });
    }
    const { id } = req.params;
    const result = await query(
      `UPDATE public.purchase_orders
       SET status = 'draft', updated_at = now()
       WHERE id = $1 AND status = 'submitted'
       RETURNING id`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(400).json({
        error:
          'Purchase order not found or not awaiting approval. Only submitted orders can be disapproved.',
      });
    }
    const tenantId = getReqTenantId(req);
    const po = await fetchPurchaseOrderById(id, tenantId);
    res.json(po);
  } catch (error) {
    console.error('Reject purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// --- Direct purchase orders (no formal PO; approval increases stock) ---

let directPurchaseTablesCache: boolean | null = null;
async function hasDirectPurchaseTables(): Promise<boolean> {
  if (directPurchaseTablesCache !== null) return directPurchaseTablesCache;
  const r = await query(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'direct_purchase_orders'
    ) AND EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'direct_purchase_order_items'
    ) AS ok`
  );
  directPurchaseTablesCache = Boolean(r.rows[0]?.ok);
  return directPurchaseTablesCache;
}

async function hasBatchesTable(): Promise<boolean> {
  const r = await query(
    `SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'batches'
    ) AS ok`
  );
  return Boolean(r.rows[0]?.ok);
}

function computeLineFinancials(input: {
  quantity: number;
  tradePrice: number;
  discountType: 'fixed' | 'percentage';
  discountValue: number;
  vatType: 'none' | 'fixed' | 'percentage';
  vatValue: number;
}): { discount_amount: number; vat_amount: number; line_amount: number } {
  const q = Math.max(0, Number(input.quantity) || 0);
  const cp = Math.max(0, Number(input.tradePrice) || 0);
  const base = Number((q * cp).toFixed(4));
  let disc = 0;
  if (input.discountType === 'percentage') {
    const pct = Math.max(0, Number(input.discountValue) || 0);
    disc = Number(((base * pct) / 100).toFixed(4));
  } else {
    disc = Math.max(0, Number(input.discountValue) || 0);
    if (disc > base) disc = base;
  }
  const afterDisc = Number(Math.max(0, base - disc).toFixed(4));
  let vat = 0;
  if (input.vatType === 'percentage') {
    const pct = Math.max(0, Number(input.vatValue) || 0);
    vat = Number(((afterDisc * pct) / 100).toFixed(4));
  } else if (input.vatType === 'fixed') {
    vat = Math.max(0, Number(input.vatValue) || 0);
  }
  const line_amount = Number((afterDisc + vat).toFixed(4));
  return { discount_amount: disc, vat_amount: vat, line_amount };
}

function parseDpoLineFromBody(it: any): {
  medicine_id: string;
  quantity: number;
  free_qty: number;
  trade_price: number;
  sell_price: number | null;
  discount_type: 'fixed' | 'percentage';
  discount_value: number;
  vat_type: 'none' | 'fixed' | 'percentage';
  vat_value: number;
  mrp: number | null;
  expiry_date: string;
  batch_number: string | null;
} {
  const medicine_id = it.medicine_id;
  const expiry_date = it.expiry_date ? String(it.expiry_date).slice(0, 10) : '';
  const qty = Number(it.quantity);
  const free_qty = Math.max(0, Number(it.free_qty ?? 0) || 0);
  const costRaw =
    it.trade_price != null && it.trade_price !== ''
      ? Number(it.trade_price)
      : Number(it.unit_price);
  const trade_price = Number.isFinite(costRaw) ? costRaw : NaN;

  const discountRaw = String(it.discount_type || '').toLowerCase();
  let discount_type: 'fixed' | 'percentage' =
    discountRaw === 'percentage' ? 'percentage' : 'fixed';
  let discount_value = Number(it.discount_value);
  if (!Number.isFinite(discount_value)) {
    const legacyD = Number(it.discount_amount ?? it.discount ?? 0);
    discount_value = Number.isFinite(legacyD) ? legacyD : 0;
    discount_type = 'fixed';
  }

  const vatRaw = String(it.vat_type || '').toLowerCase();
  let vat_type: 'none' | 'fixed' | 'percentage';
  let vat_value = Number(it.vat_value);
  if (vatRaw === 'none' || vatRaw === 'fixed' || vatRaw === 'percentage') {
    vat_type = vatRaw as 'none' | 'fixed' | 'percentage';
    if (!Number.isFinite(vat_value)) vat_value = 0;
  } else {
    const legacyV = Number(it.vat_amount ?? it.vat ?? 0);
    if (Number.isFinite(legacyV) && legacyV !== 0) {
      vat_type = 'fixed';
      vat_value = legacyV;
    } else {
      vat_type = 'none';
      vat_value = 0;
    }
  }

  const sellRaw = it.sell_price != null && it.sell_price !== '' ? Number(it.sell_price) : null;
  const sell_price = sellRaw != null && Number.isFinite(sellRaw) ? sellRaw : null;
  const mrpRaw = it.mrp != null && it.mrp !== '' ? Number(it.mrp) : null;
  const mrp = mrpRaw != null && Number.isFinite(mrpRaw) ? mrpRaw : null;
  const batch_number = it.batch_number ? String(it.batch_number).trim() : null;

  return {
    medicine_id,
    quantity: qty,
    free_qty,
    trade_price,
    sell_price,
    discount_type,
    discount_value,
    vat_type,
    vat_value,
    mrp,
    expiry_date,
    batch_number,
  };
}

async function nextDpoNumber(client: PoolClient): Promise<string> {
  const r = await client.query(
    `SELECT 'DPO' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(nextval('public.dpo_number_seq')::TEXT, 4, '0') AS n`
  );
  return r.rows[0].n as string;
}

async function applyDpoStockIncrease(params: {
  client: PoolClient;
  userId: string;
  dpoNumber: string;
  supplierId: string;
  locationId: string;
  grnDate: string | null;
  items: Array<{
    id: string;
    medicine_id: string;
    quantity: number;
    free_qty: number;
    unit_price: number;
    trade_price: number | null;
    mrp: number | null;
    expiry_date: string;
    batch_number: string | null;
    line_no: number;
  }>;
}): Promise<void> {
  const { client, userId, dpoNumber, supplierId, locationId, grnDate, items } = params;

  for (const row of items) {
    const medR = await client.query(
      'SELECT id, name FROM public.medicines WHERE id = $1',
      [row.medicine_id]
    );
    if (medR.rows.length === 0) continue;
    const medicine = medR.rows[0] as { id: string; name: string };

    let batchNo = row.batch_number?.trim() || '';
    if (!batchNo) {
      try {
        batchNo = await generateBatchNumber(row.expiry_date);
      } catch {
        batchNo = `${dpoNumber}-L${row.line_no}-${row.id.replace(/-/g, '').slice(0, 10)}`;
      }
    }

    const paidQty = Math.max(0, Math.floor(Number(row.quantity) || 0));
    const freeQty = Math.max(0, Math.floor(Number(row.free_qty) || 0));
    const receiveQty = paidQty + freeQty;
    if (receiveQty <= 0) continue;

    const tradePrice =
      row.trade_price != null && !Number.isNaN(Number(row.trade_price))
        ? Number(row.trade_price)
        : Number(row.unit_price) || 0;
    const mrpVal =
      row.mrp != null && !Number.isNaN(Number(row.mrp))
        ? Number(row.mrp)
        : tradePrice;

    // Post-migration-080: stock lives in edi_itemstock_dtl; public.batches is
    // a backwards-compat view. We mutate edi directly here.
    const itemMeta = await client.query(
      `SELECT item_pk_no, name, category, barcode FROM public.medicines WHERE id = $1`,
      [row.medicine_id]
    );
    const itemPkNo = itemMeta.rows[0]?.item_pk_no ?? null;
    const itemName = itemMeta.rows[0]?.name ?? null;
    const itemCategory = itemMeta.rows[0]?.category ?? null;
    const itemBarcode = itemMeta.rows[0]?.barcode ?? null;

    const existing = await client.query(
      `SELECT id FROM public.edi_itemstock_dtl
        WHERE medicine_id = $1
          AND (location_id = $2 OR ($2 IS NULL AND location_id IS NULL))
          AND batch_no = $3
          AND status = 1
        LIMIT 1`,
      [row.medicine_id, locationId, batchNo]
    );

    let batchId: string;
    if (existing.rows.length > 0) {
      batchId = existing.rows[0].id;
      await client.query(
        `UPDATE public.edi_itemstock_dtl SET
          balance_qty = balance_qty + $1,
          recieve_qty = recieve_qty + $1,
          trade_price  = $2::numeric,
          item_rate   = $2::double precision,
          mrp         = $3::numeric,
          expiry_date = $4::date,
          supplier_id = $5,
          grn_number  = COALESCE(grn_number, $6),
          updated_at  = now(),
          au_update_at = CURRENT_TIMESTAMP
        WHERE id = $7`,
        [receiveQty, tradePrice, mrpVal, row.expiry_date, supplierId, dpoNumber, batchId]
      );
    } else {
      const stockdtlUid = `DTL-${itemPkNo ?? '0'}-${batchNo}`.slice(0, 50);
      const ins = await client.query(
        `INSERT INTO public.edi_itemstock_dtl (
          id, medicine_id, location_id, batch_no, expiry_date,
          mrp, trade_price, item_rate,
          balance_qty, recieve_qty,
          supplier_id, grn_number, received_date,
          item_pk_no, item_name, item_category, item_barcode,
          stockdtl_uid, status, au_entry_by, au_entry_at, created_at, updated_at
        ) VALUES (
          gen_random_uuid(), $1, $2, $3, $4::date,
          $5::numeric, $6::numeric, $6::double precision,
          $7, $7,
          $8, $9, COALESCE($10::date, CURRENT_DATE),
          $11, $12, $13, $14,
          $15,
          1, 1, CURRENT_TIMESTAMP, NOW(), NOW()
        ) RETURNING id`,
        [
          row.medicine_id,
          locationId,
          batchNo,
          row.expiry_date,
          mrpVal,
          tradePrice,
          receiveQty,
          supplierId,
          dpoNumber,
          grnDate,
          itemPkNo,
          itemName,
          itemCategory,
          itemBarcode,
          stockdtlUid,
        ]
      );
      batchId = ins.rows[0].id;
    }

    await client.query(
      `INSERT INTO public.stock_movements (
        batch_id, location_id, movement_type, quantity, reference_number, notes, user_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        batchId,
        locationId,
        'purchase_in',
        receiveQty,
        dpoNumber,
        `Direct PO ${dpoNumber} — ${medicine.name}`,
        userId || null,
      ]
    );
  }
}

router.get('/direct-purchase-orders', async (req, res) => {
  try {
    if (!(await hasDirectPurchaseTables())) {
      return res.status(503).json({
        error:
          'Direct purchase tables missing. Run migration 055_direct_purchase_orders.sql',
      });
    }
    const { status, dpo_number, date_from, date_to, location_id } = req.query;
    const params: any[] = [];
    let n = 1;
    let sql = `
      SELECT h.*,
        s.company_name AS supplier_name,
        l.name AS location_name
      FROM public.direct_purchase_orders h
      INNER JOIN public.suppliers s ON s.id = h.supplier_id
      INNER JOIN public.locations l ON l.id = h.location_id
      WHERE 1=1
    `;
    if (status && String(status) !== 'all') {
      sql += ` AND h.status = $${n}`;
      params.push(String(status));
      n++;
    }
    if (location_id && String(location_id).trim()) {
      sql += ` AND h.location_id = $${n}`;
      params.push(String(location_id).trim());
      n++;
    }
    if (dpo_number && String(dpo_number).trim()) {
      sql += ` AND h.dpo_number ILIKE $${n}`;
      params.push(`%${String(dpo_number).trim()}%`);
      n++;
    }
    if (date_from) {
      sql += ` AND h.invoice_date >= $${n}::date`;
      params.push(String(date_from));
      n++;
    }
    if (date_to) {
      sql += ` AND h.invoice_date <= $${n}::date`;
      params.push(String(date_to));
      n++;
    }
    sql += ' ORDER BY h.created_at DESC';
    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('List direct purchase orders error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.get('/direct-purchase-orders/:id', async (req, res) => {
  try {
    if (!(await hasDirectPurchaseTables())) {
      return res.status(503).json({
        error:
          'Direct purchase tables missing. Run migration 055_direct_purchase_orders.sql',
      });
    }
    const { id } = req.params;
    const head = await query(
      `SELECT h.*,
        s.company_name AS supplier_name,
        l.name AS location_name
      FROM public.direct_purchase_orders h
      INNER JOIN public.suppliers s ON s.id = h.supplier_id
      INNER JOIN public.locations l ON l.id = h.location_id
      WHERE h.id = $1`,
      [id]
    );
    if (head.rows.length === 0) {
      return res.status(404).json({ error: 'Direct purchase order not found' });
    }
    const items = await query(
      `SELECT i.*,
        m.name AS medicine_name,
        m.barcode AS medicine_barcode,
        m.unit AS medicine_unit
      FROM public.direct_purchase_order_items i
      INNER JOIN public.medicines m ON m.id = i.medicine_id
      WHERE i.header_id = $1
      ORDER BY i.line_no`,
      [id]
    );
    res.json({ ...head.rows[0], items: items.rows });
  } catch (error) {
    console.error('Get direct purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.post('/direct-purchase-orders', async (req, res) => {
  try {
    if (!(await hasDirectPurchaseTables())) {
      return res.status(503).json({
        error:
          'Direct purchase tables missing. Run migration 055_direct_purchase_orders.sql',
      });
    }
    const userId = req.user!.userId as string;
    const {
      supplier_id,
      location_id,
      invoice_date,
      document_date,
      delivery_date,
      notes,
      invoice_due_date,
      grn_date,
      invoice_amount,
      invoice_no,
      items,
    } = req.body;

    const invDate = invoice_date ?? document_date;

    if (!supplier_id || !location_id) {
      return res.status(400).json({ error: 'Supplier and location are required' });
    }
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'At least one line item is required' });
    }

    let total = 0;
    const normalized: Array<{
      line_no: number;
      medicine_id: string;
      quantity: number;
      free_qty: number;
      unit_price: number;
      trade_price: number;
      sell_price: number | null;
      vat_amount: number;
      discount_amount: number;
      line_amount: number;
      discount_type: 'fixed' | 'percentage';
      discount_value: number;
      vat_type: 'none' | 'fixed' | 'percentage';
      vat_value: number;
      mrp: number | null;
      expiry_date: string;
      batch_number: string | null;
    }> = [];

    for (let i = 0; i < items.length; i++) {
      const parsed = parseDpoLineFromBody(items[i]);
      if (!parsed.medicine_id || !parsed.expiry_date || !(parsed.quantity > 0) || !(parsed.trade_price >= 0)) {
        return res.status(400).json({
          error: `Line ${i + 1}: medicine, quantity, trade price, and expiry date are required`,
        });
      }
      const fin = computeLineFinancials({
        quantity: parsed.quantity,
        tradePrice: parsed.trade_price,
        discountType: parsed.discount_type,
        discountValue: parsed.discount_value,
        vatType: parsed.vat_type,
        vatValue: parsed.vat_value,
      });
      total += fin.line_amount;
      normalized.push({
        line_no: i + 1,
        medicine_id: parsed.medicine_id,
        quantity: parsed.quantity,
        free_qty: parsed.free_qty,
        unit_price: parsed.trade_price,
        trade_price: parsed.trade_price,
        sell_price: parsed.sell_price,
        vat_amount: fin.vat_amount,
        discount_amount: fin.discount_amount,
        line_amount: fin.line_amount,
        discount_type: parsed.discount_type,
        discount_value: parsed.discount_value,
        vat_type: parsed.vat_type,
        vat_value: parsed.vat_value,
        mrp: parsed.mrp,
        expiry_date: parsed.expiry_date,
        batch_number: parsed.batch_number,
      });
    }

    const client = await getClient();
    try {
    await client.query('BEGIN');
    const dpoNumber = await nextDpoNumber(client);

    const hIns = await client.query(
      `INSERT INTO public.direct_purchase_orders (
        dpo_number, supplier_id, location_id, invoice_date, delivery_date, notes,
        invoice_due_date, grn_date, invoice_amount, invoice_no,
        status, total_amount, au_entry_by, au_update_by, au_entry_at, au_update_at
      ) VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5::date, $6,
        $7::date, $8::date, $9, $10,
        'draft', $11, $12, $12, now(), now())
      RETURNING *`,
      [
        dpoNumber,
        supplier_id,
        location_id,
        invDate || null,
        delivery_date || null,
        notes || null,
        invoice_due_date || null,
        grn_date || null,
        invoice_amount != null && invoice_amount !== '' ? Number(invoice_amount) : null,
        invoice_no ? String(invoice_no).trim() : null,
        total,
        userId,
      ]
    );
    const header = hIns.rows[0];

    for (const row of normalized) {
      await client.query(
        `INSERT INTO public.direct_purchase_order_items (
          header_id, line_no, medicine_id, quantity, free_qty, unit_price, trade_price, sell_price,
          vat_amount, discount_amount, line_amount, mrp, expiry_date, batch_number,
          discount_type, discount_value, vat_type, vat_value,
          au_entry_by, au_update_by, au_entry_at, au_update_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::date, $14, $15, $16, $17, $18, $19, $20, now(), now())`,
        [
          header.id,
          row.line_no,
          row.medicine_id,
          row.quantity,
          row.free_qty,
          row.unit_price,
          row.trade_price,
          row.sell_price,
          row.vat_amount,
          row.discount_amount,
          row.line_amount,
          row.mrp,
          row.expiry_date,
          row.batch_number,
          row.discount_type,
          row.discount_value,
          row.vat_type,
          row.vat_value,
          userId,
          userId,
        ]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ ...header, items: normalized });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('Create direct purchase order error:', error);
      res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('Create direct purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.patch('/direct-purchase-orders/:id', async (req, res) => {
  let client: PoolClient | null = null;
  try {
    if (!(await hasDirectPurchaseTables())) {
      return res.status(503).json({
        error:
          'Direct purchase tables missing. Run migration 055_direct_purchase_orders.sql',
      });
    }
    client = await getClient();
    const userId = req.user!.userId as string;
    const { id } = req.params;
    const {
      supplier_id,
      location_id,
      invoice_date,
      document_date,
      delivery_date,
      notes,
      invoice_due_date,
      grn_date,
      invoice_amount,
      invoice_no,
      items,
    } = req.body;

    const invDate = invoice_date ?? document_date;

    await client.query('BEGIN');
    const cur = await client.query(
      'SELECT * FROM public.direct_purchase_orders WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (cur.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Direct purchase order not found' });
    }
    if (cur.rows[0].status !== 'draft') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Only draft documents can be edited' });
    }

    const ex = cur.rows[0] as Record<string, any>;
    const mergedNotes = notes !== undefined ? notes : ex.notes;
    const mergedInvDue =
      invoice_due_date !== undefined ? invoice_due_date || null : ex.invoice_due_date ?? null;
    const mergedGrn = grn_date !== undefined ? grn_date || null : ex.grn_date ?? null;
    const mergedInvAmt =
      invoice_amount !== undefined
        ? invoice_amount != null && invoice_amount !== ''
          ? Number(invoice_amount)
          : null
        : ex.invoice_amount ?? null;
    const mergedInvNo =
      invoice_no !== undefined ? (invoice_no ? String(invoice_no).trim() : null) : ex.invoice_no ?? null;

    if (items !== undefined) {
      if (!Array.isArray(items) || items.length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'At least one line item is required' });
      }
      await client.query(
        'DELETE FROM public.direct_purchase_order_items WHERE header_id = $1',
        [id]
      );

      let total = 0;
      for (let i = 0; i < items.length; i++) {
        const parsed = parseDpoLineFromBody(items[i]);
        if (!parsed.medicine_id || !parsed.expiry_date || !(parsed.quantity > 0) || !(parsed.trade_price >= 0)) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            error: `Line ${i + 1}: medicine, quantity, trade price, and expiry date are required`,
          });
        }
        const fin = computeLineFinancials({
          quantity: parsed.quantity,
          tradePrice: parsed.trade_price,
          discountType: parsed.discount_type,
          discountValue: parsed.discount_value,
          vatType: parsed.vat_type,
          vatValue: parsed.vat_value,
        });
        total += fin.line_amount;
        await client.query(
          `INSERT INTO public.direct_purchase_order_items (
            header_id, line_no, medicine_id, quantity, free_qty, unit_price, trade_price, sell_price,
            vat_amount, discount_amount, line_amount, mrp, expiry_date, batch_number,
            discount_type, discount_value, vat_type, vat_value,
            au_entry_by, au_update_by, au_entry_at, au_update_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::date, $14, $15, $16, $17, $18, $19, $20, now(), now())`,
          [
            id,
            i + 1,
            parsed.medicine_id,
            parsed.quantity,
            parsed.free_qty,
            parsed.trade_price,
            parsed.trade_price,
            parsed.sell_price,
            fin.vat_amount,
            fin.discount_amount,
            fin.line_amount,
            parsed.mrp,
            parsed.expiry_date,
            parsed.batch_number,
            parsed.discount_type,
            parsed.discount_value,
            parsed.vat_type,
            parsed.vat_value,
            userId,
            userId,
          ]
        );
      }

      await client.query(
        `UPDATE public.direct_purchase_orders SET
          supplier_id = COALESCE($1, supplier_id),
          location_id = COALESCE($2, location_id),
          invoice_date = COALESCE($3::date, invoice_date),
          delivery_date = $4::date,
          notes = $5,
          invoice_due_date = $6::date,
          grn_date = $7::date,
          invoice_amount = $8,
          invoice_no = $9,
          total_amount = $10,
          au_update_by = $11,
          au_update_at = now(),
          updated_at = now()
        WHERE id = $12`,
        [
          supplier_id ?? null,
          location_id ?? null,
          invDate || null,
          delivery_date || null,
          mergedNotes,
          mergedInvDue,
          mergedGrn,
          mergedInvAmt,
          mergedInvNo,
          total,
          userId,
          id,
        ]
      );
    } else {
      await client.query(
        `UPDATE public.direct_purchase_orders SET
          supplier_id = COALESCE($1, supplier_id),
          location_id = COALESCE($2, location_id),
          invoice_date = COALESCE($3::date, invoice_date),
          delivery_date = $4::date,
          notes = $5,
          invoice_due_date = $6::date,
          grn_date = $7::date,
          invoice_amount = $8,
          invoice_no = $9,
          au_update_by = $10,
          au_update_at = now(),
          updated_at = now()
        WHERE id = $11`,
        [
          supplier_id ?? null,
          location_id ?? null,
          invDate || null,
          delivery_date || null,
          mergedNotes,
          mergedInvDue,
          mergedGrn,
          mergedInvAmt,
          mergedInvNo,
          userId,
          id,
        ]
      );
    }

    await client.query('COMMIT');
    const head = await query(
      `SELECT h.*, s.company_name AS supplier_name, l.name AS location_name
       FROM public.direct_purchase_orders h
       INNER JOIN public.suppliers s ON s.id = h.supplier_id
       INNER JOIN public.locations l ON l.id = h.location_id
       WHERE h.id = $1`,
      [id]
    );
    const lines = await query(
      `SELECT i.*, m.name AS medicine_name, m.barcode AS medicine_barcode
       FROM public.direct_purchase_order_items i
       INNER JOIN public.medicines m ON m.id = i.medicine_id
       WHERE i.header_id = $1 ORDER BY i.line_no`,
      [id]
    );
    res.json({ ...head.rows[0], items: lines.rows });
  } catch (error) {
    await client?.query('ROLLBACK').catch(() => {});
    console.error('Update direct purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client?.release();
  }
});

router.post('/direct-purchase-orders/:id/submit', async (req, res) => {
  let client: PoolClient | null = null;
  try {
    if (!(await hasDirectPurchaseTables())) {
      return res.status(503).json({
        error:
          'Direct purchase tables missing. Run migration 055_direct_purchase_orders.sql',
      });
    }
    client = await getClient();
    const userId = req.user!.userId as string;
    const { id } = req.params;
    await client.query('BEGIN');
    const cur = await client.query(
      `UPDATE public.direct_purchase_orders SET
        status = 'submitted',
        au_update_by = $1,
        au_update_at = now(),
        updated_at = now()
      WHERE id = $2 AND status = 'draft'
      RETURNING *`,
      [userId, id]
    );
    if (cur.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Not found or not in draft status' });
    }
    await client.query('COMMIT');
    res.json(cur.rows[0]);
  } catch (error) {
    await client?.query('ROLLBACK').catch(() => {});
    console.error('Submit direct purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client?.release();
  }
});

router.post('/direct-purchase-orders/:id/approve', async (req, res) => {
  let client: PoolClient | null = null;
  try {
    if (!(await hasDirectPurchaseTables())) {
      return res.status(503).json({
        error:
          'Direct purchase tables missing. Run migration 055_direct_purchase_orders.sql',
      });
    }
    if (!(await hasBatchesTable())) {
      return res.status(503).json({
        error: 'batches table is required to receive stock. Run base stock migrations.',
      });
    }
    client = await getClient();
    if (!client) {
      return res.status(500).json({ error: 'Database unavailable' });
    }
    const userId = req.user!.userId as string;
    const { id } = req.params;

    await client.query('BEGIN');
    const headR = await client.query(
      `SELECT * FROM public.direct_purchase_orders WHERE id = $1 FOR UPDATE`,
      [id]
    );
    if (headR.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Direct purchase order not found' });
    }
    const header = headR.rows[0] as Record<string, any>;
    if (header.status !== 'submitted') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Only submitted documents can be approved' });
    }

    const itemsR = await client.query(
      `SELECT id, medicine_id, quantity, COALESCE(free_qty, 0) AS free_qty, unit_price, trade_price, mrp, expiry_date, batch_number, line_no
       FROM public.direct_purchase_order_items WHERE header_id = $1 ORDER BY line_no`,
      [id]
    );

    const grnDateStr = header.grn_date ? String(header.grn_date).slice(0, 10) : null;

    await applyDpoStockIncrease({
      client,
      userId,
      dpoNumber: header.dpo_number,
      supplierId: header.supplier_id,
      locationId: header.location_id,
      grnDate: grnDateStr,
      items: itemsR.rows.map((r: any) => ({
        id: r.id,
        medicine_id: r.medicine_id,
        quantity: Number(r.quantity),
        free_qty: Number(r.free_qty ?? 0),
        unit_price: Number(r.unit_price),
        trade_price: r.trade_price != null ? Number(r.trade_price) : null,
        mrp: r.mrp != null ? Number(r.mrp) : null,
        expiry_date: String(r.expiry_date).slice(0, 10),
        batch_number: r.batch_number,
        line_no: r.line_no,
      })),
    });

    const up = await client.query(
      `UPDATE public.direct_purchase_orders SET
        status = 'approved',
        au_update_by = $1,
        au_update_at = now(),
        updated_at = now()
      WHERE id = $2
      RETURNING *`,
      [userId, id]
    );

    await client.query('COMMIT');
    res.json(up.rows[0]);
  } catch (error) {
    await client?.query('ROLLBACK').catch(() => {});
    console.error('Approve direct purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client?.release();
  }
});

router.post('/direct-purchase-orders/:id/reject', async (req, res) => {
  try {
    if (!(await hasDirectPurchaseTables())) {
      return res.status(503).json({
        error:
          'Direct purchase tables missing. Run migration 055_direct_purchase_orders.sql',
      });
    }
    const { id } = req.params;
    const result = await query(
      `UPDATE public.direct_purchase_orders
       SET status = 'draft', updated_at = now()
       WHERE id = $1 AND status = 'submitted'
       RETURNING id`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(400).json({
        error:
          'Document not found or not awaiting approval. Only submitted direct purchases can be disapproved.',
      });
    }
    const row = await query(
      `SELECT h.*, s.company_name AS supplier_name, l.name AS location_name
       FROM public.direct_purchase_orders h
       INNER JOIN public.suppliers s ON s.id = h.supplier_id
       INNER JOIN public.locations l ON l.id = h.location_id
       WHERE h.id = $1`,
      [id]
    );
    res.json(row.rows[0]);
  } catch (error) {
    console.error('Reject direct purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.delete('/direct-purchase-orders/:id', async (req, res) => {
  try {
    if (!(await hasDirectPurchaseTables())) {
      return res.status(503).json({
        error:
          'Direct purchase tables missing. Run migration 055_direct_purchase_orders.sql',
      });
    }
    const { id } = req.params;
    const r = await query(
      `DELETE FROM public.direct_purchase_orders WHERE id = $1 AND status = 'draft' RETURNING id`,
      [id]
    );
    if (r.rows.length === 0) {
      return res.status(400).json({ error: 'Not found or not deletable (only draft)' });
    }
    res.json({ message: 'Deleted', id: r.rows[0].id });
  } catch (error) {
    console.error('Delete direct purchase order error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

export default router;

