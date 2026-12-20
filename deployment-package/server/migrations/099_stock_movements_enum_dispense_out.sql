-- Allow prescription dispense lines in stock_movements audit trail.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type t WHERE t.typname = 'movement_type' AND t.typtype = 'e') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'movement_type' AND e.enumlabel = 'dispense_out'
    ) THEN
      ALTER TYPE public.movement_type ADD VALUE 'dispense_out';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_type t WHERE t.typname = 'movementtype' AND t.typtype = 'e') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'movementtype' AND e.enumlabel = 'dispense_out'
    ) THEN
      ALTER TYPE public.movementtype ADD VALUE 'dispense_out';
    END IF;
  END IF;
END $$;
