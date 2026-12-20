"""
Script to update all existing medicines to have category "MEDICINE" if category is null or empty
"""
import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal
from sqlalchemy import text

def update_medicine_categories():
    """Update all medicines with null or empty category to 'MEDICINE'"""
    db = SessionLocal()
    try:
        # Count medicines with null or empty category
        count_result = db.execute(
            text("""
                SELECT COUNT(*) 
                FROM public.medicines 
                WHERE category IS NULL OR category = '' OR TRIM(category) = ''
            """)
        )
        count = count_result.fetchone()[0]
        
        print(f"Found {count} medicines with null or empty category")
        
        if count == 0:
            print("All medicines already have a category set.")
            return
        
        # Update medicines with null or empty category to 'MEDICINE'
        result = db.execute(
            text("""
                UPDATE public.medicines 
                SET category = 'MEDICINE'
                WHERE category IS NULL OR category = '' OR TRIM(category) = ''
            """)
        )
        
        db.commit()
        
        updated_count = result.rowcount
        print(f"Successfully updated {updated_count} medicines to have category 'MEDICINE'")
        
        # Verify the update
        verify_result = db.execute(
            text("""
                SELECT COUNT(*) 
                FROM public.medicines 
                WHERE category IS NULL OR category = '' OR TRIM(category) = ''
            """)
        )
        remaining = verify_result.fetchone()[0]
        
        if remaining == 0:
            print("✓ All medicines now have a category set.")
        else:
            print(f"⚠ Warning: {remaining} medicines still have null or empty category")
        
        # Show summary
        summary_result = db.execute(
            text("""
                SELECT category, COUNT(*) as count
                FROM public.medicines
                WHERE is_active = true
                GROUP BY category
                ORDER BY count DESC
            """)
        )
        
        print("\nCategory Summary:")
        print("-" * 40)
        for row in summary_result.fetchall():
            category = row[0] or "NULL"
            count = row[1]
            print(f"  {category}: {count} medicines")
        
    except Exception as e:
        db.rollback()
        print(f"\nError updating medicine categories: {str(e)}")
        import traceback
        traceback.print_exc()
    finally:
        db.close()

if __name__ == "__main__":
    update_medicine_categories()
