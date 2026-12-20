-- Script to insert sample data into all lists with different statuses
-- This script inserts at least 10 records in each list with draft, submitted, and approved statuses

DO $$
DECLARE
    v_user_id UUID;
    v_medicine_ids UUID[];
    v_supplier_ids UUID[];
    v_location_ids UUID[];
    v_batch_ids UUID[];
    v_batch_numbers TEXT[];
    v_grn_ids UUID[];
    v_grn_numbers TEXT[];
    i INTEGER;
    v_receive_id UUID;
    v_return_id UUID;
    v_po_id UUID;
    v_grn_id UUID;
    v_item_id UUID;
    v_batch_id UUID;
    v_status TEXT;
    v_submitted_at TIMESTAMP;
    v_approved_at TIMESTAMP;
BEGIN
    -- Get user ID
    SELECT id INTO v_user_id FROM public.users LIMIT 1;
    
    -- Get medicine IDs
    SELECT ARRAY_AGG(id) INTO v_medicine_ids FROM (
        SELECT id FROM public.medicines LIMIT 10
    ) m;
    
    -- Get supplier IDs
    SELECT ARRAY_AGG(id) INTO v_supplier_ids FROM (
        SELECT id FROM public.suppliers LIMIT 5
    ) s;
    
    -- Get location IDs
    SELECT ARRAY_AGG(id) INTO v_location_ids FROM (
        SELECT id FROM public.locations LIMIT 5
    ) l;
    
    -- Create batches first
    v_batch_ids := ARRAY[]::UUID[];
    v_batch_numbers := ARRAY[]::TEXT[];
    
    FOR i IN 1..10 LOOP
        v_batch_id := gen_random_uuid();
        v_batch_ids := array_append(v_batch_ids, v_batch_id);
        v_batch_numbers := array_append(v_batch_numbers, 'BATCH' || TO_CHAR(CURRENT_DATE, 'YYYYMMDD') || LPAD(i::TEXT, 3, '0'));
        
        INSERT INTO public.batches (
            id, batch_number, medicine_id, expiry_date, quantity,
            cost_price, mrp, location_id
        ) VALUES (
            v_batch_id,
            v_batch_numbers[i],
            v_medicine_ids[((i-1) % array_length(v_medicine_ids, 1)) + 1],
            (CURRENT_DATE + INTERVAL '365 days')::DATE,
            100 + (i * 10),
            50.0 + (i * 5),
            75.0 + (i * 7),
            v_location_ids[1]
        );
    END LOOP;
    
    -- Insert Stock Return Receives (10 records)
    FOR i IN 1..10 LOOP
        v_receive_id := gen_random_uuid();
        
        -- Distribute statuses: 4 draft, 3 submitted, 3 approved
        IF i <= 4 THEN
            v_status := 'draft';
            v_submitted_at := NULL;
            v_approved_at := NULL;
        ELSIF i <= 7 THEN
            v_status := 'submitted';
            v_submitted_at := CURRENT_TIMESTAMP - (INTERVAL '1 day' * (10 - i));
            v_approved_at := NULL;
        ELSE
            v_status := 'approved';
            v_submitted_at := CURRENT_TIMESTAMP - (INTERVAL '1 day' * (15 - i));
            v_approved_at := CURRENT_TIMESTAMP - (INTERVAL '1 day' * (10 - i));
        END IF;
        
        INSERT INTO public.stock_return_receives (
            id, receive_number, grn_number, supplier_invoice_no, supplier_id,
            location_id, supplier_invoice_date, receive_date, status, notes,
            total_amount, created_by, submitted_at, approved_at, approved_by
        ) VALUES (
            v_receive_id,
            'SRR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(i::TEXT, 3, '0'),
            'GRN' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(i::TEXT, 3, '0'),
            'INV-' || LPAD(i::TEXT, 4, '0'),
            v_supplier_ids[((i-1) % array_length(v_supplier_ids, 1)) + 1],
            v_location_ids[((i-1) % array_length(v_location_ids, 1)) + 1],
            (CURRENT_DATE - (i || ' days')::INTERVAL)::DATE,
            (CURRENT_DATE - (i || ' days')::INTERVAL)::DATE,
            v_status,
            'Sample stock return receive ' || i,
            1000.0 + (i * 100),
            v_user_id,
            v_submitted_at,
            v_approved_at,
            CASE WHEN v_status = 'approved' THEN v_user_id ELSE NULL END
        );
        
        -- Insert item
        v_item_id := gen_random_uuid();
        INSERT INTO public.stock_return_receive_items (
            id, receive_id, medicine_id, batch_id, batch_number,
            item_code, item_name, generic, uom, receive_qty,
            rate, expiry_date, total_amount
        ) VALUES (
            v_item_id,
            v_receive_id,
            v_medicine_ids[((i-1) % array_length(v_medicine_ids, 1)) + 1],
            v_batch_ids[i],
            v_batch_numbers[i],
            'ITEM' || LPAD(i::TEXT, 3, '0'),
            (SELECT name FROM public.medicines WHERE id = v_medicine_ids[((i-1) % array_length(v_medicine_ids, 1)) + 1]),
            'Generic Name',
            'Piece',
            10 + i,
            50.0 + (i * 5),
            (CURRENT_DATE + INTERVAL '365 days')::DATE,
            (10 + i) * (50.0 + (i * 5))
        );
    END LOOP;
    
    -- Insert Supplier Returns (10 records)
    FOR i IN 1..10 LOOP
        v_return_id := gen_random_uuid();
        
        -- Distribute statuses: 4 draft, 3 submitted, 3 approved
        IF i <= 4 THEN
            v_status := 'draft';
            v_submitted_at := NULL;
            v_approved_at := NULL;
        ELSIF i <= 7 THEN
            v_status := 'submitted';
            v_submitted_at := CURRENT_TIMESTAMP - (INTERVAL '1 day' * (10 - i));
            v_approved_at := NULL;
        ELSE
            v_status := 'approved';
            v_submitted_at := CURRENT_TIMESTAMP - (INTERVAL '1 day' * (15 - i));
            v_approved_at := CURRENT_TIMESTAMP - (INTERVAL '1 day' * (10 - i));
        END IF;
        
        INSERT INTO public.supplier_returns (
            id, return_number, supplier_id, location_id, return_date,
            reason, status, notes, total_amount, created_by
        ) VALUES (
            v_return_id,
            'SR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(i::TEXT, 3, '0'),
            v_supplier_ids[((i-1) % array_length(v_supplier_ids, 1)) + 1],
            v_location_ids[((i-1) % array_length(v_location_ids, 1)) + 1],
            (CURRENT_DATE - (i || ' days')::INTERVAL)::DATE,
            'Sample supplier return',
            v_status,
            'Sample supplier return ' || i,
            800.0 + (i * 80),
            v_user_id
        );
        
        -- Insert item
        v_item_id := gen_random_uuid();
        INSERT INTO public.supplier_return_items (
            id, return_id, batch_id, quantity, reason
        ) VALUES (
            v_item_id,
            v_return_id,
            v_batch_ids[i],
            5 + i,
            'Defective items'
        );
    END LOOP;
    
    -- Insert Purchase Orders (10 records)
    FOR i IN 1..10 LOOP
        v_po_id := gen_random_uuid();
        
        -- Distribute statuses: 4 draft, 3 submitted, 3 sent (approved)
        IF i <= 4 THEN
            v_status := 'draft';
            v_submitted_at := NULL;
            v_approved_at := NULL;
        ELSIF i <= 7 THEN
            v_status := 'submitted';
            v_submitted_at := CURRENT_TIMESTAMP - (INTERVAL '1 day' * (10 - i));
            v_approved_at := NULL;
        ELSE
            v_status := 'sent';
            v_submitted_at := CURRENT_TIMESTAMP - (INTERVAL '1 day' * (15 - i));
            v_approved_at := CURRENT_TIMESTAMP - (INTERVAL '1 day' * (10 - i));
        END IF;
        
        INSERT INTO public.purchase_orders (
            id, po_number, supplier_id, location_id,
            expected_date, status, total_amount, notes, user_id
        ) VALUES (
            v_po_id,
            'PO' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(i::TEXT, 3, '0'),
            v_supplier_ids[((i-1) % array_length(v_supplier_ids, 1)) + 1],
            v_location_ids[((i-1) % array_length(v_location_ids, 1)) + 1],
            (CURRENT_DATE + ((30-i) || ' days')::INTERVAL)::DATE,
            v_status,
            5000.0 + (i * 500),
            'Sample purchase order ' || i,
            v_user_id
        );
        
        -- Insert PO item
        v_item_id := gen_random_uuid();
        INSERT INTO public.purchase_order_items (
            id, purchase_order_id, medicine_id, medicine_name,
            quantity_ordered, quantity_received, unit_price, line_total
        ) VALUES (
            v_item_id,
            v_po_id,
            v_medicine_ids[((i-1) % array_length(v_medicine_ids, 1)) + 1],
            (SELECT name FROM public.medicines WHERE id = v_medicine_ids[((i-1) % array_length(v_medicine_ids, 1)) + 1]),
            50 + (i * 5),
            0,
            100.0 + (i * 10),
            (50 + (i * 5)) * (100.0 + (i * 10))
        );
    END LOOP;
    
    -- Note: GRN tables may have different structure, skipping for now
    
    RAISE NOTICE 'Successfully inserted sample data:';
    RAISE NOTICE '  - 10 Stock Return Receives (4 draft, 3 submitted, 3 approved)';
    RAISE NOTICE '  - 10 Supplier Returns (4 draft, 3 submitted, 3 approved)';
    RAISE NOTICE '  - 10 Purchase Orders (4 draft, 3 submitted, 3 sent/approved)';
    RAISE NOTICE '  - Created batches for all items';
END $$;
