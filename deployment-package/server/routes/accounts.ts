import express from 'express';
import { query, getClient } from '../config/database.js';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import {
  getReqTenantId,
  assertCustomerInTenant,
  assertSupplierInTenant,
  pushTenantFilter,
} from '../lib/tenant-scope.js';
import { v4 as uuidv4 } from 'uuid';
import { getSafeErrorMessage } from '../lib/errors.js';
import { applyCustomerAdvanceToOpenSales } from '../lib/customer-advance-flow.js';
import {
  getMainCashBalance,
  sqlTenantLedgerScope,
  transactionAffectsMainCash,
} from '../lib/account-ledger.js';
import { syncTenantSalesLedger } from '../lib/sync-sales-ledger.js';

const router = express.Router();
router.use(...authenticateWithTenant);

/** Some DBs skip `payments` from accounts migrations; avoid referencing a missing relation. */
let paymentsTableExistsCache: boolean | null = null;
async function hasPaymentsTable(): Promise<boolean> {
  if (paymentsTableExistsCache !== null) return paymentsTableExistsCache;
  try {
    const r = await query(
      `SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'payments'
      ) AS ok`
    );
    paymentsTableExistsCache = Boolean(r.rows[0]?.ok);
  } catch {
    paymentsTableExistsCache = false;
  }
  return paymentsTableExistsCache;
}

// Helper function to get current cash balance (pharmacy main account)
async function getCurrentCashBalance(client, tenantId: string) {
  return getMainCashBalance(client, tenantId);
}

// Helper function to create account transaction
async function createAccountTransaction(client, transactionData) {
  const {
    description,
    transaction_type,
    amount,
    reference_id = null,
    reference_type = null,
    customer_id = null,
    supplier_id = null,
    created_by,
    transaction_date = new Date(),
    tenant_id,
  } = transactionData;

  // Get current balance (tenant-scoped when tenant_id provided)
  const currentBalance = await getCurrentCashBalance(client, tenant_id);
  const balanceAfter = currentBalance + amount;

  const id = uuidv4();
  const result = await client.query(`
    INSERT INTO account_transactions (
      id, date, description, transaction_type, amount, balance_after,
      reference_id, reference_type, customer_id, supplier_id, created_by, tenant_id
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    RETURNING *
  `, [
    id, transaction_date, description, transaction_type, amount, balanceAfter,
    reference_id, reference_type, customer_id, supplier_id, created_by, tenant_id,
  ]);

  return result.rows[0];
}

