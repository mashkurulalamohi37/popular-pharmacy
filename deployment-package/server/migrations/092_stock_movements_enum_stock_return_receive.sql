-- Stock return receive approve inserts stock_movements with movement_type = 'stock_return_receive'.
-- Migration 062 added movement_type only; many DBs use enum public.movementtype (no underscore).

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type t WHERE t.typname = 'movement_type' AND t.typtype = 'e') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movement_type' AND e.enumlabel = 'stock_return_receive'
    ) THEN
      ALTER TYPE public.movement_type ADD VALUE 'stock_return_receive';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_type t WHERE t.typname = 'movementtype' AND t.typtype = 'e') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'movementtype' AND e.enumlabel = 'stock_return_receive'
    ) THEN
      ALTER TYPE public.movementtype ADD VALUE 'stock_return_receive';
    END IF;
  END IF;
END $$;
