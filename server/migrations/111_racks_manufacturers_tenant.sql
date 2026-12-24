-- Isolate rack and manufacturer masters per tenant.

ALTER TABLE public.racks ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;
ALTER TABLE public.pharma_manufacturers ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE;

UPDATE public.racks
SET tenant_id = COALESCE(
  (SELECT id FROM public.tenants WHERE slug = 'default' LIMIT 1),
  (SELECT id FROM public.tenants ORDER BY created_at ASC LIMIT 1)
)
WHERE tenant_id IS NULL;

UPDATE public.pharma_manufacturers
SET tenant_id = COALESCE(
  (SELECT id FROM public.tenants WHERE slug = 'default' LIMIT 1),
  (SELECT id FROM public.tenants ORDER BY created_at ASC LIMIT 1)
)
WHERE tenant_id IS NULL;

DROP INDEX IF EXISTS public.idx_racks_name_lower;
DROP INDEX IF EXISTS public.idx_pharma_manufacturers_name_lower;

CREATE UNIQUE INDEX IF NOT EXISTS idx_racks_tenant_name_lower
  ON public.racks (tenant_id, lower(trim(name)));

CREATE UNIQUE INDEX IF NOT EXISTS idx_pharma_manufacturers_tenant_name_lower
  ON public.pharma_manufacturers (tenant_id, lower(trim(name)));

CREATE INDEX IF NOT EXISTS idx_racks_tenant ON public.racks(tenant_id);
CREATE INDEX IF NOT EXISTS idx_pharma_manufacturers_tenant ON public.pharma_manufacturers(tenant_id);
