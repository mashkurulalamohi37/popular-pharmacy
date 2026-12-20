"""
Purchasing Schemas
"""
from pydantic import BaseModel, Field
from typing import Optional, List
from decimal import Decimal
from datetime import datetime, date
import uuid

class SupplierCreate(BaseModel):
    """Supplier creation schema"""
    company_name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    postal_code: Optional[str] = None
    country: Optional[str] = None
    tax_id: Optional[str] = None
    website: Optional[str] = None
    notes: Optional[str] = None

class SupplierUpdate(BaseModel):
    """Supplier update schema"""
    company_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    postal_code: Optional[str] = None
    country: Optional[str] = None
    tax_id: Optional[str] = None
    website: Optional[str] = None
    notes: Optional[str] = None
    is_active: Optional[bool] = None

class SupplierPatch(SupplierUpdate):
    """Supplier patch schema (includes ID in body)"""
    id: str

class SupplierResponse(BaseModel):
    """Supplier response schema"""
    id: uuid.UUID
    company_name: str
    phone: Optional[str]
    email: Optional[str]
    address: Optional[str]
    city: Optional[str]
    state: Optional[str]
    postal_code: Optional[str]
    country: Optional[str]
    tax_id: Optional[str]
    website: Optional[str]
    notes: Optional[str]
    is_active: bool
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True

# Purchase Order Schemas
class PurchaseOrderItemCreate(BaseModel):
    """Purchase order item creation schema"""
    medicine_id: uuid.UUID
    medicine_name: str
    quantity_ordered: int = Field(gt=0)
    unit_price: Decimal = Field(gt=0)
    vat: Optional[Decimal] = Field(default=0, ge=0)
    discount: Optional[Decimal] = Field(default=0, ge=0)
    pack_size: Optional[int] = None
    supplier_id: Optional[uuid.UUID] = None

class PurchaseOrderItemResponse(BaseModel):
    """Purchase order item response schema"""
    id: uuid.UUID
    purchase_order_id: uuid.UUID
    medicine_id: Optional[uuid.UUID]
    medicine_name: str
    quantity_ordered: int
    quantity_received: int
    unit_price: Decimal
    line_total: Optional[Decimal]
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True

class PurchaseOrderCreate(BaseModel):
    """Purchase order creation schema"""
    supplier_id: uuid.UUID
    location_id: uuid.UUID
    po_date: date
    delivery_date: date
    po_expire_date: date
    purchase_type: Optional[str] = None
    item_category: Optional[str] = None
    notes: Optional[str] = None
    cs_number: Optional[str] = None
    items: List[PurchaseOrderItemCreate]

class PurchaseOrderUpdate(BaseModel):
    """Purchase order update schema"""
    status: Optional[str] = None
    notes: Optional[str] = None
    expected_date: Optional[date] = None

class PurchaseOrderResponse(BaseModel):
    """Purchase order response schema"""
    id: uuid.UUID
    po_number: str
    supplier_id: uuid.UUID
    location_id: uuid.UUID
    status: str
    total_amount: Optional[Decimal]
    notes: Optional[str]
    expected_date: Optional[date]
    user_id: Optional[uuid.UUID]
    created_at: datetime
    updated_at: datetime
    items: List[PurchaseOrderItemResponse] = []
    
    class Config:
        from_attributes = True
