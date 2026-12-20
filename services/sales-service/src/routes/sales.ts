import { Router } from 'express';
import { query, getClient } from '../../common/src/db.js';
import { EventBus } from '../../common/src/eventBus.js';
import { authenticateToken, AuthenticatedRequest } from '../../common/src/middleware.js';
import { v4 as uuidv4 } from 'uuid';

export const salesRouter = Router();

// Apply auth middleware to all sales routes
salesRouter.use(authenticateToken);

/**
 * GET /api/sales - List recent sales for the active tenant/branch
 */
salesRouter.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const tenantId = req.tenantId || req.user?.tenant_id;
    const branchId = (req.query.location_id as string) || req.branchId;
    const limit = Math.min(parseInt((req.query.limit as string) || '50'), 200);
    const q = req.query.q as string;

    let sql = `
      SELECT s.*, 
        c.name as customer_name, 
        c.phone as customer_phone,
        COALESCE(json_agg(
          json_build_object(
            'id', si.id,
            'quantity', si.quantity,
            'unit_price', si.unit_price,
            'discount', si.discount,
            'total', si.total,
            'batch_number', b.batch_number,
            'medicine_name', m.name
          )
        ) FILTER (WHERE si.id IS NOT NULL), '[]') as items
      FROM sales s
      LEFT JOIN customers c ON s.customer_id = c.id
      LEFT JOIN sale_items si ON s.id = si.sale_id
      LEFT JOIN batches b ON si.batch_id = b.id
      LEFT JOIN medicines m ON b.medicine_id = m.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (tenantId) {
      params.push(tenantId);
      sql += ` AND s.tenant_id = $${params.length}`;
    }

    if (branchId) {
      params.push(branchId);
      sql += ` AND s.location_id = $${params.length}`;
    }

    if (q) {
      params.push(`%${q}%`);
      sql += ` AND (s.invoice_number ILIKE $${params.length} OR c.name ILIKE $${params.length} OR c.phone ILIKE $${params.length})`;
    }

    sql += ` GROUP BY s.id, c.name, c.phone ORDER BY s.created_at DESC LIMIT $${params.length + 1}`;
    params.push(limit);

    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error: any) {
    console.error('[SalesService Error] getSales:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch sales' });
  }
});

/**
 * GET /api/sales/invoice/:invoiceNumber - Retrieve invoice details
 */
salesRouter.get('/invoice/:invoiceNumber', async (req: AuthenticatedRequest, res) => {
  try {
    const { invoiceNumber } = req.params;
    const tenantId = req.tenantId || req.user?.tenant_id;

    const sql = `
      SELECT s.*,
        c.name as customer_name,
        c.phone as customer_phone,
        COALESCE(json_agg(
          json_build_object(
            'id', si.id,
            'quantity', si.quantity,
            'unit_price', si.unit_price,
            'discount', si.discount,
            'total', si.total,
            'batch_number', b.batch_number,
            'medicine_name', m.name
          )
        ) FILTER (WHERE si.id IS NOT NULL), '[]') as items
      FROM sales s
      LEFT JOIN customers c ON s.customer_id = c.id
      LEFT JOIN sale_items si ON s.id = si.sale_id
      LEFT JOIN batches b ON si.batch_id = b.id
      LEFT JOIN medicines m ON b.medicine_id = m.id
      WHERE s.invoice_number = $1
      ${tenantId ? 'AND s.tenant_id = $2' : ''}
      GROUP BY s.id, c.name, c.phone
    `;
    const params = tenantId ? [invoiceNumber, tenantId] : [invoiceNumber];
    const result = await query(sql, params);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: `Invoice "${invoiceNumber}" not found` });
    }

    res.json(result.rows[0]);
  } catch (error: any) {
    console.error('[SalesService Error] getSaleByInvoice:', error);
    res.status(500).json({ error: error.message || 'Failed to retrieve invoice' });
  }
});

/**
 * POST /api/sales - Create sale (POS Checkout with event publication)
 */
salesRouter.post('/', async (req: AuthenticatedRequest, res) => {
  const client = await getClient();
  try {
    const tenantId = req.tenantId || req.user?.tenant_id;
    const userId = req.user?.id;
    const {
      customerId,
      customerName,
      customerPhone,
      locationId,
      items,
      subtotal,
      discountType,
      discountValue,
      discountAmount,
      taxAmount,
      grandTotal,
      paymentMethod,
      amountReceived,
      changeAmount,
      amountDue,
      idempotencyKey,
    } = req.body;

    // Validate location and items
    if (!locationId) {
      return res.status(400).json({ error: 'Store/location ID is required' });
    }
    if (!items || items.length === 0) {
      return res.status(400).json({ error: 'Cart is empty' });
    }

    // Check for existing transaction if idempotencyKey is supplied
    if (idempotencyKey) {
      const existing = await client.query(
        'SELECT * FROM sales WHERE idempotency_key = $1',
        [idempotencyKey]
      );
      if (existing.rows.length > 0) {
        return res.status(200).json(existing.rows[0]);
      }
    }

    await client.query('BEGIN');

    // Generate Invoice Number
    const invoiceNumber = `INV-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const saleId = uuidv4();
    const paymentStatus = Number(amountDue) > 0 ? (Number(amountReceived) > 0 ? 'partial' : 'due') : 'paid';

    // Insert sale record
    const insertSaleSql = `
      INSERT INTO sales (
        id, tenant_id, user_id, customer_id, location_id,
        invoice_number, subtotal, discount_type, discount_value,
        discount_amount, tax_amount, grand_total, payment_method,
        amount_received, change_amount, amount_due, payment_status,
        idempotency_key, created_at
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9,
        $10, $11, $12, $13,
        $14, $15, $16, $17,
        $18, NOW()
      ) RETURNING *
    `;
    const saleResult = await client.query(insertSaleSql, [
      saleId,
      tenantId,
      userId,
      customerId || null,
      locationId,
      invoiceNumber,
      subtotal || 0,
      discountType || null,
      discountValue || 0,
      discountAmount || 0,
      taxAmount || 0,
      grandTotal || 0,
      paymentMethod || 'cash',
      amountReceived || 0,
      changeAmount || 0,
      amountDue || 0,
      paymentStatus,
      idempotencyKey || null,
    ]);

    // Insert sale items
    for (const item of items) {
      const saleItemId = uuidv4();
      await client.query(
        `INSERT INTO sale_items (
          id, sale_id, batch_id, quantity, unit_price, discount, total
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          saleItemId,
          saleId,
          item.batchId || null,
          item.quantity,
          item.mrp || item.unitPrice,
          item.discountPercent || item.discount || 0,
          item.total || (item.quantity * (item.mrp || item.unitPrice)),
        ]
      );
    }

    await client.query('COMMIT');

    const createdSale = saleResult.rows[0];

    // Publish event asynchronously to EventBus (Inventory service will deduct stock, Accounts will journal)
    EventBus.publish('SALE_COMPLETED', {
      saleId,
      invoiceNumber,
      locationId,
      tenantId,
      userId,
      items: items.map((i: any) => ({
        batchId: i.batchId,
        quantity: i.quantity,
      })),
      grandTotal,
      amountReceived,
      amountDue,
      paymentMethod,
    }, { tenantId, branchId: locationId });

    res.status(201).json({
      ...createdSale,
      invoiceNumber: createdSale.invoice_number,
    });
  } catch (error: any) {
    await client.query('ROLLBACK');
    console.error('[SalesService Error] createSale:', error);
    res.status(500).json({ error: error.message || 'Failed to complete sale' });
  } finally {
    client.release();
  }
});
