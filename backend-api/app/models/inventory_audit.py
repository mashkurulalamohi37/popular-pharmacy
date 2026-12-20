"""
Inventory Audit Models
"""
from sqlalchemy import Column, String, Integer, ForeignKey, Numeric, Date, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from datetime import date

from app.models.base import BaseModel

class InventoryAudit(BaseModel):
    __tablename__ = "inventory_audits"

    audit_no = Column(String(50), unique=True, nullable=False)
    location_id = Column(UUID(as_uuid=True), ForeignKey("locations.id", ondelete="CASCADE"), nullable=False)
    start_date = Column(Date, default=date.today, nullable=False)
    close_date = Column(Date, nullable=True)
    status = Column(String(20), default="OPEN", nullable=False) # OPEN, CLOSED
    total_items = Column(Integer, default=0, nullable=False)
    discrepancies = Column(Integer, default=0, nullable=False)
    notes = Column(Text, nullable=True)
    created_by = Column(UUID(as_uuid=True), nullable=True)
    tenant_id = Column(UUID(as_uuid=True), nullable=True)

    location = relationship("Location", foreign_keys=[location_id])
    items = relationship("InventoryAuditItem", back_populates="audit", cascade="all, delete-orphan")

class InventoryAuditItem(BaseModel):
    __tablename__ = "inventory_audit_items"

    audit_id = Column(UUID(as_uuid=True), ForeignKey("inventory_audits.id", ondelete="CASCADE"), nullable=False)
    medicine_id = Column(UUID(as_uuid=True), ForeignKey("medicines.id", ondelete="CASCADE"), nullable=False)
    batch_id = Column(UUID(as_uuid=True), ForeignKey("batches.id", ondelete="SET NULL"), nullable=True)
    system_qty = Column(Numeric(12, 2), default=0.00, nullable=False)
    physical_qty = Column(Numeric(12, 2), default=0.00, nullable=False)
    discrepancy_qty = Column(Numeric(12, 2), default=0.00, nullable=False)
    unit_cost = Column(Numeric(12, 2), default=0.00, nullable=False)
    notes = Column(Text, nullable=True)
    tenant_id = Column(UUID(as_uuid=True), nullable=True)

    audit = relationship("InventoryAudit", back_populates="items")
    medicine = relationship("Medicine", foreign_keys=[medicine_id])
    batch = relationship("Batch", foreign_keys=[batch_id])
