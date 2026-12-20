"""
User Models
"""
from sqlalchemy import Column, String, Boolean, ForeignKey, Enum as SQLEnum, DateTime
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
import uuid
import enum

from app.models.base import BaseModel

class AppRole(str, enum.Enum):
    ADMIN = "admin"
    PHARMACIST = "pharmacist"
    CASHIER = "cashier"

class User(BaseModel):
    """User model"""
    __tablename__ = "users"
    
    # For standalone auth system (if not using Supabase Auth)
    # If using Supabase Auth, this would reference auth.users
    email = Column(String, unique=True, index=True, nullable=False)
    encrypted_password = Column(String, nullable=False)  # Match Supabase column name
    email_confirmed_at = Column("email_confirmed_at", DateTime(timezone=True))
    is_active = Column(Boolean, default=True, nullable=False)
    is_superuser = Column(Boolean, default=False, nullable=False)
    
    # Relationships
    profile = relationship("Profile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    roles = relationship("UserRole", back_populates="user", cascade="all, delete-orphan")

class Profile(BaseModel):
    """User profile"""
    __tablename__ = "profiles"
    
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), unique=True, nullable=False)
    display_name = Column(String)
    avatar_url = Column(String)
    phone = Column(String)
    
    # Relationships
    user = relationship("User", back_populates="profile")

class UserRole(BaseModel):
    """User roles"""
    __tablename__ = "user_roles"
    
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    role = Column(String, nullable=False, default='cashier')
    
    # Relationships
    user = relationship("User", back_populates="roles")

