-- Hospital / external prescription integration (scan ID at POS, future API sync)

ALTER TABLE public.prescriptions
  ADD COLUMN IF NOT EXISTS external_prescription_id TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS integration_metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_prescriptions_external_id_tenant
  ON public.prescriptions(tenant_id, external_prescription_id)
  WHERE external_prescription_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_prescriptions_number_search
  ON public.prescriptions(tenant_id, prescription_number);

COMMENT ON COLUMN public.prescriptions.external_prescription_id IS
  'Hospital or partner system Rx ID (barcode/QR at POS)';
COMMENT ON COLUMN public.prescriptions.source IS
  'manual | ocr | hospital_api | pos';
COMMENT ON COLUMN public.prescriptions.integration_metadata IS
  'Opaque partner payload; not exposed to other tenants';
