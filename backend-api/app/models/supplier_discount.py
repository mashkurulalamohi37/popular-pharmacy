"""
Store Supplier Discount Model
"""
from sqlalchemy import Column, String, Boolean, ForeignKey, Numeric
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship

from app.models.base import BaseModel

class StoreSupplierDiscount(BaseModel):
    __tablename__ = "store_supplier_discounts"

    location_id = Column(UUID(as_uuid=True), ForeignKey("locations.id", ondelete="CASCADE"), nullable=False)
    supplier_id = Column(UUID(as_uuid=True), ForeignKey("suppliers.id", ondelete="CASCADE"), nullable=False)
    item_id = Column(UUID(as_uuid=True), ForeignKey("medicines.id", ondelete="SET NULL"), nullable=True)
    med_disc_pct = Column(Numeric(5, 2), default=0.00, nullable=False)
    med_disc_amt = Column(Numeric(12, 2), default=0.00, nullable=False)
    non_med_disc_pct = Column(Numeric(5, 2), default=0.00, nullable=False)
    non_med_disc_amt = Column(Numeric(12, 2), default=0.00, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    tenant_id = Column(UUID(as_uuid=True), nullable=True)

    location = relationship("Location", foreign_keys=[location_id])
    supplier = relationship("Supplier", foreign_keys=[supplier_id])
    medicine = relationship("Medicine", foreign_keys=[item_id])
