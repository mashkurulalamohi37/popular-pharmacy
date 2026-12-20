-- POS inserts fail if this function/sequence are missing (fresh DBs or partial migrations).
CREATE SEQUENCE IF NOT EXISTS public.invoice_sequence START 1;

CREATE OR REPLACE FUNCTION public.generate_invoice_number()
RETURNS TEXT AS $$
DECLARE
  invoice_num TEXT;
BEGIN
  invoice_num := 'INV-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('public.invoice_sequence')::text, 6, '0');
  RETURN invoice_num;
END;
$$ LANGUAGE plpgsql;
