"""
Inventory Schemas
"""
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from decimal import Decimal
from datetime import datetime, date
import uuid

class LocationCreate(BaseModel):
    """Location creation schema"""
    name: str
    address: Optional[str] = None
    phone: Optional[str] = None

class LocationResponse(BaseModel):
    """Location response schema"""
    id: uuid.UUID
    name: str
    address: Optional[str]
    phone: Optional[str]
    is_active: bool
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True

class MedicineCreate(BaseModel):
    """Medicine creation schema"""
    name: str
    barcode: Optional[str] = None
    generic_name: Optional[str] = None
    manufacturer: Optional[str] = None
    category: Optional[str] = Field(default="MEDICINE", description="Medicine category, defaults to MEDICINE")
    unit: str = "tablet"
    schedule_type: Optional[str] = None
    requires_prescription: bool = False
    reorder_level: int = Field(default=50, ge=0)

class MedicineResponse(BaseModel):
    """Medicine response schema"""
    id: uuid.UUID
    barcode: Optional[str]
    name: str
    generic_name: Optional[str]
    manufacturer: Optional[str]
    category: Optional[str]
    unit: str
    schedule_type: Optional[str]
    requires_prescription: bool
    reorder_level: int
    is_active: bool
    approved: bool
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True

class BatchResponse(BaseModel):
    """Batch response schema"""
    id: uuid.UUID
    batch_number: str
    expiry_date: date
    mrp: Decimal
    cost_price: Decimal
    quantity: int
    medicine_id: uuid.UUID
    location_id: uuid.UUID
    medicines: Optional[Dict[str, Any]] = None
    
    class Config:
        from_attributes = True

class StockReportItem(BaseModel):
    """Stock report item schema"""
    medicine_id: uuid.UUID
    medicine_name: str
    item_code: Optional[str]
    category: Optional[str]
    dosage_form: Optional[str]
    stock_qty: Decimal
    location_id: Optional[uuid.UUID] = None

