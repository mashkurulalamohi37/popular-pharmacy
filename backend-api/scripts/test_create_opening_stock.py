"""
Test script to create and verify opening stock entry
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal
from app.models.location import Location
from app.models.medicine import Medicine
from app.models.user import User
from sqlalchemy import text
from datetime import date
import uuid

def test_create_opening_stock():
    """Test creating an opening stock entry"""
    db = SessionLocal()
    try:
        # Get a location
        location = db.query(Location).first()
        if not location:
            print("ERROR: No locations found in database")
            return
        
        # Get a medicine
        medicine = db.query(Medicine).first()
        if not medicine:
            print("ERROR: No medicines found in database")
            return
        
        # Get a user
        user = db.query(User).first()
        if not user:
            print("ERROR: No users found in database")
            return
        
        print(f"Using location: {location.id} ({location.name})")
        print(f"Using medicine: {medicine.id} ({medicine.name})")
        print(f"Using user: {user.id} ({user.email})")
        
        # Generate chalan number
        from datetime import datetime
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        chalan_no = f"OS{timestamp}"
        
        # Create opening stock entry
        print(f"\nCreating opening stock entry with chalan: {chalan_no}")
        entry_result = db.execute(
            text("""
                INSERT INTO public.edi_stock_receive 
                (chalan_no, chalan_date, recieve_date, receive_type, su_pk_no, submit_by, submit_ind, notes)
                VALUES (:chalan_no, :chalan_date, :recieve_date, 'opening', :su_pk_no, :submit_by, 0, :notes)
                RETURNING stockreceive_pk_no
            """),
            {
                "chalan_no": chalan_no,
                "chalan_date": date.today(),
                "recieve_date": date.today(),
                "su_pk_no": str(location.id),
                "submit_by": str(user.id),
                "notes": "Test opening stock entry"
            }
        )
        entry_row = entry_result.fetchone()
        if not entry_row:
            print("ERROR: Failed to create opening stock entry")
            db.rollback()
            return
        
        entry_id = entry_row[0]
        print(f"Created entry with ID: {entry_id}")
        
        # Create opening stock item
        print(f"\nCreating opening stock item for medicine: {medicine.name}")
        item_result = db.execute(
            text("""
                INSERT INTO public.edi_stock_receive_dtl
                (stockreceive_pk_no, item_pk_no, item_barcode, batch_no, expiry_date, 
                 item_rate, item_qty, balance_qty, remarks)
                VALUES (:stockreceive_pk_no, :item_pk_no, :item_barcode, :batch_no, :expiry_date,
                        :item_rate, :item_qty, :balance_qty, :remarks)
                RETURNING stockreceive_dtl_pk_no
            """),
            {
                "stockreceive_pk_no": entry_id,
                "item_pk_no": str(medicine.id),
                "item_barcode": medicine.barcode if medicine.barcode else None,
                "batch_no": "TEST001",
                "expiry_date": date(2025, 12, 31),
                "item_rate": 10.50,
                "item_qty": 100,
                "balance_qty": 0,
                "remarks": medicine.category if medicine.category else None
            }
        )
        item_row = item_result.fetchone()
        if not item_row:
            print("ERROR: Failed to create opening stock item")
            db.rollback()
            return
        
        item_id = item_row[0]
        print(f"Created item with ID: {item_id}")
        
        # Commit the transaction
        db.commit()
        print("\n✓ Transaction committed successfully")
        
        # Verify the entry was saved
        print("\nVerifying saved data...")
        verify_result = db.execute(
            text("""
                SELECT 
                    e.stockreceive_pk_no,
                    e.chalan_no,
                    e.receive_type,
                    e.submit_ind,
                    e.approved_ind,
                    l.name AS store_name,
                    u.email AS created_by,
                    COUNT(i.stockreceive_dtl_pk_no) AS item_count
                FROM edi_stock_receive e
                LEFT JOIN locations l ON e.su_pk_no = l.id
                LEFT JOIN users u ON e.submit_by = u.id
                LEFT JOIN edi_stock_receive_dtl i ON e.stockreceive_pk_no = i.stockreceive_pk_no
                WHERE e.stockreceive_pk_no = :entry_id
                GROUP BY e.stockreceive_pk_no, e.chalan_no, e.receive_type, e.submit_ind, e.approved_ind, l.name, u.email
            """),
            {"entry_id": entry_id}
        )
        verify_row = verify_result.fetchone()
        
        if verify_row:
            print(f"\n✓ Entry verified:")
            print(f"  ID: {verify_row[0]}")
            print(f"  Chalan No: {verify_row[1]}")
            print(f"  Receive Type: {verify_row[2]}")
            print(f"  Submit Ind: {verify_row[3]}")
            print(f"  Approved Ind: {verify_row[4]}")
            print(f"  Store: {verify_row[5]}")
            print(f"  Created By: {verify_row[6]}")
            print(f"  Item Count: {verify_row[7]}")
            
            # Verify item details
            item_verify = db.execute(
                text("""
                    SELECT 
                        i.stockreceive_dtl_pk_no,
                        i.item_qty,
                        i.item_rate,
                        i.batch_no,
                        m.name AS medicine_name
                    FROM edi_stock_receive_dtl i
                    JOIN medicines m ON i.item_pk_no = m.id
                    WHERE i.stockreceive_pk_no = :entry_id
                """),
                {"entry_id": entry_id}
            )
            item_verify_row = item_verify.fetchone()
            if item_verify_row:
                print(f"\n✓ Item verified:")
                print(f"  Item ID: {item_verify_row[0]}")
                print(f"  Medicine: {item_verify_row[4]}")
                print(f"  Quantity: {item_verify_row[1]}")
                print(f"  Rate: {item_verify_row[2]}")
                print(f"  Batch: {item_verify_row[3]}")
            
            print("\n✅ Opening stock creation test PASSED!")
        else:
            print("\n❌ ERROR: Entry not found after commit")
        
    except Exception as e:
        print(f"\n❌ ERROR: {str(e)}")
        import traceback
        traceback.print_exc()
        db.rollback()
    finally:
        db.close()

if __name__ == "__main__":
    test_create_opening_stock()
