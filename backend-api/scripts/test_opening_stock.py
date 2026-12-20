"""
Test script to verify opening stock creation
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal
from app.models.location import Location
from app.models.medicine import Medicine
from sqlalchemy import text

def test_opening_stock():
    """Test opening stock creation"""
    db = SessionLocal()
    try:
        # Check if we have locations
        locations = db.query(Location).limit(1).all()
        print(f"Found {len(locations)} locations")
        
        # Check if we have medicines
        medicines = db.query(Medicine).limit(1).all()
        print(f"Found {len(medicines)} medicines")
        
        # Check edi_stock_receive table
        result = db.execute(
            text("SELECT COUNT(*) FROM edi_stock_receive WHERE receive_type = 'opening'")
        )
        count = result.scalar()
        print(f"Current opening stock entries: {count}")
        
        # Check edi_stock_receive_dtl table
        result = db.execute(
            text("SELECT COUNT(*) FROM edi_stock_receive_dtl")
        )
        detail_count = result.scalar()
        print(f"Current opening stock items: {detail_count}")
        
        # Check table structure
        result = db.execute(
            text("""
                SELECT column_name, data_type 
                FROM information_schema.columns 
                WHERE table_name = 'edi_stock_receive' 
                ORDER BY ordinal_position
            """)
        )
        print("\nEDI Stock Receive columns:")
        for row in result:
            print(f"  {row[0]}: {row[1]}")
        
    except Exception as e:
        print(f"Error: {str(e)}")
        import traceback
        traceback.print_exc()
    finally:
        db.close()

if __name__ == "__main__":
    test_opening_stock()
