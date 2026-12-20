-- Fix /api/stock/opening 500 (missing columns) and seed 22 draft chalans.
-- Safe to re-run.

CREATE TABLE IF NOT EXISTS public.opening_stock_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chalan_no TEXT,
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  store_id UUID NOT NULL REFERENCES public.locations(id),
  status TEXT NOT NULL DEFAULT 'draft',
  notes TEXT,
  created_by UUID,
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  approved_by UUID,
  tenant_id UUID,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.opening_stock_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id UUID NOT NULL REFERENCES public.opening_stock_entries(id) ON DELETE CASCADE,
  medicine_id UUID,
  batch_number TEXT,
  expiry_date DATE,
  mrp NUMERIC(12,2) DEFAULT 0,
  trade_price NUMERIC(12,2) DEFAULT 0,
  current_stock INTEGER DEFAULT 0,
  quantity INTEGER NOT NULL,
  au TEXT,
  category TEXT,
  pack_quantity INTEGER,
  pack_size TEXT,
  supplier_id UUID,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS chalan_no TEXT;
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS entry_date DATE DEFAULT CURRENT_DATE;
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS store_id UUID;
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'draft';
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS created_by UUID;
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS approved_by UUID;
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.opening_stock_entries ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS medicine_id UUID;
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS batch_number TEXT;
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS expiry_date DATE;
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS mrp NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS trade_price NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS cost_price NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS current_stock INTEGER DEFAULT 0;
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS quantity INTEGER;
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS au TEXT;
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS category TEXT;
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS pack_quantity INTEGER;
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS pack_size TEXT;
ALTER TABLE public.opening_stock_items ADD COLUMN IF NOT EXISTS supplier_id UUID;

-- If an older schema only has cost_price, copy it into trade_price.
UPDATE public.opening_stock_items
SET trade_price = cost_price
WHERE trade_price IS NULL AND cost_price IS NOT NULL;

UPDATE public.opening_stock_entries e
SET tenant_id = l.tenant_id
FROM public.locations l
WHERE e.store_id = l.id AND e.tenant_id IS NULL AND l.tenant_id IS NOT NULL;

DO $$
DECLARE
  tid UUID;
  loc_id UUID;
  uid UUID;
  mid UUID;
  sid UUID;
  i INT;
  eid UUID;
  draft_n INT;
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

  SELECT id INTO loc_id FROM public.locations WHERE tenant_id = tid ORDER BY created_at ASC LIMIT 1;
  IF loc_id IS NULL THEN
    INSERT INTO public.locations (name, address, phone, is_active, tenant_id)
    VALUES ('Main Store', 'Dhaka', '01710000000', true, tid)
    RETURNING id INTO loc_id;
  END IF;

  SELECT id INTO uid FROM auth.users WHERE lower(email) = 'admin@mediflow.com' LIMIT 1;
  IF uid IS NULL THEN
    SELECT id INTO uid FROM auth.users ORDER BY created_at ASC LIMIT 1;
  END IF;

  SELECT COUNT(*)::int INTO draft_n
  FROM public.opening_stock_entries e
  WHERE e.status = 'draft'
    AND (e.tenant_id = tid OR e.store_id = loc_id);

  FOR i IN (draft_n + 1)..22 LOOP
    INSERT INTO public.opening_stock_entries (
      chalan_no, entry_date, store_id, status, notes, created_by, tenant_id
    ) VALUES (
      'OS-DRAFT-' || lpad(i::text, 4, '0'),
      CURRENT_DATE - i,
      loc_id,
      'draft',
      'Draft opening stock ' || i,
      uid,
      tid
    )
    RETURNING id INTO eid;

    SELECT id INTO mid
    FROM public.medicines
    WHERE tenant_id = tid
    ORDER BY name
    OFFSET ((i - 1) % GREATEST((SELECT COUNT(*) FROM public.medicines WHERE tenant_id = tid), 1))
    LIMIT 1;

    SELECT id INTO sid
    FROM public.suppliers
    WHERE tenant_id = tid
    ORDER BY company_name
    OFFSET ((i - 1) % GREATEST((SELECT COUNT(*) FROM public.suppliers WHERE tenant_id = tid), 1))
    LIMIT 1;

    IF mid IS NOT NULL THEN
      INSERT INTO public.opening_stock_items (
        entry_id, medicine_id, batch_number, expiry_date, mrp, trade_price,
        current_stock, quantity, au, category, pack_quantity, pack_size, supplier_id
      ) VALUES (
        eid, mid, 'OB-D-' || i, CURRENT_DATE + 180, 20 + i, 12 + i,
        0, 40 + i, 'Pcs', 'MEDICINE', 1, '1x10', sid
      );
    END IF;
  END LOOP;
END $$;
