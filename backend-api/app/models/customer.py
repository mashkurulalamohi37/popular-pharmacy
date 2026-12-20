"""
Customer Model
"""
from sqlalchemy import Column, String, Boolean
from sqlalchemy.orm import relationship
from app.models.base import BaseModel

class Customer(BaseModel):
    """Customer model"""
    __tablename__ = "customers"
    
    name = Column(String, nullable=False)
    phone = Column(String, unique=True, index=True)
    email = Column(String)
    address = Column(String)
    is_active = Column(Boolean, default=True, nullable=False)
    
    # Relationships can be added here if needed

