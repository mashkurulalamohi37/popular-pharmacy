"""
Medicine Model
"""
from sqlalchemy import Column, String, Boolean, Integer
from sqlalchemy.orm import relationship
from app.models.base import BaseModel

class Medicine(BaseModel):
    """Medicine/Product model"""
    __tablename__ = "medicines"
    
    barcode = Column(String, unique=True, index=True)
    name = Column(String, nullable=False, index=True)
    generic_name = Column(String)
    manufacturer = Column(String)
    category = Column(String)
    unit = Column(String, default="tablet")
    schedule_type = Column(String)  # H, H1, X, G, etc.
    requires_prescription = Column(Boolean, default=False)
    reorder_level = Column(Integer, default=50)
    is_active = Column(Boolean, default=True, nullable=False)
    approved = Column(Boolean, default=False, nullable=False)
    
    # Relationships
    batches = relationship("Batch", back_populates="medicine")
    prescription_items = relationship("PrescriptionItem", back_populates="medicine")

