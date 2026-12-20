"""
Prescription Schemas
"""
from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime, date
import uuid

class PrescriptionItemCreate(BaseModel):
    """Prescription item creation schema"""
    medicine_id: Optional[uuid.UUID] = None
    medicine_name: str
    dosage: Optional[str] = None
    frequency: Optional[str] = None
    duration: Optional[str] = None
    prescribed_quantity: int = Field(..., gt=0)
    status_flags: Optional[List[str]] = Field(default_factory=list)

class PrescriptionCreate(BaseModel):
    """Prescription creation schema"""
    prescription_number: Optional[str] = None
    patient_id: Optional[uuid.UUID] = None
    doctor_name: Optional[str] = None
    doctor_phone: Optional[str] = None
    prescription_date: Optional[date] = None
    image_url: Optional[str] = None
    ocr_raw_text: Optional[str] = None
    location_id: Optional[uuid.UUID] = None
    items: List[PrescriptionItemCreate]

class PrescriptionItemResponse(BaseModel):
    """Prescription item response schema"""
    id: uuid.UUID
    prescription_id: uuid.UUID
    medicine_id: Optional[uuid.UUID]
    medicine_name: str
    dosage: Optional[str]
    frequency: Optional[str]
    duration: Optional[str]
    prescribed_quantity: int
    delivered_quantity: int
    pending_quantity: int
    status_flags: Optional[List[str]]
    refill_date: Optional[date]
    notes: Optional[str]
    created_at: datetime
    
    class Config:
        from_attributes = True

class PrescriptionResponse(BaseModel):
    """Prescription response schema"""
    id: uuid.UUID
    prescription_number: Optional[str]
    patient_id: Optional[uuid.UUID]
    doctor_name: Optional[str]
    doctor_phone: Optional[str]
    prescription_date: Optional[date]
    image_url: Optional[str]
    ocr_raw_text: Optional[str]
    status: str
    location_id: Optional[uuid.UUID]
    user_id: Optional[uuid.UUID]
    created_at: datetime
    updated_at: datetime
    items: Optional[List[PrescriptionItemResponse]] = []
    
    class Config:
        from_attributes = True

