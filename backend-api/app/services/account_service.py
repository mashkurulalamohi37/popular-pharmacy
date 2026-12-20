"""
Account Service - Handles all account transaction creation
"""
from sqlalchemy.orm import Session
from sqlalchemy import func
from decimal import Decimal
from datetime import datetime
from app.models.account import AccountTransaction, TransactionType
import uuid


def get_current_balance(db: Session) -> Decimal:
    """Get current cash balance from all transactions"""
    result = db.query(func.sum(AccountTransaction.amount)).scalar()
    return Decimal(str(result or 0))


def create_account_transaction(
    db: Session,
    description: str,
    transaction_type: str,
    amount: Decimal,
    reference_id: uuid.UUID = None,
    reference_type: str = None,
    customer_id: uuid.UUID = None,
    supplier_id: uuid.UUID = None,
    created_by: uuid.UUID = None,
    date: datetime = None
) -> AccountTransaction:
    """
    Create an account transaction and update running balance
    
    Args:
        db: Database session
        description: Transaction description
        transaction_type: Type of transaction (from TransactionType enum)
        amount: Transaction amount (positive for cash in, negative for cash out)
        reference_id: ID of related record (sale_id, purchase_id, etc.)
        reference_type: Type of reference (sale, purchase, payment, etc.)
        customer_id: Customer ID if applicable
        supplier_id: Supplier ID if applicable
        created_by: User ID who created the transaction
        date: Transaction date (defaults to now)
    
    Returns:
        Created AccountTransaction
    """
    # Get current balance
    current_balance = get_current_balance(db)
    
    # Calculate new balance
    balance_after = current_balance + amount
    
    # Create transaction
    transaction = AccountTransaction(
        id=uuid.uuid4(),
        date=date or datetime.utcnow(),
        description=description,
        transaction_type=transaction_type,
        amount=amount,
        balance_after=balance_after,
        reference_id=reference_id,
        reference_type=reference_type,
        customer_id=customer_id,
        supplier_id=supplier_id,
        created_by=created_by
    )
    
    db.add(transaction)
    return transaction
