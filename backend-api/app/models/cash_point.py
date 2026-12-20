"""
Cash Point Model
"""
from sqlalchemy import Column, String, Boolean, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.models.base import BaseModel

class CashPoint(BaseModel):
    __tablename__ = "cash_points"

    name = Column(String(255), nullable=False)
    short_name = Column(String(50), nullable=False)
    location_id = Column(UUID(as_uuid=True), ForeignKey("locations.id", ondelete="SET NULL"), nullable=True)
    type = Column(String(50), default="CASHPOINT_POS", nullable=False)
    is_enabled = Column(Boolean, default=True, nullable=False)
    tenant_id = Column(UUID(as_uuid=True), nullable=True)

    location = relationship("Location", foreign_keys=[location_id])
