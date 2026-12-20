"""
E-commerce Admin API Endpoints
"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import func, desc
from typing import List, Optional
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.user import User
from app.models.ecommerce import (
    EcommerceSetting,
    EcommerceProduct,
    EcommerceOrder,
    EcommerceOrderItem,
    ProductReview,
    DeliveryExecutive,
    OrderStatus,
    PaymentStatus
)
from app.models.medicine import Medicine
from app.models.batch import Batch
from app.schemas.ecommerce import (
    EcommerceSettingCreate,
    EcommerceSettingUpdate,
    EcommerceSettingResponse,
    EcommerceProductCreate,
    EcommerceProductUpdate,
    EcommerceProductResponse,
    EcommerceOrderUpdate,
    EcommerceOrderResponse,
    ProductReviewUpdate,
    ProductReviewResponse,
    DeliveryExecutiveCreate,
    DeliveryExecutiveUpdate,
    DeliveryExecutiveResponse,
    EcommerceAnalyticsResponse
)
from app.services.order_processing_service import OrderProcessingService
from app.services.inventory_sync_service import InventorySyncService
from decimal import Decimal
import uuid
from datetime import datetime, timedelta

router = APIRouter()


# ==================== Settings Management ====================

@router.get("/settings", response_model=EcommerceSettingResponse)
async def get_settings(
    location_id: uuid.UUID = Query(..., description="Location ID"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get e-commerce settings for a location"""
    setting = db.query(EcommerceSetting).filter(
        EcommerceSetting.location_id == location_id
    ).first()
    
    if not setting:
        raise HTTPException(status_code=404, detail="E-commerce settings not found")
    
    return EcommerceSettingResponse.from_orm(setting)


