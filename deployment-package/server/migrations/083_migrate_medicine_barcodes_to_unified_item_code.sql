-- One-shot data migration: align public.medicines barcode / item_code with unified dosage encoding
-- (same rules as GET /inventory/generate-barcode: 9-char codes, dosage segment from dosage_forms.unified_numeric_code).
--
-- - Uses dosage_forms when medicines.dosage_form matches an active row by name (case-insensitive, trimmed).
-- - If there is no match but barcode/item_code looks like legacy M + 2-digit old segment + 5 or 6 digits,
--   infers unified code from the old segment (01→Tab/9 … 10→Powder/18, 99→Other, 00→Other) and backfills dosage_form.
-- - Skips rows that already have a valid code for their resolved unified code (only syncs item_code if it differs).
-- - Re-syncs edi_itemstock / edi_itemstock_dtl item_barcode from medicines (idempotent, matches 032).

DO $migrate$
DECLARE
  r RECORD;
  u int;
  dp text;
  sw int;
  st int;
  bx text;
  ic text;
  ptn text;
  mx bigint;
  nxt bigint;
  nc text;
  mx_cap bigint;
  n_sync_item int := 0;
  n_new_code int := 0;
  valid_b boolean;
  new_df text;
BEGIN
  FOR r IN
    WITH m2 AS (
      SELECT
        m.id,
        m.barcode,
        m.item_code,
        m.dosage_form,
        COALESCE(NULLIF(TRIM(m.barcode), ''), NULLIF(TRIM(m.item_code), ''), '') AS bx,
        d.unified_numeric_code AS d_uni,
        d.id AS d_id
      FROM public.medicines m
      LEFT JOIN public.dosage_forms d
        ON LOWER(TRIM(m.dosage_form)) = LOWER(TRIM(d.name))
       AND COALESCE(d.status, 1) = 1
    )
    SELECT
      m2.id,
      m2.barcode,
      m2.item_code,
      m2.dosage_form,
      m2.bx,
      COALESCE(
        m2.d_uni::int,
        CASE
          WHEN m2.d_id IS NULL
           AND (
             m2.bx ~ '^M[0-9]{2}[0-9]{5}$'
             OR m2.bx ~ '^M[0-9]{2}[0-9]{6}$'
           )
          THEN (
            CASE SUBSTRING(m2.bx FROM 2 FOR 2)
              WHEN '01' THEN 9
              WHEN '02' THEN 10
              WHEN '03' THEN 11
              WHEN '04' THEN 12
              WHEN '05' THEN 13
              WHEN '06' THEN 14
              WHEN '07' THEN 15
              WHEN '08' THEN 16
              WHEN '09' THEN 17
              WHEN '10' THEN 18
              WHEN '99' THEN 99
              WHEN '00' THEN 99
              ELSE NULL
            END
          )
        END
      ) AS u_code,
      CASE
        WHEN m2.d_id IS NULL
         AND (
           m2.bx ~ '^M[0-9]{2}[0-9]{5}$'
           OR m2.bx ~ '^M[0-9]{2}[0-9]{6}$'
         )
        THEN (
          CASE SUBSTRING(m2.bx FROM 2 FOR 2)
            WHEN '01' THEN 'Tab'
            WHEN '02' THEN 'Cap'
            WHEN '03' THEN 'Inj'
            WHEN '04' THEN 'Syr'
            WHEN '05' THEN 'Drops'
            WHEN '06' THEN 'Oint'
            WHEN '07' THEN 'Cream'
            WHEN '08' THEN 'Gel'
            WHEN '09' THEN 'Lotion'
            WHEN '10' THEN 'Powder'
            WHEN '99' THEN 'Other'
            WHEN '00' THEN 'Other'
            ELSE NULL
          END
        )
      END AS inferred_df_name
    FROM m2
    WHERE COALESCE(
      m2.d_uni::int,
      CASE
        WHEN m2.d_id IS NULL
         AND (
           m2.bx ~ '^M[0-9]{2}[0-9]{5}$'
           OR m2.bx ~ '^M[0-9]{2}[0-9]{6}$'
         )
        THEN (
          CASE SUBSTRING(m2.bx FROM 2 FOR 2)
            WHEN '01' THEN 9
            WHEN '02' THEN 10
            WHEN '03' THEN 11
            WHEN '04' THEN 12
            WHEN '05' THEN 13
            WHEN '06' THEN 14
            WHEN '07' THEN 15
            WHEN '08' THEN 16
            WHEN '09' THEN 17
            WHEN '10' THEN 18
            WHEN '99' THEN 99
            WHEN '00' THEN 99
            ELSE NULL
          END
        )
      END
    ) IS NOT NULL
    ORDER BY u_code, m2.id
  LOOP
    u := r.u_code::int;
    IF u <= 99 THEN
      dp := LPAD(u::text, 2, '0');
      sw := 7;
    ELSE
      dp := u::text;
      sw := 9 - LENGTH(dp);
      IF sw < 1 OR LENGTH(dp) >= 9 THEN
        CONTINUE;
      END IF;
    END IF;

    bx := COALESCE(NULLIF(TRIM(r.barcode), ''), '');
    ic := COALESCE(NULLIF(TRIM(r.item_code), ''), '');

    valid_b := bx <> ''
      AND LENGTH(bx) = LENGTH(dp) + sw
      AND LEFT(bx, LENGTH(dp)) = dp
      AND SUBSTRING(bx FROM LENGTH(dp) + 1) ~ ('^[0-9]{' || sw::text || '}$');

    IF valid_b AND ic = bx THEN
      CONTINUE;
    END IF;

    IF valid_b AND ic IS DISTINCT FROM bx THEN
      UPDATE public.medicines
      SET item_code = bx,
          updated_at = now()
      WHERE id = r.id;
      n_sync_item := n_sync_item + 1;
      CONTINUE;
    END IF;

    IF valid_b AND (ic = '' OR ic IS NULL) THEN
      UPDATE public.medicines
      SET item_code = bx,
          updated_at = now()
      WHERE id = r.id;
      n_sync_item := n_sync_item + 1;
      CONTINUE;
    END IF;

    st := LENGTH(dp) + 1;
    ptn := '^' || dp || '[0-9]{' || sw::text || '}$';

    EXECUTE
      'SELECT COALESCE(GREATEST(
          COALESCE((SELECT MAX(SUBSTRING(barcode FROM $1)::bigint) FROM public.medicines WHERE barcode IS NOT NULL AND barcode ~ $2), 0),
          COALESCE((SELECT MAX(SUBSTRING(item_code FROM $1)::bigint) FROM public.medicines WHERE item_code IS NOT NULL AND item_code ~ $2), 0)
        ), 0)'
    INTO mx
    USING st, ptn;

    nxt := COALESCE(mx, 0) + 1;
    mx_cap := (power(10::numeric, sw) - 1)::bigint;
    IF nxt > mx_cap THEN
      RAISE EXCEPTION '083_migrate_medicine_barcodes: sequence overflow for unified code % (max %)', u, mx_cap;
    END IF;

    nc := dp || LPAD(nxt::text, sw, '0');
    new_df := COALESCE(NULLIF(TRIM(r.dosage_form), ''), r.inferred_df_name);

    UPDATE public.medicines
    SET
      barcode = nc,
      item_code = nc,
      dosage_form = CASE WHEN new_df IS NOT NULL THEN new_df ELSE dosage_form END,
      updated_at = now()
    WHERE id = r.id;

    n_new_code := n_new_code + 1;
  END LOOP;

  RAISE NOTICE '083_migrate_medicine_barcodes: assigned % new unified item codes; fixed item_code-only mismatches on % rows',
    n_new_code, n_sync_item;
END;
$migrate$;

-- EDI mirrors (safe if tables missing in minimal installs)
UPDATE public.edi_itemstock eis
SET item_barcode = m.barcode
FROM public.medicines m
WHERE eis.item_pk_no = m.item_pk_no
  AND m.barcode IS NOT NULL
  AND (eis.item_barcode IS NULL OR eis.item_barcode IS DISTINCT FROM m.barcode);

UPDATE public.edi_itemstock_dtl eisd
SET item_barcode = m.barcode
FROM public.medicines m
WHERE eisd.item_pk_no = m.item_pk_no
  AND m.barcode IS NOT NULL
  AND (eisd.item_barcode IS NULL OR eisd.item_barcode IS DISTINCT FROM m.barcode);
