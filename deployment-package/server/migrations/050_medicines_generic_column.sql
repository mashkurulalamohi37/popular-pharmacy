-- Mirror 012_extend_medicines_table.sql: legacy DBs may lack `generic` while API expects it.

ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS generic TEXT;

UPDATE public.medicines SET generic = generic_name WHERE generic IS NULL AND generic_name IS NOT NULL;
