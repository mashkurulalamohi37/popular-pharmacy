"""
E-commerce API Endpoints
"""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from typing import List, Optional
from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.user import User
from app.models.ecommerce import (
    EcommerceProduct,
    EcommerceOrder,
    EcommerceSetting,
    ProductReview,
    OrderTracking,
    OrderStatus
)
from app.models.medicine import Medicine
from app.models.batch import Batch
from app.schemas.ecommerce import (
    EcommerceProductWithDetails,
    EcommerceOrderCreate,
    EcommerceOrderResponse,
    CartValidateRequest,
    CartValidateResponse,
    ProductReviewCreate,
    ProductReviewResponse,
    OrderTrackingResponse
)
from app.services.order_processing_service import OrderProcessingService
from app.services.inventory_sync_service import InventorySyncService
from decimal import Decimal
import uuid

router = APIRouter()


# ==================== Customer Facing APIs ====================

@router.get("/products", response_model=List[EcommerceProductWithDetails])
async def list_products(
    location_id: uuid.UUID = Query(..., description="Location ID"),
    category: Optional[str] = Query(None, description="Filter by category"),
    search: Optional[str] = Query(None, description="Search by name"),
    featured: Optional[bool] = Query(None, description="Filter featured products"),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db)
):
    """List e-commerce products"""
    # Check if ecommerce is enabled
    setting = db.query(EcommerceSetting).filter(
        EcommerceSetting.location_id == location_id,
        EcommerceSetting.is_enabled == True
    ).first()
    
    if not setting:
        raise HTTPException(status_code=404, detail="E-commerce is not enabled for this location")
    
    # Build query
    query = db.query(EcommerceProduct).filter(
        EcommerceProduct.location_id == location_id,
        EcommerceProduct.is_listed == True
    )
    
    if category:
        query = query.join(Medicine).filter(Medicine.category == category)
    
    if search:
        query = query.join(Medicine).filter(
            or_(
                Medicine.name.ilike(f"%{search}%"),
                Medicine.generic_name.ilike(f"%{search}%")
            )
        )
    
    if featured is not None:
        query = query.filter(EcommerceProduct.featured == featured)
    
    products = query.join(Medicine).offset(skip).limit(limit).all()
    
    # Get stock and ratings for each product
    result = []
    for product in products:
        # Calculate available stock
        total_stock = db.query(func.sum(Batch.quantity)).filter(
            Batch.medicine_id == product.medicine_id,
            Batch.location_id == location_id
        ).scalar() or 0
        
        # Calculate average rating
        avg_rating = db.query(func.avg(ProductReview.rating)).filter(
            ProductReview.ecommerce_product_id == product.id,
            ProductReview.is_approved == True
        ).scalar()
        
        review_count = db.query(func.count(ProductReview.id)).filter(
            ProductReview.ecommerce_product_id == product.id,
            ProductReview.is_approved == True
        ).scalar() or 0
        
        result.append(EcommerceProductWithDetails(
            id=product.id,
            location_id=product.location_id,
            medicine_id=product.medicine_id,
            is_listed=product.is_listed,
            online_price=product.online_price,
            discount_percentage=product.discount_percentage,
            max_quantity_per_order=product.max_quantity_per_order,
            show_stock_availability=product.show_stock_availability,
            featured=product.featured,
            seo_title=product.seo_title,
            seo_description=product.seo_description,
            created_at=product.created_at,
            updated_at=product.updated_at,
            medicine_name=product.medicine.name if product.medicine else None,
            medicine_barcode=product.medicine.barcode if product.medicine else None,
            available_stock=int(total_stock),
            average_rating=Decimal(str(avg_rating)) if avg_rating else None,
            review_count=review_count
        ))
    
    return result


