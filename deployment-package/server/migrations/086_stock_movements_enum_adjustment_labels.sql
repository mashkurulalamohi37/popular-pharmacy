-- stock_movements.movement_type: approve stock adjustment inserts adjustment_positive / adjustment_negative.
-- Older databases only had e.g. sales_return added (072); extend enum when missing.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_type t
    WHERE t.typname = 'movement_type' AND t.typtype = 'e'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movement_type' AND e.enumlabel = 'adjustment_positive'
    ) THEN
      ALTER TYPE public.movement_type ADD VALUE 'adjustment_positive';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movement_type' AND e.enumlabel = 'adjustment_negative'
    ) THEN
      ALTER TYPE public.movement_type ADD VALUE 'adjustment_negative';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_type t
    WHERE t.typname = 'movementtype' AND t.typtype = 'e'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movementtype' AND e.enumlabel = 'adjustment_positive'
    ) THEN
      ALTER TYPE public.movementtype ADD VALUE 'adjustment_positive';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movementtype' AND e.enumlabel = 'adjustment_negative'
    ) THEN
      ALTER TYPE public.movementtype ADD VALUE 'adjustment_negative';
    END IF;
  END IF;
END $$;
