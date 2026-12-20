"""
Sale Models
"""
from sqlalchemy import Column, String, Numeric, Integer, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.models.base import BaseModel

class Sale(BaseModel):
    """Sale model"""
    __tablename__ = "sales"
    
    invoice_number = Column(String, nullable=False, unique=True, index=True)
    customer_id = Column(UUID(as_uuid=True), ForeignKey("customers.id"))
    customer_name = Column(String)
    customer_phone = Column(String)
    patient_id = Column(UUID(as_uuid=True), ForeignKey("patients.id"))
    location_id = Column(UUID(as_uuid=True), ForeignKey("locations.id"))
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    subtotal = Column(Numeric(10, 2), nullable=False, default=0)
    discount_type = Column(String)  # 'percentage' or 'fixed'
    discount_value = Column(Numeric(10, 2), default=0)
    discount_amount = Column(Numeric(10, 2), nullable=False, default=0)
    tax_amount = Column(Numeric(10, 2), nullable=False, default=0)
    grand_total = Column(Numeric(10, 2), nullable=False, default=0)
    payment_method = Column(String, nullable=False)  # 'cash', 'card', 'upi', 'insurance'
    amount_received = Column(Numeric(10, 2))
    change_amount = Column(Numeric(10, 2), default=0)
    status = Column(String, nullable=False, default="completed")
    amount_due = Column(Numeric(10, 2), default=0)
    net_amount = Column(Numeric(10, 2))
    
    # Relationships
    patient = relationship("Patient", back_populates="sales", foreign_keys=[patient_id])
    location = relationship("Location", back_populates="sales", foreign_keys=[location_id])
    items = relationship("SaleItem", back_populates="sale", cascade="all, delete-orphan")

class SaleItem(BaseModel):
    """Sale item model"""
    __tablename__ = "sale_items"
    
    sale_id = Column(UUID(as_uuid=True), ForeignKey("sales.id"), nullable=False)
    medicine_id = Column(UUID(as_uuid=True), ForeignKey("medicines.id"))
    batch_id = Column(UUID(as_uuid=True), ForeignKey("batches.id"))
    medicine_name = Column(String, nullable=False)
    batch_number = Column(String)
    expiry_date = Column(String)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Numeric(10, 2), nullable=False)
    discount_percent = Column(Numeric(5, 2), default=0)
    line_total = Column(Numeric(10, 2), nullable=False)
    
    # Relationships
    sale = relationship("Sale", back_populates="items")
    batch = relationship("Batch", back_populates="sale_items")

