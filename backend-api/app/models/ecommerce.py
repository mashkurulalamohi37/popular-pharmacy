"""
E-commerce Models
"""
from sqlalchemy import Column, String, Boolean, Numeric, Integer, Text, ForeignKey, DateTime, CheckConstraint
from sqlalchemy.dialects.postgresql import ENUM, UUID as PG_UUID
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.models.base import BaseModel
import enum


class PaymentMethod(str, enum.Enum):
    COD = "cod"
    ONLINE = "online"
    WALLET = "wallet"


class PaymentStatus(str, enum.Enum):
    PENDING = "pending"
    PAID = "paid"
    FAILED = "failed"


class OrderStatus(str, enum.Enum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    PROCESSING = "processing"
    READY = "ready"
    DISPATCHED = "dispatched"
    DELIVERED = "delivered"
    CANCELLED = "cancelled"


class DeliveryExecutiveStatus(str, enum.Enum):
    AVAILABLE = "available"
    BUSY = "busy"
    OFFLINE = "offline"


class EcommerceSetting(BaseModel):
    """E-commerce settings for a location"""
    __tablename__ = "ecommerce_settings"
    
    location_id = Column(UUID(as_uuid=True), ForeignKey("locations.id"), unique=True, nullable=False, index=True)
    is_enabled = Column(Boolean, default=False, nullable=False)
    delivery_radius_km = Column(Numeric(5, 2))
    min_order_amount = Column(Numeric(10, 2), default=0)
    delivery_charge = Column(Numeric(10, 2), default=0)
    auto_sync_inventory = Column(Boolean, default=True, nullable=False)
    
    # Relationships
    location = relationship("Location", backref="ecommerce_setting")


class EcommerceProduct(BaseModel):
    """E-commerce product catalog"""
    __tablename__ = "ecommerce_products"
    
    location_id = Column(UUID(as_uuid=True), ForeignKey("locations.id"), nullable=False, index=True)
    medicine_id = Column(UUID(as_uuid=True), ForeignKey("medicines.id"), nullable=False, index=True)
    is_listed = Column(Boolean, default=False, nullable=False)
    online_price = Column(Numeric(10, 2))
    discount_percentage = Column(Numeric(5, 2), default=0)
    max_quantity_per_order = Column(Integer, default=10)
    show_stock_availability = Column(Boolean, default=True, nullable=False)
    featured = Column(Boolean, default=False, nullable=False)
    seo_title = Column(String(255))
    seo_description = Column(Text)
    
    # Relationships
    location = relationship("Location", backref="ecommerce_products")
    medicine = relationship("Medicine", backref="ecommerce_products")
    order_items = relationship("EcommerceOrderItem", back_populates="ecommerce_product")
    reviews = relationship("ProductReview", back_populates="ecommerce_product", cascade="all, delete-orphan")
    
    __table_args__ = (
        {"comment": "E-commerce product listings"},
    )


class EcommerceOrder(BaseModel):
    """Customer orders"""
    __tablename__ = "ecommerce_orders"
    
    order_number = Column(String(50), unique=True, nullable=False, index=True)
    location_id = Column(UUID(as_uuid=True), ForeignKey("locations.id"), nullable=False, index=True)
    customer_id = Column(UUID(as_uuid=True), ForeignKey("customers.id"), nullable=False, index=True)
    total_amount = Column(Numeric(10, 2), nullable=False, default=0)
    delivery_charge = Column(Numeric(10, 2), nullable=False, default=0)
    discount_amount = Column(Numeric(10, 2), nullable=False, default=0)
    final_amount = Column(Numeric(10, 2), nullable=False, default=0)
    delivery_address = Column(Text, nullable=False)
    customer_phone = Column(String(20), nullable=False)
    customer_email = Column(String(100))
    payment_method = Column(String, nullable=False)  # Store as string, validate in API
    payment_status = Column(String, nullable=False, default=PaymentStatus.PENDING.value)
    order_status = Column(String, nullable=False, default=OrderStatus.PENDING.value)
    delivery_time_slot = Column(DateTime(timezone=True))
    delivery_executive_id = Column(UUID(as_uuid=True), ForeignKey("delivery_executives.id"))
    notes = Column(Text)
    
    # Relationships
    location = relationship("Location", backref="ecommerce_orders")
    customer = relationship("Customer", backref="ecommerce_orders")
    items = relationship("EcommerceOrderItem", back_populates="order", cascade="all, delete-orphan")
    tracking_history = relationship("OrderTracking", back_populates="order", cascade="all, delete-orphan")
    delivery_executive = relationship("DeliveryExecutive", backref="orders")


class EcommerceOrderItem(BaseModel):
    """Order items"""
    __tablename__ = "ecommerce_order_items"
    
    order_id = Column(UUID(as_uuid=True), ForeignKey("ecommerce_orders.id"), nullable=False, index=True)
    ecommerce_product_id = Column(UUID(as_uuid=True), ForeignKey("ecommerce_products.id"), nullable=False, index=True)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Numeric(10, 2), nullable=False)
    total_price = Column(Numeric(10, 2), nullable=False)
    
    # Relationships
    order = relationship("EcommerceOrder", back_populates="items")
    ecommerce_product = relationship("EcommerceProduct", back_populates="order_items")


class ProductReview(BaseModel):
    """Product reviews"""
    __tablename__ = "product_reviews"
    
    ecommerce_product_id = Column(UUID(as_uuid=True), ForeignKey("ecommerce_products.id"), nullable=False, index=True)
    customer_id = Column(UUID(as_uuid=True), ForeignKey("customers.id"), nullable=False, index=True)
    rating = Column(Integer, nullable=False)
    review_text = Column(Text)
    is_approved = Column(Boolean, default=False, nullable=False)
    
    # Relationships
    ecommerce_product = relationship("EcommerceProduct", back_populates="reviews")
    customer = relationship("Customer", backref="product_reviews")
    
    __table_args__ = (
        CheckConstraint("rating >= 1 AND rating <= 5", name="rating_check"),
    )


class DeliveryExecutive(BaseModel):
    """Delivery executives"""
    __tablename__ = "delivery_executives"
    
    location_id = Column(UUID(as_uuid=True), ForeignKey("locations.id"), nullable=False, index=True)
    name = Column(String(100), nullable=False)
    phone = Column(String(20), nullable=False)
    vehicle_number = Column(String(20))
    is_active = Column(Boolean, default=True, nullable=False)
    current_status = Column(String, nullable=False, default=DeliveryExecutiveStatus.OFFLINE.value)
    
    # Relationships
    location = relationship("Location", backref="delivery_executives")


class OrderTracking(BaseModel):
    """Order tracking history"""
    __tablename__ = "order_tracking"
    
    order_id = Column(UUID(as_uuid=True), ForeignKey("ecommerce_orders.id"), nullable=False, index=True)
    status = Column(String, nullable=False)  # Store as string, validate in API
    executed_by = Column(UUID(as_uuid=True), ForeignKey("users.id"))  # staff/delivery executive id
    notes = Column(Text)
    
    # Relationships
    order = relationship("EcommerceOrder", back_populates="tracking_history")
    executed_by_user = relationship("User", foreign_keys=[executed_by])
