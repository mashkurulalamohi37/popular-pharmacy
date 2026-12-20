"""
Purchase Order Models
"""
from sqlalchemy import Column, String, Numeric, Integer, Date, ForeignKey, Boolean
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.models.base import BaseModel

class PurchaseOrder(BaseModel):
    """Purchase order model"""
    __tablename__ = "purchase_orders"
    
    po_number = Column(String, unique=True, index=True)
    supplier_id = Column(UUID(as_uuid=True), ForeignKey("suppliers.id"), nullable=False)
    location_id = Column(UUID(as_uuid=True), ForeignKey("locations.id"), nullable=False)
    status = Column(String, default="draft")  # draft, sent, partial, received, cancelled
    total_amount = Column(Numeric(12, 2))
    notes = Column(String)
    expected_date = Column(Date)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    
    # Relationships
    supplier = relationship("Supplier", back_populates="purchase_orders")
    items = relationship("PurchaseOrderItem", back_populates="purchase_order", cascade="all, delete-orphan")

class PurchaseOrderItem(BaseModel):
    """Purchase order item model"""
    __tablename__ = "purchase_order_items"
    
    purchase_order_id = Column(UUID(as_uuid=True), ForeignKey("purchase_orders.id"), nullable=False)
    medicine_id = Column(UUID(as_uuid=True), ForeignKey("medicines.id"))
    medicine_name = Column(String, nullable=True)
    quantity_ordered = Column(Integer, nullable=False)
    quantity_received = Column(Integer, default=0)
    unit_price = Column(Numeric(10, 2), nullable=False)
    line_total = Column(Numeric(10, 2))
    
    # Relationships
    purchase_order = relationship("PurchaseOrder", back_populates="items")

