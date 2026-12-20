-- Sync barcodes from medicines table to edi_itemstock and edi_itemstock_dtl tables
-- This ensures barcode consistency across all tables

-- Update edi_itemstock with barcode from medicines
UPDATE public.edi_itemstock eis
SET item_barcode = m.barcode
FROM public.medicines m
WHERE eis.item_pk_no = m.item_pk_no
AND m.barcode IS NOT NULL
AND (eis.item_barcode IS NULL OR eis.item_barcode != m.barcode);

-- Update edi_itemstock_dtl with barcode from medicines
UPDATE public.edi_itemstock_dtl eisd
SET item_barcode = m.barcode
FROM public.medicines m
WHERE eisd.item_pk_no = m.item_pk_no
AND m.barcode IS NOT NULL
AND (eisd.item_barcode IS NULL OR eisd.item_barcode != m.barcode);

-- Create function to sync barcode when medicine is updated
CREATE OR REPLACE FUNCTION sync_medicine_barcode_to_edi_tables()
RETURNS TRIGGER AS $$
BEGIN
    -- Update edi_itemstock
    UPDATE public.edi_itemstock
    SET item_barcode = NEW.barcode
    WHERE item_pk_no = NEW.item_pk_no
    AND (item_barcode IS NULL OR item_barcode != NEW.barcode);
    
    -- Update edi_itemstock_dtl
    UPDATE public.edi_itemstock_dtl
    SET item_barcode = NEW.barcode
    WHERE item_pk_no = NEW.item_pk_no
    AND (item_barcode IS NULL OR item_barcode != NEW.barcode);
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to sync barcode on medicine update
DROP TRIGGER IF EXISTS trg_sync_medicine_barcode ON public.medicines;
CREATE TRIGGER trg_sync_medicine_barcode
AFTER UPDATE OF barcode ON public.medicines
FOR EACH ROW
WHEN (OLD.barcode IS DISTINCT FROM NEW.barcode)
EXECUTE FUNCTION sync_medicine_barcode_to_edi_tables();

-- Also sync on insert (when item_pk_no is set)
CREATE OR REPLACE FUNCTION sync_medicine_barcode_on_insert()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.item_pk_no IS NOT NULL AND NEW.barcode IS NOT NULL THEN
        -- Update edi_itemstock
        UPDATE public.edi_itemstock
        SET item_barcode = NEW.barcode
        WHERE item_pk_no = NEW.item_pk_no
        AND (item_barcode IS NULL OR item_barcode != NEW.barcode);
        
        -- Update edi_itemstock_dtl
        UPDATE public.edi_itemstock_dtl
        SET item_barcode = NEW.barcode
        WHERE item_pk_no = NEW.item_pk_no
        AND (item_barcode IS NULL OR item_barcode != NEW.barcode);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_medicine_barcode_insert ON public.medicines;
CREATE TRIGGER trg_sync_medicine_barcode_insert
AFTER INSERT OR UPDATE OF item_pk_no, barcode ON public.medicines
FOR EACH ROW
WHEN (NEW.item_pk_no IS NOT NULL AND NEW.barcode IS NOT NULL)
EXECUTE FUNCTION sync_medicine_barcode_on_insert();

