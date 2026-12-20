import express from 'express';
import { query, getClient } from '../config/database.js';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import {
  getReqTenantId,
  assertLocationInTenant,
  assertCustomerInTenant,
} from '../lib/tenant-scope.js';
import { v4 as uuidv4 } from 'uuid';
import { getSafeErrorMessage } from '../lib/errors.js';
import { updateBatchQuantity } from '../lib/edi-batch-operations.js';
import { applyCustomerAdvanceToOpenSales } from '../lib/customer-advance-flow.js';
import { recordSaleReceiptInLedger } from '../lib/sync-sales-ledger.js';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** sale_items.batch_id / medicine_id are UUID FKs; POS often sends EDI stockdtl_pk_no (numeric) as "batchId" — never insert that into UUID columns. */
function uuidOrNull(v: unknown): string | null {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  return UUID_RE.test(s) ? s : null;
}

function normalizeSaleLine(raw: any) {
  const isService = Boolean(raw?.isService ?? raw?.is_service);
  const med = raw?.medicineId ?? raw?.medicine_id;
  const bat = raw?.batchId ?? raw?.batch_id;
  const qty = Number(raw?.quantity);
  const mrp = Number(raw?.mrp);
  const unitRaw = raw?.unitPrice ?? raw?.unit_price;
  const unitNum = Number(unitRaw);
  const disc = Number(raw?.discount ?? 0);
  const q = Number.isFinite(qty) ? qty : 0;
  const m =
    Number.isFinite(unitRaw) && Number.isFinite(unitNum) && unitNum >= 0
      ? unitNum
      : Number.isFinite(mrp)
        ? mrp
        : 0;
  const d = Number.isFinite(disc) ? disc : 0;
  const batchUuid = isService ? null : uuidOrNull(bat);
  const batStr =
    isService || bat == null || String(bat).trim() === '' ? null : String(bat).trim();
  const ediStockLineId = batchUuid || isService ? null : batStr;
  return {
    isService,
    medicineUuid: isService ? null : uuidOrNull(med),
    batchUuid,
    ediStockLineId,
    name: raw?.name,
    batchNo: raw?.batchNo ?? raw?.batch_no ?? null,
    expiry: raw?.expiry ?? raw?.expiry_date ?? null,
    quantity: q,
    mrp: m,
    discount: d,
    lineTotal: m * q * (1 - d / 100),
  };
}

const router = express.Router();
router.use(...authenticateWithTenant);

