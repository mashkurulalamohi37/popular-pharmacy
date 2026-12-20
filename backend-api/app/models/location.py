"""
Location Model
"""
from sqlalchemy import Column, String, Boolean
from sqlalchemy.orm import relationship
from app.models.base import BaseModel

class Location(BaseModel):
    """Location/Branch model"""
    __tablename__ = "locations"
    
    name = Column(String, nullable=False)
    address = Column(String)
    phone = Column(String)
    is_active = Column(Boolean, default=True, nullable=False)
    
    # Relationships
    batches = relationship("Batch", back_populates="location", cascade="all, delete-orphan")
    sales = relationship("Sale", back_populates="location")

