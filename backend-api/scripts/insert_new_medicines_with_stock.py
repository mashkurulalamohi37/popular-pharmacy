"""
Script to insert 10 new medicines with stock (batches) into the database
These medicines will appear in the medicine list and Point of Sales
"""
import sys
import os
from datetime import datetime, date, timedelta
import uuid

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal
from sqlalchemy import text

# Sample medicine data - 10 new medicines
MEDICINES_DATA = [
    {
        "name": "Paracetamol 500mg",
        "generic_name": "Acetaminophen",
        "barcode": "8901234567890",
        "manufacturer": "Sun Pharma",
        "category": "Analgesic",
        "unit": "tablet",
        "schedule_type": "G",
        "requires_prescription": False,
        "expirable": True,
        "cost_price": 2.50,
        "mrp": 3.00,
        "quantity": 500
    },
    {
        "name": "Amoxicillin 250mg",
        "generic_name": "Amoxicillin",
        "barcode": "8901234567891",
        "manufacturer": "Cipla",
        "category": "Antibiotic",
        "unit": "capsule",
        "schedule_type": "H",
        "requires_prescription": True,
        "expirable": True,
        "cost_price": 15.00,
        "mrp": 18.00,
        "quantity": 200
    },
    {
        "name": "Omeprazole 20mg",
        "generic_name": "Omeprazole",
        "barcode": "8901234567892",
        "manufacturer": "Dr. Reddy's",
        "category": "Antacid",
        "unit": "capsule",
        "schedule_type": "H",
        "requires_prescription": True,
        "expirable": True,
        "cost_price": 8.50,
        "mrp": 10.00,
        "quantity": 300
    },
    {
        "name": "Cetirizine 10mg",
        "generic_name": "Cetirizine Hydrochloride",
        "barcode": "8901234567893",
        "manufacturer": "Zydus",
        "category": "Antihistamine",
        "unit": "tablet",
        "schedule_type": "G",
        "requires_prescription": False,
        "expirable": True,
        "cost_price": 1.50,
        "mrp": 2.00,
        "quantity": 400
    },
    {
        "name": "Metformin 500mg",
        "generic_name": "Metformin Hydrochloride",
        "barcode": "8901234567894",
        "manufacturer": "Torrent",
        "category": "Antidiabetic",
        "unit": "tablet",
        "schedule_type": "H",
        "requires_prescription": True,
        "expirable": True,
        "cost_price": 3.00,
        "mrp": 3.50,
        "quantity": 600
    },
    {
        "name": "Ibuprofen 400mg",
        "generic_name": "Ibuprofen",
        "barcode": "8901234567895",
        "manufacturer": "Mankind",
        "category": "NSAID",
        "unit": "tablet",
        "schedule_type": "G",
        "requires_prescription": False,
        "expirable": True,
        "cost_price": 4.00,
        "mrp": 5.00,
        "quantity": 350
    },
    {
        "name": "Azithromycin 500mg",
        "generic_name": "Azithromycin",
        "barcode": "8901234567896",
        "manufacturer": "Lupin",
        "category": "Antibiotic",
        "unit": "tablet",
        "schedule_type": "H1",
        "requires_prescription": True,
        "expirable": True,
        "cost_price": 25.00,
        "mrp": 30.00,
        "quantity": 150
    },
    {
        "name": "Atorvastatin 10mg",
        "generic_name": "Atorvastatin Calcium",
        "barcode": "8901234567897",
        "manufacturer": "Cadila",
        "category": "Cardiovascular",
        "unit": "tablet",
        "schedule_type": "H",
        "requires_prescription": True,
        "expirable": True,
        "cost_price": 12.00,
        "mrp": 15.00,
        "quantity": 250
    },
    {
        "name": "Pantoprazole 40mg",
        "generic_name": "Pantoprazole Sodium",
        "barcode": "8901234567898",
        "manufacturer": "Glenmark",
        "category": "Antacid",
        "unit": "tablet",
        "schedule_type": "H",
        "requires_prescription": True,
        "expirable": True,
        "cost_price": 9.00,
        "mrp": 11.00,
        "quantity": 280
    },
    {
        "name": "Montelukast 10mg",
        "generic_name": "Montelukast Sodium",
        "barcode": "8901234567899",
        "manufacturer": "Intas",
        "category": "Respiratory",
        "unit": "tablet",
        "schedule_type": "H",
        "requires_prescription": True,
        "expirable": True,
        "cost_price": 6.50,
        "mrp": 8.00,
        "quantity": 320
    }
]

