-- Phase 2: tenant_id on transactional tables + RLS

DO $$
DECLARE
  default_tid UUID;
BEGIN
  SELECT id INTO default_tid FROM public.tenants WHERE slug = 'default' LIMIT 1;
  IF default_tid IS NULL THEN
    RAISE NOTICE 'No default tenant — skip backfill';
    RETURN;
  END IF;

  -- purchase_orders
  IF to_regclass('public.purchase_orders') IS NOT NULL THEN
    ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id);
    UPDATE public.purchase_orders po
    SET tenant_id = l.tenant_id
    FROM public.locations l
    WHERE po.location_id = l.id AND po.tenant_id IS NULL AND l.tenant_id IS NOT NULL;
    UPDATE public.purchase_orders SET tenant_id = default_tid WHERE tenant_id IS NULL;
    CREATE INDEX IF NOT EXISTS idx_purchase_orders_tenant ON public.purchase_orders(tenant_id);
  END IF;

  -- goods_receipt_notes
  IF to_regclass('public.goods_receipt_notes') IS NOT NULL THEN
    ALTER TABLE public.goods_receipt_notes ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id);
    UPDATE public.goods_receipt_notes g
    SET tenant_id = l.tenant_id
    FROM public.locations l
    WHERE g.location_id = l.id AND g.tenant_id IS NULL AND l.tenant_id IS NOT NULL;
    UPDATE public.goods_receipt_notes SET tenant_id = default_tid WHERE tenant_id IS NULL;
    CREATE INDEX IF NOT EXISTS idx_grn_tenant ON public.goods_receipt_notes(tenant_id);
  END IF;

  -- account_transactions
  IF to_regclass('public.account_transactions') IS NOT NULL THEN
    ALTER TABLE public.account_transactions ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id);
    UPDATE public.account_transactions SET tenant_id = default_tid WHERE tenant_id IS NULL;
    CREATE INDEX IF NOT EXISTS idx_account_transactions_tenant ON public.account_transactions(tenant_id);
  END IF;

  -- direct_purchase_orders
  IF to_regclass('public.direct_purchase_orders') IS NOT NULL THEN
    ALTER TABLE public.direct_purchase_orders ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id);
    UPDATE public.direct_purchase_orders SET tenant_id = default_tid WHERE tenant_id IS NULL;
    CREATE INDEX IF NOT EXISTS idx_direct_po_tenant ON public.direct_purchase_orders(tenant_id);
  END IF;
END $$;

-- Stock operation tables (store_id -> locations.tenant_id)
DO $$
DECLARE
  default_tid UUID;
  tbl TEXT;
BEGIN
  SELECT id INTO default_tid FROM public.tenants WHERE slug = 'default' LIMIT 1;
  FOREACH tbl IN ARRAY ARRAY[
    'opening_stock_orders', 'stock_adjustment_orders',
    'transfer_in_orders', 'transfer_out_orders',
    'misc_receive_orders', 'misc_issue_orders',
    'production_out_orders', 'sales_return_orders',
    'purchase_return_orders', 'supplier_return_orders'
  ] LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id)',
        tbl
      );
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'store_id'
      ) THEN
        EXECUTE format(
          'UPDATE public.%I o SET tenant_id = l.tenant_id
           FROM public.locations l
           WHERE o.store_id = l.id AND o.tenant_id IS NULL AND l.tenant_id IS NOT NULL',
          tbl
        );
      END IF;
      EXECUTE format(
        'UPDATE public.%I SET tenant_id = $1 WHERE tenant_id IS NULL',
        tbl
      ) USING default_tid;
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_%I_tenant ON public.%I(tenant_id)',
        tbl, tbl
      );
    END IF;
  END LOOP;
END $$;

-- Requisition master (legacy / new)
DO $$
DECLARE default_tid UUID;
BEGIN
  SELECT id INTO default_tid FROM public.tenants WHERE slug = 'default' LIMIT 1;
  IF to_regclass('public.requisition_master') IS NOT NULL THEN
    ALTER TABLE public.requisition_master ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id);
    UPDATE public.requisition_master SET tenant_id = default_tid WHERE tenant_id IS NULL;
    CREATE INDEX IF NOT EXISTS idx_requisition_master_tenant ON public.requisition_master(tenant_id);
  END IF;
  IF to_regclass('public.requisitions') IS NOT NULL THEN
    ALTER TABLE public.requisitions ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id);
    UPDATE public.requisitions SET tenant_id = default_tid WHERE tenant_id IS NULL;
    CREATE INDEX IF NOT EXISTS idx_requisitions_tenant ON public.requisitions(tenant_id);
  END IF;
END $$;

-- RLS on phase-2 tables
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'purchase_orders', 'goods_receipt_notes', 'account_transactions',
    'opening_stock_orders', 'stock_adjustment_orders',
    'transfer_in_orders', 'transfer_out_orders',
    'misc_receive_orders', 'misc_issue_orders',
    'sales_return_orders', 'purchase_return_orders',
    'requisition_master', 'requisitions'
  ] LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'tenant_id'
       ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', tbl);
      EXECUTE format(
        'CREATE POLICY tenant_isolation ON public.%I FOR ALL
         USING (public.app_tenant_check(tenant_id))
         WITH CHECK (public.app_tenant_check(tenant_id))',
        tbl
      );
    END IF;
  END LOOP;
END $$;
