-- Supplier / purchase return approve inserts movement_type supplier_return | purchase_return.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type t WHERE t.typname = 'movement_type' AND t.typtype = 'e') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movement_type' AND e.enumlabel = 'supplier_return'
    ) THEN
      ALTER TYPE public.movement_type ADD VALUE 'supplier_return';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movement_type' AND e.enumlabel = 'purchase_return'
    ) THEN
      ALTER TYPE public.movement_type ADD VALUE 'purchase_return';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_type t WHERE t.typname = 'movementtype' AND t.typtype = 'e') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movementtype' AND e.enumlabel = 'supplier_return'
    ) THEN
      ALTER TYPE public.movementtype ADD VALUE 'supplier_return';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movementtype' AND e.enumlabel = 'purchase_return'
    ) THEN
      ALTER TYPE public.movementtype ADD VALUE 'purchase_return';
    END IF;
  END IF;
END $$;
