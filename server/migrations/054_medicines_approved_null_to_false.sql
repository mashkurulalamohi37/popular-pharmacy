-- Pending list uses `approved IS NOT TRUE`; normalize legacy NULL to explicit false for clarity.

UPDATE public.medicines SET approved = false WHERE approved IS NULL;
