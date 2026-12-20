"""
Prescription Models
"""
from sqlalchemy import Column, String, Date, ForeignKey, Integer
from sqlalchemy.dialects.postgresql import UUID, ARRAY
from sqlalchemy.orm import relationship
from app.models.base import BaseModel

class Prescription(BaseModel):
    """Prescription model"""
    __tablename__ = "prescriptions"
    
    prescription_number = Column(String, unique=True, index=True)
    patient_id = Column(UUID(as_uuid=True), ForeignKey("patients.id"))
    doctor_name = Column(String)
    doctor_phone = Column(String)
    prescription_date = Column(Date)
    image_url = Column(String)
    ocr_raw_text = Column(String)
    status = Column(String, default="pending")  # pending, partial, dispensed, cancelled
    location_id = Column(UUID(as_uuid=True), ForeignKey("locations.id"))
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    
    # Relationships
    patient = relationship("Patient", back_populates="prescriptions")
    items = relationship("PrescriptionItem", back_populates="prescription", cascade="all, delete-orphan")

class PrescriptionItem(BaseModel):
    """Prescription item model"""
    __tablename__ = "prescription_items"
    
    prescription_id = Column(UUID(as_uuid=True), ForeignKey("prescriptions.id"), nullable=False)
    medicine_id = Column(UUID(as_uuid=True), ForeignKey("medicines.id"))
    medicine_name = Column(String, nullable=False)
    dosage = Column(String)
    frequency = Column(String)
    duration = Column(String)
    prescribed_quantity = Column(Integer, nullable=False)
    delivered_quantity = Column(Integer, default=0)
    status_flags = Column(ARRAY(String))  # LP, Mg, Pending, Continue, etc.
    refill_date = Column(Date)
    notes = Column(String)
    
    # Relationships
    prescription = relationship("Prescription", back_populates="items")
    medicine = relationship("Medicine", back_populates="prescription_items")

