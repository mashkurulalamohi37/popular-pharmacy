"""
Authentication Schemas
"""
from pydantic import BaseModel, EmailStr, Field
from typing import Optional
from datetime import datetime
import uuid

class UserSignup(BaseModel):
    """User signup request"""
    email: EmailStr
    password: str = Field(..., min_length=6)
    display_name: Optional[str] = None

class UserLogin(BaseModel):
    """User login request"""
    email: EmailStr
    password: str
    companyCode: Optional[str] = None

class TokenResponse(BaseModel):
    """Token response"""
    token: str
    user: dict
    session: Optional[dict] = None
    profile: Optional[dict] = None
    role: Optional[str] = None
    tenant_role: Optional[str] = None
    tenant: Optional[dict] = None
    tenants: Optional[list] = None
    membership_status: Optional[str] = None
    organization_in_token: Optional[bool] = None
    menu_access_unrestricted: Optional[bool] = True

class UserResponse(BaseModel):
    """User response"""
    id: uuid.UUID
    email: str
    is_active: bool
    created_at: datetime
    
    class Config:
        from_attributes = True

