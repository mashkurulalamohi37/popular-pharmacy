-- Customer portal: link customers to auth users, in-app reminder read tracking, customer role

-- Add customer to user_roles.role enum when the column uses a PostgreSQL enum
DO $$
DECLARE
  enum_typname text;
BEGIN
  SELECT t.typname INTO enum_typname
  FROM pg_attribute a
  JOIN pg_type t ON a.atttypid = t.oid
  WHERE a.attrelid = 'public.user_roles'::regclass
    AND a.attname = 'role'
    AND t.typtype = 'e';

  IF enum_typname IS NULL THEN
    RAISE NOTICE 'user_roles.role is not an enum — customer role stored as text label';
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = enum_typname AND lower(e.enumlabel) = 'customer'
  ) THEN
    EXECUTE format('ALTER TYPE public.%I ADD VALUE %L', enum_typname, 'customer');
  END IF;
END $$;

-- Link master customer record to login account
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_user_id
  ON public.customers(user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_customers_email_lower
  ON public.customers(lower(email))
  WHERE email IS NOT NULL AND email <> '';

-- In-app notification read state for customer reminder notifications
ALTER TABLE public.customer_reminder_notifications
  ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS in_app_visible BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_reminder_notifications_unread
  ON public.customer_reminder_notifications(customer_id, read_at)
  WHERE read_at IS NULL AND in_app_visible = TRUE;
