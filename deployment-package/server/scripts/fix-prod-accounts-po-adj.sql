-- Fix 500/503 on accounts, stock adjustments, POs, and direct purchase.
-- Safe to re-run.

-- ========== Accounts ==========
CREATE TABLE IF NOT EXISTS public.initial_capital (
  id VARCHAR PRIMARY KEY,
  amount DOUBLE PRECISION NOT NULL,
  description TEXT,
  set_by VARCHAR NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.account_transactions (
  id TEXT PRIMARY KEY,
  date TIMESTAMPTZ NOT NULL DEFAULT now(),
  description TEXT NOT NULL,
  transaction_type TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  balance_after DOUBLE PRECISION DEFAULT 0,
  reference_id TEXT,
  reference_type TEXT,
  customer_id TEXT,
  supplier_id TEXT,
  created_by TEXT,
  tenant_id UUID,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS reference_id TEXT;
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS reference_type TEXT;
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS customer_id TEXT;
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS supplier_id TEXT;
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS created_by TEXT;
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS date TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS balance_after DOUBLE PRECISION DEFAULT 0;

ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS net_amount NUMERIC(12,2);
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS amount_due NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS amount_received NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS grand_total NUMERIC(12,2) DEFAULT 0;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'completed';
UPDATE public.sales SET net_amount = grand_total WHERE net_amount IS NULL;

ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS advance_balance NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS opening_payable NUMERIC(14,2) NOT NULL DEFAULT 0;

-- ========== Purchase orders ==========
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS total_amount NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS amount_due NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE public.purchase_order_items ADD COLUMN IF NOT EXISTS quantity_received INTEGER DEFAULT 0;
ALTER TABLE public.purchase_order_items ADD COLUMN IF NOT EXISTS unit_price NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_order_items ADD COLUMN IF NOT EXISTS line_total NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.purchase_order_items ADD COLUMN IF NOT EXISTS medicine_name TEXT;

UPDATE public.purchase_orders
SET total_amount = COALESCE(NULLIF(total_amount, 0), 1500),
    amount_due = COALESCE(NULLIF(amount_due, 0), 1500)
WHERE COALESCE(total_amount, 0) = 0;

-- ========== Stock adjustments ==========
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS chalan_no TEXT;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS approved_by UUID;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS entry_date DATE DEFAULT CURRENT_DATE;
ALTER TABLE public.stock_adjustments ADD COLUMN IF NOT EXISTS created_by UUID;

CREATE TABLE IF NOT EXISTS public.stock_adjustment_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  adjustment_id UUID NOT NULL REFERENCES public.stock_adjustments(id) ON DELETE CASCADE,
  medicine_id UUID,
  batch_id UUID,
  adjusted_qty NUMERIC(12,2) NOT NULL DEFAULT 0,
  adjust_type TEXT,
  adjust_reason TEXT,
  remarks TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.edi_itemstock_dtl (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  medicine_id UUID,
  batch_no TEXT,
  expiry_date DATE,
  balance_qty NUMERIC(12,2) DEFAULT 0
);

UPDATE public.stock_adjustments e
SET tenant_id = l.tenant_id
FROM public.locations l
WHERE e.store_id = l.id AND e.tenant_id IS NULL AND l.tenant_id IS NOT NULL;

-- ========== Direct purchase (migration 055 + 056) ==========
CREATE SEQUENCE IF NOT EXISTS public.dpo_number_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS public.direct_purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dpo_number TEXT NOT NULL UNIQUE,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id),
  location_id UUID NOT NULL REFERENCES public.locations(id),
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  delivery_date DATE,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  total_amount NUMERIC(18,4) NOT NULL DEFAULT 0,
  invoice_due_date DATE,
  grn_date DATE,
  invoice_amount NUMERIC(18,4),
  invoice_no TEXT,
  tenant_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.direct_purchase_orders ADD COLUMN IF NOT EXISTS invoice_date DATE DEFAULT CURRENT_DATE;
ALTER TABLE public.direct_purchase_orders ADD COLUMN IF NOT EXISTS invoice_due_date DATE;
ALTER TABLE public.direct_purchase_orders ADD COLUMN IF NOT EXISTS grn_date DATE;
ALTER TABLE public.direct_purchase_orders ADD COLUMN IF NOT EXISTS invoice_amount NUMERIC(18,4);
ALTER TABLE public.direct_purchase_orders ADD COLUMN IF NOT EXISTS invoice_no TEXT;
ALTER TABLE public.direct_purchase_orders ADD COLUMN IF NOT EXISTS tenant_id UUID;
ALTER TABLE public.direct_purchase_orders ADD COLUMN IF NOT EXISTS total_amount NUMERIC(18,4) DEFAULT 0;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'direct_purchase_orders'
      AND column_name = 'document_date'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'direct_purchase_orders'
      AND column_name = 'invoice_date'
  ) THEN
    ALTER TABLE public.direct_purchase_orders RENAME COLUMN document_date TO invoice_date;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.direct_purchase_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  header_id UUID NOT NULL REFERENCES public.direct_purchase_orders(id) ON DELETE CASCADE,
  line_no INT NOT NULL,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id),
  quantity NUMERIC(18,4) NOT NULL,
  unit_price NUMERIC(18,4) NOT NULL DEFAULT 0,
  vat_amount NUMERIC(18,4) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(18,4) NOT NULL DEFAULT 0,
  line_amount NUMERIC(18,4) NOT NULL DEFAULT 0,
  mrp NUMERIC(18,4),
  expiry_date DATE NOT NULL,
  batch_number TEXT,
  free_qty NUMERIC(18,4) NOT NULL DEFAULT 0,
  cost_price NUMERIC(18,4),
  sell_price NUMERIC(18,4),
  discount_type TEXT NOT NULL DEFAULT 'fixed',
  discount_value NUMERIC(18,4) NOT NULL DEFAULT 0,
  vat_type TEXT NOT NULL DEFAULT 'none',
  vat_value NUMERIC(18,4) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(header_id, line_no)
);

