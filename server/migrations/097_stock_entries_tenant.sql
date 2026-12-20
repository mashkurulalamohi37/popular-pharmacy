-- Opening stock & stock adjustments: tenant_id via store (locations)

DO $$
DECLARE
  default_tid UUID;
  tbl TEXT;
BEGIN
  SELECT id INTO default_tid FROM public.tenants WHERE slug = 'default' LIMIT 1;

  FOREACH tbl IN ARRAY ARRAY['opening_stock_entries', 'stock_adjustments'] LOOP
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
      IF default_tid IS NOT NULL THEN
        EXECUTE format(
          'UPDATE public.%I SET tenant_id = $1 WHERE tenant_id IS NULL',
          tbl
        ) USING default_tid;
      END IF;
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_%I_tenant ON public.%I(tenant_id)',
        tbl, tbl
      );
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['opening_stock_entries', 'stock_adjustments'] LOOP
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
