"""
Script to insert sample data into all lists (Stock Return Receives, Supplier Returns, Purchase Orders, GRN, etc.)
with different statuses (draft, submitted, approved)
"""
import sys
import os
from datetime import datetime, date, timedelta
import uuid

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal
from sqlalchemy import text

def insert_sample_data():
    db = SessionLocal()
    try:
        # Get existing data
        medicines = db.execute(text("SELECT id, name FROM public.medicines LIMIT 10")).fetchall()
        suppliers = db.execute(text("SELECT id, company_name FROM public.suppliers LIMIT 5")).fetchall()
        locations = db.execute(text("SELECT id, name FROM public.locations LIMIT 5")).fetchall()
        users = db.execute(text("SELECT id FROM public.users LIMIT 1")).fetchone()
        
        if not medicines or not suppliers or not locations:
            print("Error: Need at least medicines, suppliers, and locations in database")
            return
        
        user_id = users[0] if users else None
        if not user_id:
            print("Warning: No user found, using NULL for created_by")
        
        medicine_ids = [str(m[0]) for m in medicines]
        supplier_ids = [str(s[0]) for s in suppliers]
        location_ids = [str(l[0]) for l in locations]
        
        # Create some batches first
        print("Creating batches...")
        batch_data = []
        for i, med_id in enumerate(medicine_ids[:5]):
            batch_id = str(uuid.uuid4())
            batch_number = f"BATCH{datetime.now().strftime('%Y%m%d')}{i+1:03d}"
            expiry_date = (date.today() + timedelta(days=365)).isoformat()
            
            db.execute(
                text("""
                    INSERT INTO public.batches (
                        id, batch_number, medicine_id, expiry_date, quantity,
                        cost_price, mrp, location_id
                    ) VALUES (
                        :id, :batch_number, :medicine_id, :expiry_date, :quantity,
                        :cost_price, :mrp, :location_id
                    )
                """),
                {
                    "id": batch_id,
                    "batch_number": batch_number,
                    "medicine_id": med_id,
                    "expiry_date": expiry_date,
                    "quantity": 100 + (i * 10),
                    "cost_price": 50.0 + (i * 5),
                    "mrp": 75.0 + (i * 7),
                    "location_id": location_ids[0]
                }
            )
            batch_data.append((batch_id, batch_number, med_id))
        
        db.commit()
        print(f"Created {len(batch_data)} batches")
        
        # Get GRN numbers for reference
        grns = db.execute(text("SELECT id, grn_number FROM public.goods_receipt_notes LIMIT 5")).fetchall()
        grn_numbers = [g[1] for g in grns] if grns else []
        
        # Insert Stock Return Receives (10 records)
        print("Inserting Stock Return Receives...")
        for i in range(10):
            receive_id = str(uuid.uuid4())
            receive_number = f"SRR{datetime.now().strftime('%y%m%d')}{i+1:03d}"
            
            # Distribute statuses: 4 draft, 3 submitted, 3 approved
            if i < 4:
                status = 'draft'
                submitted_at = None
                approved_at = None
            elif i < 7:
                status = 'submitted'
                submitted_at = datetime.now() - timedelta(days=10-i)
                approved_at = None
            else:
                status = 'approved'
                submitted_at = datetime.now() - timedelta(days=15-i)
                approved_at = datetime.now() - timedelta(days=10-i)
            
            grn_no = grn_numbers[i % len(grn_numbers)] if grn_numbers else f"GRN{datetime.now().strftime('%y%m%d')}{i+1:03d}"
            
            db.execute(
                text("""
                    INSERT INTO public.stock_return_receives (
                        id, receive_number, grn_number, supplier_invoice_no, supplier_id,
                        location_id, supplier_invoice_date, receive_date, status, notes,
                        total_amount, created_by, submitted_at, approved_at, approved_by
                    ) VALUES (
                        :id, :receive_number, :grn_number, :supplier_invoice_no, :supplier_id,
                        :location_id, :supplier_invoice_date, :receive_date, :status, :notes,
                        :total_amount, :created_by, :submitted_at, :approved_at, :approved_by
                    )
                """),
                {
                    "id": receive_id,
                    "receive_number": receive_number,
                    "grn_number": grn_no,
                    "supplier_invoice_no": f"INV-{i+1:04d}",
                    "supplier_id": supplier_ids[i % len(supplier_ids)],
                    "location_id": location_ids[i % len(location_ids)],
                    "supplier_invoice_date": (date.today() - timedelta(days=i)).isoformat(),
                    "receive_date": (date.today() - timedelta(days=i)).isoformat(),
                    "status": status,
                    "notes": f"Sample stock return receive {i+1}",
                    "total_amount": 1000.0 + (i * 100),
                    "created_by": user_id,
                    "submitted_at": submitted_at,
                    "approved_at": approved_at,
                    "approved_by": user_id if status == 'approved' else None
                }
            )
            
            # Insert items
            batch_info = batch_data[i % len(batch_data)]
            item_id = str(uuid.uuid4())
            db.execute(
                text("""
                    INSERT INTO public.stock_return_receive_items (
                        id, receive_id, medicine_id, batch_id, batch_number,
                        item_code, item_name, generic, uom, receive_qty,
                        rate, expiry_date, total_amount
                    ) VALUES (
                        :id, :receive_id, :medicine_id, :batch_id, :batch_number,
                        :item_code, :item_name, :generic, :uom, :receive_qty,
                        :rate, :expiry_date, :total_amount
                    )
                """),
                {
                    "id": item_id,
                    "receive_id": receive_id,
                    "medicine_id": batch_info[2],
                    "batch_id": batch_info[0],
                    "batch_number": batch_info[1],
                    "item_code": f"ITEM{i+1:03d}",
                    "item_name": medicines[i % len(medicines)][1],
                    "generic": "Generic Name",
                    "uom": "Piece",
                    "receive_qty": 10 + i,
                    "rate": 50.0 + (i * 5),
                    "expiry_date": (date.today() + timedelta(days=365)).isoformat(),
                    "total_amount": (10 + i) * (50.0 + (i * 5))
                }
            )
        
        db.commit()
        print("Inserted 10 Stock Return Receives")
        
        # Insert Supplier Returns (10 records)
        print("Inserting Supplier Returns...")
        for i in range(10):
            return_id = str(uuid.uuid4())
            return_number = f"SR{datetime.now().strftime('%y%m%d')}{i+1:03d}"
            
            # Distribute statuses: 4 draft, 3 submitted, 3 approved
            if i < 4:
                status = 'draft'
                submitted_at = None
                approved_at = None
            elif i < 7:
                status = 'submitted'
                submitted_at = datetime.now() - timedelta(days=10-i)
                approved_at = None
            else:
                status = 'approved'
                submitted_at = datetime.now() - timedelta(days=15-i)
                approved_at = datetime.now() - timedelta(days=10-i)
            
            db.execute(
                text("""
                    INSERT INTO public.supplier_returns (
                        id, return_number, supplier_id, location_id, return_date,
                        reason, status, notes, total_amount, created_by,
                        submitted_at, approved_at, approved_by
                    ) VALUES (
                        :id, :return_number, :supplier_id, :location_id, :return_date,
                        :reason, :status, :notes, :total_amount, :created_by,
                        :submitted_at, :approved_at, :approved_by
                    )
                """),
                {
                    "id": return_id,
                    "return_number": return_number,
                    "supplier_id": supplier_ids[i % len(supplier_ids)],
                    "location_id": location_ids[i % len(location_ids)],
                    "return_date": (date.today() - timedelta(days=i)).isoformat(),
                    "reason": "Sample supplier return",
                    "status": status,
                    "notes": f"Sample supplier return {i+1}",
                    "total_amount": 800.0 + (i * 80),
                    "created_by": user_id,
                    "submitted_at": submitted_at,
                    "approved_at": approved_at,
                    "approved_by": user_id if status == 'approved' else None
                }
            )
            
            # Insert items
            batch_info = batch_data[i % len(batch_data)]
            item_id = str(uuid.uuid4())
            db.execute(
                text("""
                    INSERT INTO public.supplier_return_items (
                        id, return_id, batch_id, quantity, reason
                    ) VALUES (
                        :id, :return_id, :batch_id, :quantity, :reason
                    )
                """),
                {
                    "id": item_id,
                    "return_id": return_id,
                    "batch_id": batch_info[0],
                    "quantity": 5 + i,
                    "reason": "Defective items"
                }
            )
        
        db.commit()
        print("Inserted 10 Supplier Returns")
        
        # Insert Purchase Orders (10 records)
        print("Inserting Purchase Orders...")
        for i in range(10):
            po_id = str(uuid.uuid4())
            po_number = f"PO{datetime.now().strftime('%y%m%d')}{i+1:03d}"
            
            # Distribute statuses: 4 draft, 3 submitted, 3 approved
            if i < 4:
                status = 'draft'
                submitted_at = None
                approved_at = None
            elif i < 7:
                status = 'submitted'
                submitted_at = datetime.now() - timedelta(days=10-i)
                approved_at = None
            else:
                status = 'sent'  # approved POs have status 'sent'
                submitted_at = datetime.now() - timedelta(days=15-i)
                approved_at = datetime.now() - timedelta(days=10-i)
            
            db.execute(
                text("""
                    INSERT INTO public.purchase_orders (
                        id, po_number, supplier_id, location_id, po_date,
                        expected_date, status, total_amount, notes, user_id,
                        submitted_at, approved_at, approved_by
                    ) VALUES (
                        :id, :po_number, :supplier_id, :location_id, :po_date,
                        :expected_date, :status, :total_amount, :notes, :user_id,
                        :submitted_at, :approved_at, :approved_by
                    )
                """),
                {
                    "id": po_id,
                    "po_number": po_number,
                    "supplier_id": supplier_ids[i % len(supplier_ids)],
                    "location_id": location_ids[i % len(location_ids)],
                    "po_date": (date.today() - timedelta(days=i+5)).isoformat(),
                    "expected_date": (date.today() + timedelta(days=30-i)).isoformat(),
                    "status": status,
                    "total_amount": 5000.0 + (i * 500),
                    "notes": f"Sample purchase order {i+1}",
                    "user_id": user_id,
                    "submitted_at": submitted_at,
                    "approved_at": approved_at,
                    "approved_by": user_id if status == 'sent' else None
                }
            )
            
            # Insert PO items
            batch_info = batch_data[i % len(batch_data)]
            item_id = str(uuid.uuid4())
            db.execute(
                text("""
                    INSERT INTO public.purchase_order_items (
                        id, purchase_order_id, medicine_id, medicine_name,
                        quantity_ordered, quantity_received, unit_price, line_total
                    ) VALUES (
                        :id, :purchase_order_id, :medicine_id, :medicine_name,
                        :quantity_ordered, :quantity_received, :unit_price, :line_total
                    )
                """),
                {
                    "id": item_id,
                    "purchase_order_id": po_id,
                    "medicine_id": batch_info[2],
                    "medicine_name": medicines[i % len(medicines)][1],
                    "quantity_ordered": 50 + (i * 5),
                    "quantity_received": 0,
                    "unit_price": 100.0 + (i * 10),
                    "line_total": (50 + (i * 5)) * (100.0 + (i * 10))
                }
            )
        
        db.commit()
        print("Inserted 10 Purchase Orders")
        
        # Insert GRN Receives (10 records)
        print("Inserting GRN Receives...")
        for i in range(10):
            grn_id = str(uuid.uuid4())
            grn_number = f"GRN{datetime.now().strftime('%y%m%d')}{i+1:03d}"
            
            # Distribute statuses: 4 draft, 3 submitted, 3 approved
            if i < 4:
                status = 'draft'
                submitted_at = None
                approved_at = None
            elif i < 7:
                status = 'submitted'
                submitted_at = datetime.now() - timedelta(days=10-i)
                approved_at = None
            else:
                status = 'approved'
                submitted_at = datetime.now() - timedelta(days=15-i)
                approved_at = datetime.now() - timedelta(days=10-i)
            
            db.execute(
                text("""
                    INSERT INTO public.goods_receipt_notes (
                        id, grn_number, supplier_id, location_id, receive_date,
                        status, total_amount, notes, created_by,
                        submitted_at, approved_at, approved_by
                    ) VALUES (
                        :id, :grn_number, :supplier_id, :location_id, :receive_date,
                        :status, :total_amount, :notes, :created_by,
                        :submitted_at, :approved_at, :approved_by
                    )
                """),
                {
                    "id": grn_id,
                    "grn_number": grn_number,
                    "supplier_id": supplier_ids[i % len(supplier_ids)],
                    "location_id": location_ids[i % len(location_ids)],
                    "receive_date": (date.today() - timedelta(days=i)).isoformat(),
                    "status": status,
                    "total_amount": 3000.0 + (i * 300),
                    "notes": f"Sample GRN {i+1}",
                    "created_by": user_id,
                    "submitted_at": submitted_at,
                    "approved_at": approved_at,
                    "approved_by": user_id if status == 'approved' else None
                }
            )
            
            # Insert GRN items
            batch_info = batch_data[i % len(batch_data)]
            item_id = str(uuid.uuid4())
            db.execute(
                text("""
                    INSERT INTO public.goods_receipt_note_items (
                        id, grn_id, medicine_id, quantity_received, unit_price, line_total
                    ) VALUES (
                        :id, :grn_id, :medicine_id, :quantity_received, :unit_price, :line_total
                    )
                """),
                {
                    "id": item_id,
                    "grn_id": grn_id,
                    "medicine_id": batch_info[2],
                    "quantity_received": 20 + i,
                    "unit_price": 150.0 + (i * 15),
                    "line_total": (20 + i) * (150.0 + (i * 15))
                }
            )
            
            # Create GRN batch
            grn_batch_id = str(uuid.uuid4())
            db.execute(
                text("""
                    INSERT INTO public.batches (
                        id, batch_number, medicine_id, expiry_date, quantity,
                        cost_price, mrp, location_id
                    ) VALUES (
                        :id, :batch_number, :medicine_id, :expiry_date, :quantity,
                        :cost_price, :mrp, :location_id
                    )
                """),
                {
                    "id": grn_batch_id,
                    "batch_number": f"GRN-BATCH{i+1:03d}",
                    "medicine_id": batch_info[2],
                    "expiry_date": (date.today() + timedelta(days=365)).isoformat(),
                    "quantity": 20 + i,
                    "cost_price": 150.0 + (i * 15),
                    "mrp": 200.0 + (i * 20),
                    "location_id": location_ids[i % len(location_ids)]
                }
            )
            
            # Link batch to GRN
            grn_batch_link_id = str(uuid.uuid4())
            db.execute(
                text("""
                    INSERT INTO public.grn_batches (
                        id, grn_id, batch_id, quantity_received, unit_price
                    ) VALUES (
                        :id, :grn_id, :batch_id, :quantity_received, :unit_price
                    )
                """),
                {
                    "id": grn_batch_link_id,
                    "grn_id": grn_id,
                    "batch_id": grn_batch_id,
                    "quantity_received": 20 + i,
                    "unit_price": 150.0 + (i * 15)
                }
            )
        
        db.commit()
        print("Inserted 10 GRN Receives")
        
        print("\n✅ Successfully inserted sample data:")
        print("  - 10 Stock Return Receives (4 draft, 3 submitted, 3 approved)")
        print("  - 10 Supplier Returns (4 draft, 3 submitted, 3 approved)")
        print("  - 10 Purchase Orders (4 draft, 3 submitted, 3 sent/approved)")
        print("  - 10 GRN Receives (4 draft, 3 submitted, 3 approved)")
        print("  - Created batches for all items")
        
    except Exception as e:
        db.rollback()
        print(f"Error: {e}")
        import traceback
        traceback.print_exc()
    finally:
        db.close()

if __name__ == "__main__":
    insert_sample_data()
