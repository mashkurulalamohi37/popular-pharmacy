-- Create GRN number sequence if it doesn't exist
CREATE SEQUENCE IF NOT EXISTS grn_number_seq START 1001;

-- Function to generate GRN number
CREATE OR REPLACE FUNCTION public.generate_grn_number()
RETURNS TEXT AS $$
BEGIN
  -- Format: GRN251226001 (GRN + YYMMDD + 3-digit sequence)
  RETURN 'GRN' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(nextval('grn_number_seq')::TEXT, 3, '0');
END;
$$ LANGUAGE plpgsql;

