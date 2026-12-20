"""
Patient Schemas
"""
from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime, date
import uuid

class PatientCreate(BaseModel):
    """Patient creation schema"""
    name: str
    phone: Optional[str] = None
    email: Optional[str] = None
    date_of_birth: Optional[date] = None
    gender: Optional[str] = None
    address: Optional[str] = None
    allergies: Optional[List[str]] = Field(default_factory=list)
    medical_conditions: Optional[List[str]] = Field(default_factory=list)

class PatientResponse(BaseModel):
    """Patient response schema"""
    id: uuid.UUID
    name: str
    phone: Optional[str]
    email: Optional[str]
    date_of_birth: Optional[date]
    gender: Optional[str]
    address: Optional[str]
    allergies: Optional[List[str]]
    medical_conditions: Optional[List[str]]
    loyalty_points: int
    created_at: datetime
    updated_at: datetime
    
    class Config:
        from_attributes = True

