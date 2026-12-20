-- Add status and workflow columns to goods_receipt_notes table
ALTER TABLE public.goods_receipt_notes 
ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'draft',
ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES auth.users(id),
ADD COLUMN IF NOT EXISTS challan_no TEXT;

-- Add index for status
CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_status 
ON public.goods_receipt_notes(status);

-- Add index for challan_no
CREATE INDEX IF NOT EXISTS idx_goods_receipt_notes_challan_no 
ON public.goods_receipt_notes(challan_no);

-- Add comment
COMMENT ON COLUMN public.goods_receipt_notes.status IS 'Status: draft, submitted, approved';
COMMENT ON COLUMN public.goods_receipt_notes.challan_no IS 'Challan number for the GRN';