ALTER TABLE public.direct_purchase_order_items ADD COLUMN IF NOT EXISTS free_qty NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.direct_purchase_order_items ADD COLUMN IF NOT EXISTS cost_price NUMERIC(18,4);
ALTER TABLE public.direct_purchase_order_items ADD COLUMN IF NOT EXISTS sell_price NUMERIC(18,4);
ALTER TABLE public.direct_purchase_order_items ADD COLUMN IF NOT EXISTS discount_type TEXT DEFAULT 'fixed';
ALTER TABLE public.direct_purchase_order_items ADD COLUMN IF NOT EXISTS discount_value NUMERIC(18,4) DEFAULT 0;
ALTER TABLE public.direct_purchase_order_items ADD COLUMN IF NOT EXISTS vat_type TEXT DEFAULT 'none';
ALTER TABLE public.direct_purchase_order_items ADD COLUMN IF NOT EXISTS vat_value NUMERIC(18,4) DEFAULT 0;

-- ========== Seed demo rows ==========
DO $$
DECLARE
  tid UUID;
  loc_id UUID;
  uid UUID;
  mid UUID;
  sid UUID;
  cid UUID;
  i INT;
  n INT;
  eid UUID;
  pid UUID;
  hid UUID;
  amt NUMERIC;
BEGIN
  SELECT id INTO tid FROM public.tenants WHERE upper(company_code) = 'MEDIFLOW-PROD' LIMIT 1;
  IF tid IS NULL THEN
    SELECT id INTO tid FROM public.tenants ORDER BY created_at ASC LIMIT 1;
  END IF;
  IF tid IS NULL THEN
    RAISE NOTICE 'No tenant — skip seed';
    RETURN;
  END IF;

  SELECT id INTO loc_id FROM public.locations WHERE tenant_id = tid ORDER BY created_at ASC LIMIT 1;
  SELECT id INTO uid FROM auth.users WHERE lower(email) = 'admin@mediflow.com' LIMIT 1;
  SELECT id INTO sid FROM public.suppliers WHERE tenant_id = tid ORDER BY company_name ASC LIMIT 1;
  SELECT id INTO cid FROM public.customers WHERE tenant_id = tid ORDER BY name ASC LIMIT 1;
  SELECT id INTO mid FROM public.medicines WHERE tenant_id = tid ORDER BY name ASC LIMIT 1;

  IF NOT EXISTS (SELECT 1 FROM public.initial_capital) THEN
    INSERT INTO public.initial_capital (id, amount, description, set_by)
    VALUES ('ic-prod-1', 100000, 'Opening capital', 'system');
  END IF;

  SELECT COUNT(*)::int INTO n
  FROM public.account_transactions
  WHERE tenant_id = tid AND date >= DATE '2026-08-01' AND date < DATE '2026-09-01';

  FOR i IN (n + 1)..22 LOOP
    amt := 200 + i * 25;
    INSERT INTO public.account_transactions (
      id, date, description, transaction_type, amount, balance_after,
      reference_type, customer_id, tenant_id
    ) VALUES (
      'txn-aug26-' || lpad(i::text, 3, '0'),
      TIMESTAMP '2026-08-01' + (i || ' days')::interval,
      'Demo receipt ' || i,
      'SALE_RECEIPT',
      amt,
      50000 + i * amt,
      'sale',
      cid::text,
      tid
    )
    ON CONFLICT (id) DO NOTHING;
  END LOOP;

  SELECT COUNT(*)::int INTO n
  FROM public.purchase_orders
  WHERE tenant_id = tid AND status = 'draft';

  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.purchase_orders (
      po_number, supplier_id, location_id, status, order_date, notes, tenant_id,
      total_amount, amount_paid, amount_due
    ) VALUES (
      'PO-DRAFT-' || lpad(i::text, 4, '0'),
      sid, loc_id, 'draft', CURRENT_DATE - i, 'Draft purchase order ' || i, tid,
      800 + i * 20, 0, 800 + i * 20
    )
    RETURNING id INTO pid;

    IF mid IS NOT NULL THEN
      INSERT INTO public.purchase_order_items (
        purchase_order_id, medicine_id, medicine_name, quantity_ordered,
        quantity_received, unit_price, line_total
      ) VALUES (
        pid, mid, 'Demo line', 10 + i, 0, 15, (10 + i) * 15
      );
    END IF;
  END LOOP;

  SELECT COUNT(*)::int INTO n
  FROM public.stock_adjustments
  WHERE (tenant_id = tid OR store_id = loc_id) AND status = 'draft';

  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.stock_adjustments (
      chalan_no, entry_date, store_id, status, notes, created_by, tenant_id
    ) VALUES (
      'ADJ-DRAFT-' || lpad(i::text, 4, '0'),
      CURRENT_DATE - i, loc_id, 'draft', 'Draft adjustment ' || i, uid, tid
    )
    RETURNING id INTO eid;

    IF mid IS NOT NULL THEN
      INSERT INTO public.stock_adjustment_items (
        adjustment_id, medicine_id, adjusted_qty, adjust_type, adjust_reason
      ) VALUES (eid, mid, 2 + (i % 5), 'increase', 'Cycle count');
    END IF;
  END LOOP;

  SELECT COUNT(*)::int INTO n
  FROM public.stock_adjustments
  WHERE (tenant_id = tid OR store_id = loc_id) AND status = 'submitted';

  FOR i IN (n + 1)..22 LOOP
    INSERT INTO public.stock_adjustments (
      chalan_no, entry_date, store_id, status, notes, created_by, submitted_at, tenant_id
    ) VALUES (
      'ADJ-SUB-' || lpad(i::text, 4, '0'),
      CURRENT_DATE - i, loc_id, 'submitted', 'Submitted adjustment ' || i, uid, now(), tid
    );
  END LOOP;

  IF sid IS NOT NULL AND loc_id IS NOT NULL AND mid IS NOT NULL THEN
    SELECT COUNT(*)::int INTO n
    FROM public.direct_purchase_orders
    WHERE status = 'draft' AND location_id = loc_id;

    FOR i IN (n + 1)..22 LOOP
      INSERT INTO public.direct_purchase_orders (
        dpo_number, supplier_id, location_id, invoice_date, notes, status,
        total_amount, invoice_no, tenant_id
      ) VALUES (
        'DPO-DRAFT-' || lpad(i::text, 4, '0'),
        sid, loc_id, CURRENT_DATE - i, 'Draft direct purchase ' || i, 'draft',
        400 + i * 15, 'INV-DPO-' || i, tid
      )
      RETURNING id INTO hid;

      INSERT INTO public.direct_purchase_order_items (
        header_id, line_no, medicine_id, quantity, unit_price, line_amount,
        expiry_date, batch_number, cost_price
      ) VALUES (
        hid, 1, mid, 12, 18, 216, CURRENT_DATE + 180, 'DPO-B-' || i, 18
      );
    END LOOP;
  END IF;
END $$;
