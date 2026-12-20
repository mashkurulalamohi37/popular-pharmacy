"""
Seed demo generic names
"""
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal
from app.models.generic_name import GenericName

def seed_generic_names():
    """Seed demo generic names"""
    db = SessionLocal()
    try:
        # Demo generic names - common pharmaceutical generics
        demo_names = [
            {"generic_name": "Paracetamol", "therapeutic_class": "Analgesic/Antipyretic"},
            {"generic_name": "Ibuprofen", "therapeutic_class": "NSAID"},
            {"generic_name": "Amoxicillin", "therapeutic_class": "Antibiotic"},
            {"generic_name": "Ciprofloxacin", "therapeutic_class": "Antibiotic"},
            {"generic_name": "Azithromycin", "therapeutic_class": "Antibiotic"},
            {"generic_name": "Omeprazole", "therapeutic_class": "Proton Pump Inhibitor"},
            {"generic_name": "Metformin", "therapeutic_class": "Antidiabetic"},
            {"generic_name": "Amlodipine", "therapeutic_class": "Calcium Channel Blocker"},
            {"generic_name": "Atorvastatin", "therapeutic_class": "Statin"},
            {"generic_name": "Losartan", "therapeutic_class": "ARB"},
            {"generic_name": "Levothyroxine", "therapeutic_class": "Thyroid Hormone"},
            {"generic_name": "Albuterol", "therapeutic_class": "Bronchodilator"},
            {"generic_name": "Metronidazole", "therapeutic_class": "Antibiotic"},
            {"generic_name": "Cefixime", "therapeutic_class": "Antibiotic"},
            {"generic_name": "Diclofenac", "therapeutic_class": "NSAID"},
            {"generic_name": "Pantoprazole", "therapeutic_class": "Proton Pump Inhibitor"},
            {"generic_name": "Atenolol", "therapeutic_class": "Beta Blocker"},
            {"generic_name": "Furosemide", "therapeutic_class": "Diuretic"},
            {"generic_name": "Warfarin", "therapeutic_class": "Anticoagulant"},
            {"generic_name": "Insulin", "therapeutic_class": "Antidiabetic"},
            {"generic_name": "Salbutamol", "therapeutic_class": "Bronchodilator"},
            {"generic_name": "Ceftriaxone", "therapeutic_class": "Antibiotic"},
            {"generic_name": "Doxycycline", "therapeutic_class": "Antibiotic"},
            {"generic_name": "Clindamycin", "therapeutic_class": "Antibiotic"},
            {"generic_name": "Cephalexin", "therapeutic_class": "Antibiotic"},
        ]
        
        added_count = 0
        for name_data in demo_names:
            # Check if already exists
            existing = db.query(GenericName).filter(
                GenericName.generic_name == name_data["generic_name"]
            ).first()
            
            if not existing:
                generic_name = GenericName(
                    generic_name=name_data["generic_name"],
                    therapeutic_class=name_data["therapeutic_class"],
                    status=1
                )
                db.add(generic_name)
                added_count += 1
        
        db.commit()
        print(f"✅ Successfully added {added_count} generic names!")
        print(f"Total generic names in database: {db.query(GenericName).count()}")
        
    except Exception as e:
        db.rollback()
        print(f"❌ Error seeding generic names: {e}")
    finally:
        db.close()

if __name__ == "__main__":
    seed_generic_names()
