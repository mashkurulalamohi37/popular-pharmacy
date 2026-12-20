-- Customer Purchase Reminder System
-- Tracks customer purchase patterns and schedules reminder notifications

-- Customer purchase patterns (detected from historical purchases)
CREATE TABLE IF NOT EXISTS public.customer_purchase_patterns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
  pattern_type TEXT NOT NULL, -- 'weekly', 'monthly', 'biweekly', 'custom'
  interval_days INTEGER, -- Average days between purchases
  last_purchase_date DATE, -- Last purchase date for this medicine
  expected_next_purchase_date DATE, -- Calculated next purchase date
  purchase_count INTEGER DEFAULT 0, -- Number of times this pattern was observed
  confidence_score DECIMAL(5,2) DEFAULT 0, -- 0-100 confidence in pattern
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(customer_id, medicine_id)
);

CREATE INDEX IF NOT EXISTS idx_purchase_patterns_customer ON public.customer_purchase_patterns(customer_id);
CREATE INDEX IF NOT EXISTS idx_purchase_patterns_medicine ON public.customer_purchase_patterns(medicine_id);
CREATE INDEX IF NOT EXISTS idx_purchase_patterns_next_date ON public.customer_purchase_patterns(expected_next_purchase_date);
CREATE INDEX IF NOT EXISTS idx_purchase_patterns_active ON public.customer_purchase_patterns(is_active);

-- Reminder schedules (configurable reminders based on patterns)
CREATE TABLE IF NOT EXISTS public.customer_reminder_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pattern_id UUID NOT NULL REFERENCES public.customer_purchase_patterns(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
  reminder_type TEXT NOT NULL DEFAULT 'whatsapp', -- 'whatsapp', 'sms', 'email'
  days_before INTEGER NOT NULL DEFAULT 2, -- Days before expected purchase to send reminder
  preferred_time TIME DEFAULT '10:00:00', -- Preferred time of day for reminder (e.g., 10:00 AM)
  message_template TEXT, -- Custom message template
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_reminder_sent_at TIMESTAMPTZ,
  next_reminder_at TIMESTAMPTZ, -- Calculated next reminder date/time
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reminder_schedules_pattern ON public.customer_reminder_schedules(pattern_id);
CREATE INDEX IF NOT EXISTS idx_reminder_schedules_customer ON public.customer_reminder_schedules(customer_id);
CREATE INDEX IF NOT EXISTS idx_reminder_schedules_next_reminder ON public.customer_reminder_schedules(next_reminder_at);
CREATE INDEX IF NOT EXISTS idx_reminder_schedules_active ON public.customer_reminder_schedules(is_active);

-- Reminder notification history
CREATE TABLE IF NOT EXISTS public.customer_reminder_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES public.customer_reminder_schedules(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
  notification_type TEXT NOT NULL, -- 'whatsapp', 'sms', 'email'
  message_sent TEXT NOT NULL,
  recipient_phone TEXT,
  recipient_email TEXT,
  status TEXT NOT NULL DEFAULT 'sent', -- 'sent', 'delivered', 'failed', 'read', 'responded'
  response_received TEXT, -- Customer response (e.g., 'Yes', 'No', 'Reorder')
  response_received_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ DEFAULT now(),
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reminder_notifications_schedule ON public.customer_reminder_notifications(schedule_id);
CREATE INDEX IF NOT EXISTS idx_reminder_notifications_customer ON public.customer_reminder_notifications(customer_id);
CREATE INDEX IF NOT EXISTS idx_reminder_notifications_status ON public.customer_reminder_notifications(status);
CREATE INDEX IF NOT EXISTS idx_reminder_notifications_sent_at ON public.customer_reminder_notifications(sent_at DESC);

-- Customer suggested items (items to suggest with reminders based on purchase history)
CREATE TABLE IF NOT EXISTS public.customer_suggested_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
  suggested_quantity INTEGER,
  suggestion_reason TEXT, -- 'frequent_purchase', 'related_item', 'seasonal'
  last_suggested_at TIMESTAMPTZ,
  suggested_count INTEGER DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(customer_id, medicine_id)
);

CREATE INDEX IF NOT EXISTS idx_suggested_items_customer ON public.customer_suggested_items(customer_id);
CREATE INDEX IF NOT EXISTS idx_suggested_items_medicine ON public.customer_suggested_items(medicine_id);

-- Purchase history summary (optimized view for pattern detection)
CREATE TABLE IF NOT EXISTS public.customer_purchase_history_summary (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
  total_purchases INTEGER DEFAULT 0,
  total_quantity INTEGER DEFAULT 0,
  first_purchase_date DATE,
  last_purchase_date DATE,
  average_days_between INTEGER, -- Average days between purchases
  purchase_frequency TEXT, -- 'daily', 'weekly', 'biweekly', 'monthly', 'irregular'
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(customer_id, medicine_id)
);

CREATE INDEX IF NOT EXISTS idx_purchase_history_customer ON public.customer_purchase_history_summary(customer_id);
CREATE INDEX IF NOT EXISTS idx_purchase_history_medicine ON public.customer_purchase_history_summary(medicine_id);
CREATE INDEX IF NOT EXISTS idx_purchase_history_last_date ON public.customer_purchase_history_summary(last_purchase_date DESC);

-- Function to update purchase history summary after a sale
CREATE OR REPLACE FUNCTION update_customer_purchase_history()
RETURNS TRIGGER AS $$
BEGIN
  -- Update summary when sale_items are created (for completed sales)
  IF TG_OP = 'INSERT' AND EXISTS (
    SELECT 1 FROM public.sales s WHERE s.id = NEW.sale_id AND s.status = 'completed'
  ) THEN
    INSERT INTO public.customer_purchase_history_summary (
      customer_id, medicine_id, total_purchases, total_quantity,
      first_purchase_date, last_purchase_date, updated_at
    )
    SELECT
      s.customer_id,
      NEW.medicine_id,
      1,
      NEW.quantity,
      CURRENT_DATE,
      CURRENT_DATE,
      NOW()
    FROM public.sales s
    WHERE s.id = NEW.sale_id AND s.customer_id IS NOT NULL
    ON CONFLICT (customer_id, medicine_id)
    DO UPDATE SET
      total_purchases = customer_purchase_history_summary.total_purchases + 1,
      total_quantity = customer_purchase_history_summary.total_quantity + NEW.quantity,
      last_purchase_date = CURRENT_DATE,
      updated_at = NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update purchase history on sale_item insert
DROP TRIGGER IF EXISTS trigger_update_purchase_history ON public.sale_items;
CREATE TRIGGER trigger_update_purchase_history
  AFTER INSERT ON public.sale_items
  FOR EACH ROW
  EXECUTE FUNCTION update_customer_purchase_history();
