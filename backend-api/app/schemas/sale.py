"""
Sales Schemas
"""
from pydantic import BaseModel, Field
from typing import Optional, List
from decimal import Decimal
from datetime import datetime
import uuid

class SaleItemCreate(BaseModel):
    """Sale item creation schema"""
    medicine_id: Optional[uuid.UUID] = None
    batch_id: Optional[uuid.UUID] = None
    name: str
    batch_no: Optional[str] = None
    expiry: Optional[str] = None
    quantity: int = Field(..., gt=0)
    mrp: Decimal = Field(..., ge=0)
    discount: Decimal = Field(default=0, ge=0, le=100)

class SaleCreate(BaseModel):
    """Sale creation schema"""
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    customer_id: Optional[uuid.UUID] = None
    patient_id: Optional[uuid.UUID] = None
    location_id: Optional[uuid.UUID] = None
    items: List[SaleItemCreate]
    subtotal: Decimal = Field(..., ge=0)
    discount_type: Optional[str] = None  # 'percentage' or 'fixed'
    discount_value: Decimal = Field(default=0, ge=0)
    discount_amount: Decimal = Field(..., ge=0)
    tax_amount: Decimal = Field(default=0, ge=0)
    grand_total: Decimal = Field(..., gt=0)
    payment_method: str
    amount_received: Optional[Decimal] = None
    change_amount: Optional[Decimal] = Field(default=0, ge=0)

class SaleItemResponse(BaseModel):
    """Sale item response schema"""
    id: uuid.UUID
    sale_id: uuid.UUID
    medicine_id: Optional[uuid.UUID]
    batch_id: Optional[uuid.UUID]
    medicine_name: str
    batch_number: Optional[str]
    expiry_date: Optional[str]
    quantity: int
    unit_price: Decimal
    discount_percent: Decimal
    line_total: Decimal
    created_at: datetime
    
    class Config:
        from_attributes = True

class SaleResponse(BaseModel):
    """Sale response schema"""
    id: uuid.UUID
    invoice_number: str
    customer_name: Optional[str]
    customer_phone: Optional[str]
    patient_id: Optional[uuid.UUID]
    location_id: Optional[uuid.UUID]
    user_id: Optional[uuid.UUID]
    subtotal: Decimal
    discount_type: Optional[str]
    discount_value: Decimal
    discount_amount: Decimal
    tax_amount: Decimal
    grand_total: Decimal
    payment_method: str
    amount_received: Optional[Decimal]
    change_amount: Decimal
    status: str
    amount_due: Decimal
    net_amount: Optional[Decimal]
    created_at: datetime
    updated_at: datetime
    items: Optional[List[SaleItemResponse]] = []
    
    class Config:
        from_attributes = True

class SaleCreateResponse(BaseModel):
    """Sale creation response"""
    id: uuid.UUID
    invoice_number: str

