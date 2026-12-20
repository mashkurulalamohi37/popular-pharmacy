-- Create inventory batches + reminder tables and seed 22+ rows.
-- Safe to re-run.

CREATE TABLE IF NOT EXISTS public.batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  medicine_id UUID REFERENCES public.medicines(id) ON DELETE CASCADE,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  batch_number TEXT NOT NULL,
  expiry_date DATE,
  quantity NUMERIC(12,2) NOT NULL DEFAULT 0,
  mrp NUMERIC(12,2) DEFAULT 0,
  trade_price NUMERIC(12,2) DEFAULT 0,
  cost_price NUMERIC(12,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.batches ADD COLUMN IF NOT EXISTS medicine_id UUID;
ALTER TABLE public.batches ADD COLUMN IF NOT EXISTS location_id UUID;
ALTER TABLE public.batches ADD COLUMN IF NOT EXISTS batch_number TEXT;
ALTER TABLE public.batches ADD COLUMN IF NOT EXISTS expiry_date DATE;
ALTER TABLE public.batches ADD COLUMN IF NOT EXISTS quantity NUMERIC(12,2);
ALTER TABLE public.batches ADD COLUMN IF NOT EXISTS mrp NUMERIC(12,2);
ALTER TABLE public.batches ADD COLUMN IF NOT EXISTS trade_price NUMERIC(12,2);
ALTER TABLE public.batches ADD COLUMN IF NOT EXISTS cost_price NUMERIC(12,2);

CREATE TABLE IF NOT EXISTS public.customer_purchase_patterns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
  pattern_type TEXT NOT NULL DEFAULT 'monthly',
  interval_days INTEGER DEFAULT 30,
  last_purchase_date DATE,
  expected_next_purchase_date DATE,
  purchase_count INTEGER DEFAULT 0,
  confidence_score NUMERIC(5,2) DEFAULT 80,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(customer_id, medicine_id)
);

