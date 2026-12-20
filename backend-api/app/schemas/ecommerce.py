"""
E-commerce Schemas
"""
from pydantic import BaseModel, Field, EmailStr
from typing import Optional, List
from decimal import Decimal
from datetime import datetime
import uuid
from app.models.ecommerce import PaymentMethod, PaymentStatus, OrderStatus, DeliveryExecutiveStatus


# E-commerce Settings Schemas
class EcommerceSettingBase(BaseModel):
    is_enabled: bool = False
    delivery_radius_km: Optional[Decimal] = None
    min_order_amount: Decimal = Decimal("0")
    delivery_charge: Decimal = Decimal("0")
    auto_sync_inventory: bool = True


class EcommerceSettingCreate(EcommerceSettingBase):
    location_id: uuid.UUID


class EcommerceSettingUpdate(EcommerceSettingBase):
    pass


class EcommerceSettingResponse(EcommerceSettingBase):
    id: uuid.UUID
    location_id: uuid.UUID
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# E-commerce Product Schemas
class EcommerceProductBase(BaseModel):
    is_listed: bool = False
    online_price: Optional[Decimal] = None
    discount_percentage: Decimal = Decimal("0")
    max_quantity_per_order: int = 10
    show_stock_availability: bool = True
    featured: bool = False
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None


class EcommerceProductCreate(EcommerceProductBase):
    location_id: uuid.UUID
    medicine_id: uuid.UUID


class EcommerceProductUpdate(EcommerceProductBase):
    pass


class EcommerceProductResponse(EcommerceProductBase):
    id: uuid.UUID
    location_id: uuid.UUID
    medicine_id: uuid.UUID
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class EcommerceProductWithDetails(EcommerceProductResponse):
    """Product with medicine details and stock"""
    medicine_name: Optional[str] = None
    medicine_barcode: Optional[str] = None
    available_stock: int = 0
    average_rating: Optional[Decimal] = None
    review_count: int = 0


# Order Item Schemas
class OrderItemCreate(BaseModel):
    ecommerce_product_id: uuid.UUID
    quantity: int = Field(..., gt=0)
    unit_price: Decimal
    total_price: Decimal


class OrderItemResponse(BaseModel):
    id: uuid.UUID
    ecommerce_product_id: uuid.UUID
    quantity: int
    unit_price: Decimal
    total_price: Decimal
    product_name: Optional[str] = None

    class Config:
        from_attributes = True


# Order Schemas
class EcommerceOrderCreate(BaseModel):
    location_id: uuid.UUID
    customer_id: uuid.UUID
    delivery_address: str
    customer_phone: str
    customer_email: Optional[EmailStr] = None
    payment_method: PaymentMethod
    delivery_time_slot: Optional[datetime] = None
    notes: Optional[str] = None
    items: List[OrderItemCreate]


class EcommerceOrderUpdate(BaseModel):
    order_status: Optional[OrderStatus] = None
    payment_status: Optional[PaymentStatus] = None
    delivery_executive_id: Optional[uuid.UUID] = None
    notes: Optional[str] = None


class EcommerceOrderResponse(BaseModel):
    id: uuid.UUID
    order_number: str
    location_id: uuid.UUID
    customer_id: uuid.UUID
    total_amount: Decimal
    delivery_charge: Decimal
    discount_amount: Decimal
    final_amount: Decimal
    delivery_address: str
    customer_phone: str
    customer_email: Optional[str] = None
    payment_method: PaymentMethod
    payment_status: PaymentStatus
    order_status: OrderStatus
    delivery_time_slot: Optional[datetime] = None
    delivery_executive_id: Optional[uuid.UUID] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    items: List[OrderItemResponse] = []

    class Config:
        from_attributes = True


# Review Schemas
class ProductReviewCreate(BaseModel):
    ecommerce_product_id: uuid.UUID
    rating: int = Field(..., ge=1, le=5)
    review_text: Optional[str] = None


class ProductReviewUpdate(BaseModel):
    is_approved: bool


class ProductReviewResponse(BaseModel):
    id: uuid.UUID
    ecommerce_product_id: uuid.UUID
    customer_id: uuid.UUID
    rating: int
    review_text: Optional[str] = None
    is_approved: bool
    created_at: datetime
    customer_name: Optional[str] = None

    class Config:
        from_attributes = True


# Delivery Executive Schemas
class DeliveryExecutiveCreate(BaseModel):
    location_id: uuid.UUID
    name: str
    phone: str
    vehicle_number: Optional[str] = None


class DeliveryExecutiveUpdate(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    vehicle_number: Optional[str] = None
    is_active: Optional[bool] = None
    current_status: Optional[DeliveryExecutiveStatus] = None


class DeliveryExecutiveResponse(BaseModel):
    id: uuid.UUID
    location_id: uuid.UUID
    name: str
    phone: str
    vehicle_number: Optional[str] = None
    is_active: bool
    current_status: DeliveryExecutiveStatus
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Order Tracking Schemas
class OrderTrackingCreate(BaseModel):
    order_id: uuid.UUID
    status: OrderStatus
    executed_by: Optional[uuid.UUID] = None
    notes: Optional[str] = None


class OrderTrackingResponse(BaseModel):
    id: uuid.UUID
    order_id: uuid.UUID
    status: OrderStatus
    executed_by: Optional[uuid.UUID] = None
    notes: Optional[str] = None
    created_at: datetime
    executed_by_name: Optional[str] = None

    class Config:
        from_attributes = True


# Cart Validation Schema
class CartItemValidate(BaseModel):
    ecommerce_product_id: uuid.UUID
    quantity: int = Field(..., gt=0)


class CartValidateRequest(BaseModel):
    items: List[CartItemValidate]


class CartValidateResponse(BaseModel):
    valid: bool
    errors: List[str] = []
    items: List[dict] = []


# Analytics Schemas
class EcommerceAnalyticsResponse(BaseModel):
    total_orders: int
    total_revenue: Decimal
    pending_orders: int
    average_order_value: Decimal
    popular_products: List[dict] = []
    order_status_distribution: dict = {}
