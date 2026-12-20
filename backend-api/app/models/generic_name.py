"""
Generic Name Model
"""
from sqlalchemy import Column, String, Integer
from app.models.base import BaseModel

class GenericName(BaseModel):
    """Generic name model for medicines"""
    __tablename__ = "generic_names"
    
    generic_name = Column(String, nullable=False, unique=True, index=True)
    therapeutic_class = Column(String)
    status = Column(Integer, default=1, nullable=False)  # 1 = active, 0 = inactive
    
    def __repr__(self):
        return f"<GenericName(generic_name='{self.generic_name}')>"
