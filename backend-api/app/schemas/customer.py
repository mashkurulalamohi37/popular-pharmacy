"""
Customer Schemas
"""
from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime
import uuid

class CustomerCreate(BaseModel):
    """Customer creation schema"""
    name: str
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None

class CustomerUpdate(BaseModel):
    """Customer update schema"""
    name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    is_active: Optional[bool] = None

class CustomerResponse(BaseModel):
    """Customer response schema"""
    id: uuid.UUID
    name: str
    phone: Optional[str]
    email: Optional[str]
    address: Optional[str]
    is_active: bool
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True