// Create a sale
router.post('/', async (req, res) => {
  // SIMPLIFIED: Use JWT userId directly - authentication middleware already verified it
  // Since user is authenticated, we trust the JWT userId
  const userId: string | null = req.user?.userId || null;
  let tenantId: string;
  try {
    tenantId = getReqTenantId(req);
  } catch {
    return res.status(403).json({ error: 'Organization context required', code: 'TENANT_REQUIRED' });
  }
  console.log('=== SALES USER ID RESOLUTION ===');
  console.log('req.user:', req.user);
  console.log('userId from JWT:', userId);
  
  // Validate userId exists and is a string
  if (!userId || typeof userId !== 'string' || userId.trim() === '') {
    console.error('❌ Invalid userId in JWT token');
    return res.status(401).json({ 
      error: 'Invalid authentication token. Please log out and log in again.' 
    });
  }
  
  // Get the client and start transaction FIRST, then verify user within transaction
  // This ensures we're using the same connection and transaction context
  const client = await getClient();
  let transactionStarted = false;
  
  // Start transaction first
  try {
    await client.query('BEGIN');
    transactionStarted = true;
    console.log('✅ Transaction started');
  } catch (beginError: any) {
    client.release();
    console.error('❌ Failed to start transaction:', beginError);
    return res.status(500).json({ 
      error: 'Database error: Could not start transaction. Please try again.' 
    });
  }
  
  // Verify user exists WITHIN the transaction
  let verifiedUserId: string = userId.trim();
  console.log('🔍 Verifying user within transaction:', verifiedUserId);
  console.log('   UserId type:', typeof verifiedUserId);
  console.log('   UserId length:', verifiedUserId.length);
  
  try {
    // First, let's see what users exist in the database (for debugging)
    const allUsersCheck = await client.query(
      'SELECT id, email FROM auth.users ORDER BY created_at ASC LIMIT 5'
    );
    console.log('   Total users in database (first 5):', allUsersCheck.rows.length);
    allUsersCheck.rows.forEach((u, i) => {
      console.log(`   User ${i + 1}: id=${u.id}, email=${u.email}, id_type=${typeof u.id}, id_length=${u.id?.length}`);
    });
    
    const userCheck = await client.query(
      'SELECT id, email FROM auth.users WHERE id = $1',
      [verifiedUserId]
    );
    
    console.log('   User check result for JWT userId:', userCheck.rows.length, 'rows found');
    
    if (userCheck.rows.length === 0) {
      console.warn('⚠️ JWT userId does not exist in database, using fallback user');
      console.warn('   Attempted userId:', verifiedUserId);
      // Get fallback user (first user in database) within the same transaction
      const fallbackCheck = await client.query(
        'SELECT id, email FROM auth.users ORDER BY created_at ASC LIMIT 1'
      );
      
      if (fallbackCheck.rows.length > 0) {
        verifiedUserId = fallbackCheck.rows[0].id;
        console.log('✅ Using fallback user:', verifiedUserId, fallbackCheck.rows[0].email);
        console.log('   Fallback userId type:', typeof verifiedUserId);
        console.log('   Fallback userId length:', verifiedUserId.length);
      } else {
        await client.query('ROLLBACK');
        transactionStarted = false;
        client.release();
        console.error('❌ No users found in database');
        return res.status(500).json({ 
          error: 'System error: No users found in database. Please contact administrator.' 
        });
      }
    } else {
      console.log('✅ JWT userId verified within transaction:', verifiedUserId, userCheck.rows[0].email);
      console.log('   Verified userId from DB:', userCheck.rows[0].id);
      console.log('   Verified userId type:', typeof userCheck.rows[0].id);
      // Ensure we use the exact ID from the database (in case of any formatting differences)
      verifiedUserId = userCheck.rows[0].id;
    }
  } catch (userError: any) {
    try {
      await client.query('ROLLBACK');
      transactionStarted = false;
    } catch (rbErr) {
      // Ignore
    }
    client.release();
    console.error('❌ Error verifying user within transaction:', {
      error: userError.message,
      code: userError.code,
      detail: userError.detail,
      stack: userError.stack?.split('\n').slice(0, 5).join('\n')
    });
    return res.status(500).json({ 
      error: 'Database error: Could not verify user. Please try again.',
      details: process.env.NODE_ENV === 'development' ? {
        error: userError.message,
        code: userError.code,
        detail: userError.detail
      } : undefined
    });
  }
  
  console.log('✅ Final verifiedUserId to be used in INSERT:', verifiedUserId);
  console.log('   Final userId type:', typeof verifiedUserId);
  console.log('   Final userId length:', verifiedUserId?.length);
  
  // Helper to safely execute queries - if any query fails, rollback immediately
  const safeQuery = async (text: string, params?: any[], errorContext?: string) => {
    try {
      return await client.query(text, params);
    } catch (error: any) {
      // If query fails, transaction is aborted
      console.error(`❌ Query failed${errorContext ? ` (${errorContext})` : ''}:`, {
        query: text.substring(0, 100),
        error: error.message,
        code: error.code,
        detail: error.detail
      });
      
      // If this is a "transaction aborted" error, we need to rollback first
      if (error.message?.includes('aborted') || error.code === '25P02') {
        // Transaction is already aborted - try to rollback
        if (transactionStarted) {
          try {
            // Use a raw query to rollback - don't use safeQuery to avoid recursion
            await client.query('ROLLBACK');
            transactionStarted = false;
            console.log('✅ Rolled back aborted transaction');
          } catch (rollbackErr: any) {
            // Even rollback might fail if connection is bad, but that's okay
            console.error('Rollback failed (connection may be bad):', rollbackErr.message);
            transactionStarted = false;
          }
        }
      } else {
        // Regular query error - try to rollback
        if (transactionStarted) {
          try {
            await client.query('ROLLBACK');
            transactionStarted = false;
          } catch (rollbackErr: any) {
            // Transaction might already be aborted, that's okay
            if (!rollbackErr.message?.includes('aborted') && rollbackErr.code !== '25P02') {
              console.error('Rollback also failed:', rollbackErr);
            }
            transactionStarted = false;
          }
        }
      }
      throw error; // Re-throw so caller can handle it
    }
  };
  
  try {
    // Transaction already started above, user already verified within transaction
    // POS / useSales send snake_case; accept camelCase too
    const b = req.body as Record<string, unknown>;
    const num = (v: unknown, fallback = 0): number => {
      if (v == null || v === '') return fallback;
      const n = Number(v);
      return Number.isFinite(n) ? n : fallback;
    };

    const customerNameRaw = (b.customerName ?? b.customer_name) as string | undefined;
    const customerName =
      typeof customerNameRaw === 'string' ? customerNameRaw.trim() || undefined : undefined;
    /** Trim + remove spaces so lookup matches DB rows stored with odd spacing; avoids false INSERT duplicate phone errors */
    const normalizeSaleCustomerPhone = (raw: unknown): string => {
      if (raw == null || typeof raw !== 'string') return '';
      return raw.trim().replace(/\s+/g, '');
    };
    const normalizedCustomerPhone = normalizeSaleCustomerPhone(
      b.customerPhone ?? b.customer_phone
    );
    const customerId = (b.customerId ?? b.customer_id) as string | undefined;
    const patientId = (b.patientId ?? b.patient_id) as string | undefined;
    const locationId = (b.locationId ?? b.location_id) as string | undefined;
    const items: any[] = Array.isArray(b.items) ? b.items : [];
    const discountType = (b.discountType ?? b.discount_type) as string | undefined;

    if (items.length === 0) {
      try {
        await client.query('ROLLBACK');
      } catch {
        /* ignore */
      }
      transactionStarted = false;
      return res.status(400).json({
        error: 'Cart has no line items. Add products before completing the sale.',
      });
    }

    const subtotalForDb = num(b.subtotal, 0);
    const discountValueForDb = num(b.discountValue ?? b.discount_value, 0);
    const discountAmountForDb = num(b.discountAmount ?? b.discount_amount, 0);
    const taxAmountForDb = num(b.taxAmount ?? b.tax_amount, 0);
    const grandTotalForDb = num(b.grandTotal ?? b.grand_total, 0);
    const taxTypeRaw = b.taxType ?? b.tax_type;
    const taxTypeForDb =
      taxTypeRaw != null && String(taxTypeRaw).trim() !== ''
        ? String(taxTypeRaw).trim().toLowerCase()
        : null;
    const taxValueForDb = num(b.taxValue ?? b.tax_value, 0);
    const paymentMethod = String(b.paymentMethod ?? b.payment_method ?? 'cash').trim();
    const pmLower = paymentMethod.toLowerCase();
    const amountReceivedRaw = b.amountReceived ?? b.amount_received;
    const excessPaymentOption = String(
      b.excessPaymentOption ?? b.excess_payment_option ?? 'change'
    )
      .toLowerCase()
      .trim();

    // Resolve or create customer (by phone) before saving the sale
    let resolvedCustomerId = customerId || null;
    let resolvedCustomerName = customerName || null;
    let resolvedCustomerPhone = normalizedCustomerPhone || null;

    if (resolvedCustomerId && !(await assertCustomerInTenant(resolvedCustomerId, tenantId))) {
      if (transactionStarted) {
        await safeQuery('ROLLBACK', undefined, 'rolling back - customer tenant mismatch');
        transactionStarted = false;
      }
      return res.status(403).json({ error: 'Invalid customer for this organization' });
    }

    // Helper to fetch location from batch (cached per request)
    const batchLocationCache = new Map();
    const getLocationForBatch = async (batchId) => {
      if (!batchId) return null;
      if (batchLocationCache.has(batchId)) return batchLocationCache.get(batchId);
      try {
        await client.query('SAVEPOINT batch_loc');
        const res = await client.query(
          `SELECT location_id FROM public.batches WHERE id = $1::uuid LIMIT 1`,
          [batchId]
        );
        await client.query('RELEASE SAVEPOINT batch_loc');
        const loc = res.rows[0]?.location_id || null;
        batchLocationCache.set(batchId, loc);
        return loc;
      } catch (error) {
        try {
          await client.query('ROLLBACK TO SAVEPOINT batch_loc');
        } catch {
          /* relation missing or savepoint already gone */
        }
        console.error('Error fetching location from batch:', error);
        batchLocationCache.set(batchId, null);
        return null;
      }
    };

    // Resolve location: use provided locationId or derive from first batch
    let resolvedLocationId = locationId || null;
    if (resolvedLocationId && !(await assertLocationInTenant(resolvedLocationId, tenantId))) {
      await client.query('ROLLBACK');
      transactionStarted = false;
      return res.status(403).json({ error: 'Invalid store for this organization' });
    }
    if (!resolvedLocationId && Array.isArray(items) && items.length > 0) {
      // Try to get location from any batch in items
      try {
        for (const item of items) {
          const bid = uuidOrNull(item.batchId ?? item.batch_id);
          if (bid) {
            const batchLocation = await getLocationForBatch(bid);
            if (batchLocation) {
              resolvedLocationId = batchLocation;
              break;
            }
          }
        }
      } catch (batchError) {
        console.error('Error getting location from batch:', batchError);
        // Don't fail - continue with location resolution
      }
    }

    // If still no location, get default active location from database
    if (!resolvedLocationId) {
      try {
        const defaultLocation = await safeQuery(
          'SELECT id FROM public.locations WHERE is_active = true ORDER BY created_at ASC LIMIT 1',
          undefined,
          'fetching default location'
        );
        if (defaultLocation.rows.length > 0) {
          resolvedLocationId = defaultLocation.rows[0].id;
          console.log('Using default active location:', resolvedLocationId);
        } else {
          // Last resort: get ANY location
          const anyLocation = await safeQuery(
            'SELECT id FROM public.locations ORDER BY created_at ASC LIMIT 1',
            undefined,
            'fetching any location'
          );
          if (anyLocation.rows.length > 0) {
            resolvedLocationId = anyLocation.rows[0].id;
            console.log('Using any available location:', resolvedLocationId);
          } else {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'No location found. Please set up a location first.' });
          }
        }
      } catch (locationError) {
        console.error('Error fetching location:', locationError);
        await client.query('ROLLBACK');
        return res.status(500).json({ error: 'Failed to fetch location from database' });
      }
    }

    // Final safety check - this should never be null at this point
    if (!resolvedLocationId) {
      if (transactionStarted) {
        await safeQuery('ROLLBACK', undefined, 'rolling back - no location resolved');
        transactionStarted = false;
      }
      return res.status(500).json({ error: 'Failed to resolve location for sale' });
    }

    console.log('Resolved location_id for sale:', resolvedLocationId);

    if (normalizedCustomerPhone && !resolvedCustomerId) {
      try {
        const existingCustomer = await safeQuery(
          `SELECT id, name, phone FROM public.customers
           WHERE tenant_id = $2
             AND (phone = $1 OR REPLACE(TRIM(phone), ' ', '') = $1)
           LIMIT 1`,
          [normalizedCustomerPhone, tenantId],
          'checking existing customer'
        );

        if ((existingCustomer.rowCount ?? 0) > 0) {
          const customer = existingCustomer.rows[0];
          resolvedCustomerId = customer.id;
          resolvedCustomerPhone = customer.phone;
          resolvedCustomerName = resolvedCustomerName || customer.name;

          // Keep customer name up to date when provided
          if (customerName && customerName !== customer.name) {
            try {
              await safeQuery(
                'UPDATE public.customers SET name = $1, updated_at = now() WHERE id = $2',
                [customerName, customer.id],
                'updating customer name'
              );
              resolvedCustomerName = customerName;
            } catch (updateError) {
              console.error('Error updating customer name:', updateError);
              // Don't fail the sale if customer update fails - transaction is already aborted
              // Rollback and return
              if (transactionStarted) {
                await safeQuery('ROLLBACK', undefined, 'rolling back - customer update failed');
                transactionStarted = false;
              }
              return res.status(500).json({ 
                error: 'Failed to update customer. Please try again.' 
              });
            }
          }
        } else {
          try {
            const insertedCustomer = await safeQuery(
              `INSERT INTO public.customers (id, name, phone, is_active, tenant_id)
               VALUES (gen_random_uuid(), $1, $2, true, $3)
               ON CONFLICT (phone) DO UPDATE SET
                 updated_at = now(),
                 tenant_id = COALESCE(public.customers.tenant_id, EXCLUDED.tenant_id)
               RETURNING id, name, phone`,
              [customerName || 'Walk-in Customer', normalizedCustomerPhone, tenantId],
              'inserting new customer'
            );

            const newCustomer = insertedCustomer.rows[0];
            resolvedCustomerId = newCustomer.id;
            resolvedCustomerName = newCustomer.name;
            resolvedCustomerPhone = newCustomer.phone;
          } catch (insertError: any) {
            console.error('Error inserting customer:', insertError);
            return res.status(500).json({
              error: 'Failed to create customer. Please try again.',
              details:
                process.env.NODE_ENV === 'development'
                  ? {
                      code: insertError?.code,
                      message: insertError?.message,
                      detail: insertError?.detail
                    }
                  : undefined
            });
          }
        }
      } catch (customerError) {
        console.error('Error querying customer:', customerError);
        return res.status(500).json({ 
          error: 'Failed to process customer information. Please try again.' 
        });
      }
    }

    // Prepaid advance is applied after the sale is saved (oldest due first, then this invoice).
    let advanceApplied = 0;

    const netInvoice = grandTotalForDb;
    const dueAfterAdvance = Math.max(0, Number(netInvoice.toFixed(2)));
    const rawRecvEmpty = amountReceivedRaw == null || amountReceivedRaw === '';
    const autoFull = pmLower === 'card' || pmLower === 'insurance';
    let cashTendered = 0;
    if (autoFull && rawRecvEmpty) {
      cashTendered = dueAfterAdvance;
    } else if (rawRecvEmpty) {
      cashTendered = dueAfterAdvance;
    } else {
      cashTendered = Math.max(0, num(amountReceivedRaw, 0));
    }

    const cashApplied = Math.min(cashTendered, dueAfterAdvance);
    const excessCash = Math.max(0, Number((cashTendered - dueAfterAdvance).toFixed(2)));
    const canExcess =
      excessCash > 0 &&
      ['cash', 'bkash', 'nagad', 'rocket', 'other_mobile', 'bank_transfer'].includes(pmLower);

    if (canExcess && excessPaymentOption === 'advance' && !resolvedCustomerId) {
      try {
        await client.query('ROLLBACK');
      } catch {
        /* ignore */
      }
      transactionStarted = false;
      return res.status(400).json({
        error:
          'Overpayment can only be saved as advance for a registered customer. Choose change or enter a customer.',
      });
    }

    let changeAmountInsert = 0;
    if (canExcess) {
      if (excessPaymentOption === 'advance') {
        changeAmountInsert = 0;
      } else {
        changeAmountInsert = excessCash;
      }
    }

    let amountReceivedCol = Number((advanceApplied + cashApplied).toFixed(2));
    let amountDue = Math.max(0, Number((dueAfterAdvance - cashApplied).toFixed(2)));
    let paymentStatusForDb = amountDue > 0 ? 'partial' : 'completed';

    // SIMPLIFIED USER ID RESOLUTION: Use the verifiedUserId we set at the top
    // It's already been validated to exist in the database
    if (!verifiedUserId) {
      if (transactionStarted) {
        await safeQuery('ROLLBACK', undefined, 'rolling back - no userId');
        transactionStarted = false;
      }
      return res.status(500).json({ 
        error: 'System error: Could not resolve valid user ID. Please log out and log in again.' 
      });
    }
    let finalUserId: string = verifiedUserId;
    
    // SIMPLIFIED: Just use the JWT userId directly
    // If it fails due to foreign key constraint, we'll handle it in the catch block
    // No need to verify before INSERT - let the database tell us if it's invalid
    console.log('✅ Using userId for sale:', finalUserId);
    console.log('   Will use fallback user (6f9c26e9-3abb-41c2-9ff2-82c6a800c3a6) if INSERT fails');

    console.log('=== INSERTING SALE ===');
    console.log('✅ finalUserId (will be used in INSERT):', finalUserId);

    // Insert sale with amount_due and net_amount
    // Wrap in try-catch to handle foreign key constraint errors specifically
    let saleResult;
    try {
      saleResult = await safeQuery(
        `INSERT INTO public.sales (
          id, invoice_number, customer_id, customer_name, customer_phone, patient_id, location_id, user_id, tenant_id, subtotal,
          discount_type, discount_value, discount_amount, tax_amount,
          grand_total, payment_method, amount_received, change_amount, status,
          amount_due, net_amount,
          payment_status, advance_applied, advance_saved, tax_type, tax_value
        ) VALUES (gen_random_uuid(), generate_invoice_number(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)
        RETURNING id, invoice_number`,
        [
          resolvedCustomerId,
          resolvedCustomerName || null,
          resolvedCustomerPhone || null,
          patientId || null,
          resolvedLocationId,
          finalUserId,
          tenantId,
          subtotalForDb,
          discountType || null,
          discountValueForDb,
          discountAmountForDb,
          taxAmountForDb,
          grandTotalForDb,
          pmLower,
          amountReceivedCol,
          changeAmountInsert,
          'completed',
          amountDue,
          grandTotalForDb,
          paymentStatusForDb,
          advanceApplied,
          0,
          taxTypeForDb,
          taxValueForDb,
        ],
        'inserting sale'
      );
    } catch (insertError: any) {
      console.error('❌ INSERT INTO sales failed:', {
        error: insertError.message,
        code: insertError.code,
        detail: insertError.detail,
        userId: finalUserId,
        customerId: resolvedCustomerId,
        locationId: resolvedLocationId
      });

      try {
        await client.query('ROLLBACK');
        transactionStarted = false;
      } catch {
        transactionStarted = false;
      }

      if (insertError.code === '23503') {
        const detail = String(insertError.detail || '');
        const refUsers =
          detail.includes('users') &&
          !detail.includes('auth.users') &&
          (insertError.message?.includes('sales_user_id_fkey') || detail.includes('user_id'));
        return res.status(500).json({
          error:
            'Could not save sale: database user reference does not match login users. Run migration 070_fix_sales_user_fkey_auth_users.sql or contact administrator.',
          details:
            process.env.NODE_ENV === 'development'
              ? {
                  message: insertError.message,
                  code: insertError.code,
                  detail: insertError.detail,
                  hint: refUsers
                    ? 'sales.user_id likely references public.users instead of auth.users (JWT lives in auth.users).'
                    : undefined
                }
              : undefined
        });
      }

      console.error('❌ INSERT failed with details:', {
        error: insertError.message,
        code: insertError.code,
        detail: insertError.detail,
        name: insertError.name,
        stack: insertError.stack?.split('\n').slice(0, 5).join('\n')
      });
      throw insertError;
    }

    const sale = saleResult.rows[0];

    // Insert sale items and update stock (public.batches UUID vs EDI stockdtl_pk_no)
    const numericUserId = 1;
    for (const raw of items) {
      const line = normalizeSaleLine(raw);
      try {
        if (!line.name) {
          await safeQuery('ROLLBACK', undefined, 'rolling back - sale item missing name');
          transactionStarted = false;
          return res.status(400).json({ error: 'Each cart line must include a product name.' });
        }

        await safeQuery(
          `INSERT INTO public.sale_items (
              id, sale_id, medicine_id, batch_id, medicine_name, batch_number,
              expiry_date, quantity, unit_price, discount_percent, line_total, is_service
            ) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            sale.id,
            line.medicineUuid,
            line.batchUuid,
            line.name,
            line.batchNo,
            line.expiry,
            line.quantity,
            line.mrp,
            line.discount,
            line.lineTotal,
            line.isService,
          ],
          `inserting sale item: ${line.name}`
        );

        if (!line.isService && line.batchUuid) {
          // Post-migration-080: stock is canonically edi_itemstock_dtl; the
          // UUID here is the edi row id. updateBatchQuantity handles the
          // movement-counter bookkeeping (issue_qty += qty, balance_qty -= qty).
          try {
            await updateBatchQuantity(line.batchUuid, line.quantity, 'issue', numericUserId);
          } catch (batchError: any) {
            console.error('Error decrementing stock on sale:', batchError);
          }
        } else if (!line.isService && line.ediStockLineId) {
          try {
            await updateBatchQuantity(line.ediStockLineId, line.quantity, 'issue', numericUserId);
          } catch (batchError: any) {
            console.error('Error updating EDI batch quantity:', batchError);
          }
        }
      } catch (itemError: any) {
        try {
          await safeQuery('ROLLBACK', undefined, 'rolling back - sale item insert failed');
          transactionStarted = false;
        } catch (rbErr) {
          console.error('Rollback failed:', rbErr);
          transactionStarted = false;
        }
        console.error('❌ Error inserting sale item:', {
          error: itemError.message,
          code: itemError.code,
          detail: itemError.detail,
          item: raw
        });
        return res.status(500).json({ 
          error: 'Failed to create sale items. Please try again.',
          details: process.env.NODE_ENV === 'development' ? {
            error: itemError.message,
            code: itemError.code,
            detail: itemError.detail,
            item: raw
          } : undefined
        });
      }
    }

    if (resolvedCustomerId) {
      try {
        const advApply = await applyCustomerAdvanceToOpenSales(client, resolvedCustomerId, {
          currentSaleId: sale.id,
          createdBy: finalUserId,
        });
        advanceApplied = advApply.appliedToCurrentSale;
        if (advApply.totalApplied > advApply.appliedToCurrentSale) {
          console.log(
            `Applied ৳${advApply.totalApplied.toFixed(2)} customer advance across ${advApply.allocations.length} sale(s)`
          );
        }
        const saleAfterAdv = await safeQuery(
          `SELECT amount_due, amount_received, advance_applied, payment_status
           FROM public.sales WHERE id = $1`,
          [sale.id],
          'reload sale after advance apply'
        );
        if (saleAfterAdv.rows[0]) {
          amountDue = parseFloat(String(saleAfterAdv.rows[0].amount_due ?? '0')) || 0;
          const recvAfter = parseFloat(String(saleAfterAdv.rows[0].amount_received ?? '0')) || 0;
          amountReceivedCol = recvAfter;
          paymentStatusForDb =
            saleAfterAdv.rows[0].payment_status === 'partial' || amountDue > 0
              ? 'partial'
              : 'completed';
        }
      } catch (advErr: any) {
        const msg = String(advErr?.message || '');
        if (advErr?.code === '42703' || msg.includes('advance_balance')) {
          console.warn('Customer advance auto-apply skipped (run migration 072):', msg);
        } else {
          throw advErr;
        }
      }
    }

    let advanceSavedFinal = 0;
    if (canExcess && excessPaymentOption === 'advance' && excessCash > 0 && resolvedCustomerId) {
      const allocRes = await safeQuery(
        `SELECT id, amount_due, amount_received
         FROM public.sales
         WHERE customer_id = $1::uuid AND id <> $2::uuid
           AND COALESCE(amount_due, 0) > 0
         ORDER BY created_at ASC, id ASC
         FOR UPDATE`,
        [resolvedCustomerId, sale.id],
        'allocate excess to older sales'
      );
      let remaining = excessCash;
      for (const row of allocRes.rows) {
        if (remaining <= 0) break;
        const due = parseFloat(String(row.amount_due ?? '0')) || 0;
        if (due <= 0) continue;
        const pay = Math.min(remaining, due);
        const newDue = Math.max(0, Number((due - pay).toFixed(2)));
        const prevRecv = parseFloat(String(row.amount_received ?? '0')) || 0;
        await safeQuery(
          `UPDATE public.sales
           SET amount_due = $1,
               amount_received = $2,
               payment_status = CASE WHEN $1::numeric > 0 THEN 'partial' ELSE 'completed' END,
               updated_at = now()
           WHERE id = $3`,
          [newDue, prevRecv + pay, row.id],
          'apply excess to older sale'
        );
        remaining = Math.max(0, Number((remaining - pay).toFixed(2)));
      }
      const advancePoolRemainder = Math.max(0, Number(remaining.toFixed(2)));
      if (advancePoolRemainder > 0) {
        try {
          await safeQuery(
            `UPDATE public.customers SET advance_balance = COALESCE(advance_balance, 0) + $1, updated_at = now() WHERE id = $2`,
            [advancePoolRemainder, resolvedCustomerId],
            'credit overpay remainder to advance'
          );
        } catch (advCredErr: any) {
          const msg = String(advCredErr?.message || '');
          if (advCredErr?.code === '42703' || msg.includes('advance_balance')) {
            console.warn('Could not credit advance (column missing?):', msg);
          } else {
            throw advCredErr;
          }
        }
      }
      await safeQuery(
        `UPDATE public.sales SET advance_saved = $1, updated_at = now() WHERE id = $2`,
        [advancePoolRemainder, sale.id],
        'store advance_saved on sale'
      );
      advanceSavedFinal = advancePoolRemainder;
    }

    await client.query('COMMIT');
    transactionStarted = false;
    console.log('✅ Sale committed to database:', sale.id, sale.invoice_number);

    // Ledger after COMMIT — uses final amount_received (after advance / excess allocation).
    const ledgerClient = await getClient();
    try {
      const finalSaleRes = await ledgerClient.query(
        `SELECT id, invoice_number, customer_id, customer_name, payment_method,
                amount_received, grand_total, net_amount, amount_due, created_at, user_id
         FROM public.sales
         WHERE id = $1 AND tenant_id = $2`,
        [sale.id, tenantId]
      );
      if (finalSaleRes.rows[0]) {
        const recorded = await recordSaleReceiptInLedger(
          ledgerClient,
          tenantId,
          finalSaleRes.rows[0]
        );
        if (recorded) {
          console.log('✅ Accounts ledger SALE_RECEIPT posted for', sale.invoice_number);
        }
      }
    } catch (accountErr: unknown) {
      const err = accountErr as { message?: string; code?: string };
      console.error('⚠️ Could not record sale in ledger (sale already saved):', {
        error: err.message,
        code: err.code,
        saleId: sale.id,
        invoiceNumber: sale.invoice_number,
      });
    } finally {
      ledgerClient.release();
    }

    let customerTotalDuePayload: number | null = null;
    let remainingCustomerAdvance: number | null = null;
    if (resolvedCustomerId) {
      try {
        const agg = await query(
          `SELECT COALESCE(SUM(amount_due), 0)::text AS t
           FROM public.sales
           WHERE customer_id = $1::uuid AND COALESCE(amount_due, 0) > 0`,
          [resolvedCustomerId]
        );
        customerTotalDuePayload = parseFloat(String(agg.rows[0]?.t ?? '0')) || 0;
      } catch (dueErr) {
        console.warn('customer_total_due for sale receipt:', dueErr);
        customerTotalDuePayload = null;
      }
      try {
        const advRow = await query(
          `SELECT COALESCE(advance_balance, 0)::float AS a FROM public.customers WHERE id = $1`,
          [resolvedCustomerId]
        );
        remainingCustomerAdvance =
          parseFloat(String(advRow.rows[0]?.a ?? '0')) || 0;
      } catch {
        remainingCustomerAdvance = null;
      }
    }

    const excessAllocatedOlder =
      canExcess && excessPaymentOption === 'advance' && excessCash > 0
        ? Math.max(0, Number((excessCash - advanceSavedFinal).toFixed(2)))
        : 0;

    res.json({
      id: sale.id,
      invoice_number: sale.invoice_number,
      invoiceNumber: sale.invoice_number,
      customer_id: resolvedCustomerId ?? null,
      amount_due: amountDue,
      customer_total_due: customerTotalDuePayload,
      advance_applied: advanceApplied,
      advance_saved: advanceSavedFinal,
      advance_payment_amount: advanceSavedFinal,
      change_amount: changeAmountInsert,
      cash_received: cashTendered,
      payment_status: paymentStatusForDb,
      remaining_customer_advance: remainingCustomerAdvance,
      excess_payment_option: excessPaymentOption,
      excess_payment_allocated: excessAllocatedOlder,
      tax_amount: taxAmountForDb,
      total_overall_due: customerTotalDuePayload,
    });
  } catch (error: any) {
    // Try to rollback if transaction was started
    // IMPORTANT: ROLLBACK should work even if transaction is aborted
    if (transactionStarted) {
      try {
        // Use raw query - ROLLBACK should always work, even on aborted transactions
        await client.query('ROLLBACK');
        transactionStarted = false;
        console.log('✅ Rolled back transaction in catch block');
      } catch (rollbackError: any) {
        // If rollback fails, connection might be bad
        console.error('❌ CRITICAL: Rollback failed:', {
          error: rollbackError?.message,
          code: rollbackError?.code,
          originalError: error?.message
        });
        transactionStarted = false;
      }
    }
    
    console.error('❌ Create sale error:', error);
    console.error('Error details:', {
      message: error?.message,
      code: error?.code,
      detail: error?.detail,
      name: error?.name,
      stack: error?.stack?.split('\n').slice(0, 10).join('\n')
    });
    
    // Check if this is a transaction abort error
    if (error?.message?.includes('aborted') || error?.code === '25P02') {
      return res.status(500).json({ 
        error: 'Database transaction error. A previous operation failed. Please try again.',
        details: process.env.NODE_ENV === 'development' ? {
          hint: 'A database query failed earlier in the transaction. Check server console logs for "❌ Query failed" messages to see which query failed first.',
          error: error?.message,
          code: error?.code
        } : undefined
      });
    }
    
    res.status(500).json({ 
      error: getSafeErrorMessage(error, 'An error occurred while creating the sale'),
      details: process.env.NODE_ENV === 'development' ? {
        error: error?.message,
        code: error?.code,
        detail: error?.detail
      } : undefined
    });
  } finally {
    // Always release the client
    try {
      client.release();
    } catch (releaseErr) {
      console.error('Error releasing client:', releaseErr);
    }
  }
});

/** Single sale by POS invoice number — used for sales return line loading */
router.get('/lookup', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const raw = (req.query.invoice as string) || (req.query.q as string) || '';
    const invoice = raw.trim();
    if (!invoice) {
      return res.status(400).json({ error: 'Query parameter "invoice" (or "q") is required' });
    }
    const result = await query(
      `SELECT 
        s.*,
        COALESCE(
          json_agg(
            json_build_object(
              'id', si.id,
              'medicine_id', si.medicine_id,
              'batch_id', si.batch_id,
              'medicine_name', si.medicine_name,
              'quantity', si.quantity,
              'unit_price', si.unit_price,
              'line_total', si.line_total,
              'batch_number', si.batch_number,
              'expiry_date', si.expiry_date,
              'discount_percent', si.discount_percent
            )
            ORDER BY si.medicine_name
          ) FILTER (WHERE si.id IS NOT NULL),
          '[]'::json
        ) AS sale_items
      FROM public.sales s
      LEFT JOIN public.sale_items si ON s.id = si.sale_id
      WHERE UPPER(TRIM(s.invoice_number)) = UPPER(TRIM($1))
        AND s.tenant_id = $2
      GROUP BY s.id`,
      [invoice, tenantId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No sale found for this invoice number' });
    }
    const row = result.rows[0];
    const saleId = row.id as string;
    let returnedMap = new Map<string, number>();
    try {
      const agg = await query(
        `SELECT sri.sale_item_id::text AS sale_item_id,
                COALESCE(SUM(sri.quantity), 0)::integer AS already_returned
         FROM public.sales_return_items sri
         INNER JOIN public.sales_return_orders sro ON sro.id = sri.sales_return_order_id
         WHERE sro.sale_id = $1
           AND sri.sale_item_id IS NOT NULL
           AND sro.status IN ('pending', 'approved')
         GROUP BY sri.sale_item_id`,
        [saleId]
      );
      returnedMap = new Map(
        agg.rows.map((r: { sale_item_id: string; already_returned: number }) => [
          String(r.sale_item_id),
          Number(r.already_returned) || 0,
        ])
      );
    } catch {
      /* sales_return tables may be missing on very old DBs — omit already_returned */
    }
    const sale_items = (Array.isArray(row.sale_items) ? row.sale_items : [])
      .filter((item: any) => item !== null && item.id !== null)
      .map((item: any) => ({
        ...item,
        already_returned: returnedMap.get(String(item.id)) || 0,
      }));
    res.json({
      ...row,
      sale_items,
    });
  } catch (error) {
    console.error('Sale lookup error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Update sale tags (sales history / CRM-style labels)
router.patch('/:id/tags', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const { id } = req.params;
    const { tags } = req.body;
    if (!Array.isArray(tags)) {
      return res.status(400).json({ error: 'tags must be an array of strings' });
    }
    const cleaned = tags
      .map((t) => String(t).trim())
      .filter(Boolean)
      .slice(0, 25)
      .map((t) => t.slice(0, 64));

    const upd = await query(
      `UPDATE public.sales SET tags = $2::text[], updated_at = NOW() WHERE id = $1 AND tenant_id = $3`,
      [id, cleaned, tenantId]
    );
    if (upd.rowCount === 0) {
      return res.status(404).json({ error: 'Sale not found' });
    }
    res.json({ success: true, tags: cleaned });
  } catch (error) {
    console.error('Patch sale tags error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get sales with filters
router.get('/', async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    console.log('📋 GET /api/sales - Fetching sales');
    const dateFrom =
      (req.query.dateFrom as string) ||
      (req.query.date_from as string) ||
      (req.query.from_date as string);
    const dateTo =
      (req.query.dateTo as string) ||
      (req.query.date_to as string) ||
      (req.query.to_date as string);
    const paymentMethod = req.query.paymentMethod || req.query.payment_method;
    const customerId = req.query.customer_id as string | undefined;
    const searchQ = (
      (req.query.q as string) ||
      (req.query.search as string) ||
      ''
    ).trim();
    const limitRaw = req.query.limit;
    let limitCap: number | null = null;
    if (limitRaw !== undefined && limitRaw !== '') {
      const n = parseInt(String(limitRaw), 10);
      if (Number.isFinite(n) && n > 0) limitCap = Math.min(n, 500);
    }

    console.log('   Query params:', {
      dateFrom,
      dateTo,
      paymentMethod,
      customerId,
      searchQ: searchQ ? '(set)' : '',
      limitCap,
    });

    // No JOIN/GROUP BY — avoids PG quirks; no dependency on sales_return_orders (table may be missing)
    const saleItemsSubquery = `
      (
        SELECT COALESCE(
          json_agg(
            json_build_object(
              'id', si.id,
              'medicine_id', si.medicine_id,
              'batch_id', si.batch_id,
              'medicine_name', si.medicine_name,
              'quantity', si.quantity,
              'unit_price', si.unit_price,
              'line_total', si.line_total,
              'batch_number', si.batch_number,
              'expiry_date', si.expiry_date,
              'discount_percent', si.discount_percent
            )
            ORDER BY si.medicine_name
          ) FILTER (WHERE si.id IS NOT NULL),
          '[]'::json
        )
        FROM public.sale_items si
        WHERE si.sale_id = s.id
      ) AS sale_items`;

    let sql = `
      SELECT
        s.*,
        false AS has_sales_return,
        (
          SELECT COALESCE(SUM(GREATEST(COALESCE(x.amount_due, 0), 0)), 0)
          FROM public.sales x
          WHERE x.customer_id IS NOT NULL
            AND s.customer_id IS NOT NULL
            AND x.customer_id = s.customer_id
            AND COALESCE(x.amount_due, 0) > 0.005
        ) AS customer_total_due_outstanding,
        ${saleItemsSubquery}
      FROM public.sales s
      WHERE s.tenant_id = $1
    `;
    const params: unknown[] = [tenantId];
    let paramCount = 2;

    if (dateFrom) {
      sql += ` AND s.created_at >= $${paramCount}`;
      params.push(`${dateFrom}T00:00:00`);
      paramCount++;
    }

    if (dateTo) {
      sql += ` AND s.created_at <= $${paramCount}`;
      params.push(`${dateTo}T23:59:59`);
      paramCount++;
    }

    if (paymentMethod && paymentMethod !== 'all') {
      sql += ` AND LOWER(TRIM(s.payment_method)) = LOWER(TRIM($${paramCount}))`;
      params.push(String(paymentMethod));
      paramCount++;
    }

    if (customerId) {
      sql += ` AND s.customer_id = $${paramCount}`;
      params.push(customerId);
      paramCount++;
    }

    if (searchQ) {
      const p = `%${searchQ}%`;
      sql += ` AND (
        s.invoice_number ILIKE $${paramCount}
        OR COALESCE(s.customer_name, '') ILIKE $${paramCount}
        OR COALESCE(s.customer_phone, '') ILIKE $${paramCount}
      )`;
      params.push(p);
      paramCount++;
    }

    sql += ` ORDER BY s.created_at DESC`;

    if (limitCap !== null) {
      sql += ` LIMIT ${limitCap}`;
    }

    const result = await query(sql, params);

    console.log(`   Found ${result.rows.length} sales in database`);
    
    // Filter out null values from sale_items arrays and ensure it's always an array
    const sales = result.rows.map((row: any) => ({
      ...row,
      sale_items: Array.isArray(row.sale_items) 
        ? row.sale_items.filter((item: any) => item !== null && item.id !== null)
        : []
    }));
    
    console.log(`   Returning ${sales.length} sales to client`);
    res.json(sales);
  } catch (error) {
    console.error('Get sales error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

export default router;