def insert_new_medicines_with_stock():
    """Insert 10 new medicines with stock batches"""
    db = SessionLocal()
    try:
        # Get a location ID (use first available location)
        location_result = db.execute(
            text("SELECT id FROM public.locations LIMIT 1")
        ).fetchone()
        
        if not location_result:
            print("Error: No location found in database. Please create a location first.")
            return
        
        location_id = str(location_result[0])
        print(f"Using location ID: {location_id}")
        
        # Get a supplier ID (optional, for batch supplier_id)
        supplier_result = db.execute(
            text("SELECT id FROM public.suppliers LIMIT 1")
        ).fetchone()
        supplier_id = str(supplier_result[0]) if supplier_result else None
        
        created_medicines = []
        created_batches = []
        
        print(f"\nInserting {len(MEDICINES_DATA)} new medicines with stock...\n")
        
        for idx, med_data in enumerate(MEDICINES_DATA, 1):
            # Generate unique medicine ID
            medicine_id = uuid.uuid4()
            
            # Check if barcode already exists
            existing = db.execute(
                text("SELECT id FROM public.medicines WHERE barcode = :barcode"),
                {"barcode": med_data["barcode"]}
            ).fetchone()
            
            if existing:
                print(f"  [{idx}] Skipping {med_data['name']} - barcode already exists")
                continue
            
            # Insert medicine (without expirable_ind as it doesn't exist in the table)
            db.execute(
                text("""
                    INSERT INTO public.medicines (
                        id, barcode, name, generic_name, manufacturer, category,
                        unit, schedule_type, requires_prescription, is_active, approved,
                        reorder_level
                    ) VALUES (
                        :id, :barcode, :name, :generic_name, :manufacturer, :category,
                        :unit, :schedule_type, :requires_prescription, :is_active, :approved,
                        :reorder_level
                    )
                """),
                {
                    "id": str(medicine_id),
                    "barcode": med_data["barcode"],
                    "name": med_data["name"],
                    "generic_name": med_data["generic_name"],
                    "manufacturer": med_data["manufacturer"],
                    "category": med_data["category"],
                    "unit": med_data["unit"],
                    "schedule_type": med_data["schedule_type"],
                    "requires_prescription": med_data["requires_prescription"],
                    "is_active": True,
                    "approved": True,  # Approved so it shows in medicine list
                    "reorder_level": 50
                }
            )
            
            created_medicines.append((medicine_id, med_data["name"]))
            
            # Create batch for this medicine
            batch_id = uuid.uuid4()
            batch_number = f"B{datetime.now().strftime('%Y%m%d')}{idx:03d}"
            expiry_date = date.today() + timedelta(days=365)
            
            db.execute(
                text("""
                    INSERT INTO public.batches (
                        id, medicine_id, location_id, batch_number, expiry_date,
                        mrp, cost_price, quantity, supplier_id, received_date
                    ) VALUES (
                        :id, :medicine_id, :location_id, :batch_number, :expiry_date,
                        :mrp, :cost_price, :quantity, :supplier_id, :received_date
                    )
                """),
                {
                    "id": str(batch_id),
                    "medicine_id": str(medicine_id),
                    "location_id": location_id,
                    "batch_number": batch_number,
                    "expiry_date": expiry_date,
                    "mrp": med_data["mrp"],
                    "cost_price": med_data["cost_price"],
                    "quantity": med_data["quantity"],
                    "supplier_id": supplier_id,
                    "received_date": date.today()
                }
            )
            
            created_batches.append((batch_id, batch_number, med_data["name"]))
            
            print(f"  [{idx}] ✓ {med_data['name']}")
            print(f"      Batch: {batch_number}, Qty: {med_data['quantity']}, MRP: ৳{med_data['mrp']}")
        
        # Commit all changes
        db.commit()
        
        print(f"\n{'='*60}")
        print(f"Successfully created:")
        print(f"  - {len(created_medicines)} new medicines")
        print(f"  - {len(created_batches)} batches with stock")
        print(f"{'='*60}\n")
        
        print("These medicines will now appear in:")
        print("  ✓ Medicine Items list")
        print("  ✓ Point of Sales (POS)")
        print("\nAll medicines are approved and active with stock available.")
        
    except Exception as e:
        db.rollback()
        print(f"\nError inserting medicines: {str(e)}")
        import traceback
        traceback.print_exc()
    finally:
        db.close()

if __name__ == "__main__":
    insert_new_medicines_with_stock()
