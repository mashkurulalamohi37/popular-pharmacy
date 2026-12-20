// Reminder Scheduler - Automatically sends reminders based on schedules
import { query, getClient } from '../config/database.js';

// Send due reminders (called by cron job or scheduler)
export async function processDueReminders() {
  const client = await getClient();
  try {
    await client.query('BEGIN');

    // Get all reminders that are due (next_reminder_at <= NOW())
    const dueRemindersResult = await client.query(`
      SELECT 
        s.*,
        c.name as customer_name,
        c.phone as customer_phone,
        c.email as customer_email,
        m.name as medicine_name,
        p.expected_next_purchase_date
      FROM public.customer_reminder_schedules s
      JOIN public.customers c ON s.customer_id = c.id
      JOIN public.medicines m ON s.medicine_id = m.id
      JOIN public.customer_purchase_patterns p ON s.pattern_id = p.id
      WHERE s.is_active = TRUE
        AND s.next_reminder_at <= NOW()
        AND (s.last_reminder_sent_at IS NULL OR s.last_reminder_sent_at < s.next_reminder_at)
    `);

    const results = {
      sent: 0,
      failed: 0,
      errors: [] as string[]
    };

    for (const schedule of dueRemindersResult.rows) {
      try {
        // Generate message
        const defaultTemplate = `Hi ${schedule.customer_name}, this is a reminder to order your ${schedule.medicine_name} for this month. Your usual dose will be available soon. Would you like to place an order? Reply with "Yes" or "No".`;
        const message = schedule.message_template || defaultTemplate;

        // TODO: Integrate with WhatsApp/SMS/Email service
        // For now, just log
        console.log(`[Reminder Scheduler] Sending ${schedule.reminder_type} reminder to ${schedule.customer_phone}:`, message);

        // Create notification record
        await client.query(`
          INSERT INTO public.customer_reminder_notifications (
            schedule_id, customer_id, medicine_id, notification_type,
            message_sent, recipient_phone, recipient_email, status, in_app_visible
          )
          VALUES ($1, $2, $3, 'in_app', $4, $5, $6, 'sent', TRUE)
        `, [
          schedule.id,
          schedule.customer_id,
          schedule.medicine_id,
          message,
          schedule.customer_phone,
          schedule.customer_email,
        ]);

        // Calculate next reminder date
        const expectedDate = new Date(schedule.expected_next_purchase_date);
        const reminderDate = new Date(expectedDate);
        reminderDate.setDate(reminderDate.getDate() - schedule.days_before);
        const [hours, minutes] = schedule.preferred_time.split(':');
        reminderDate.setHours(parseInt(hours), parseInt(minutes), 0, 0);
        const nextReminderAt = reminderDate.toISOString();

        // Update schedule
        await client.query(`
          UPDATE public.customer_reminder_schedules
          SET last_reminder_sent_at = NOW(),
              next_reminder_at = $1,
              updated_at = NOW()
          WHERE id = $2
        `, [nextReminderAt, schedule.id]);

        results.sent++;
      } catch (error) {
        console.error(`[Reminder Scheduler] Error sending reminder for schedule ${schedule.id}:`, error);
        results.failed++;
        results.errors.push(`Schedule ${schedule.id}: ${error.message}`);
      }
    }

    await client.query('COMMIT');
    return results;
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('[Reminder Scheduler] Error processing reminders:', error);
    throw error;
  } finally {
    client.release();
  }
}

// Simple interval-based scheduler (runs every 5 minutes)
let schedulerInterval: NodeJS.Timeout | null = null;

export function startReminderScheduler(intervalMinutes: number = 5) {
  if (schedulerInterval) {
    console.log('[Reminder Scheduler] Scheduler already running');
    return;
  }

  console.log(`[Reminder Scheduler] Starting scheduler (checking every ${intervalMinutes} minutes)`);
  
  // Run immediately on start
  processDueReminders().catch(err => {
    console.error('[Reminder Scheduler] Error in initial run:', err);
  });

  // Then run on interval
  schedulerInterval = setInterval(() => {
    processDueReminders().catch(err => {
      console.error('[Reminder Scheduler] Error in scheduled run:', err);
    });
  }, intervalMinutes * 60 * 1000);
}

export function stopReminderScheduler() {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
    console.log('[Reminder Scheduler] Scheduler stopped');
  }
}
