"""
Order Processing Service for E-commerce
"""
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.models.ecommerce import (
    EcommerceOrder,
    EcommerceOrderItem,
    EcommerceProduct,
    EcommerceSetting,
    OrderTracking,
    OrderStatus,
    PaymentStatus
)
from app.models.batch import Batch
from app.services.inventory_sync_service import InventorySyncService
from typing import List, Dict, Optional
from decimal import Decimal
import logging
from datetime import datetime
import uuid

logger = logging.getLogger(__name__)


class OrderProcessingService:
    """Service to process e-commerce orders"""
    
    @staticmethod
    def generate_order_number(db: Session, location_id: str) -> str:
        """Generate unique order number"""
        # Get count of orders for this location today
        today = datetime.now().date()
        count = db.query(EcommerceOrder).filter(
            EcommerceOrder.location_id == location_id,
            func.date(EcommerceOrder.created_at) == today
        ).count()
        
        # Format: ECO-YYYYMMDD-XXXX
        order_number = f"ECO-{today.strftime('%Y%m%d')}-{count + 1:04d}"
        return order_number
    
    @staticmethod
    def validate_cart(
        db: Session,
        location_id: str,
        items: List[Dict]
    ) -> Dict:
        """
        Validate cart items before order placement
        
        Returns:
            dict with 'valid' bool, 'errors' list, and validated 'items' list
        """
        errors = []
        validated_items = []
        
        # Check if ecommerce is enabled
        setting = db.query(EcommerceSetting).filter(
            EcommerceSetting.location_id == location_id,
            EcommerceSetting.is_enabled == True
        ).first()
        
        if not setting:
            errors.append("E-commerce is not enabled for this location")
            return {"valid": False, "errors": errors, "items": []}
        
        # Validate each item
        for item in items:
            ecommerce_product_id = item.get("ecommerce_product_id")
            quantity = item.get("quantity", 0)
            
            if not ecommerce_product_id or quantity <= 0:
                errors.append(f"Invalid item: {ecommerce_product_id}")
                continue
            
            # Get ecommerce product
            ecommerce_product = db.query(EcommerceProduct).filter(
                EcommerceProduct.id == ecommerce_product_id,
                EcommerceProduct.location_id == location_id,
                EcommerceProduct.is_listed == True
            ).first()
            
            if not ecommerce_product:
                errors.append(f"Product {ecommerce_product_id} not found or not listed")
                continue
            
            # Check stock availability
            available_stock = InventorySyncService.get_available_stock(
                db, str(ecommerce_product_id), location_id
            )
            
            if available_stock < quantity:
                errors.append(
                    f"Insufficient stock for {ecommerce_product.medicine.name}. "
                    f"Available: {available_stock}, Requested: {quantity}"
                )
                continue
            
            # Check max quantity per order
            if quantity > ecommerce_product.max_quantity_per_order:
                errors.append(
                    f"Quantity exceeds maximum allowed ({ecommerce_product.max_quantity_per_order}) "
                    f"for {ecommerce_product.medicine.name}"
                )
                continue
            
            # Get price
            unit_price = ecommerce_product.online_price or Decimal("0")
            if ecommerce_product.discount_percentage > 0:
                discount = unit_price * (ecommerce_product.discount_percentage / 100)
                unit_price = unit_price - discount
            
            total_price = unit_price * quantity
            
            validated_items.append({
                "ecommerce_product_id": str(ecommerce_product_id),
                "quantity": quantity,
                "unit_price": float(unit_price),
                "total_price": float(total_price),
                "product_name": ecommerce_product.medicine.name
            })
        
        return {
            "valid": len(errors) == 0,
            "errors": errors,
            "items": validated_items
        }
    
    @staticmethod
    def process_order(
        db: Session,
        order_data: Dict,
        executed_by: Optional[str] = None
    ) -> EcommerceOrder:
        """
        Process and create an order
        
        Args:
            db: Database session
            order_data: Order data dictionary
            executed_by: User ID who created the order
            
        Returns:
            Created EcommerceOrder
        """
        location_id = order_data["location_id"]
        customer_id = order_data["customer_id"]
        items = order_data["items"]
        
        # Validate cart
        validation = OrderProcessingService.validate_cart(db, location_id, items)
        if not validation["valid"]:
            raise ValueError(f"Cart validation failed: {', '.join(validation['errors'])}")
        
        # Get settings
        setting = db.query(EcommerceSetting).filter(
            EcommerceSetting.location_id == location_id
        ).first()
        
        if not setting or not setting.is_enabled:
            raise ValueError("E-commerce is not enabled for this location")
        
        # Generate order number
        order_number = OrderProcessingService.generate_order_number(db, location_id)
        
        # Calculate totals
        total_amount = Decimal(sum(item["total_price"] for item in validation["items"]))
        delivery_charge = setting.delivery_charge if total_amount < setting.min_order_amount else Decimal("0")
        discount_amount = Decimal("0")  # Can be calculated from items
        final_amount = total_amount + delivery_charge - discount_amount
        
        # Create order
        order = EcommerceOrder(
            order_number=order_number,
            location_id=location_id,
            customer_id=customer_id,
            total_amount=total_amount,
            delivery_charge=delivery_charge,
            discount_amount=discount_amount,
            final_amount=final_amount,
            delivery_address=order_data["delivery_address"],
            customer_phone=order_data["customer_phone"],
            customer_email=order_data.get("customer_email"),
            payment_method=order_data["payment_method"],
            payment_status=PaymentStatus.PENDING,
            order_status=OrderStatus.PENDING,
            delivery_time_slot=order_data.get("delivery_time_slot"),
            notes=order_data.get("notes")
        )
        
        db.add(order)
        db.flush()  # Get order ID
        
        # Create order items
        for item in validation["items"]:
            order_item = EcommerceOrderItem(
                order_id=order.id,
                ecommerce_product_id=uuid.UUID(item["ecommerce_product_id"]),
                quantity=item["quantity"],
                unit_price=Decimal(str(item["unit_price"])),
                total_price=Decimal(str(item["total_price"]))
            )
            db.add(order_item)
        
        # Create initial tracking entry
        tracking = OrderTracking(
            order_id=order.id,
            status=OrderStatus.PENDING,
            executed_by=uuid.UUID(executed_by) if executed_by else None,
            notes="Order placed"
        )
        db.add(tracking)
        
        # Create account transaction if payment is received immediately (online payment)
        if order.payment_method in ["online", "card", "upi", "wallet"] and order.payment_status == PaymentStatus.PAID:
            from app.services.account_service import create_account_transaction
            from app.models.account import TransactionType
            create_account_transaction(
                db=db,
                description=f"E-commerce order payment - Order #{order.order_number}",
                transaction_type=TransactionType.ECOMMERCE_PAYMENT.value,
                amount=order.final_amount,  # Positive for cash in
                reference_id=order.id,
                reference_type="ecommerce_order",
                customer_id=order.customer_id,
                created_by=uuid.UUID(executed_by) if executed_by else None
            )
        
        db.commit()
        db.refresh(order)
        
        logger.info(f"Order {order_number} created successfully")
        return order
    
    @staticmethod
    def update_order_status(
        db: Session,
        order_id: str,
        new_status: OrderStatus,
        executed_by: Optional[str] = None,
        notes: Optional[str] = None
    ) -> EcommerceOrder:
        """
        Update order status and create tracking entry
        
        Args:
            db: Database session
            order_id: Order ID
            new_status: New order status
            executed_by: User ID who updated the status
            notes: Optional notes
            
        Returns:
            Updated EcommerceOrder
        """
        order = db.query(EcommerceOrder).filter(EcommerceOrder.id == order_id).first()
        if not order:
            raise ValueError(f"Order {order_id} not found")
        
        old_status = order.order_status
        order.order_status = new_status
        
        # Update payment status if order is cancelled
        if new_status == OrderStatus.CANCELLED:
            if order.payment_status == PaymentStatus.PAID:
                # Refund logic would go here
                order.payment_status = PaymentStatus.PENDING
        
        # Create tracking entry
        tracking = OrderTracking(
            order_id=order.id,
            status=new_status,
            executed_by=uuid.UUID(executed_by) if executed_by else None,
            notes=notes or f"Status changed from {old_status} to {new_status}"
        )
        db.add(tracking)
        
        db.commit()
        db.refresh(order)
        
        logger.info(f"Order {order.order_number} status updated to {new_status}")
        return order
