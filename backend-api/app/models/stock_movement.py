"""
Stock Movement Model
"""
from sqlalchemy import Column, String, Integer, ForeignKey, Enum as SQLEnum
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
import enum
from app.models.base import BaseModel

class MovementType(str, enum.Enum):
    PURCHASE_IN = "purchase_in"
    DISPENSE_OUT = "dispense_out"
    ADJUSTMENT_POSITIVE = "adjustment_positive"
    ADJUSTMENT_NEGATIVE = "adjustment_negative"
    TRANSFER_IN = "transfer_in"
    TRANSFER_OUT = "transfer_out"
    RETURN_TO_SUPPLIER = "return_to_supplier"
    DAMAGE_WASTAGE = "damage_wastage"
    OPENING_STOCK = "opening_stock"

class StockMovement(BaseModel):
    """Stock movement audit trail"""
    __tablename__ = "stock_movements"
    
    batch_id = Column(UUID(as_uuid=True), ForeignKey("batches.id"), nullable=False)
    location_id = Column(UUID(as_uuid=True), ForeignKey("locations.id"), nullable=False)
    movement_type = Column(SQLEnum(MovementType), nullable=False)
    quantity = Column(Integer, nullable=False)
    reference_number = Column(String)
    notes = Column(String)
    transfer_to_location_id = Column(UUID(as_uuid=True), ForeignKey("locations.id"))
    transfer_batch_id = Column(UUID(as_uuid=True), ForeignKey("batches.id"))
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    
    # Relationships
    batch = relationship("Batch", back_populates="stock_movements", foreign_keys=[batch_id])
    location = relationship("Location", foreign_keys=[location_id])

