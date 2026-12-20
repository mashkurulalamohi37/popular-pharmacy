-- Migration: Create Reminders Tables
-- Creates tables for customer purchase reminders

-- Reminder Schedules Table
CREATE TABLE IF NOT EXISTS public.reminder_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  medicine_id UUID REFERENCES public.medicines(id),
  schedule_type TEXT NOT NULL, -- daily, weekly, monthly, custom
  frequency_days INTEGER, -- for custom schedules
  next_reminder_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', -- active, paused, completed
  notes TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reminder_schedules_customer ON public.reminder_schedules(customer_id);
CREATE INDEX IF NOT EXISTS idx_reminder_schedules_status ON public.reminder_schedules(status);
CREATE INDEX IF NOT EXISTS idx_reminder_schedules_next_date ON public.reminder_schedules(next_reminder_date);

-- Reminder Notifications Table
CREATE TABLE IF NOT EXISTS public.reminder_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID REFERENCES public.reminder_schedules(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  notification_type TEXT NOT NULL, -- sms, email, push
  status TEXT NOT NULL DEFAULT 'pending', -- pending, sent, failed
  sent_at TIMESTAMPTZ,
  message TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reminder_notifications_schedule ON public.reminder_notifications(schedule_id);
CREATE INDEX IF NOT EXISTS idx_reminder_notifications_customer ON public.reminder_notifications(customer_id);
CREATE INDEX IF NOT EXISTS idx_reminder_notifications_status ON public.reminder_notifications(status);

-- Purchase Patterns Table (for analytics)
CREATE TABLE IF NOT EXISTS public.purchase_patterns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  medicine_id UUID REFERENCES public.medicines(id),
  pattern_type TEXT NOT NULL, -- regular, seasonal, occasional
  frequency_days INTEGER,
  last_purchase_date DATE,
  next_expected_date DATE,
  confidence_score DECIMAL(5,2), -- 0-100
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_purchase_patterns_customer ON public.purchase_patterns(customer_id);
CREATE INDEX IF NOT EXISTS idx_purchase_patterns_medicine ON public.purchase_patterns(medicine_id);
