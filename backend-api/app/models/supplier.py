"""
Supplier Model
"""
from sqlalchemy import Column, String, Integer, Boolean
from sqlalchemy.orm import relationship
from app.models.base import BaseModel

class Supplier(BaseModel):
    """Supplier model"""
    __tablename__ = "suppliers"
    
    company_name = Column(String, nullable=False)
    contact_person = Column(String)  # Legacy field, may not be used
    phone = Column(String)
    email = Column(String)
    address = Column(String)
    city = Column(String)
    state = Column(String)
    postal_code = Column(String)
    country = Column(String)
    tax_id = Column(String)  # GST number or tax ID
    gst_number = Column(String)  # Legacy alias for tax_id
    website = Column(String)
    notes = Column(String)
    payment_terms = Column(String)
    lead_time_days = Column(Integer, default=7)
    is_active = Column(Boolean, default=True, nullable=False)
    
    # Relationships
    batches = relationship("Batch", back_populates="supplier")
    purchase_orders = relationship("PurchaseOrder", back_populates="supplier")