// Get customer accounts summary
router.get('/customers', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const result = await query(`
      SELECT 
        c.id as customer_id,
        c.name as customer_name,
        c.phone as customer_phone,
        c.email as customer_email,
        COALESCE(SUM(s.amount_due), 0) as balance,
        COUNT(s.id) as invoice_count,
        MAX(s.created_at) as last_transaction_at
      FROM customers c
      LEFT JOIN sales s ON c.id = s.customer_id AND s.amount_due > 0 AND s.tenant_id = $1
      WHERE c.tenant_id = $1
      GROUP BY c.id, c.name, c.phone, c.email
      HAVING COALESCE(SUM(s.amount_due), 0) > 0
      ORDER BY balance DESC
    `, [tenantId]);
    res.json(result.rows);
  } catch (error) {
    console.error('Get customer accounts error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get customer dues
router.get('/customer-dues', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    // payments.customer_id is varchar but customers.id is uuid — cast to text so
    // Postgres can compare them (otherwise: "operator does not exist: character varying = uuid").
    const payCol = (await hasPaymentsTable())
      ? `(SELECT MAX(payment_date) FROM public.payments WHERE customer_id = c.id::text)`
      : `NULL::timestamptz`;
    const result = await query(`
      SELECT 
        c.id as customer_id,
        c.name as customer_name,
        c.phone as customer_phone,
        COALESCE(SUM(s.amount_due), 0) as total_due,
        COUNT(s.id) as invoice_count,
        MAX(s.created_at) as last_sale_date,
        ${payCol} as last_payment_date
      FROM customers c
      LEFT JOIN sales s ON c.id = s.customer_id AND s.amount_due > 0 AND s.tenant_id = $1
      WHERE c.tenant_id = $1
      GROUP BY c.id, c.name, c.phone
      HAVING COALESCE(SUM(s.amount_due), 0) > 0
      ORDER BY total_due DESC
    `, [tenantId]);
    res.json(result.rows);
  } catch (error) {
    console.error('Get customer dues error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

/** Sum of unpaid `sales.amount_due` for one customer (same logic as POS receipt). */
router.get('/customers/:customerId/outstanding-sales-due', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { customerId } = req.params;
    if (!customerId?.trim()) {
      return res.status(400).json({ error: 'customerId is required' });
    }
    if (!(await assertCustomerInTenant(customerId, tenantId))) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    const result = await query(
      `SELECT COALESCE(SUM(amount_due), 0)::text AS t
       FROM public.sales
       WHERE customer_id = $1::uuid AND tenant_id = $2 AND COALESCE(amount_due, 0) > 0`,
      [customerId, tenantId]
    );
    const total = parseFloat(String(result.rows[0]?.t ?? '0')) || 0;
    res.json({ total_due: total });
  } catch (error) {
    console.error('Outstanding sales due error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get customer ledger
router.get('/customers/:customerId/ledger', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    const { customerId } = req.params;

    // Get customer info
    const customerResult = await client.query(
      'SELECT * FROM customers WHERE id = $1 AND tenant_id = $2',
      [customerId, tenantId]
    );
    if (customerResult.rows.length === 0) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    const customer = customerResult.rows[0];

    // Get sales (invoices)
    const salesResult = await client.query(`
      SELECT 
        id, created_at as date, net_amount as amount, amount_due,
        'SALE' as transaction_type,
        'sale' as reference_type,
        CONCAT('Sale #', id::text) as description
      FROM sales
      WHERE customer_id = $1 AND tenant_id = $2
      ORDER BY created_at DESC
    `, [customerId, tenantId]);

    // Get payments (table may be missing if accounts migrations were not fully applied)
    const paymentsResult = (await hasPaymentsTable())
      ? await client.query(`
          SELECT 
            p.id, p.payment_date as date, p.amount, 
            'PAYMENT' as transaction_type,
            'payment' as reference_type,
            COALESCE(p.description, 'Payment') as description
          FROM public.payments p
          WHERE p.customer_id = $1
          ORDER BY p.payment_date DESC
        `, [customerId])
      : { rows: [] as Record<string, unknown>[] };

    // Get account transactions
    const transactionsResult = await client.query(`
      SELECT * FROM account_transactions
      WHERE customer_id = $1::text AND tenant_id = $2
      ORDER BY date DESC, created_at DESC
    `, [customerId, tenantId]);

    // Combine and sort
    const ledger = [
      ...salesResult.rows.map(s => ({
        ...s,
        balance_after: null,
        reference_id: s.id
      })),
      ...paymentsResult.rows.map(p => ({
        ...p,
        balance_after: null,
        reference_id: p.id,
        amount: -Math.abs(p.amount) // Negative for payments
      })),
      ...transactionsResult.rows
    ].sort((a, b) => new Date(b.date || b.created_at).getTime() - new Date(a.date || a.created_at).getTime());

    res.json({
      customer: {
        customer_id: customer.id,
        customer_name: customer.name,
        customer_phone: customer.phone,
        balance: customerResult.rows[0]?.balance || 0
      },
      transactions: ledger
    });
  } catch (error) {
    console.error('Get customer ledger error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Record customer payment
router.post('/customer-payments', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    await client.query('BEGIN');

    const { customer_id, amount, reference_id, reference_number, notes, description, payment_method, payment_date, sale_id, invoice_ids } = req.body;
    const userId = req.user!.userId;

    if (!amount || amount <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Payment amount must be greater than zero' });
    }

    // Verify customer exists
    const customerResult = await client.query(
      'SELECT * FROM customers WHERE id = $1 AND tenant_id = $2',
      [customer_id, tenantId]
    );
    if (customerResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Customer not found' });
    }
    const customer = customerResult.rows[0];

    const finalPaymentDate = payment_date ? new Date(payment_date) : new Date();
    const finalPaymentMethod = payment_method || 'cash';
    const finalDescription = description || notes || `Payment from ${customer.name}`;
    const finalReferenceNumber = reference_number || reference_id;

    const paymentId = uuidv4();
    if (await hasPaymentsTable()) {
      await client.query(
        `
        INSERT INTO payments (
          id, customer_id, amount, payment_date, payment_method, description, reference_number, invoice_ids, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `,
        [
          paymentId,
          customer_id,
          amount,
          finalPaymentDate,
          finalPaymentMethod,
          finalDescription,
          finalReferenceNumber,
          invoice_ids ? JSON.stringify(invoice_ids) : null,
          userId,
        ]
      );
    }

    const allocations: any[] = [];
    const applyPaymentToSale = async (
      invoiceId: string,
      amountToApply: number
    ): Promise<number> => {
      if (amountToApply <= 0) return 0;
      await client.query(
        `
        UPDATE sales
        SET amount_paid = COALESCE(amount_paid, 0) + $1,
            amount_due = GREATEST(0, COALESCE(amount_due, net_amount) - $1)
        WHERE id = $2 AND customer_id = $3 AND tenant_id = $4
      `,
        [amountToApply, invoiceId, customer_id, tenantId]
      );
      if (await hasPaymentsTable()) {
        const allocId = uuidv4();
        await client.query(
          `
          INSERT INTO invoice_payment_allocations (id, payment_id, sale_id, amount_applied)
          VALUES ($1, $2, $3, $4)
        `,
          [allocId, paymentId, invoiceId, amountToApply]
        );
      }
      allocations.push({ sale_id: invoiceId, amount_applied: amountToApply } as any);
      return amountToApply;
    };

    if (invoice_ids && Array.isArray(invoice_ids) && invoice_ids.length > 0) {
      let remainingAmount = amount;
      for (const invoiceId of invoice_ids) {
        if (remainingAmount <= 0) break;
        const saleResult = await client.query(
          'SELECT amount_due, net_amount FROM sales WHERE id = $1 AND customer_id = $2 AND tenant_id = $3',
          [invoiceId, customer_id, tenantId]
        );
        if (saleResult.rows.length > 0) {
          const sale = saleResult.rows[0];
          const amountDue = parseFloat(sale.amount_due || sale.net_amount || 0);
          const amountToApply = Math.min(remainingAmount, amountDue);
          if (amountToApply > 0) {
            const applied = await applyPaymentToSale(invoiceId, amountToApply);
            remainingAmount -= applied;
          }
        }
      }
    } else if (sale_id) {
      // Legacy support
      await client.query(`
        UPDATE sales
        SET amount_paid = COALESCE(amount_paid, 0) + $1,
            amount_due = GREATEST(0, COALESCE(amount_due, net_amount) - $1)
        WHERE id = $2 AND customer_id = $3 AND tenant_id = $4
      `, [Math.min(amount, amount), sale_id, customer_id, tenantId]);
    } else {
      let remainingAmount = amount;
      const openSales = await client.query(
        `
        SELECT id, COALESCE(amount_due, net_amount, 0) AS amount_due
        FROM sales
        WHERE customer_id = $1 AND tenant_id = $2 AND COALESCE(amount_due, 0) > 0
        ORDER BY created_at ASC
      `,
        [customer_id, tenantId]
      );
      for (const sale of openSales.rows) {
        if (remainingAmount <= 0) break;
        const amountDue = parseFloat(String(sale.amount_due ?? 0)) || 0;
        const amountToApply = Math.min(remainingAmount, amountDue);
        if (amountToApply > 0) {
          const applied = await applyPaymentToSale(String(sale.id), amountToApply);
          remainingAmount -= applied;
        }
      }
    }

    // Create account transaction
    const transaction = await createAccountTransaction(client, {
      description: finalDescription,
      transaction_type: 'CUSTOMER_PAYMENT',
      amount: amount,
      reference_id: paymentId,
      reference_type: 'payment',
      customer_id: customer_id,
      created_by: userId,
      transaction_date: finalPaymentDate,
      tenant_id: tenantId,
    });

    await client.query('COMMIT');

    res.json({
      ...transaction,
      payment_id: paymentId,
      allocations: allocations
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Record customer payment error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Get supplier accounts summary
router.get('/suppliers', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const result = await query(
      `
      SELECT 
        s.id as supplier_id,
        COALESCE(NULLIF(TRIM(s.company_name), ''), 'Supplier') as supplier_name,
        s.phone as supplier_phone,
        s.email as supplier_email,
        GREATEST(
          0,
          COALESCE(SUM(po.amount_due), 0)
            + COALESCE(s.opening_payable, 0)
            - COALESCE((
                SELECT SUM(ABS(at.amount))
                FROM public.account_transactions at
                WHERE at.supplier_id = s.id::text
                  AND at.tenant_id = $1
                  AND at.transaction_type IN ('STOCK_RETURN_RECEIVE', 'SUPPLIER_RETURN_CREDIT', 'PURCHASE_RETURN_CREDIT')
                  AND at.amount > 0
              ), 0)
        ) as balance,
        COALESCE(SUM(po.total_amount), 0) as total_purchases,
        COALESCE((
          SELECT SUM(ABS(at.amount))
          FROM public.account_transactions at
          WHERE at.supplier_id = s.id::text
            AND at.tenant_id = $1
            AND at.transaction_type = 'PURCHASE_PAYMENT'
        ), 0) as total_payments,
        GREATEST(
          MAX(po.created_at),
          (SELECT MAX(at.date) FROM public.account_transactions at WHERE at.supplier_id = s.id::text AND at.tenant_id = $1)
        ) as last_transaction_at,
        COALESCE(s.opening_payable, 0) as opening_payable
      FROM suppliers s
      LEFT JOIN purchase_orders po ON s.id = po.supplier_id AND po.tenant_id = $1
      WHERE s.tenant_id = $1
      GROUP BY s.id, s.company_name, s.phone, s.email, s.opening_payable
      ORDER BY balance DESC
    `,
      [tenantId]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Get supplier accounts error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

/** Customers with prepaid advance (for Accounts → Customer advance). */
router.get('/customer-advance-summary', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const result = await query(
      `
      SELECT
        c.id as customer_id,
        c.name as customer_name,
        c.phone as customer_phone,
        c.email as customer_email,
        COALESCE(c.advance_balance, 0)::float as advance_balance,
        COALESCE((
          SELECT SUM(s.amount_due)
          FROM public.sales s
          WHERE s.customer_id = c.id
            AND s.tenant_id = $1
            AND COALESCE(s.amount_due, 0) > 0
        ), 0)::float as receivable_due
      FROM customers c
      WHERE c.tenant_id = $1
        AND COALESCE(c.advance_balance, 0) > 0
      ORDER BY c.advance_balance DESC, c.name ASC
    `,
      [tenantId]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Get customer advance summary error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

/** Deposits and POS/account advance applications for one customer (expandable row). */
router.get('/customers/:customerId/advance-history', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { customerId } = req.params;
    if (!(await assertCustomerInTenant(customerId, tenantId))) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    const deposits = await query(
      `SELECT id, date, created_at, amount::float AS amount, description
       FROM account_transactions
       WHERE customer_id = $1::text
         AND tenant_id = $2
         AND LOWER(transaction_type) = 'advance_deposit'
       ORDER BY COALESCE(date, created_at) DESC`,
      [customerId, tenantId]
    );

    const applications = await query(
      `SELECT
         s.id AS sale_id,
         s.invoice_number,
         s.created_at,
         COALESCE(s.advance_applied, 0)::float AS amount
       FROM public.sales s
       WHERE s.customer_id = $1::uuid
         AND s.tenant_id = $2
         AND COALESCE(s.advance_applied, 0) > 0
       ORDER BY s.created_at DESC`,
      [customerId, tenantId]
    );

    res.json({
      deposits: deposits.rows,
      applications: applications.rows.map((r) => ({
        id: r.sale_id,
        sale_id: r.sale_id,
        invoice_number: r.invoice_number,
        created_at: r.created_at,
        amount: r.amount,
        description: `Advance applied to sale ${r.invoice_number || r.sale_id}`,
      })),
    });
  } catch (error) {
    console.error('Get customer advance history error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.get('/customers/:customerId/advance-balance', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { customerId } = req.params;
    if (!(await assertCustomerInTenant(customerId, tenantId))) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    const r = await query(
      `SELECT COALESCE(advance_balance, 0)::float as advance_balance FROM customers WHERE id = $1 AND tenant_id = $2`,
      [customerId, tenantId]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    res.json({ advance_balance: parseFloat(String(r.rows[0]?.advance_balance ?? '0')) || 0 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('advance_balance') || message.includes('does not exist')) {
      return res.json({ advance_balance: 0 });
    }
    console.error('Get customer advance balance error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

/** Record prepaid cash deposit — increases customer.advance_balance and posts advance_deposit to ledger. */
router.post('/customer-advance', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    const { customer_id, amount, notes } = req.body;
    const userId = req.user!.userId;
    const amt = parseFloat(String(amount ?? 0));
    if (!customer_id || !Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ error: 'customer_id and positive amount are required' });
    }

    await client.query('BEGIN');
    const cr = await client.query(
      'SELECT id, name FROM customers WHERE id = $1 AND tenant_id = $2 FOR UPDATE',
      [customer_id, tenantId]
    );
    if (cr.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Customer not found' });
    }
    const cust = cr.rows[0];
    await client.query(
      `UPDATE customers SET advance_balance = COALESCE(advance_balance, 0) + $1, updated_at = now() WHERE id = $2`,
      [amt, customer_id]
    );
    const desc = (notes && String(notes).trim()) || `Advance deposit — ${cust.name}`;
    await createAccountTransaction(client, {
      description: desc,
      transaction_type: 'advance_deposit',
      amount: amt,
      reference_id: null,
      reference_type: 'advance_deposit',
      customer_id,
      created_by: userId,
      tenant_id: tenantId,
    });

    const applyResult = await applyCustomerAdvanceToOpenSales(client, customer_id, {
      createdBy: userId,
    });

    await client.query('COMMIT');
    res.json({
      ok: true,
      customer_id,
      amount: amt,
      advance_applied_to_sales: applyResult.totalApplied,
    });
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* ignore */
    }
    console.error('Record customer advance error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

/** Add opening balance owed to supplier (no PO required). */
router.post('/supplier-opening-due', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    const { supplier_id, amount, notes } = req.body;
    const userId = req.user!.userId;
    const amt = parseFloat(String(amount ?? 0));
    if (!supplier_id || !Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ error: 'supplier_id and positive amount are required' });
    }

    await client.query('BEGIN');
    const sr = await client.query(
      `SELECT id, COALESCE(NULLIF(TRIM(company_name), ''), 'Supplier') AS company_name
       FROM suppliers WHERE id = $1 AND tenant_id = $2`,
      [supplier_id, tenantId]
    );
    if (sr.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Supplier not found' });
    }
    const supplier = sr.rows[0] as { company_name: string };

    await client.query(
      `UPDATE suppliers SET opening_payable = COALESCE(opening_payable, 0) + $1, updated_at = now() WHERE id = $2`,
      [amt, supplier_id]
    );

    await createAccountTransaction(client, {
      description: (notes && String(notes).trim()) || `Opening balance — ${supplier.company_name}`,
      transaction_type: 'SUPPLIER_ACCOUNT_OPENING_BALANCE',
      amount: amt,
      reference_type: 'supplier_opening_balance',
      supplier_id: String(supplier_id),
      created_by: userId,
      tenant_id: tenantId,
    });

    await client.query('COMMIT');
    res.json({ ok: true, message: notes || 'Opening payable recorded' });
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* ignore */
    }
    console.error('Supplier opening due error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Get supplier ledger
router.get('/suppliers/:supplierId/ledger', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    const { supplierId } = req.params;

    if (!(await assertSupplierInTenant(supplierId, tenantId))) {
      return res.status(404).json({ error: 'Supplier not found' });
    }

    const supplierResult = await client.query(
      'SELECT * FROM suppliers WHERE id = $1 AND tenant_id = $2',
      [supplierId, tenantId]
    );
    if (supplierResult.rows.length === 0) {
      return res.status(404).json({ error: 'Supplier not found' });
    }

    const supplier = supplierResult.rows[0] as {
      opening_payable?: string | number;
      created_at?: string;
    };

    const poResult = await client.query(
      `SELECT
        po.id,
        po.created_at AS date,
        po.created_at,
        COALESCE(po.total_amount, 0)::float AS amount,
        'PURCHASE' AS transaction_type,
        'purchase_order' AS reference_type,
        CONCAT(
          'Purchase Order: ',
          COALESCE(NULLIF(TRIM(po.po_number), ''), SUBSTRING(po.id::text, 1, 8))
        ) AS description
      FROM public.purchase_orders po
      WHERE po.supplier_id = $1
        AND po.tenant_id = $2
        AND LOWER(COALESCE(po.status, '')) NOT IN ('draft', 'cancelled')
        AND COALESCE(po.total_amount, 0) > 0
      ORDER BY po.created_at DESC`,
      [supplierId, tenantId]
    );

    const transactionsResult = await client.query(
      `SELECT
        id,
        COALESCE(date, created_at) AS date,
        created_at,
        description,
        transaction_type,
        amount::float AS amount,
        reference_id,
        reference_type
      FROM public.account_transactions
      WHERE supplier_id = $1::text
        AND tenant_id = $2
      ORDER BY COALESCE(date, created_at) DESC, created_at DESC`,
      [supplierId, tenantId]
    );

    const ledger = [
      ...poResult.rows.map((po) => ({
        ...po,
        balance_after: null,
        reference_id: po.id,
      })),
      ...transactionsResult.rows.map((row) => ({
        ...row,
        description:
          row.transaction_type === 'PURCHASE_PAYMENT' && row.description
            ? row.description.replace(/^Payment to /i, 'Purchase payment: ')
            : row.description,
      })),
    ];

    const hasOpeningTxn = ledger.some((row) =>
      String(row.transaction_type || '')
        .toUpperCase()
        .includes('OPENING')
    );
    const openingPayable = parseFloat(String(supplier.opening_payable ?? 0)) || 0;
    if (openingPayable > 0 && !hasOpeningTxn) {
      ledger.push({
        id: `opening-${supplierId}`,
        date: supplier.created_at || new Date().toISOString(),
        created_at: supplier.created_at || new Date().toISOString(),
        transaction_type: 'SUPPLIER_ACCOUNT_OPENING_BALANCE',
        description: 'Due balance',
        amount: openingPayable,
        reference_type: 'supplier_opening_balance',
      });
    }

    ledger.sort(
      (a, b) =>
        new Date(b.created_at || b.date || 0).getTime() -
        new Date(a.created_at || a.date || 0).getTime()
    );

    res.json(ledger);
  } catch (error) {
    console.error('Get supplier ledger error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

/** Supplier overall payable (opening + PO dues). */
router.get('/suppliers/:supplierId/outstanding-due', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { supplierId } = req.params;
    if (!(await assertSupplierInTenant(supplierId, tenantId))) {
      return res.status(404).json({ error: 'Supplier not found' });
    }
    const r = await query(
      `SELECT
        COALESCE(SUM(po.amount_due), 0)::float AS po_due,
        COALESCE(s.opening_payable, 0)::float AS opening_payable
       FROM public.suppliers s
       LEFT JOIN public.purchase_orders po ON po.supplier_id = s.id AND po.tenant_id = $2
       WHERE s.id = $1 AND s.tenant_id = $2
       GROUP BY s.opening_payable`,
      [supplierId, tenantId]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({ error: 'Supplier not found' });
    }
    const row = r.rows[0] as { po_due: number; opening_payable: number };
    const credits = await query(
      `SELECT COALESCE(SUM(ABS(amount)), 0)::float AS return_credits
       FROM public.account_transactions
       WHERE supplier_id = $1::text
         AND tenant_id = $2
         AND transaction_type IN ('STOCK_RETURN_RECEIVE', 'SUPPLIER_RETURN_CREDIT', 'PURCHASE_RETURN_CREDIT')
         AND amount > 0`,
      [supplierId, tenantId]
    );
    const returnCredits = parseFloat(String(credits.rows[0]?.return_credits ?? 0)) || 0;
    const total_due = Math.max(
      0,
      (parseFloat(String(row.po_due ?? 0)) || 0) +
        (parseFloat(String(row.opening_payable ?? 0)) || 0) -
        returnCredits
    );
    res.json({ total_due });
  } catch (error) {
    console.error('Supplier outstanding due error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Record supplier payment
router.post('/supplier-payments', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    await client.query('BEGIN');

    const { supplier_id, amount, reference_id, notes, purchase_order_id } = req.body;
    const userId = req.user!.userId;
    const payAmount = parseFloat(String(amount ?? 0));

    if (!payAmount || payAmount <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Payment amount must be greater than zero' });
    }

    const supplierResult = await client.query(
      `SELECT id, COALESCE(NULLIF(TRIM(company_name), ''), 'Supplier') AS company_name
       FROM public.suppliers WHERE id = $1 AND tenant_id = $2`,
      [supplier_id, tenantId]
    );
    if (supplierResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Supplier not found' });
    }
    const supplier = supplierResult.rows[0] as { id: string; company_name: string };

    const { allocateSupplierPayment } = await import('../lib/supplier-payment.js');

    const allocation = await allocateSupplierPayment(
      client,
      supplier_id,
      payAmount,
      purchase_order_id ? String(purchase_order_id) : null
    );

    if (allocation.applied <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'No payable balance to apply this payment to' });
    }

    const transaction = await createAccountTransaction(client, {
      description:
        notes ||
        `Payment to ${supplier.company_name}${purchase_order_id ? ` (PO)` : ''}`,
      transaction_type: 'PURCHASE_PAYMENT',
      amount: -Math.abs(allocation.applied),
      reference_id: purchase_order_id || reference_id,
      reference_type: purchase_order_id ? 'purchase_order' : 'supplier_payment',
      supplier_id: supplier_id,
      created_by: userId,
      tenant_id: tenantId,
    });

    await client.query('COMMIT');
    res.json({ ...transaction, allocation });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Record supplier payment error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Get accounts summary
router.get('/summary', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    const { from_date, to_date } = req.query;

    // Ensure POS sales appear in accounts (idempotent backfill for this tenant).
    const ledgerSync = await syncTenantSalesLedger(client, tenantId);

    // Get initial capital
    const capitalResult = await client.query(
      'SELECT amount FROM initial_capital ORDER BY created_at DESC LIMIT 1'
    );
    const initialCapital = parseFloat(capitalResult.rows[0]?.amount || 0);

    // Build date filter (tenant-scoped ledger, includes legacy rows missing tenant_id)
    const txConditions: string[] = [
      `(
        tenant_id = $1
        OR (
          tenant_id IS NULL
          AND reference_type = 'sale'
          AND reference_id IN (SELECT id::text FROM public.sales WHERE tenant_id = $1)
        )
      )`,
    ];
    const txParams: unknown[] = [tenantId];
    if (from_date) {
      txParams.push(String(from_date));
      txConditions.push(`COALESCE(date, created_at) >= $${txParams.length}::date`);
    }
    if (to_date) {
      txParams.push(String(to_date));
      txConditions.push(
        `COALESCE(date, created_at) < ($${txParams.length}::date + interval '1 day')`
      );
    }

    // Get transactions
    const transactionsResult = await client.query(
      `
      SELECT * FROM account_transactions
      WHERE ${txConditions.join(' AND ')}
      ORDER BY date DESC
    `,
      txParams
    );

    const transactions = transactionsResult.rows;
    const mainCashTx = transactions.filter((t) =>
      transactionAffectsMainCash(t.reference_type)
    );

    const sumByType = (type: string) =>
      mainCashTx
        .filter((t) => String(t.transaction_type) === type)
        .reduce((sum, t) => sum + parseFloat(String(t.amount ?? 0)), 0);

    const totalIncome = mainCashTx
      .filter((t) => parseFloat(String(t.amount ?? 0)) > 0)
      .reduce((sum, t) => sum + parseFloat(String(t.amount ?? 0)), 0);

    const totalExpenses = Math.abs(
      mainCashTx
        .filter((t) => parseFloat(String(t.amount ?? 0)) < 0)
        .reduce((sum, t) => sum + parseFloat(String(t.amount ?? 0)), 0)
    );

    const totalSalesReceipts = sumByType('SALE_RECEIPT');
    const customerPayments = sumByType('CUSTOMER_PAYMENT');
    const totalSupplierPayments = Math.abs(sumByType('PURCHASE_PAYMENT'));
    const totalAdvanceDeposits = sumByType('advance_deposit');
    const totalSalesReturnRefunds = Math.abs(sumByType('SALES_RETURN_REFUND'));
    const totalSupplierReturnCredits = sumByType('SUPPLIER_RETURN_CREDIT');
    const totalPurchaseReturnCredits = sumByType('PURCHASE_RETURN_CREDIT');
    const totalCapitalIn = sumByType('CAPITAL_IN');
    const totalCapitalOut = Math.abs(sumByType('CAPITAL_OUT'));

    const purchaseParams: unknown[] = [tenantId];
    let purchaseDateSql = ' AND po.tenant_id = $1';
    if (from_date) {
      purchaseParams.push(String(from_date));
      purchaseDateSql += ` AND po.created_at >= $${purchaseParams.length}::date`;
    }
    if (to_date) {
      purchaseParams.push(String(to_date));
      purchaseDateSql += ` AND po.created_at < ($${purchaseParams.length}::date + interval '1 day')`;
    }

    const purchasesResult = await client.query(
      `
      SELECT COALESCE(SUM(po.total_amount), 0) AS total
      FROM public.purchase_orders po
      WHERE 1=1 ${purchaseDateSql}
    `,
      purchaseParams
    );
    const totalPurchases = parseFloat(String(purchasesResult.rows[0]?.total ?? 0)) || 0;

    const salesPeriodParams: unknown[] = [tenantId];
    const salesPeriodConditions = [
      'tenant_id = $1',
      "COALESCE(status, 'completed') = 'completed'",
    ];
    if (from_date) {
      salesPeriodParams.push(String(from_date));
      salesPeriodConditions.push(`created_at >= $${salesPeriodParams.length}::date`);
    }
    if (to_date) {
      salesPeriodParams.push(String(to_date));
      salesPeriodConditions.push(
        `created_at < ($${salesPeriodParams.length}::date + interval '1 day')`
      );
    }

    const periodSalesRevenueResult = await client.query(
      `
      SELECT COALESCE(SUM(COALESCE(net_amount, grand_total, 0)), 0) AS total
      FROM public.sales
      WHERE ${salesPeriodConditions.join(' AND ')}
    `,
      salesPeriodParams
    );
    let totalSalesFromTable = parseFloat(String(periodSalesRevenueResult.rows[0]?.total ?? 0)) || 0;
    if (totalSalesFromTable <= 0 && totalSalesReceipts > 0) {
      totalSalesFromTable = totalSalesReceipts;
    }

    const arResult = await client.query(
      `SELECT COALESCE(SUM(amount_due), 0) AS total
       FROM sales
       WHERE tenant_id = $1 AND COALESCE(amount_due, 0) > 0`,
      [tenantId]
    );
    const totalAccountsReceivable = parseFloat(String(arResult.rows[0]?.total ?? 0)) || 0;

    const advanceResult = await client.query(
      `SELECT COALESCE(SUM(COALESCE(advance_balance, 0)), 0) AS total
       FROM customers
       WHERE tenant_id = $1`,
      [tenantId]
    );
    const totalCustomerAdvance = parseFloat(String(advanceResult.rows[0]?.total ?? 0)) || 0;

    const payableResult = await client.query(
      `
      SELECT COALESCE(SUM(balance), 0) AS total FROM (
        SELECT
          GREATEST(
            0,
            COALESCE(SUM(po.amount_due), 0)
              + COALESCE(s.opening_payable, 0)
              - COALESCE((
                  SELECT SUM(ABS(at.amount))
                  FROM public.account_transactions at
                  WHERE at.supplier_id = s.id::text
                    AND at.tenant_id = $1
                    AND at.transaction_type IN ('STOCK_RETURN_RECEIVE', 'SUPPLIER_RETURN_CREDIT', 'PURCHASE_RETURN_CREDIT')
                    AND at.amount > 0
                ), 0)
          ) AS balance
        FROM public.suppliers s
        LEFT JOIN public.purchase_orders po ON po.supplier_id = s.id AND po.tenant_id = $1
        WHERE s.tenant_id = $1
        GROUP BY s.id, s.opening_payable
      ) supplier_balances
    `,
      [tenantId]
    );
    const totalAccountsPayable = parseFloat(String(payableResult.rows[0]?.total ?? 0)) || 0;

    const periodCashFromSalesResult = await client.query(
      `
      SELECT COALESCE(SUM(
        CASE
          WHEN COALESCE(amount_received, 0) > 0 THEN amount_received
          ELSE GREATEST(0, COALESCE(grand_total, net_amount, 0) - COALESCE(amount_due, 0))
        END
      ), 0) AS total
      FROM public.sales
      WHERE ${salesPeriodConditions.join(' AND ')}
    `,
      salesPeriodParams
    );
    const periodCashFromSales =
      parseFloat(String(periodCashFromSalesResult.rows[0]?.total ?? 0)) || 0;

    const currentBalance = await getCurrentCashBalance(client, tenantId);

    /** Cash collected from customers in period (POS + paying down dues). */
    const totalCustomerCashReceived =
      Math.round((totalSalesReceipts + customerPayments + totalAdvanceDeposits) * 100) / 100;

    const periodCashInflows =
      Math.round(
        (totalSalesReceipts +
          customerPayments +
          totalAdvanceDeposits +
          totalSupplierReturnCredits +
          totalPurchaseReturnCredits +
          totalCapitalIn) *
          100
      ) / 100;

    const ledgerPeriodIncome = Math.round(totalIncome * 100) / 100;
    const effectivePeriodIncome =
      ledgerPeriodIncome > 0
        ? ledgerPeriodIncome
        : periodCashInflows > 0
          ? periodCashInflows
          : periodCashFromSales;

    const profitLoss = Math.round((effectivePeriodIncome - totalExpenses) * 100) / 100;
    const netPeriodFlow = profitLoss;

    res.json({
      current_balance: currentBalance,
      initial_capital: initialCapital,
      total_income: effectivePeriodIncome,
      ledger_income: ledgerPeriodIncome,
      period_cash_from_sales: periodCashFromSales,
      total_sales_receipts: totalSalesReceipts,
      total_customer_cash_received: totalCustomerCashReceived,
      total_expenses: totalExpenses,
      total_sales: totalSalesFromTable,
      total_purchases: totalPurchases,
      total_customer_payments: customerPayments,
      total_supplier_payments: totalSupplierPayments,
      total_accounts_receivable: totalAccountsReceivable,
      total_accounts_payable: totalAccountsPayable,
      total_customer_advance: totalCustomerAdvance,
      total_advance_deposits: totalAdvanceDeposits,
      total_sales_return_refunds: totalSalesReturnRefunds,
      total_supplier_return_credits: totalSupplierReturnCredits,
      total_purchase_return_credits: totalPurchaseReturnCredits,
      total_capital_in: totalCapitalIn,
      total_capital_out: totalCapitalOut,
      net_period_flow: netPeriodFlow,
      profit_loss: profitLoss,
      period_start: from_date || null,
      period_end: to_date || null,
      transaction_count: mainCashTx.length,
      ledger_sync: ledgerSync,
    });
  } catch (error) {
    console.error('Get accounts summary error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Get account transactions with enhanced details
router.get('/transactions', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { from_date, to_date, transaction_type, limit = 100, offset = 0 } = req.query;

    let queryText = `
      SELECT 
        at.*,
        c.name as customer_name,
        c.phone as customer_phone,
        s.invoice_number,
        s.grand_total as sale_amount
      FROM account_transactions at
      -- at.customer_id and at.reference_id are varchar; customers.id and sales.id are uuid.
      -- Cast the uuid side to text so Postgres can compare them.
      LEFT JOIN customers c ON at.customer_id = c.id::text AND c.tenant_id = at.tenant_id
      LEFT JOIN sales s ON at.reference_id = s.id::text AND at.reference_type = 'sale' AND s.tenant_id = at.tenant_id
      WHERE (
        at.tenant_id = $1
        OR (
          at.tenant_id IS NULL
          AND at.reference_type = 'sale'
          AND at.reference_id IN (SELECT id::text FROM public.sales WHERE tenant_id = $1)
        )
      )
    `;
    const params: unknown[] = [tenantId];
    let paramCount = 1;

    if (from_date) {
      paramCount++;
      queryText += ` AND COALESCE(at.date, at.created_at) >= $${paramCount}::date`;
      params.push(from_date);
    }
    if (to_date) {
      paramCount++;
      queryText += ` AND COALESCE(at.date, at.created_at) < ($${paramCount}::date + interval '1 day')`;
      params.push(to_date);
    }
    if (transaction_type) {
      paramCount++;
      queryText += ` AND at.transaction_type = $${paramCount}`;
      params.push(transaction_type);
    }

    queryText += ` ORDER BY at.date DESC, at.created_at DESC LIMIT $${paramCount + 1} OFFSET $${paramCount + 2}`;
    params.push(parseInt(String(limit)), parseInt(String(offset)));

    const result = await query(queryText, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Get transactions error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Record payment
router.post('/payments', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    await client.query('BEGIN');

    const {
      customer_id,
      amount,
      payment_method = 'cash',
      description,
      reference_number,
      invoice_ids = []
    } = req.body;
    const userId = req.user!.userId;

    if (!amount || amount <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Payment amount must be greater than zero' });
    }

    // Verify customer
    const customerResult = await client.query(
      'SELECT * FROM customers WHERE id = $1 AND tenant_id = $2',
      [customer_id, tenantId]
    );
    if (customerResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Customer not found' });
    }
    const customer = customerResult.rows[0];

    // Create payment
    const paymentId = uuidv4();
    await client.query(`
      INSERT INTO payments (
        id, customer_id, amount, payment_date, payment_method, description, reference_number, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `, [
      paymentId, customer_id, amount, new Date(), payment_method,
      description || `Payment from ${customer.name}`, reference_number, userId
    ]);

    // Allocate to invoices if provided
    let remainingAmount = amount;
    const allocations: any[] = [];
    if (invoice_ids && invoice_ids.length > 0) {
      for (const invoiceId of invoice_ids) {
        if (remainingAmount <= 0) break;

        const saleResult = await client.query(
          'SELECT amount_due FROM sales WHERE id = $1 AND customer_id = $2',
          [invoiceId, customer_id]
        );
        if (saleResult.rows.length > 0) {
          const amountDue = parseFloat(saleResult.rows[0].amount_due || 0);
          const amountToApply = Math.min(remainingAmount, amountDue);

          if (amountToApply > 0) {
            await client.query(`
              UPDATE sales
              SET amount_paid = COALESCE(amount_paid, 0) + $1,
                  amount_due = GREATEST(0, COALESCE(amount_due, net_amount) - $1)
              WHERE id = $2
            `, [amountToApply, invoiceId]);

            const allocId = uuidv4();
            await client.query(`
              INSERT INTO invoice_payment_allocations (id, payment_id, sale_id, amount_applied)
              VALUES ($1, $2, $3, $4)
            `, [allocId, paymentId, invoiceId, amountToApply]);

            allocations.push({ invoice_id: invoiceId, amount_applied: amountToApply } as any);
            remainingAmount -= amountToApply;
          }
        }
      }
    }

    // Create account transaction
    await createAccountTransaction(client, {
      description: description || `Payment from ${customer.name}`,
      transaction_type: 'CUSTOMER_PAYMENT',
      amount: amount,
      reference_id: paymentId,
      reference_type: 'payment',
      customer_id: customer_id,
      created_by: userId,
      tenant_id: tenantId,
    });

    await client.query('COMMIT');

    const paymentResult = await client.query(
      'SELECT * FROM payments WHERE id = $1',
      [paymentId]
    );

    res.json({
      ...paymentResult.rows[0],
      allocations
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Record payment error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Record expense
router.post('/expenses', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    await client.query('BEGIN');

    const { amount, category, description, payment_method = 'cash', date } = req.body;
    const userId = req.user!.userId;

    if (!amount || amount <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Expense amount must be greater than zero' });
    }

    // Create expense record
    const expenseId = uuidv4();
    await client.query(`
      INSERT INTO expenses (id, amount, category, description, payment_method, expense_date, created_by)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `, [expenseId, amount, category, description, payment_method, date || new Date(), userId]);

    // Create account transaction (negative for cash out)
    const transaction = await createAccountTransaction(client, {
      description: description || `${category} expense`,
      transaction_type: 'EXPENSE',
      amount: -Math.abs(amount),
      reference_id: expenseId,
      reference_type: 'expense',
      created_by: userId,
      transaction_date: date || new Date(),
      tenant_id: tenantId,
    });

    await client.query('COMMIT');
    res.json({
      id: expenseId,
      amount,
      category,
      description,
      date: date || new Date(),
      created_by: userId,
      created_at: new Date()
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Record expense error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Record cash adjustment
router.post('/cash-adjustments', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    await client.query('BEGIN');

    const { adjustment_type, amount, description, date } = req.body;
    const userId = req.user!.userId;

    if (!amount || amount <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Amount must be greater than zero' });
    }

    const transactionType = adjustment_type === 'deposit' ? 'CAPITAL_IN' : 'CAPITAL_OUT';
    const transactionAmount = adjustment_type === 'deposit' ? amount : -amount;

    const transaction = await createAccountTransaction(client, {
      description: description || `${adjustment_type} adjustment`,
      transaction_type: transactionType,
      amount: transactionAmount,
      reference_type: 'adjustment',
      created_by: userId,
      transaction_date: date || new Date(),
      tenant_id: tenantId,
    });

    await client.query('COMMIT');
    res.json(transaction);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Record cash adjustment error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Get profit/loss
router.get('/profit-loss', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    const { from_date, to_date } = req.query;

    if (!from_date || !to_date) {
      return res.status(400).json({ error: 'Both from_date and to_date are required' });
    }

    await syncTenantSalesLedger(client, tenantId);

    const revenueResult = await client.query(
      `
      SELECT COALESCE(SUM(COALESCE(s.net_amount, s.grand_total, 0)), 0) AS total
      FROM public.sales s
      WHERE s.tenant_id = $1
        AND COALESCE(s.status, 'completed') = 'completed'
        AND s.created_at >= $2::date
        AND s.created_at < ($3::date + interval '1 day')
    `,
      [tenantId, from_date, to_date]
    );
    const totalRevenue = parseFloat(String(revenueResult.rows[0]?.total ?? 0)) || 0;

    const cogsResult = await client.query(
      `
      SELECT COALESCE(SUM(si.quantity * COALESCE(m.trade_price, 0)), 0) AS total
      FROM public.sale_items si
      INNER JOIN public.sales s ON s.id = si.sale_id AND s.tenant_id = $1
      LEFT JOIN public.medicines m ON m.id = si.medicine_id
      WHERE COALESCE(s.status, 'completed') = 'completed'
        AND s.created_at >= $2::date
        AND s.created_at < ($3::date + interval '1 day')
        AND COALESCE(si.is_service, false) = false
    `,
      [tenantId, from_date, to_date]
    );
    const costOfGoodsSold = parseFloat(String(cogsResult.rows[0]?.total ?? 0)) || 0;

    const grossProfit = totalRevenue - costOfGoodsSold;

    const ledgerScope = sqlTenantLedgerScope('at', 1);
    const expensesResult = await client.query(
      `
      SELECT COALESCE(SUM(ABS(amount)), 0) AS total
      FROM public.account_transactions at
      WHERE ${ledgerScope}
        AND at.transaction_type = 'EXPENSE'
        AND at.date >= $2::date
        AND at.date < ($3::date + interval '1 day')
    `,
      [tenantId, from_date, to_date]
    );
    const totalExpenses = parseFloat(String(expensesResult.rows[0]?.total ?? 0)) || 0;
    const netProfit = grossProfit - totalExpenses;

    const initialCapitalResult = await client.query(
      'SELECT amount FROM initial_capital ORDER BY created_at DESC LIMIT 1'
    );
    const initialCapital = parseFloat(initialCapitalResult.rows[0]?.amount || 0);

    const openingTransactionsResult = await client.query(
      `
      SELECT COALESCE(SUM(amount), 0) AS total
      FROM public.account_transactions at
      WHERE ${ledgerScope} AND at.date < $2::date
    `,
      [tenantId, from_date]
    );
    const openingBalance =
      initialCapital + parseFloat(String(openingTransactionsResult.rows[0]?.total ?? 0));

    const periodTransactionsResult = await client.query(
      `
      SELECT COALESCE(SUM(amount), 0) AS total
      FROM public.account_transactions at
      WHERE ${ledgerScope}
        AND at.date >= $2::date
        AND at.date < ($3::date + interval '1 day')
    `,
      [tenantId, from_date, to_date]
    );
    const closingBalance =
      openingBalance + parseFloat(String(periodTransactionsResult.rows[0]?.total ?? 0));

    res.json({
      period_start: from_date,
      period_end: to_date,
      total_revenue: totalRevenue,
      cost_of_goods_sold: costOfGoodsSold,
      gross_profit: grossProfit,
      total_expenses: totalExpenses,
      net_profit: netProfit,
      opening_balance: openingBalance,
      closing_balance: closingBalance,
    });
  } catch (error) {
    console.error('Get profit/loss error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Backfill account transactions from existing sales (for sales made before integration)
router.post('/backfill-sales-transactions', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    const ledgerSync = await syncTenantSalesLedger(client, tenantId);
    res.json({
      message: 'Sales transactions backfill completed',
      inserted: ledgerSync.inserted,
      skipped: ledgerSync.skipped,
      total: ledgerSync.examined,
    });
  } catch (error) {
    console.error('Backfill sales transactions error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

/** Sync POS sales into accounts ledger (same as auto-sync on dashboard load). */
router.post('/sync-sales-ledger', async (req, res) => {
  const client = await getClient();
  try {
    const tenantId = getReqTenantId(req);
    const result = await syncTenantSalesLedger(client, tenantId);
    res.json({ message: 'Sales ledger synced', ...result });
  } catch (error) {
    console.error('Sync sales ledger error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

export default router;
