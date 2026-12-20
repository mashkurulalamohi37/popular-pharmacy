-- Fix function search path for all functions
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER 
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_grn_number()
RETURNS TEXT 
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RETURN 'GRN-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' || LPAD(nextval('grn_number_seq')::TEXT, 4, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_prescription_number()
RETURNS TEXT 
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RETURN 'RX-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' || LPAD(nextval('prescription_number_seq')::TEXT, 4, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_po_number()
RETURNS TEXT 
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RETURN 'PO-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' || LPAD(nextval('po_number_seq')::TEXT, 4, '0');
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_transfer_number()
RETURNS TEXT 
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RETURN 'TR-' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || '-' || LPAD(nextval('transfer_number_seq')::TEXT, 4, '0');
END;
$$;