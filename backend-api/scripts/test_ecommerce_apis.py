"""
Test E-commerce API endpoints to verify data is accessible
"""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal
from app.models.ecommerce import (
    EcommerceSetting,
    EcommerceProduct,
    EcommerceOrder,
    ProductReview,
    DeliveryExecutive,
)
from app.models.location import Location
from app.models.medicine import Medicine
from sqlalchemy.orm import joinedload

def test_data():
    db = SessionLocal()
    try:
        # Get first location
        location = db.query(Location).filter(Location.is_active == True).first()
        if not location:
            print("❌ No active location found")
            return
        
        print(f"✓ Location: {location.name} ({location.id})")
        
        # Check settings
        setting = db.query(EcommerceSetting).filter(
            EcommerceSetting.location_id == location.id
        ).first()
        if setting:
            print(f"✓ E-commerce Settings: Enabled={setting.is_enabled}")
        else:
            print("⚠ E-commerce Settings: Not configured")
        
        # Check products
        products = db.query(EcommerceProduct).options(
            joinedload(EcommerceProduct.medicine)
        ).filter(
            EcommerceProduct.location_id == location.id
        ).all()
        
        print(f"\n📦 Products ({len(products)} total):")
        for p in products:
            print(f"  - {p.medicine.name if p.medicine else 'N/A'}")
            print(f"    Listed: {p.is_listed}, Price: {p.online_price}, Stock: {p.medicine_id}")
        
        listed_products = [p for p in products if p.is_listed]
        print(f"  → {len(listed_products)} listed products")
        
        # Check orders
        orders = db.query(EcommerceOrder).options(
            joinedload(EcommerceOrder.customer)
        ).filter(
            EcommerceOrder.location_id == location.id
        ).all()
        
        print(f"\n📋 Orders ({len(orders)} total):")
        for o in orders[:5]:  # Show first 5
            print(f"  - {o.order_number}: {o.order_status} | {o.final_amount} BDT")
        if len(orders) > 5:
            print(f"  ... and {len(orders) - 5} more")
        
        # Check reviews
        reviews = db.query(ProductReview).options(
            joinedload(ProductReview.customer)
        ).all()
        
        print(f"\n⭐ Reviews ({len(reviews)} total):")
        approved = [r for r in reviews if r.is_approved]
        print(f"  → {len(approved)} approved, {len(reviews) - len(approved)} pending")
        
        # Check delivery executives
        executives = db.query(DeliveryExecutive).filter(
            DeliveryExecutive.location_id == location.id
        ).all()
        
        print(f"\n🚚 Delivery Executives ({len(executives)} total):")
        for e in executives:
            print(f"  - {e.name}: {e.current_status}")
        
        print("\n✅ Data check complete!")
        print("\nRecommendations:")
        if not setting or not setting.is_enabled:
            print("  → Enable e-commerce in Settings page")
        if len(listed_products) == 0:
            print("  → List some products in Product Catalog page")
        if len(products) == 0:
            print("  → Sync inventory to create e-commerce products")
        
    except Exception as e:
        print(f"❌ Error: {str(e)}")
        import traceback
        traceback.print_exc()
    finally:
        db.close()

if __name__ == "__main__":
    test_data()