@router.get("/products/{product_id}", response_model=EcommerceProductWithDetails)
async def get_product(
    product_id: uuid.UUID,
    location_id: uuid.UUID = Query(..., description="Location ID"),
    db: Session = Depends(get_db)
):
    """Get product details"""
    product = db.query(EcommerceProduct).filter(
        EcommerceProduct.id == product_id,
        EcommerceProduct.location_id == location_id,
        EcommerceProduct.is_listed == True
    ).first()
    
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    
    # Get stock
    total_stock = db.query(func.sum(Batch.quantity)).filter(
        Batch.medicine_id == product.medicine_id,
        Batch.location_id == location_id
    ).scalar() or 0
    
    # Get ratings
    avg_rating = db.query(func.avg(ProductReview.rating)).filter(
        ProductReview.ecommerce_product_id == product.id,
        ProductReview.is_approved == True
    ).scalar()
    
    review_count = db.query(func.count(ProductReview.id)).filter(
        ProductReview.ecommerce_product_id == product.id,
        ProductReview.is_approved == True
    ).scalar() or 0
    
    return EcommerceProductWithDetails(
            id=product.id,
            location_id=product.location_id,
            medicine_id=product.medicine_id,
            is_listed=product.is_listed,
            online_price=product.online_price,
            discount_percentage=product.discount_percentage,
            max_quantity_per_order=product.max_quantity_per_order,
            show_stock_availability=product.show_stock_availability,
            featured=product.featured,
            seo_title=product.seo_title,
            seo_description=product.seo_description,
            created_at=product.created_at,
            updated_at=product.updated_at,
            medicine_name=product.medicine.name if product.medicine else None,
            medicine_barcode=product.medicine.barcode if product.medicine else None,
            available_stock=int(total_stock),
            average_rating=Decimal(str(avg_rating)) if avg_rating else None,
            review_count=review_count
        )


@router.post("/cart/validate", response_model=CartValidateResponse)
async def validate_cart(
    request: CartValidateRequest,
    location_id: uuid.UUID = Query(..., description="Location ID"),
    db: Session = Depends(get_db)
):
    """Validate cart items before checkout"""
    items = [{"ecommerce_product_id": str(item.ecommerce_product_id), "quantity": item.quantity} 
             for item in request.items]
    
    result = OrderProcessingService.validate_cart(db, str(location_id), items)
    return CartValidateResponse(**result)