CREATE TABLE IF NOT EXISTS public.customer_reminder_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pattern_id UUID NOT NULL REFERENCES public.customer_purchase_patterns(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
  reminder_type TEXT NOT NULL DEFAULT 'whatsapp',
  days_before INTEGER NOT NULL DEFAULT 2,
  preferred_time TIME DEFAULT '10:00:00',
  message_template TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_reminder_sent_at TIMESTAMPTZ,
  next_reminder_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customer_reminder_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES public.customer_reminder_schedules(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE CASCADE,
  notification_type TEXT NOT NULL DEFAULT 'whatsapp',
  message_sent TEXT NOT NULL,
  recipient_phone TEXT,
  recipient_email TEXT,
  status TEXT NOT NULL DEFAULT 'sent',
  response_received TEXT,
  response_received_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ DEFAULT now(),
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.customer_reminder_notifications ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS advance_balance NUMERIC(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS opening_payable NUMERIC(14, 2) NOT NULL DEFAULT 0;

DO $$
DECLARE
  tid UUID;
  loc RECORD;
  med RECORD;
  meds UUID[];
  custs UUID[];
  mid UUID;
  cid UUID;
  i INT;
  n_med INT;
  n_cust INT;
  batch_no TEXT;
  pat_id UUID;
  sch_id UUID;
  loc_id UUID;
BEGIN
  SELECT id INTO tid FROM public.tenants WHERE upper(company_code) = 'MEDIFLOW-PROD' LIMIT 1;
  IF tid IS NULL THEN
    SELECT id INTO tid FROM public.tenants WHERE slug = 'default' LIMIT 1;
  END IF;
  IF tid IS NULL THEN
    SELECT id INTO tid FROM public.tenants ORDER BY created_at ASC LIMIT 1;
  END IF;
  IF tid IS NULL THEN
    RAISE NOTICE 'No tenant — skip seed';
    RETURN;
  END IF;

  UPDATE public.medicines SET tenant_id = tid WHERE tenant_id IS NULL;
  UPDATE public.locations SET tenant_id = tid, is_active = COALESCE(is_active, true) WHERE tenant_id IS NULL;
  UPDATE public.customers SET tenant_id = tid WHERE tenant_id IS NULL;

  IF NOT EXISTS (SELECT 1 FROM public.locations WHERE tenant_id = tid) THEN
    INSERT INTO public.locations (name, address, phone, is_active, tenant_id)
    VALUES ('Main Store', 'Dhaka', '01710000000', true, tid);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.medicines WHERE tenant_id = tid) THEN
    FOR i IN 1..22 LOOP
      INSERT INTO public.medicines (
        name, generic_name, barcode, item_code, category, unit, uom_name,
        is_active, approved, tenant_id, trade_price, mrp, sell_price, unit_price
      ) VALUES (
        'Demo Medicine ' || i, 'Generic ' || i, '890' || lpad(i::text, 7, '0'),
        'ITM' || lpad(i::text, 4, '0'), 'MEDICINE', 'Box', 'Pcs',
        true, true, tid, 12 + i, 18 + i, 18 + i, 12 + i
      );
    END LOOP;
  ELSE
    UPDATE public.medicines
    SET is_active = true, approved = true
    WHERE tenant_id = tid AND (is_active IS NOT TRUE OR approved IS NOT TRUE);
  END IF;

  -- One in-stock batch per medicine on every store (qty 80+)
  FOR med IN SELECT id FROM public.medicines WHERE tenant_id = tid LOOP
    FOR loc IN SELECT id FROM public.locations WHERE tenant_id = tid LOOP
      batch_no := 'STK-' || substr(med.id::text, 1, 8) || '-' || substr(loc.id::text, 1, 8);
      IF EXISTS (SELECT 1 FROM public.batches b WHERE b.batch_number = batch_no) THEN
        UPDATE public.batches
        SET quantity = GREATEST(COALESCE(quantity, 0), 120),
            mrp = GREATEST(COALESCE(mrp, 0), 25),
            trade_price = GREATEST(COALESCE(trade_price, 0), 15),
            expiry_date = COALESCE(expiry_date, CURRENT_DATE + 180),
            updated_at = NOW()
        WHERE batch_number = batch_no;
      ELSE
        INSERT INTO public.batches (
          medicine_id, location_id, batch_number, expiry_date, quantity, mrp, trade_price, cost_price
        ) VALUES (
          med.id, loc.id, batch_no, CURRENT_DATE + 180, 120, 25, 15, 12
        );
      END IF;
    END LOOP;
  END LOOP;

  UPDATE public.batches SET quantity = GREATEST(COALESCE(quantity, 0), 80)
  WHERE quantity IS NULL OR quantity <= 0;

  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[]) INTO meds
  FROM (SELECT id FROM public.medicines WHERE tenant_id = tid ORDER BY name LIMIT 22) x;
  SELECT COALESCE(array_agg(id), ARRAY[]::uuid[]) INTO custs
  FROM (SELECT id FROM public.customers WHERE tenant_id = tid ORDER BY name LIMIT 22) x;

  n_med := COALESCE(array_length(meds, 1), 0);
  n_cust := COALESCE(array_length(custs, 1), 0);

  IF n_med = 0 THEN
    RETURN;
  END IF;

  IF n_cust = 0 THEN
    RETURN;
  END IF;

  FOR i IN 1..22 LOOP
    cid := custs[((i - 1) % n_cust) + 1];
    mid := meds[((i - 1) % n_med) + 1];

    INSERT INTO public.customer_purchase_patterns (
      customer_id, medicine_id, pattern_type, interval_days,
      last_purchase_date, expected_next_purchase_date, purchase_count, confidence_score, is_active
    )
    VALUES (cid, mid, CASE WHEN i % 3 = 0 THEN 'weekly' ELSE 'monthly' END, 7 + i,
            CURRENT_DATE - (i * 3), CURRENT_DATE + i, 3 + i, 70 + (i % 20), TRUE)
    ON CONFLICT (customer_id, medicine_id) DO UPDATE
      SET is_active = TRUE, updated_at = NOW()
    RETURNING id INTO pat_id;

    IF pat_id IS NULL THEN
      SELECT id INTO pat_id FROM public.customer_purchase_patterns
      WHERE customer_id = cid AND medicine_id = mid;
    END IF;

    SELECT id INTO sch_id FROM public.customer_reminder_schedules
    WHERE customer_id = cid AND medicine_id = mid
    LIMIT 1;

    IF sch_id IS NULL THEN
      INSERT INTO public.customer_reminder_schedules (
        pattern_id, customer_id, medicine_id, reminder_type, days_before,
        message_template, is_active, next_reminder_at
      ) VALUES (
        pat_id, cid, mid, 'whatsapp', 2,
        'Time to refill your medicine', TRUE,
        NOW() + (i || ' days')::interval
      ) RETURNING id INTO sch_id;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.customer_reminder_notifications n
      WHERE n.schedule_id = sch_id AND n.message_sent = 'Demo refill reminder ' || i::text
    ) THEN
      INSERT INTO public.customer_reminder_notifications (
        schedule_id, customer_id, medicine_id, notification_type, message_sent,
        recipient_phone, status, sent_at, delivered_at
      ) VALUES (
        sch_id, cid, mid, 'whatsapp', 'Demo refill reminder ' || i::text,
        '01710000000', 'sent', NOW() - (i || ' hours')::interval, NOW() - (i || ' hours')::interval
      );
    END IF;
  END LOOP;
END $$;
