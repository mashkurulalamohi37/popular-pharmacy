"""
Add approved column to medicines table
"""
from app.core.database import SessionLocal
from sqlalchemy import text

def add_approved_column():
    db = SessionLocal()
    try:
        # Check if column exists
        result = db.execute(text("""
            SELECT column_name 
            FROM information_schema.columns 
            WHERE table_name='medicines' AND column_name='approved'
        """))
        
        if result.fetchone() is None:
            # Add the column
            db.execute(text("ALTER TABLE medicines ADD COLUMN approved BOOLEAN DEFAULT FALSE NOT NULL"))
            db.commit()
            print("✅ Successfully added 'approved' column to medicines table")
        else:
            print("✅ Column 'approved' already exists in medicines table")
    except Exception as e:
        db.rollback()
        print(f"❌ Error adding column: {e}")
    finally:
        db.close()

if __name__ == "__main__":
    add_approved_column()
