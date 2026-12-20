-- Link requisition header to auth.users (legacy int columns au_entry_by / submit_by kept).
ALTER TABLE public.edih_requisition_master
  ADD COLUMN IF NOT EXISTS entry_by_user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS submit_by_user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_edih_requisition_master_entry_by_user_id
  ON public.edih_requisition_master(entry_by_user_id);

CREATE INDEX IF NOT EXISTS idx_edih_requisition_master_submit_by_user_id
  ON public.edih_requisition_master(submit_by_user_id);
