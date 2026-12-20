"""
Inventory Audit Schemas
"""
from pydantic import BaseModel
from typing import Optional, List
from decimal import Decimal
from datetime import datetime, date
import uuid

class AuditItemCreate(BaseModel):
    medicine_id: uuid.UUID
    batch_id: Optional[uuid.UUID] = None
    physical_qty: Decimal
    unit_cost: Optional[Decimal] = Decimal("0.00")
    notes: Optional[str] = None

class AuditItemResponse(BaseModel):
    id: uuid.UUID
    medicine_id: uuid.UUID
    medicine_name: Optional[str] = None
    batch_id: Optional[uuid.UUID] = None
    batch_number: Optional[str] = None
    system_qty: Decimal
    physical_qty: Decimal
    discrepancy_qty: Decimal
    unit_cost: Decimal
    notes: Optional[str] = None

    class Config:
        from_attributes = True

class InventoryAuditCreate(BaseModel):
    location_id: uuid.UUID
    notes: Optional[str] = None

class InventoryAuditResponse(BaseModel):
    id: uuid.UUID
    audit_no: str
    location_id: uuid.UUID
    location_name: Optional[str] = None
    start_date: date
    close_date: Optional[date] = None
    status: str
    total_items: int
    discrepancies: int
    notes: Optional[str] = None
    items: Optional[List[AuditItemResponse]] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True
