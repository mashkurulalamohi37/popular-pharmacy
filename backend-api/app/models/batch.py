"""
Batch Model
"""
from sqlalchemy import Column, String, Date, Numeric, Integer, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.models.base import BaseModel

class Batch(BaseModel):
    """Batch model for inventory tracking"""
    __tablename__ = "batches"
    
    medicine_id = Column(UUID(as_uuid=True), ForeignKey("medicines.id"), nullable=False)
    location_id = Column(UUID(as_uuid=True), ForeignKey("locations.id"), nullable=False)
    batch_number = Column(String, nullable=False)
    expiry_date = Column(Date, nullable=False)
    mrp = Column(Numeric(10, 2), nullable=False)
    cost_price = Column(Numeric(10, 2), nullable=False)
    quantity = Column(Integer, nullable=False, default=0)
    supplier_id = Column(UUID(as_uuid=True), ForeignKey("suppliers.id"))
    grn_number = Column(String)
    received_date = Column(Date)
    
    # Relationships
    medicine = relationship("Medicine", back_populates="batches")
    location = relationship("Location", back_populates="batches")
    supplier = relationship("Supplier", back_populates="batches")
    stock_movements = relationship(
        "StockMovement", 
        back_populates="batch", 
        primaryjoin="Batch.id == StockMovement.batch_id",
        foreign_keys="[StockMovement.batch_id]"
    )
    sale_items = relationship("SaleItem", back_populates="batch")

