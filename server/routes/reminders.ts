import express from 'express';
import { query, getClient } from '../config/database.js';
import { authenticateToken } from '../middleware/auth.js';
import { authenticateWithTenant } from '../middleware/auth-with-tenant.js';
import { getSafeErrorMessage } from '../lib/errors.js';
import { getCustomerIdForUser } from '../lib/customer-auth.js';
import {
  getReqTenantId,
  assertCustomerInTenant,
  assertMedicineInTenant,
} from '../lib/tenant-scope.js';

const router = express.Router();

function parseUpcomingDays(raw: unknown): number {
  const parsed = Number.parseInt(String(raw ?? '7'), 10);
  if (!Number.isFinite(parsed)) return 7;
  return Math.min(90, Math.max(1, parsed));
}

async function resolveCallerRole(userId: string): Promise<string> {
  const roleResult = await query(
    'SELECT role FROM public.user_roles WHERE user_id = $1 LIMIT 1',
    [userId]
  );
  const role = roleResult.rows[0]?.role;
  return typeof role === 'string' ? role.toLowerCase() : '';
}

// Analyze purchase patterns for a customer
router.post('/patterns/analyze', ...authenticateWithTenant, async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { customer_id, medicine_id } = req.body;
    const tenantId = getReqTenantId(req);

    if (!customer_id || !medicine_id) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'customer_id and medicine_id are required' });
    }
    if (!(await assertCustomerInTenant(String(customer_id), tenantId)) || !(await assertMedicineInTenant(String(medicine_id), tenantId))) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Customer or medicine not found' });
    }

    // Get purchase history for this customer and medicine
    const historyResult = await client.query(`
      SELECT 
        s.created_at::date as purchase_date,
        si.quantity,
        EXTRACT(EPOCH FROM (s.created_at - LAG(s.created_at) OVER (ORDER BY s.created_at))) / 86400 as days_since_last
      FROM public.sales s
      JOIN public.sale_items si ON s.id = si.sale_id
      WHERE s.customer_id = $1 
        AND si.medicine_id = $2 
        AND s.status = 'completed'
        AND s.tenant_id = $3
      ORDER BY s.created_at ASC
    `, [customer_id, medicine_id, tenantId]);

    if (historyResult.rows.length < 2) {
      await client.query('ROLLBACK');
      return res.json({ 
        pattern: null, 
        message: 'Insufficient purchase history. Need at least 2 purchases to detect pattern.' 
      });
    }

    const purchases = historyResult.rows;
    const intervals: number[] = [];
    
    // Calculate intervals between purchases (skip first purchase which has null days_since_last)
    for (let i = 1; i < purchases.length; i++) {
      if (purchases[i].days_since_last) {
        intervals.push(Math.round(purchases[i].days_since_last));
      }
    }

    if (intervals.length === 0) {
      await client.query('ROLLBACK');
      return res.json({ pattern: null, message: 'Could not calculate intervals' });
    }

    // Calculate average interval
    const avgInterval = Math.round(intervals.reduce((a, b) => a + b, 0) / intervals.length);
    
    // Determine pattern type based on average interval
    let patternType = 'irregular';
    if (avgInterval <= 7) {
      patternType = 'weekly';
    } else if (avgInterval <= 14) {
      patternType = 'biweekly';
    } else if (avgInterval <= 35) {
      patternType = 'monthly';
    }

    // Calculate confidence score (higher confidence if intervals are consistent)
    const variance = intervals.reduce((sum, interval) => {
      const diff = interval - avgInterval;
      return sum + (diff * diff);
    }, 0) / intervals.length;
    
    const stdDev = Math.sqrt(variance);
    const confidenceScore = Math.max(0, Math.min(100, 100 - (stdDev / avgInterval * 100)));

    // Get last purchase date
    const lastPurchase = purchases[purchases.length - 1];
    const lastPurchaseDate = new Date(lastPurchase.purchase_date);
    
    // Calculate expected next purchase date
    const expectedNextDate = new Date(lastPurchaseDate);
    expectedNextDate.setDate(expectedNextDate.getDate() + avgInterval);

    // Upsert pattern
    const patternResult = await client.query(`
      INSERT INTO public.customer_purchase_patterns (
        customer_id, medicine_id, pattern_type, interval_days,
        last_purchase_date, expected_next_purchase_date,
        purchase_count, confidence_score, is_active
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
      ON CONFLICT (customer_id, medicine_id)
      DO UPDATE SET
        pattern_type = EXCLUDED.pattern_type,
        interval_days = EXCLUDED.interval_days,
        last_purchase_date = EXCLUDED.last_purchase_date,
        expected_next_purchase_date = EXCLUDED.expected_next_purchase_date,
        purchase_count = customer_purchase_patterns.purchase_count + 1,
        confidence_score = EXCLUDED.confidence_score,
        updated_at = NOW()
      RETURNING *
    `, [
      customer_id,
      medicine_id,
      patternType,
      avgInterval,
      lastPurchaseDate.toISOString().split('T')[0],
      expectedNextDate.toISOString().split('T')[0],
      purchases.length,
      Math.round(confidenceScore * 100) / 100
    ]);

    await client.query('COMMIT');
    res.json({ pattern: patternResult.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Analyze pattern error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Backfill purchase history summary from existing sales data
router.post('/history/backfill', ...authenticateWithTenant, async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    
    console.log('Starting purchase history backfill...');
    
    // Get all completed sales with customer and items
    const salesResult = await client.query(`
      SELECT 
        s.id as sale_id,
        s.customer_id,
        s.created_at::date as sale_date,
        si.medicine_id,
        si.quantity
      FROM public.sales s
      JOIN public.sale_items si ON s.id = si.sale_id
      JOIN public.customers c ON c.id = s.customer_id
      WHERE s.customer_id IS NOT NULL
        AND s.status = 'completed'
        AND c.tenant_id = $1
      ORDER BY s.customer_id, si.medicine_id, s.created_at ASC
    `, [tenantId]);

    console.log(`Found ${salesResult.rows.length} sale items to process`);

    // Group by customer and medicine, then calculate summary stats
    const summaryMap = new Map<string, any>();

    for (const row of salesResult.rows) {
      const key = `${row.customer_id}|${row.medicine_id}`;
      
      if (!summaryMap.has(key)) {
        summaryMap.set(key, {
          customer_id: row.customer_id,
          medicine_id: row.medicine_id,
          purchases: [],
          total_quantity: 0,
          first_purchase_date: row.sale_date,
          last_purchase_date: row.sale_date,
        });
      }

      const summary = summaryMap.get(key);
      summary.purchases.push(row.sale_date);
      summary.total_quantity += row.quantity;
      
      if (row.sale_date < summary.first_purchase_date) {
        summary.first_purchase_date = row.sale_date;
      }
      if (row.sale_date > summary.last_purchase_date) {
        summary.last_purchase_date = row.sale_date;
      }
    }

    let inserted = 0;
    let updated = 0;

    // Insert or update summary records
    for (const summary of summaryMap.values()) {
      const totalPurchases = summary.purchases.length;
      
      // Calculate average days between purchases
      let averageDaysBetween: number | null = null;
      if (summary.purchases.length >= 2) {
        const intervals: number[] = [];
        for (let i = 1; i < summary.purchases.length; i++) {
          const prevDate = new Date(summary.purchases[i - 1]);
          const currDate = new Date(summary.purchases[i]);
          const daysDiff = Math.round((currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24));
          intervals.push(daysDiff);
        }
        if (intervals.length > 0) {
          averageDaysBetween = Math.round(intervals.reduce((a, b) => a + b, 0) / intervals.length);
        }
      }

      // Determine frequency
      let purchaseFrequency = 'irregular';
      if (averageDaysBetween !== null) {
        if (averageDaysBetween <= 7) {
          purchaseFrequency = 'weekly';
        } else if (averageDaysBetween <= 14) {
          purchaseFrequency = 'biweekly';
        } else if (averageDaysBetween <= 35) {
          purchaseFrequency = 'monthly';
        }
      }

      const result = await client.query(`
        INSERT INTO public.customer_purchase_history_summary (
          customer_id, medicine_id, total_purchases, total_quantity,
          first_purchase_date, last_purchase_date, average_days_between,
          purchase_frequency, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
        ON CONFLICT (customer_id, medicine_id)
        DO UPDATE SET
          total_purchases = EXCLUDED.total_purchases,
          total_quantity = EXCLUDED.total_quantity,
          first_purchase_date = EXCLUDED.first_purchase_date,
          last_purchase_date = EXCLUDED.last_purchase_date,
          average_days_between = EXCLUDED.average_days_between,
          purchase_frequency = EXCLUDED.purchase_frequency,
          updated_at = NOW()
        RETURNING (xmax = 0) AS inserted
      `, [
        summary.customer_id,
        summary.medicine_id,
        totalPurchases,
        summary.total_quantity,
        summary.first_purchase_date,
        summary.last_purchase_date,
        averageDaysBetween,
        purchaseFrequency
      ]);

      if (result.rows[0].inserted) {
        inserted++;
      } else {
        updated++;
      }
    }

    await client.query('COMMIT');
    
    res.json({
      message: 'Purchase history backfill completed',
      inserted,
      updated,
      total: summaryMap.size
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Backfill purchase history error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Analyze patterns for all customers (batch job)
router.post('/patterns/analyze-all', ...authenticateWithTenant, async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    
    // First ensure purchase history summary is populated
    console.log('Checking purchase history summary...');
    const historyCheck = await client.query(`
      SELECT COUNT(*) as count FROM public.customer_purchase_history_summary
    `);
    
    if (parseInt(historyCheck.rows[0].count) === 0) {
      await client.query('COMMIT');
      return res.status(400).json({ 
        error: 'Purchase history summary is empty. Please run /history/backfill first.' 
      });
    }

    // Get all customers with at least 2 purchases of the same medicine
    const customersResult = await client.query(`
      SELECT DISTINCT h.customer_id, h.medicine_id
      FROM public.customer_purchase_history_summary h
      JOIN public.customers c ON c.id = h.customer_id
      WHERE h.total_purchases >= 2
        AND c.tenant_id = $1
    `, [tenantId]);

    console.log(`Found ${customersResult.rows.length} customer-medicine pairs to analyze`);

    let analyzed = 0;
    let errors = 0;

    for (const row of customersResult.rows) {
      try {
        // Get purchase history for this customer and medicine
        const historyResult = await client.query(`
          SELECT 
            s.created_at::date as purchase_date,
            si.quantity,
            EXTRACT(EPOCH FROM (s.created_at - LAG(s.created_at) OVER (ORDER BY s.created_at))) / 86400 as days_since_last
          FROM public.sales s
          JOIN public.sale_items si ON s.id = si.sale_id
          WHERE s.customer_id = $1 
            AND si.medicine_id = $2 
            AND s.status = 'completed'
            AND s.tenant_id = $3
          ORDER BY s.created_at ASC
        `, [row.customer_id, row.medicine_id, tenantId]);

        if (historyResult.rows.length < 2) continue;

        const purchases = historyResult.rows;
        const intervals: number[] = [];
        
        for (let i = 1; i < purchases.length; i++) {
          if (purchases[i].days_since_last) {
            intervals.push(Math.round(purchases[i].days_since_last));
          }
        }

        if (intervals.length === 0) continue;

        const avgInterval = Math.round(intervals.reduce((a, b) => a + b, 0) / intervals.length);
        
        let patternType = 'irregular';
        if (avgInterval <= 7) {
          patternType = 'weekly';
        } else if (avgInterval <= 14) {
          patternType = 'biweekly';
        } else if (avgInterval <= 35) {
          patternType = 'monthly';
        }

        const variance = intervals.reduce((sum, interval) => {
          const diff = interval - avgInterval;
          return sum + (diff * diff);
        }, 0) / intervals.length;
        
        const stdDev = Math.sqrt(variance);
        const confidenceScore = Math.max(0, Math.min(100, 100 - (stdDev / avgInterval * 100)));

        const lastPurchase = purchases[purchases.length - 1];
        const lastPurchaseDate = new Date(lastPurchase.purchase_date);
        const expectedNextDate = new Date(lastPurchaseDate);
        expectedNextDate.setDate(expectedNextDate.getDate() + avgInterval);

        await client.query(`
          INSERT INTO public.customer_purchase_patterns (
            customer_id, medicine_id, pattern_type, interval_days,
            last_purchase_date, expected_next_purchase_date,
            purchase_count, confidence_score, is_active
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
          ON CONFLICT (customer_id, medicine_id)
          DO UPDATE SET
            pattern_type = EXCLUDED.pattern_type,
            interval_days = EXCLUDED.interval_days,
            last_purchase_date = EXCLUDED.last_purchase_date,
            expected_next_purchase_date = EXCLUDED.expected_next_purchase_date,
            purchase_count = EXCLUDED.purchase_count,
            confidence_score = EXCLUDED.confidence_score,
            updated_at = NOW()
        `, [
          row.customer_id,
          row.medicine_id,
          patternType,
          avgInterval,
          lastPurchaseDate.toISOString().split('T')[0],
          expectedNextDate.toISOString().split('T')[0],
          purchases.length,
          Math.round(confidenceScore * 100) / 100
        ]);

        analyzed++;
      } catch (err: any) {
        console.error(`Error analyzing pattern for customer ${row.customer_id}, medicine ${row.medicine_id}:`, err.message);
        errors++;
      }
    }

    await client.query('COMMIT');

    res.json({ 
      message: 'Pattern analysis completed',
      analyzed,
      errors,
      total: customersResult.rows.length
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Analyze all patterns error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Get patterns for a customer
router.get('/patterns/customer/:customer_id', ...authenticateWithTenant, async (req, res) => {
  try {
    const { customer_id } = req.params;
    const tenantId = getReqTenantId(req);
    if (!(await assertCustomerInTenant(customer_id, tenantId))) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    const result = await query(`
      SELECT 
        p.*,
        m.name as medicine_name,
        m.category,
        c.name as customer_name,
        c.phone as customer_phone
      FROM public.customer_purchase_patterns p
      JOIN public.medicines m ON p.medicine_id = m.id
      JOIN public.customers c ON p.customer_id = c.id
      WHERE p.customer_id = $1 AND p.is_active = TRUE AND c.tenant_id = $2
      ORDER BY p.expected_next_purchase_date ASC
    `, [customer_id, tenantId]);
    res.json(result.rows);
  } catch (error) {
    console.error('Get customer patterns error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get all patterns
router.get('/patterns', ...authenticateWithTenant, async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const result = await query(`
      SELECT 
        p.*,
        m.name as medicine_name,
        m.category,
        c.name as customer_name,
        c.phone as customer_phone,
        c.email as customer_email
      FROM public.customer_purchase_patterns p
      JOIN public.medicines m ON p.medicine_id = m.id
      JOIN public.customers c ON p.customer_id = c.id
      WHERE p.is_active = TRUE AND c.tenant_id = $1
      ORDER BY p.expected_next_purchase_date ASC
    `, [tenantId]);
    res.json(result.rows);
  } catch (error) {
    console.error('Get patterns error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Create or update reminder schedule
router.post('/schedules', ...authenticateWithTenant, async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tenantId = getReqTenantId(req);
    const { 
      pattern_id, 
      customer_id, 
      medicine_id,
      reminder_type = 'whatsapp',
      days_before = 2,
      preferred_time = '10:00:00',
      message_template 
    } = req.body;

    if (!pattern_id && (!customer_id || !medicine_id)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'pattern_id or (customer_id and medicine_id) required' });
    }
    if (customer_id && !(await assertCustomerInTenant(String(customer_id), tenantId))) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Customer not found' });
    }
    if (medicine_id && !(await assertMedicineInTenant(String(medicine_id), tenantId))) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Medicine not found' });
    }
    if (pattern_id) {
      const patternOwner = await client.query(
        `SELECT p.id
         FROM public.customer_purchase_patterns p
         JOIN public.customers c ON c.id = p.customer_id
         WHERE p.id = $1 AND c.tenant_id = $2
         LIMIT 1`,
        [pattern_id, tenantId]
      );
      if (patternOwner.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Pattern not found' });
      }
    }

    let finalPatternId = pattern_id;

    // If no pattern_id, try to find or create pattern
    if (!pattern_id) {
      const patternResult = await client.query(`
        SELECT id FROM public.customer_purchase_patterns
        WHERE customer_id = $1 AND medicine_id = $2 AND is_active = TRUE
        LIMIT 1
      `, [customer_id, medicine_id]);

      if (patternResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'No active pattern found. Please analyze patterns first.' });
      }
      finalPatternId = patternResult.rows[0].id;
    }

    // Get pattern to calculate next reminder date
    const patternResult = await client.query(`
      SELECT expected_next_purchase_date FROM public.customer_purchase_patterns
      WHERE id = $1
    `, [finalPatternId]);

    if (patternResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Pattern not found' });
    }

    const expectedDate = new Date(patternResult.rows[0].expected_next_purchase_date);
    const reminderDate = new Date(expectedDate);
    reminderDate.setDate(reminderDate.getDate() - days_before);
    
    // Combine date and time
    const [hours, minutes] = preferred_time.split(':');
    reminderDate.setHours(parseInt(hours), parseInt(minutes), 0, 0);
    const nextReminderAt = reminderDate.toISOString();

    // Get customer_id and medicine_id from pattern if not provided
    const patternInfo = await client.query(`
      SELECT customer_id, medicine_id FROM public.customer_purchase_patterns WHERE id = $1
    `, [finalPatternId]);
    const finalCustomerId = customer_id || patternInfo.rows[0].customer_id;
    const finalMedicineId = medicine_id || patternInfo.rows[0].medicine_id;

    // Upsert schedule
    const scheduleResult = await client.query(`
      INSERT INTO public.customer_reminder_schedules (
        pattern_id, customer_id, medicine_id, reminder_type,
        days_before, preferred_time, message_template, next_reminder_at, is_active
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
      ON CONFLICT (pattern_id)
      DO UPDATE SET
        reminder_type = EXCLUDED.reminder_type,
        days_before = EXCLUDED.days_before,
        preferred_time = EXCLUDED.preferred_time,
        message_template = EXCLUDED.message_template,
        next_reminder_at = EXCLUDED.next_reminder_at,
        updated_at = NOW()
      RETURNING *
    `, [
      finalPatternId,
      finalCustomerId,
      finalMedicineId,
      reminder_type,
      days_before,
      preferred_time,
      message_template,
      nextReminderAt
    ]);

    await client.query('COMMIT');
    res.json(scheduleResult.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create schedule error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Get reminder schedules
router.get('/schedules', ...authenticateWithTenant, async (req, res) => {
  try {
    const { customer_id, status } = req.query;
    const tenantId = getReqTenantId(req);
    let queryStr = `
      SELECT 
        s.*,
        p.pattern_type,
        p.interval_days,
        p.expected_next_purchase_date,
        m.name as medicine_name,
        c.name as customer_name,
        c.phone as customer_phone,
        c.email as customer_email
      FROM public.customer_reminder_schedules s
      JOIN public.customer_purchase_patterns p ON s.pattern_id = p.id
      JOIN public.medicines m ON s.medicine_id = m.id
      JOIN public.customers c ON s.customer_id = c.id
      WHERE s.is_active = TRUE
        AND c.tenant_id = $1
    `;
    const params: any[] = [tenantId];
    
    if (customer_id) {
      params.push(customer_id);
      queryStr += ` AND s.customer_id = $${params.length}`;
    }
    
    if (status === 'upcoming') {
      queryStr += ` AND s.next_reminder_at <= NOW() + INTERVAL '7 days' AND s.next_reminder_at >= NOW()`;
    } else if (status === 'due') {
      queryStr += ` AND s.next_reminder_at <= NOW()`;
    }
    
    queryStr += ` ORDER BY s.next_reminder_at ASC`;
    
    const result = await query(queryStr, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Get schedules error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get upcoming reminders
router.get('/schedules/upcoming', ...authenticateWithTenant, async (req, res) => {
  try {
    const tenantId = getReqTenantId(req);
    const days = parseUpcomingDays(req.query.days);
    const result = await query(`
      SELECT 
        s.*,
        p.pattern_type,
        p.expected_next_purchase_date,
        m.name as medicine_name,
        c.name as customer_name,
        c.phone as customer_phone,
        c.email as customer_email
      FROM public.customer_reminder_schedules s
      JOIN public.customer_purchase_patterns p ON s.pattern_id = p.id
      JOIN public.medicines m ON s.medicine_id = m.id
      JOIN public.customers c ON s.customer_id = c.id
      WHERE s.is_active = TRUE
        AND c.tenant_id = $1
        AND s.next_reminder_at >= NOW()
        AND s.next_reminder_at <= NOW() + ($2::int * INTERVAL '1 day')
      ORDER BY s.next_reminder_at ASC
    `, [tenantId, days]);
    res.json(result.rows);
  } catch (error) {
    console.error('Get upcoming reminders error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Update reminder schedule
router.patch('/schedules/:id', ...authenticateWithTenant, async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { id } = req.params;
    const tenantId = getReqTenantId(req);
    const owned = await client.query(
      `SELECT s.id
       FROM public.customer_reminder_schedules s
       JOIN public.customers c ON c.id = s.customer_id
       WHERE s.id = $1 AND c.tenant_id = $2
       LIMIT 1`,
      [id, tenantId]
    );
    if (owned.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Schedule not found' });
    }
    const { 
      reminder_type, 
      days_before, 
      preferred_time, 
      message_template, 
      is_active 
    } = req.body;

    const updates: string[] = [];
    const params: any[] = [];
    let paramCount = 1;

    if (reminder_type !== undefined) {
      updates.push(`reminder_type = $${paramCount++}`);
      params.push(reminder_type);
    }
    if (days_before !== undefined) {
      updates.push(`days_before = $${paramCount++}`);
      params.push(days_before);
    }
    if (preferred_time !== undefined) {
      updates.push(`preferred_time = $${paramCount++}`);
      params.push(preferred_time);
    }
    if (message_template !== undefined) {
      updates.push(`message_template = $${paramCount++}`);
      params.push(message_template);
    }
    if (is_active !== undefined) {
      updates.push(`is_active = $${paramCount++}`);
      params.push(is_active);
    }

    if (updates.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'No fields to update' });
    }

    updates.push(`updated_at = NOW()`);
    params.push(id);

    const result = await client.query(`
      UPDATE public.customer_reminder_schedules
      SET ${updates.join(', ')}
      WHERE id = $${paramCount}
      RETURNING *
    `, params);

    await client.query('COMMIT');
    res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Update schedule error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Delete reminder schedule
router.delete('/schedules/:id', ...authenticateWithTenant, async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = getReqTenantId(req);
    const result = await query(
      `DELETE FROM public.customer_reminder_schedules s
       USING public.customers c
       WHERE s.id = $1 AND c.id = s.customer_id AND c.tenant_id = $2
       RETURNING s.id`,
      [id, tenantId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Schedule not found' });
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Delete schedule error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Send reminder (manual trigger)
router.post('/schedules/:id/send', ...authenticateWithTenant, async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { id } = req.params;
    const tenantId = getReqTenantId(req);
    
    // Get schedule with customer and medicine info
    const scheduleResult = await client.query(`
      SELECT 
        s.*,
        c.name as customer_name,
        c.phone as customer_phone,
        c.email as customer_email,
        m.name as medicine_name
      FROM public.customer_reminder_schedules s
      JOIN public.customers c ON s.customer_id = c.id
      JOIN public.medicines m ON s.medicine_id = m.id
      WHERE s.id = $1 AND c.tenant_id = $2
    `, [id, tenantId]);

    if (scheduleResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Schedule not found' });
    }

    const schedule = scheduleResult.rows[0];
    
    // Generate message
    const defaultTemplate = `Hi ${schedule.customer_name}, this is a reminder to order your ${schedule.medicine_name} for this month. Your usual dose will be available soon. Would you like to place an order? Reply with "Yes" or "No".`;
    const message = schedule.message_template || defaultTemplate;

    // TODO: Integrate with WhatsApp/SMS/Email service
    // For now, just log and create notification record
    console.log(`Sending ${schedule.reminder_type} reminder to ${schedule.customer_phone}:`, message);

    // Create notification record
    const notificationResult = await client.query(`
      INSERT INTO public.customer_reminder_notifications (
        schedule_id, customer_id, medicine_id, notification_type,
        message_sent, recipient_phone, recipient_email, status, in_app_visible
      )
      VALUES ($1, $2, $3, 'in_app', $4, $5, $6, 'sent', TRUE)
      RETURNING *
    `, [
      schedule.id,
      schedule.customer_id,
      schedule.medicine_id,
      message,
      schedule.customer_phone,
      schedule.customer_email,
    ]);

    // Update schedule last_reminder_sent_at and calculate next reminder
    const patternResult = await client.query(`
      SELECT expected_next_purchase_date FROM public.customer_purchase_patterns
      WHERE id = $1
    `, [schedule.pattern_id]);

    if (patternResult.rows.length > 0) {
      const expectedDate = new Date(patternResult.rows[0].expected_next_purchase_date);
      const reminderDate = new Date(expectedDate);
      reminderDate.setDate(reminderDate.getDate() - schedule.days_before);
      const [hours, minutes] = schedule.preferred_time.split(':');
      reminderDate.setHours(parseInt(hours), parseInt(minutes), 0, 0);

      await client.query(`
        UPDATE public.customer_reminder_schedules
        SET last_reminder_sent_at = NOW(),
            next_reminder_at = $1
        WHERE id = $2
      `, [reminderDate.toISOString(), schedule.id]);
    }

    await client.query('COMMIT');
    res.json({ 
      notification: notificationResult.rows[0],
      message: 'Reminder sent successfully (logged only - WhatsApp integration pending)'
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Send reminder error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  } finally {
    client.release();
  }
});

// Customer portal: my in-app reminder notifications
router.get('/my-notifications', authenticateToken, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const role = await resolveCallerRole(userId);
    const customerId = await getCustomerIdForUser(userId);
    if (role !== 'customer' || !customerId) {
      return res.status(403).json({ error: 'Customer account required' });
    }

    const { limit = 50, unread_only } = req.query;
    const params: unknown[] = [customerId];
    let sql = `
      SELECT
        n.*,
        m.name AS medicine_name,
        s.reminder_type AS schedule_channel
      FROM public.customer_reminder_notifications n
      JOIN public.medicines m ON n.medicine_id = m.id
      JOIN public.customer_reminder_schedules s ON n.schedule_id = s.id
      WHERE n.customer_id = $1
        AND COALESCE(n.in_app_visible, TRUE) = TRUE
    `;
    if (unread_only === 'true' || unread_only === '1') {
      sql += ' AND n.read_at IS NULL';
    }
    sql += ` ORDER BY n.sent_at DESC LIMIT $2`;
    params.push(Number(limit) || 50);

    const result = await query(sql, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Get my notifications error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.get('/my-notifications/unread-count', authenticateToken, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const role = await resolveCallerRole(userId);
    const customerId = await getCustomerIdForUser(userId);
    if (role !== 'customer' || !customerId) {
      return res.json({ count: 0 });
    }

    const result = await query(
      `
      SELECT COUNT(*)::int AS count
      FROM public.customer_reminder_notifications
      WHERE customer_id = $1
        AND read_at IS NULL
        AND COALESCE(in_app_visible, TRUE) = TRUE
    `,
      [customerId]
    );
    res.json({ count: result.rows[0]?.count ?? 0 });
  } catch (error) {
    console.error('Unread count error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

router.patch('/notifications/:id/read', authenticateToken, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { id } = req.params;
    const role = await resolveCallerRole(userId);
    const customerId = await getCustomerIdForUser(userId);

    if (role === 'customer') {
      if (!customerId) {
        return res.status(403).json({ error: 'Customer profile not linked' });
      }
      const result = await query(
        `
        UPDATE public.customer_reminder_notifications
        SET read_at = NOW(), status = CASE WHEN status = 'sent' THEN 'read' ELSE status END
        WHERE id = $1 AND customer_id = $2
        RETURNING *
      `,
        [id, customerId]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Notification not found' });
      }
      return res.json(result.rows[0]);
    }

    if (role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(403).json({ error: 'Organization context required' });
    }
    const result = await query(
      `
      UPDATE public.customer_reminder_notifications n
      SET read_at = COALESCE(n.read_at, NOW())
      FROM public.customers c
      WHERE n.id = $1 AND c.id = n.customer_id AND c.tenant_id = $2
      RETURNING n.*
    `,
      [id, tenantId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Notification not found' });
    }
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get notification history
router.get('/notifications', ...authenticateWithTenant, async (req, res) => {
  try {
    const { customer_id, status, limit = 50 } = req.query;
    const tenantId = getReqTenantId(req);
    let queryStr = `
      SELECT 
        n.*,
        c.name as customer_name,
        m.name as medicine_name,
        s.reminder_type
      FROM public.customer_reminder_notifications n
      JOIN public.customers c ON n.customer_id = c.id
      JOIN public.medicines m ON n.medicine_id = m.id
      JOIN public.customer_reminder_schedules s ON n.schedule_id = s.id
      WHERE c.tenant_id = $1
    `;
    const params: any[] = [tenantId];
    let paramCount = 2;

    if (customer_id) {
      params.push(customer_id);
      queryStr += ` AND n.customer_id = $${paramCount++}`;
    }
    if (status) {
      params.push(status);
      queryStr += ` AND n.status = $${paramCount++}`;
    }

    queryStr += ` ORDER BY n.sent_at DESC LIMIT $${paramCount++}`;
    params.push(limit);

    const result = await query(queryStr, params);
    res.json(result.rows);
  } catch (error) {
    console.error('Get notifications error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

// Get customer suggested items
router.get('/suggestions/:customer_id', ...authenticateWithTenant, async (req, res) => {
  try {
    const { customer_id } = req.params;
    const tenantId = getReqTenantId(req);
    if (!(await assertCustomerInTenant(customer_id, tenantId))) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    const result = await query(`
      SELECT 
        si.*,
        m.name as medicine_name,
        m.category,
        m.mrp
      FROM public.customer_suggested_items si
      JOIN public.medicines m ON si.medicine_id = m.id
      WHERE si.customer_id = $1 AND si.is_active = TRUE
      ORDER BY si.suggested_count DESC
    `, [customer_id]);
    res.json(result.rows);
  } catch (error) {
    console.error('Get suggestions error:', error);
    res.status(500).json({ error: getSafeErrorMessage(error, 'An error occurred') });
  }
});

export default router;
