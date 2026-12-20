"""
Store Supplier Discount Schemas
"""
from pydantic import BaseModel
from typing import Optional
from decimal import Decimal
from datetime import datetime
import uuid

class StoreSupplierDiscountBase(BaseModel):
    location_id: uuid.UUID
    supplier_id: uuid.UUID
    item_id: Optional[uuid.UUID] = None
    med_disc_pct: Decimal = Decimal("0.00")
    med_disc_amt: Decimal = Decimal("0.00")
    non_med_disc_pct: Decimal = Decimal("0.00")
    non_med_disc_amt: Decimal = Decimal("0.00")
    is_active: bool = True

class StoreSupplierDiscountCreate(StoreSupplierDiscountBase):
    pass

class StoreSupplierDiscountUpdate(BaseModel):
    location_id: Optional[uuid.UUID] = None
    supplier_id: Optional[uuid.UUID] = None
    item_id: Optional[uuid.UUID] = None
    med_disc_pct: Optional[Decimal] = None
    med_disc_amt: Optional[Decimal] = None
    non_med_disc_pct: Optional[Decimal] = None
    non_med_disc_amt: Optional[Decimal] = None
    is_active: Optional[bool] = None

class StoreSupplierDiscountResponse(StoreSupplierDiscountBase):
    id: uuid.UUID
    branch_name: Optional[str] = None
    supplier_name: Optional[str] = None
    item_name: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True
