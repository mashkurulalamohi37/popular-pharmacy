"""
Patient Model
"""
from sqlalchemy import Column, String, Date, Integer, ARRAY
from sqlalchemy.orm import relationship
from app.models.base import BaseModel

class Patient(BaseModel):
    """Patient model"""
    __tablename__ = "patients"
    
    name = Column(String, nullable=False)
    phone = Column(String)
    email = Column(String)
    date_of_birth = Column(Date)
    gender = Column(String)
    address = Column(String)
    allergies = Column(ARRAY(String))
    medical_conditions = Column(ARRAY(String))
    loyalty_points = Column(Integer, default=0)
    
    # Relationships
    prescriptions = relationship("Prescription", back_populates="patient")
    sales = relationship("Sale", back_populates="patient")

