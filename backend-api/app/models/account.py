"""
Account Models
"""
from sqlalchemy import Column, String, Numeric, Text, ForeignKey, DateTime
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.models.base import BaseModel
from datetime import datetime
import enum


class TransactionType(str, enum.Enum):
    """Account transaction types"""
    SALE_RECEIPT = "SALE_RECEIPT"
    CUSTOMER_PAYMENT = "CUSTOMER_PAYMENT"
    PURCHASE_PAYMENT = "PURCHASE_PAYMENT"
    EXPENSE = "EXPENSE"
    CAPITAL_IN = "CAPITAL_IN"
    CAPITAL_OUT = "CAPITAL_OUT"
    ADJUSTMENT = "ADJUSTMENT"
    ECOMMERCE_ORDER = "ECOMMERCE_ORDER"
    ECOMMERCE_PAYMENT = "ECOMMERCE_PAYMENT"


class AccountTransaction(BaseModel):
    """General ledger for all financial transactions"""
    __tablename__ = "account_transactions"
    
    date = Column(DateTime(timezone=True), nullable=False, default=datetime.utcnow, index=True)
    description = Column(Text, nullable=False)
    transaction_type = Column(String, nullable=False, index=True)
    amount = Column(Numeric(10, 2), nullable=False)  # Positive for cash in, negative for cash out
    balance_after = Column(Numeric(10, 2), nullable=False)  # Running balance after this transaction
    reference_id = Column(UUID(as_uuid=True))  # ID of related record (sale_id, purchase_id, etc.)
    reference_type = Column(String)  # sale, purchase, payment, expense, ecommerce_order, etc.
    customer_id = Column(UUID(as_uuid=True), ForeignKey("customers.id"), index=True)
    supplier_id = Column(UUID(as_uuid=True), ForeignKey("suppliers.id"), index=True)
    created_by = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    
    # Relationships
    customer = relationship("Customer", backref="account_transactions")
    supplier = relationship("Supplier", backref="account_transactions")
    created_by_user = relationship("User", foreign_keys=[created_by])


class Payment(BaseModel):
    """Records customer/supplier payments"""
    __tablename__ = "payments"
    
    customer_id = Column(UUID(as_uuid=True), ForeignKey("customers.id"), index=True)
    supplier_id = Column(UUID(as_uuid=True), ForeignKey("suppliers.id"), index=True)
    amount = Column(Numeric(10, 2), nullable=False)
    payment_date = Column(DateTime(timezone=True), nullable=False, default=datetime.utcnow, index=True)
    payment_method = Column(String, nullable=False)
    description = Column(Text)
    reference_number = Column(String)
    created_by = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    
    # Relationships
    customer = relationship("Customer", backref="payments")
    supplier = relationship("Supplier", backref="payments")
    created_by_user = relationship("User", foreign_keys=[created_by])


class Expense(BaseModel):
    """Records business expenses"""
    __tablename__ = "expenses"
    
    amount = Column(Numeric(10, 2), nullable=False)
    category = Column(String(100), nullable=False, index=True)
    description = Column(Text)
    payment_method = Column(String)
    expense_date = Column(DateTime(timezone=True), nullable=False, default=datetime.utcnow, index=True)
    created_by = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    
    # Relationships
    created_by_user = relationship("User", foreign_keys=[created_by])


class InitialCapital(BaseModel):
    """Initial capital setup"""
    __tablename__ = "initial_capital"
    
    amount = Column(Numeric(10, 2), nullable=False)
    description = Column(Text)
    set_by = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    
    # Relationships
    set_by_user = relationship("User", foreign_keys=[set_by])