@router.post("/settings", response_model=EcommerceSettingResponse)
async def create_settings(
    setting_data: EcommerceSettingCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Create e-commerce settings"""
    # Check if settings already exist
    existing = db.query(EcommerceSetting).filter(
        EcommerceSetting.location_id == setting_data.location_id
    ).first()
    
    if existing:
        raise HTTPException(status_code=400, detail="Settings already exist for this location")
    
    setting = EcommerceSetting(**setting_data.dict())
    db.add(setting)
    db.commit()
    db.refresh(setting)
    
    return EcommerceSettingResponse.from_orm(setting)


@router.put("/settings", response_model=EcommerceSettingResponse)
async def update_settings(
    location_id: uuid.UUID = Query(..., description="Location ID"),
    setting_data: EcommerceSettingUpdate = ...,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update e-commerce settings"""
    setting = db.query(EcommerceSetting).filter(
        EcommerceSetting.location_id == location_id
    ).first()
    
    if not setting:
        raise HTTPException(status_code=404, detail="Settings not found")
    
    for key, value in setting_data.dict(exclude_unset=True).items():
        setattr(setting, key, value)
    
    db.commit()
    db.refresh(setting)
    
    return EcommerceSettingResponse.from_orm(setting)


# ==================== Product Management ====================

@router.get("/products")
async def list_products_admin(
    location_id: uuid.UUID = Query(..., description="Location ID"),
    is_listed: Optional[bool] = Query(None, description="Filter by listing status"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List e-commerce products (admin)"""
    from sqlalchemy.orm import joinedload
    
    query = db.query(EcommerceProduct).options(
        joinedload(EcommerceProduct.medicine)
    ).filter(
        EcommerceProduct.location_id == location_id
    )
    
    if is_listed is not None:
        query = query.filter(EcommerceProduct.is_listed == is_listed)
    
    products = query.offset(skip).limit(limit).all()
    
    # Calculate available stock for each product
    result = []
    for product in products:
        # Get stock from batches
        stock_query = db.query(func.coalesce(func.sum(Batch.quantity), 0)).filter(
            Batch.medicine_id == product.medicine_id,
            Batch.location_id == location_id
        )
        available_stock = int(stock_query.scalar() or 0)
        
        product_dict = {
            "id": str(product.id),
            "location_id": str(product.location_id),
            "medicine_id": str(product.medicine_id),
            "is_listed": product.is_listed,
            "online_price": float(product.online_price) if product.online_price else None,
            "discount_percentage": float(product.discount_percentage) if product.discount_percentage else 0,
            "max_quantity_per_order": product.max_quantity_per_order,
            "show_stock_availability": product.show_stock_availability,
            "featured": product.featured,
            "seo_title": product.seo_title,
            "seo_description": product.seo_description,
            "created_at": product.created_at.isoformat(),
            "updated_at": product.updated_at.isoformat(),
            "available_stock": available_stock,
            "medicine": {
                "id": str(product.medicine.id) if product.medicine else None,
                "name": product.medicine.name if product.medicine else None,
                "barcode": product.medicine.barcode if product.medicine else None,
                "generic_name": product.medicine.generic_name if product.medicine else None,
            } if product.medicine else None
        }
        result.append(product_dict)
    
    return result


@router.post("/products", response_model=EcommerceProductResponse)
async def create_product(
    product_data: EcommerceProductCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Create e-commerce product listing"""
    # Check if product already exists
    existing = db.query(EcommerceProduct).filter(
        EcommerceProduct.location_id == product_data.location_id,
        EcommerceProduct.medicine_id == product_data.medicine_id
    ).first()
    
    if existing:
        raise HTTPException(status_code=400, detail="Product listing already exists")
    
    product = EcommerceProduct(**product_data.dict())
    db.add(product)
    db.commit()
    db.refresh(product)
    
    return EcommerceProductResponse.from_orm(product)


@router.put("/products/{product_id}", response_model=EcommerceProductResponse)
async def update_product(
    product_id: uuid.UUID,
    product_data: EcommerceProductUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update e-commerce product"""
    product = db.query(EcommerceProduct).filter(EcommerceProduct.id == product_id).first()
    
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    
    for key, value in product_data.dict(exclude_unset=True).items():
        setattr(product, key, value)
    
    db.commit()
    db.refresh(product)
    
    return EcommerceProductResponse.from_orm(product)


@router.post("/products/sync", response_model=dict)
async def sync_inventory(
    location_id: uuid.UUID = Query(..., description="Location ID"),
    medicine_id: Optional[uuid.UUID] = Query(None, description="Specific medicine ID to sync"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Sync inventory products to e-commerce"""
    if medicine_id:
        # Sync single product
        result = InventorySyncService.sync_product_to_ecommerce(
            db, str(medicine_id), str(location_id), auto_create=True
        )
        if result:
            return {"success": True, "message": f"Product {medicine_id} synced"}
        return {"success": False, "message": "Failed to sync product"}
    else:
        # Sync all medicines for location
        medicines = db.query(Medicine).filter(Medicine.is_active == True).all()
        synced = 0
        for medicine in medicines:
            result = InventorySyncService.sync_product_to_ecommerce(
                db, str(medicine.id), str(location_id), auto_create=True
            )
            if result:
                synced += 1
        
        return {"success": True, "message": f"Synced {synced} products"}


# ==================== Order Management ====================

@router.get("/orders")
async def list_orders(
    location_id: uuid.UUID = Query(..., description="Location ID"),
    order_status: Optional[str] = Query(None, description="Filter by status"),
    payment_status: Optional[str] = Query(None, description="Filter by payment status"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List orders (admin)"""
    from sqlalchemy.orm import joinedload
    
    query = db.query(EcommerceOrder).options(
        joinedload(EcommerceOrder.customer),
        joinedload(EcommerceOrder.items).joinedload(EcommerceOrderItem.ecommerce_product).joinedload(EcommerceProduct.medicine)
    ).filter(
        EcommerceOrder.location_id == location_id
    )
    
    if order_status:
        query = query.filter(EcommerceOrder.order_status == order_status)
    
    if payment_status:
        query = query.filter(EcommerceOrder.payment_status == payment_status)
    
    orders = query.order_by(desc(EcommerceOrder.created_at)).offset(skip).limit(limit).all()
    
    result = []
    for order in orders:
        order_dict = {
            "id": str(order.id),
            "order_number": order.order_number,
            "location_id": str(order.location_id),
            "customer_id": str(order.customer_id),
            "total_amount": float(order.total_amount),
            "delivery_charge": float(order.delivery_charge),
            "discount_amount": float(order.discount_amount),
            "final_amount": float(order.final_amount),
            "delivery_address": order.delivery_address,
            "customer_phone": order.customer_phone,
            "customer_email": order.customer_email,
            "payment_method": order.payment_method.value if hasattr(order.payment_method, 'value') else str(order.payment_method),
            "payment_status": order.payment_status.value if hasattr(order.payment_status, 'value') else str(order.payment_status),
            "order_status": order.order_status.value if hasattr(order.order_status, 'value') else str(order.order_status),
            "delivery_time_slot": order.delivery_time_slot.isoformat() if order.delivery_time_slot else None,
            "notes": order.notes,
            "created_at": order.created_at.isoformat(),
            "updated_at": order.updated_at.isoformat(),
            "customer": {
                "id": str(order.customer.id),
                "name": order.customer.name,
                "phone": order.customer.phone,
                "email": order.customer.email,
            } if order.customer else None,
            "items": [
                {
                    "id": str(item.id),
                    "ecommerce_product_id": str(item.ecommerce_product_id),
                    "quantity": item.quantity,
                    "unit_price": float(item.unit_price),
                    "total_price": float(item.total_price),
                    "product_name": item.ecommerce_product.medicine.name if item.ecommerce_product and item.ecommerce_product.medicine else None,
                }
                for item in order.items
            ]
        }
        result.append(order_dict)
    
    return result


@router.get("/orders/{order_id}", response_model=EcommerceOrderResponse)
async def get_order_admin(
    order_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get order details (admin)"""
    order = db.query(EcommerceOrder).filter(EcommerceOrder.id == order_id).first()
    
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    
    return EcommerceOrderResponse.from_orm(order)


@router.put("/orders/{order_id}/status", response_model=EcommerceOrderResponse)
async def update_order_status(
    order_id: uuid.UUID,
    order_data: EcommerceOrderUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update order status"""
    if order_data.order_status:
        order = OrderProcessingService.update_order_status(
            db, str(order_id), order_data.order_status, str(current_user.id), order_data.notes
        )
    else:
        order = db.query(EcommerceOrder).filter(EcommerceOrder.id == order_id).first()
        if not order:
            raise HTTPException(status_code=404, detail="Order not found")
        
        if order_data.payment_status:
            old_payment_status = order.payment_status
            order.payment_status = order_data.payment_status
            
            # Create account transaction when payment is received
            if order_data.payment_status == "paid" and old_payment_status != "paid":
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
                    created_by=current_user.id
                )
        
        if order_data.delivery_executive_id:
            order.delivery_executive_id = order_data.delivery_executive_id
        
        if order_data.notes:
            order.notes = order_data.notes
        
        db.commit()
        db.refresh(order)
    
    return EcommerceOrderResponse.from_orm(order)


# ==================== Review Moderation ====================

@router.get("/reviews")
async def list_reviews(
    is_approved: Optional[bool] = Query(None, description="Filter by approval status"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List product reviews (admin)"""
    from sqlalchemy.orm import joinedload
    
    query = db.query(ProductReview).options(
        joinedload(ProductReview.customer)
    )
    
    if is_approved is not None:
        query = query.filter(ProductReview.is_approved == is_approved)
    
    reviews = query.order_by(desc(ProductReview.created_at)).offset(skip).limit(limit).all()
    
    result = []
    for review in reviews:
        result.append({
            "id": str(review.id),
            "ecommerce_product_id": str(review.ecommerce_product_id),
            "customer_id": str(review.customer_id),
            "rating": review.rating,
            "review_text": review.review_text,
            "is_approved": review.is_approved,
            "created_at": review.created_at.isoformat(),
            "updated_at": review.updated_at.isoformat(),
            "customer_name": review.customer.name if review.customer else None,
        })
    
    return result


@router.put("/reviews/{review_id}", response_model=ProductReviewResponse)
async def update_review(
    review_id: uuid.UUID,
    review_data: ProductReviewUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Approve/reject review"""
    review = db.query(ProductReview).filter(ProductReview.id == review_id).first()
    
    if not review:
        raise HTTPException(status_code=404, detail="Review not found")
    
    review.is_approved = review_data.is_approved
    db.commit()
    db.refresh(review)
    
    customer_name = None
    if review.customer:
        customer_name = review.customer.name
    
    return ProductReviewResponse(
        id=review.id,
        ecommerce_product_id=review.ecommerce_product_id,
        customer_id=review.customer_id,
        rating=review.rating,
        review_text=review.review_text,
        is_approved=review.is_approved,
        created_at=review.created_at,
        customer_name=customer_name
    )


# ==================== Delivery Executive Management ====================

@router.get("/delivery-executives", response_model=List[DeliveryExecutiveResponse])
async def list_delivery_executives(
    location_id: uuid.UUID = Query(..., description="Location ID"),
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """List delivery executives"""
    query = db.query(DeliveryExecutive).filter(
        DeliveryExecutive.location_id == location_id
    )
    
    if is_active is not None:
        query = query.filter(DeliveryExecutive.is_active == is_active)
    
    executives = query.all()
    return [DeliveryExecutiveResponse.from_orm(e) for e in executives]


@router.post("/delivery-executives", response_model=DeliveryExecutiveResponse)
async def create_delivery_executive(
    executive_data: DeliveryExecutiveCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Create delivery executive"""
    executive = DeliveryExecutive(**executive_data.dict())
    db.add(executive)
    db.commit()
    db.refresh(executive)
    
    return DeliveryExecutiveResponse.from_orm(executive)


@router.put("/delivery-executives/{executive_id}", response_model=DeliveryExecutiveResponse)
async def update_delivery_executive(
    executive_id: uuid.UUID,
    executive_data: DeliveryExecutiveUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Update delivery executive"""
    executive = db.query(DeliveryExecutive).filter(
        DeliveryExecutive.id == executive_id
    ).first()
    
    if not executive:
        raise HTTPException(status_code=404, detail="Delivery executive not found")
    
    for key, value in executive_data.dict(exclude_unset=True).items():
        setattr(executive, key, value)
    
    db.commit()
    db.refresh(executive)
    
    return DeliveryExecutiveResponse.from_orm(executive)


# ==================== Analytics ====================

@router.get("/analytics")
async def get_analytics(
    location_id: uuid.UUID = Query(..., description="Location ID"),
    start_date: Optional[str] = Query(None, description="Start date (YYYY-MM-DD)"),
    end_date: Optional[str] = Query(None, description="End date (YYYY-MM-DD)"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Get e-commerce analytics"""
    # Parse date strings to datetime objects
    if end_date:
        try:
            end_date = datetime.strptime(end_date, "%Y-%m-%d")
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid end_date format. Use YYYY-MM-DD")
    else:
        end_date = datetime.now()
    
    if start_date:
        try:
            start_date = datetime.strptime(start_date, "%Y-%m-%d")
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid start_date format. Use YYYY-MM-DD")
    else:
        start_date = end_date - timedelta(days=30)
    
    # Build query
    query = db.query(EcommerceOrder).filter(
        EcommerceOrder.location_id == location_id,
        EcommerceOrder.created_at >= start_date,
        EcommerceOrder.created_at <= end_date
    )
    
    # Total orders
    total_orders = query.count()
    
    # Total revenue (only paid orders)
    total_revenue = db.query(func.sum(EcommerceOrder.final_amount)).filter(
        EcommerceOrder.location_id == location_id,
        EcommerceOrder.payment_status == PaymentStatus.PAID.value,
        EcommerceOrder.created_at >= start_date,
        EcommerceOrder.created_at <= end_date
    ).scalar() or Decimal("0")
    
    # Pending orders
    pending_orders = query.filter(
        EcommerceOrder.order_status.in_([OrderStatus.PENDING.value, OrderStatus.CONFIRMED.value, OrderStatus.PROCESSING.value])
    ).count()
    
    # Average order value
    avg_order_value = total_revenue / total_orders if total_orders > 0 else Decimal("0")
    
    # Popular products
    popular_products = db.query(
        EcommerceProduct.medicine_id,
        Medicine.name,
        func.sum(EcommerceOrderItem.quantity).label("total_sold")
    ).join(
        EcommerceOrderItem, EcommerceOrderItem.ecommerce_product_id == EcommerceProduct.id
    ).join(
        EcommerceOrder, EcommerceOrder.id == EcommerceOrderItem.order_id
    ).join(
        Medicine, Medicine.id == EcommerceProduct.medicine_id
    ).filter(
        EcommerceOrder.location_id == location_id,
        EcommerceOrder.created_at >= start_date,
        EcommerceOrder.created_at <= end_date
    ).group_by(
        EcommerceProduct.medicine_id, Medicine.name
    ).order_by(desc("total_sold")).limit(10).all()
    
    popular_products_list = [
        {"medicine_id": str(p.medicine_id), "name": p.name, "total_sold": int(p.total_sold)}
        for p in popular_products
    ]
    
    # Order status distribution
    status_dist = {}
    for status in OrderStatus:
        count = query.filter(EcommerceOrder.order_status == status.value).count()
        status_dist[status.value] = count
    
    return {
        "total_orders": total_orders,
        "total_revenue": float(total_revenue),
        "pending_orders": pending_orders,
        "average_order_value": float(avg_order_value),
        "popular_products": popular_products_list,
        "order_status_distribution": status_dist
    }
