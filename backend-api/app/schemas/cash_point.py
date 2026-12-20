"""
Cash Point Schemas
"""
from pydantic import BaseModel
from typing import Optional
from datetime import datetime
import uuid

class CashPointBase(BaseModel):
    name: str
    short_name: str
    location_id: Optional[uuid.UUID] = None
    type: str = "CASHPOINT_POS"
    is_enabled: bool = True

class CashPointCreate(CashPointBase):
    pass

class CashPointUpdate(BaseModel):
    name: Optional[str] = None
    short_name: Optional[str] = None
    location_id: Optional[uuid.UUID] = None
    type: Optional[str] = None
    is_enabled: Optional[bool] = None

class CashPointResponse(CashPointBase):
    id: uuid.UUID
    branch_name: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True
