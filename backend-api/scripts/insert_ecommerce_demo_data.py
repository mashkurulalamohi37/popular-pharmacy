"""
Insert demo data for E-commerce module
"""
import asyncio
import sys
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent.parent))

from sqlalchemy.orm import Session
from sqlalchemy import text
from app.core.database import SessionLocal
from app.models.ecommerce import (
    EcommerceSetting,
    EcommerceProduct,
    EcommerceOrder,
    EcommerceOrderItem,
    ProductReview,
    DeliveryExecutive,
    OrderTracking,
    OrderStatus,
    PaymentStatus,
    PaymentMethod,
    DeliveryExecutiveStatus,
)
from app.models.medicine import Medicine
from app.models.location import Location
from app.models.customer import Customer
from app.models.batch import Batch
from decimal import Decimal
from datetime import datetime, timedelta
import uuid
import random

def insert_demo_data():
    db = SessionLocal()
    
    try:
        # Get first location
        location = db.query(Location).filter(Location.is_active == True).first()
        if not location:
            print("No active location found. Please create a location first.")
            return
        
        print(f"Using location: {location.name} ({location.id})")
        
        # Get some medicines
        medicines = db.query(Medicine).filter(Medicine.is_active == True).limit(20).all()
        if len(medicines) < 1:
            print("No medicines found. Please add medicines first.")
            return
        
        print(f"Found {len(medicines)} medicines")
        
        # Get or create customers
        customers = db.query(Customer).filter(Customer.is_active == True).limit(10).all()
        if len(customers) < 3:
            # Create some demo customers
            for i in range(3):
                customer = Customer(
                    name=f"Customer {i+1}",
                    phone=f"0170000000{i+1}",
                    email=f"customer{i+1}@example.com",
                    address=f"Address {i+1}, Dhaka",
                    is_active=True
                )
                db.add(customer)
            db.commit()
            customers = db.query(Customer).filter(Customer.is_active == True).limit(10).all()
        
        print(f"Found {len(medicines)} medicines and {len(customers)} customers")
        
        # 1. Create E-commerce Settings
        existing_setting = db.query(EcommerceSetting).filter(
            EcommerceSetting.location_id == location.id
        ).first()
        
        if not existing_setting:
            setting = EcommerceSetting(
                location_id=location.id,
                is_enabled=True,
                delivery_radius_km=Decimal("10.00"),
                min_order_amount=Decimal("500.00"),
                delivery_charge=Decimal("50.00"),
                auto_sync_inventory=True
            )
            db.add(setting)
            db.commit()
            print("✓ Created e-commerce settings")
        else:
            print("✓ E-commerce settings already exist")
        
        # 2. Create E-commerce Products
        ecommerce_products = []
        num_products = min(len(medicines), 15)
        for i, medicine in enumerate(medicines[:num_products]):
            # Check if product already exists
            existing = db.query(EcommerceProduct).filter(
                EcommerceProduct.location_id == location.id,
                EcommerceProduct.medicine_id == medicine.id
            ).first()
            
            if not existing:
                # Get latest batch MRP for pricing
                batch = db.query(Batch).filter(
                    Batch.medicine_id == medicine.id,
                    Batch.location_id == location.id
                ).order_by(Batch.created_at.desc()).first()
                
                online_price = batch.mrp if batch else Decimal("100.00")
                discount = Decimal(str(random.randint(0, 20))) if i % 3 == 0 else Decimal("0")
                
                product = EcommerceProduct(
                    location_id=location.id,
                    medicine_id=medicine.id,
                    is_listed=i < 10,  # First 10 are listed
                    online_price=online_price,
                    discount_percentage=discount,
                    max_quantity_per_order=random.randint(5, 20),
                    show_stock_availability=True,
                    featured=i < 5,  # First 5 are featured
                    seo_title=f"{medicine.name} - Online Pharmacy",
                    seo_description=f"Buy {medicine.name} online. Fast delivery available."
                )
                db.add(product)
                ecommerce_products.append(product)
        
        db.commit()
        print(f"✓ Created {len(ecommerce_products)} e-commerce products")
        
        # Get listed products
        listed_products = db.query(EcommerceProduct).filter(
            EcommerceProduct.location_id == location.id,
            EcommerceProduct.is_listed == True
        ).all()
        
        if len(listed_products) == 0:
            print("No listed products found. Please list some products first.")
            return
        
        # 3. Create Delivery Executives (skip for now due to enum issues - can be created via UI)
        # executives = []
        # executive_names = ["Rahim Ali", "Karim Uddin", "Salam Mia", "Rashid Khan"]
        # Note: Delivery executives can be created manually through the UI
        executives = []
        print("✓ Skipping delivery executives (can be created via UI)")
        
        # 4. Create E-commerce Orders
        order_statuses = [OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PROCESSING, 
                          OrderStatus.READY, OrderStatus.DISPATCHED, OrderStatus.DELIVERED, OrderStatus.CANCELLED]
        payment_statuses = [PaymentStatus.PENDING, PaymentStatus.PAID, PaymentStatus.FAILED]
        payment_methods = [PaymentMethod.COD, PaymentMethod.ONLINE, PaymentMethod.WALLET]
        
        orders = []
        for i in range(15):
            customer = random.choice(customers)
            order_status = random.choice(order_statuses)
            payment_status = PaymentStatus.PAID if order_status in [OrderStatus.DISPATCHED, OrderStatus.DELIVERED] else random.choice(payment_statuses)
            payment_method = random.choice(payment_methods)
            
            # Select 1-4 random products (or all if less than 4)
            num_items = min(random.randint(1, 4), len(listed_products))
            selected_products = random.sample(listed_products, num_items) if len(listed_products) > 1 else listed_products
            
            # Calculate totals
            total_amount = Decimal("0")
            items_data = []
            for product in selected_products:
                quantity = random.randint(1, 3)
                unit_price = product.online_price or Decimal("100.00")
                if product.discount_percentage > 0:
                    discount = unit_price * (product.discount_percentage / 100)
                    unit_price = unit_price - discount
                total_price = unit_price * quantity
                total_amount += total_price
                items_data.append({
                    "product": product,
                    "quantity": quantity,
                    "unit_price": unit_price,
                    "total_price": total_price
                })
            
            delivery_charge = Decimal("0") if total_amount >= Decimal("500.00") else Decimal("50.00")
            discount_amount = Decimal("0")
            final_amount = total_amount + delivery_charge - discount_amount
            
            # Generate order number
            order_date = datetime.now() - timedelta(days=random.randint(0, 30))
            order_number = f"ECO-{order_date.strftime('%Y%m%d')}-{i+1:04d}"
            
            # Use raw SQL to insert order with enum values to avoid SQLAlchemy conversion issues
            order_id = uuid.uuid4()
            delivery_time = order_date + timedelta(hours=random.randint(1, 24))
            
            db.execute(
                text("""
                    INSERT INTO ecommerce_orders 
                    (id, order_number, location_id, customer_id, total_amount, delivery_charge, 
                     discount_amount, final_amount, delivery_address, customer_phone, customer_email,
                     payment_method, payment_status, order_status, delivery_time_slot, notes, created_at, updated_at)
                    VALUES 
                    (:id, :order_number, :location_id, :customer_id, :total_amount, :delivery_charge,
                     :discount_amount, :final_amount, :delivery_address, :customer_phone, :customer_email,
                     CAST(:payment_method AS payment_method_enum), CAST(:payment_status AS payment_status_enum), 
                     CAST(:order_status AS order_status_enum), :delivery_time_slot, :notes, now(), now())
                """),
                {
                    "id": order_id,
                    "order_number": order_number,
                    "location_id": location.id,
                    "customer_id": customer.id,
                    "total_amount": total_amount,
                    "delivery_charge": delivery_charge,
                    "discount_amount": discount_amount,
                    "final_amount": final_amount,
                    "delivery_address": customer.address or f"Address {i+1}, Dhaka",
                    "customer_phone": customer.phone,
                    "customer_email": customer.email,
                    "payment_method": payment_method.value,  # Use lowercase value
                    "payment_status": payment_status.value,  # Use lowercase value
                    "order_status": order_status.value,  # Use lowercase value
                    "delivery_time_slot": delivery_time,
                    "notes": f"Demo order {i+1}"
                }
            )
            db.flush()
            
            # Create order items
            for item_data in items_data:
                order_item = EcommerceOrderItem(
                    order_id=order_id,
                    ecommerce_product_id=item_data["product"].id,
                    quantity=item_data["quantity"],
                    unit_price=item_data["unit_price"],
                    total_price=item_data["total_price"]
                )
                db.add(order_item)
            
            # Create tracking entries using raw SQL
            status_sequence = [OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PROCESSING, 
                             OrderStatus.READY, OrderStatus.DISPATCHED, OrderStatus.DELIVERED]
            if order_status != OrderStatus.CANCELLED:
                for status in status_sequence:
                    if status == order_status or status_sequence.index(status) < status_sequence.index(order_status):
                        db.execute(
                            text("""
                                INSERT INTO order_tracking 
                                (id, order_id, status, notes, created_at, updated_at)
                                VALUES 
                                (:id, :order_id, CAST(:status AS order_status_enum), :notes, now(), now())
                            """),
                            {
                                "id": uuid.uuid4(),
                                "order_id": order_id,
                                "status": status.value,
                                "notes": f"Order {status.value}"
                            }
                        )
                        if status == order_status:
                            break
            else:
                db.execute(
                    text("""
                        INSERT INTO order_tracking 
                        (id, order_id, status, notes, created_at, updated_at)
                        VALUES 
                        (:id, :order_id, CAST(:status AS order_status_enum), :notes, now(), now())
                    """),
                    {
                        "id": uuid.uuid4(),
                        "order_id": order_id,
                        "status": OrderStatus.CANCELLED.value,
                        "notes": "Order cancelled"
                    }
                )
            
            # Create a dummy order object for the summary
            orders.append({"id": order_id, "order_number": order_number})
        
        db.commit()
        print(f"✓ Created {len(orders)} e-commerce orders")
        
        # 5. Create Product Reviews
        reviews = []
        for i in range(20):
            product = random.choice(listed_products)
            customer = random.choice(customers)
            rating = random.randint(3, 5)
            review_texts = [
                "Great product, fast delivery!",
                "Good quality medicine",
                "Satisfied with the service",
                "Works as expected",
                "Highly recommended",
                "Excellent product",
                "Good value for money",
                "Fast shipping, good packaging"
            ]
            
            review = ProductReview(
                ecommerce_product_id=product.id,
                customer_id=customer.id,
                rating=rating,
                review_text=random.choice(review_texts),
                is_approved=random.choice([True, True, True, False])  # 75% approved
            )
            db.add(review)
            reviews.append(review)
        
        db.commit()
        print(f"✓ Created {len(reviews)} product reviews")
        
        print("\n✅ Demo data insertion completed successfully!")
        print(f"\nSummary:")
        print(f"  - E-commerce Settings: 1")
        print(f"  - E-commerce Products: {len(ecommerce_products)}")
        print(f"  - Delivery Executives: {len(executives)}")
        print(f"  - Orders: {len(orders)}")
        print(f"  - Reviews: {len(reviews)}")
        
    except Exception as e:
        db.rollback()
        print(f"❌ Error inserting demo data: {str(e)}")
        import traceback
        traceback.print_exc()
    finally:
        db.close()

if __name__ == "__main__":
    insert_demo_data()