@router.post("/orders", response_model=EcommerceOrderResponse)
async def create_order(
    order_data: EcommerceOrderCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Place a new order"""
    try:
        order_dict = order_data.dict()
        order_dict["items"] = [{"ecommerce_product_id": str(item.ecommerce_product_id), 
                               "quantity": item.quantity,
                               "unit_price": float(item.unit_price),
                               "total_price": float(item.total_price)}
                              for item in order_data.items]
        
        order = OrderProcessingService.process_order(
            db, order_dict, str(current_user.id)
        )
        
        # Get order with items
        db.refresh(order)
        # Load items
        order_items = db.query(EcommerceOrderItem).filter(
            EcommerceOrderItem.order_id == order.id
        ).all()
        
        order_dict = {
            "id": order.id,
            "order_number": order.order_number,
            "location_id": order.location_id,
            "customer_id": order.customer_id,
            "total_amount": order.total_amount,
            "delivery_charge": order.delivery_charge,
            "discount_amount": order.discount_amount,
            "final_amount": order.final_amount,
            "delivery_address": order.delivery_address,
            "customer_phone": order.customer_phone,
            "customer_email": order.customer_email,
            "payment_method": order.payment_method,
            "payment_status": order.payment_status,
            "order_status": order.order_status,
            "delivery_time_slot": order.delivery_time_slot,
            "delivery_executive_id": order.delivery_executive_id,
            "notes": order.notes,
            "created_at": order.created_at,
            "updated_at": order.updated_at,
            "items": [
                {
                    "id": item.id,
                    "ecommerce_product_id": item.ecommerce_product_id,
                    "quantity": item.quantity,
                    "unit_price": item.unit_price,
                    "total_price": item.total_price,
                    "product_name": item.ecommerce_product.medicine.name if item.ecommerce_product and item.ecommerce_product.medicine else None
                }
                for item in order_items
            ]
        }
        return EcommerceOrderResponse(**order_dict)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to create order: {str(e)}")


@router.get("/orders/{order_id}", response_model=EcommerceOrderResponse)
async def get_order(
    order_id: uuid.UUID,
    customer_id: Optional[uuid.UUID] = Query(None, description="Customer ID for verification"),
    db: Session = Depends(get_db)
):
    """Get order details"""
    query = db.query(EcommerceOrder).filter(EcommerceOrder.id == order_id)
    
    if customer_id:
        query = query.filter(EcommerceOrder.customer_id == customer_id)
    
    order = query.first()
    
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    
    # Load items
    order_items = db.query(EcommerceOrderItem).filter(
        EcommerceOrderItem.order_id == order.id
    ).all()
    
    order_dict = {
        "id": order.id,
        "order_number": order.order_number,
        "location_id": order.location_id,
        "customer_id": order.customer_id,
        "total_amount": order.total_amount,
        "delivery_charge": order.delivery_charge,
        "discount_amount": order.discount_amount,
        "final_amount": order.final_amount,
        "delivery_address": order.delivery_address,
        "customer_phone": order.customer_phone,
        "customer_email": order.customer_email,
        "payment_method": order.payment_method,
        "payment_status": order.payment_status,
        "order_status": order.order_status,
        "delivery_time_slot": order.delivery_time_slot,
        "delivery_executive_id": order.delivery_executive_id,
        "notes": order.notes,
        "created_at": order.created_at,
        "updated_at": order.updated_at,
        "items": [
            {
                "id": item.id,
                "ecommerce_product_id": item.ecommerce_product_id,
                "quantity": item.quantity,
                "unit_price": item.unit_price,
                "total_price": item.total_price,
                "product_name": item.ecommerce_product.medicine.name if item.ecommerce_product and item.ecommerce_product.medicine else None
            }
            for item in order_items
        ]
    }
    return EcommerceOrderResponse(**order_dict)


@router.get("/orders/{order_id}/track", response_model=List[OrderTrackingResponse])
async def track_order(
    order_id: uuid.UUID,
    db: Session = Depends(get_db)
):
    """Track order status history"""
    order = db.query(EcommerceOrder).filter(EcommerceOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    
    tracking_history = db.query(OrderTracking).filter(
        OrderTracking.order_id == order_id
    ).order_by(OrderTracking.created_at.asc()).all()
    
    result = []
    for track in tracking_history:
        executed_by_name = None
        if track.executed_by:
            user = db.query(User).filter(User.id == track.executed_by).first()
            if user:
                executed_by_name = user.email  # or user.profile.full_name if available
        
        result.append(OrderTrackingResponse(
            id=track.id,
            order_id=track.order_id,
            status=track.status,
            executed_by=track.executed_by,
            notes=track.notes,
            created_at=track.created_at,
            executed_by_name=executed_by_name
        ))
    
    return result


@router.post("/reviews", response_model=ProductReviewResponse)
async def create_review(
    review_data: ProductReviewCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Submit a product review"""
    # Find customer by user email or create association
    # For now, we'll use a customer_id from the request or create a review without customer_id
    # This needs to be adjusted based on your customer-user relationship
    
    from app.models.ecommerce import ProductReview as ReviewModel
    from app.models.customer import Customer
    
    # Find or create customer for this user
    # For now, we'll need customer_id in the request or create a customer
    # This is a simplified version - you may want to link customers to users
    customer = db.query(Customer).filter(Customer.email == current_user.email).first()
    if not customer:
        # Create a customer record if it doesn't exist
        customer = Customer(
            name=current_user.email.split("@")[0],  # Use email prefix as name
            email=current_user.email,
            is_active=True
        )
        db.add(customer)
        db.flush()
    
    review = ReviewModel(
        ecommerce_product_id=review_data.ecommerce_product_id,
        customer_id=customer.id,
        rating=review_data.rating,
        review_text=review_data.review_text,
        is_approved=False  # Require moderation
    )
    
    db.add(review)
    db.commit()
    db.refresh(review)
    
    return ProductReviewResponse.from_orm(review)


@router.get("/reviews/{product_id}", response_model=List[ProductReviewResponse])
async def get_reviews(
    product_id: uuid.UUID,
    skip: int = Query(0, ge=0),
    limit: int = Query(10, ge=1, le=50),
    db: Session = Depends(get_db)
):
    """Get approved reviews for a product"""
    reviews = db.query(ProductReview).filter(
        ProductReview.ecommerce_product_id == product_id,
        ProductReview.is_approved == True
    ).offset(skip).limit(limit).order_by(ProductReview.created_at.desc()).all()
    
    result = []
    for review in reviews:
        customer_name = None
        if review.customer:
            customer_name = review.customer.name
        
        result.append(ProductReviewResponse(
            id=review.id,
            ecommerce_product_id=review.ecommerce_product_id,
            customer_id=review.customer_id,
            rating=review.rating,
            review_text=review.review_text,
            is_approved=review.is_approved,
            created_at=review.created_at,
            customer_name=customer_name
        ))
    
    return result
