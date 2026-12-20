"""
Accounts Management Routes
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy import func, text
from typing import Optional, List
from decimal import Decimal
from datetime import date
import uuid

from app.core.database import get_db
from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.models.customer import Customer
from app.models.supplier import Supplier

router = APIRouter()

@router.get("/customers")
async def get_customer_accounts(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get customer accounts summary with outstanding balances"""
    from app.models.sale import Sale
    
    result = db.execute(text("""
        SELECT 
            c.id as customer_id,
            c.name as customer_name,
            c.phone as customer_phone,
            c.email as customer_email,
            COALESCE(SUM(s.amount_due), 0) as balance,
            COUNT(s.id) as invoice_count,
            MAX(s.created_at) as last_transaction_at
        FROM customers c
        LEFT JOIN sales s ON c.id = s.customer_id AND s.amount_due > 0
        WHERE c.is_active = true
        GROUP BY c.id, c.name, c.phone, c.email
        HAVING COALESCE(SUM(s.amount_due), 0) > 0
        ORDER BY balance DESC
    """))
    
    rows = result.fetchall()
    return [
        {
            "customer_id": str(row[0]),
            "customer_name": row[1],
            "customer_phone": row[2],
            "customer_email": row[3],
            "balance": float(row[4]),
            "invoice_count": row[5],
            "last_transaction_at": row[6].isoformat() if row[6] else None
        }
        for row in rows
    ]

@router.get("/customers/{customer_id}/ledger")
async def get_customer_ledger(
    customer_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get customer ledger with all transactions"""
    from app.models.sale import Sale
    
    # Get customer
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer not found"
        )
    
    # Get sales
    sales = db.query(Sale).filter(Sale.customer_id == customer_id).all()
    
    # Calculate balance
    balance = sum(float(sale.amount_due or 0) for sale in sales)
    
    # Format transactions
    transactions = []
    for sale in sales:
        transactions.append({
            "id": str(sale.id),
            "date": sale.created_at.isoformat(),
            "description": f"Sale #{sale.invoice_number}",
            "transaction_type": "SALE",
            "amount": float(sale.net_amount or 0),
            "amount_due": float(sale.amount_due or 0),
            "reference_type": "sale",
            "reference_id": str(sale.id)
        })
    
    return {
        "customer": {
            "customer_id": str(customer.id),
            "customer_name": customer.name,
            "customer_phone": customer.phone,
            "customer_email": customer.email,
            "balance": balance
        },
        "transactions": sorted(transactions, key=lambda x: x["date"], reverse=True)
    }

@router.get("/transactions")
async def get_account_transactions(
    from_date: Optional[str] = Query(None, description="Start date (YYYY-MM-DD)"),
    to_date: Optional[str] = Query(None, description="End date (YYYY-MM-DD)"),
    transaction_type: Optional[str] = Query(None),
    limit: Optional[int] = Query(None),
    offset: Optional[int] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get account transactions (safe text-cast joins across uuid/varchar columns)"""
    from datetime import datetime

    filters = []
    params = {}

    if from_date:
        try:
            datetime.strptime(from_date, "%Y-%m-%d")
            filters.append("t.date >= :from_date")
            params["from_date"] = from_date
        except Exception:
            pass

    if to_date:
        try:
            datetime.strptime(to_date, "%Y-%m-%d")
            filters.append("t.date <= :to_date")
            params["to_date"] = f"{to_date} 23:59:59"
        except Exception:
            pass

    if transaction_type:
        filters.append("t.transaction_type = :transaction_type")
        params["transaction_type"] = transaction_type

    where_clause = f"WHERE {' AND '.join(filters)}" if filters else ""
    limit_clause = "LIMIT :limit" if limit else ""
    offset_clause = "OFFSET :offset" if offset else ""
    if limit:
        params["limit"] = limit
    if offset:
        params["offset"] = offset

    rows = db.execute(
        text(
            f"""
            SELECT
                t.id,
                t.date,
                t.description,
                t.transaction_type,
                t.amount,
                t.balance_after,
                t.reference_id,
                t.reference_type,
                t.customer_id,
                c.name AS customer_name,
                t.supplier_id,
                s.company_name AS supplier_name,
                t.created_by,
                COALESCE(p.display_name, u.email) AS created_by_name,
                sa.invoice_number AS sale_invoice_number
            FROM public.account_transactions t
            LEFT JOIN public.customers c ON c.id::text = t.customer_id::text
            LEFT JOIN public.suppliers s ON s.id::text = t.supplier_id::text
            LEFT JOIN public.users u ON u.id::text = t.created_by::text
            LEFT JOIN public.profiles p ON p.user_id = u.id
            LEFT JOIN public.sales sa ON t.reference_type = 'sale' AND sa.id::text = t.reference_id::text
            {where_clause}
            ORDER BY t.date DESC
            {limit_clause}
            {offset_clause}
            """
        ),
        params,
    ).mappings().all()

    result = []
    for r in rows:
        grn_number = None
        if r["reference_type"] == "grn" and r["reference_id"]:
            try:
                grn_row = db.execute(
                    text("SELECT grn_number FROM goods_receipt_notes WHERE id::text = :grn_id"),
                    {"grn_id": str(r["reference_id"])},
                ).first()
                if grn_row:
                    grn_number = grn_row[0]
            except Exception:
                pass

        result.append({
            "id": str(r["id"]),
            "date": r["date"].isoformat() if r["date"] else None,
            "description": r["description"],
            "transaction_type": r["transaction_type"],
            "amount": float(r["amount"] or 0),
            "balance_after": float(r["balance_after"] or 0),
            "reference_id": str(r["reference_id"]) if r["reference_id"] else None,
            "reference_type": r["reference_type"],
            "invoice_number": r["sale_invoice_number"],
            "order_number": None,
            "grn_number": grn_number,
            "customer_id": str(r["customer_id"]) if r["customer_id"] else None,
            "customer_name": r["customer_name"],
            "supplier_id": str(r["supplier_id"]) if r["supplier_id"] else None,
            "supplier_name": r["supplier_name"],
            "created_by": str(r["created_by"]) if r["created_by"] else None,
            "created_by_name": r["created_by_name"],
        })

    return result

@router.get("/balance")
async def get_current_balance(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get current cash balance"""
    from app.services.account_service import get_current_balance as get_balance
    
    balance = get_balance(db)
    return {
        "balance": float(balance),
        "currency": "BDT"
    }

@router.get("/summary")
async def get_accounts_summary(
    from_date: Optional[str] = Query(None, description="Start date (YYYY-MM-DD)"),
    to_date: Optional[str] = Query(None, description="End date (YYYY-MM-DD)"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get accounts summary"""
    from app.models.sale import Sale
    from app.models.account import AccountTransaction, InitialCapital
    from app.services.account_service import get_current_balance
    from datetime import datetime, timedelta
    
    # Parse dates if provided (end-of-day inclusive for to_date)
    date_from = None
    date_to = None
    date_to_excl = None
    if from_date:
        try:
            date_from = datetime.strptime(from_date, "%Y-%m-%d")
        except Exception:
            pass
    if to_date:
        try:
            date_to = datetime.strptime(to_date, "%Y-%m-%d")
            date_to_excl = date_to + timedelta(days=1)
        except Exception:
            pass
    
    # Get current balance
    current_balance = get_current_balance(db)
    
    # Get initial capital
    initial_capital = db.query(func.sum(InitialCapital.amount)).scalar() or Decimal("0")
    
    # Calculate total income (positive transactions)
    income_query = db.query(func.sum(AccountTransaction.amount)).filter(
        AccountTransaction.amount > 0
    )
    if date_from:
        income_query = income_query.filter(AccountTransaction.date >= date_from)
    if date_to_excl:
        income_query = income_query.filter(AccountTransaction.date < date_to_excl)
    total_income = income_query.scalar() or Decimal("0")
    
    # Calculate total expenses (negative transactions)
    expense_query = db.query(func.sum(AccountTransaction.amount)).filter(
        AccountTransaction.amount < 0
    )
    if date_from:
        expense_query = expense_query.filter(AccountTransaction.date >= date_from)
    if date_to_excl:
        expense_query = expense_query.filter(AccountTransaction.date < date_to_excl)
    total_expenses = abs(expense_query.scalar() or Decimal("0"))
    
    # Calculate total sales
    sales_query = db.query(func.sum(Sale.net_amount))
    if date_from:
        sales_query = sales_query.filter(Sale.created_at >= date_from)
    if date_to_excl:
        sales_query = sales_query.filter(Sale.created_at < date_to_excl)
    total_sales = sales_query.scalar() or Decimal("0")
    
    # Calculate customer payments
    payment_query = db.query(func.sum(AccountTransaction.amount)).filter(
        AccountTransaction.transaction_type == "CUSTOMER_PAYMENT"
    )
    if date_from:
        payment_query = payment_query.filter(AccountTransaction.date >= date_from)
    if date_to_excl:
        payment_query = payment_query.filter(AccountTransaction.date < date_to_excl)
    total_customer_payments = payment_query.scalar() or Decimal("0")
    
    # Calculate accounts receivable (from sales with amount_due > 0)
    ar_query = db.query(func.sum(Sale.amount_due)).filter(Sale.amount_due > 0)
    total_accounts_receivable = ar_query.scalar() or Decimal("0")
    
    # Calculate accounts payable (simplified - would need purchase tracking)
    total_accounts_payable = Decimal("0")
    
    # Calculate total purchases (from account transactions)
    purchase_query = db.query(func.sum(AccountTransaction.amount)).filter(
        AccountTransaction.transaction_type == "PURCHASE_PAYMENT"
    )
    if date_from:
        purchase_query = purchase_query.filter(AccountTransaction.date >= date_from)
    if date_to_excl:
        purchase_query = purchase_query.filter(AccountTransaction.date < date_to_excl)
    total_purchases = abs(purchase_query.scalar() or Decimal("0"))
    
    tx_count_q = db.query(func.count(AccountTransaction.id))
    if date_from:
        tx_count_q = tx_count_q.filter(AccountTransaction.date >= date_from)
    if date_to_excl:
        tx_count_q = tx_count_q.filter(AccountTransaction.date < date_to_excl)
    tx_count = int(tx_count_q.scalar() or 0)

    sale_rcpt_q = db.query(func.sum(AccountTransaction.amount)).filter(
        AccountTransaction.transaction_type.in_(["SALE", "SALE_RECEIPT", "sale", "sale_receipt"])
    )
    if date_from:
        sale_rcpt_q = sale_rcpt_q.filter(AccountTransaction.date >= date_from)
    if date_to_excl:
        sale_rcpt_q = sale_rcpt_q.filter(AccountTransaction.date < date_to_excl)
    sales_receipts = float(sale_rcpt_q.scalar() or 0)

    eff_sales_receipts = sales_receipts if sales_receipts > 0 else float(total_sales)
    return {
        "current_balance": float(current_balance),
        "initial_capital": float(initial_capital),
        "total_income": float(total_income),
        "total_expenses": float(total_expenses),
        "total_sales": float(total_sales),
        "sales_receipts": eff_sales_receipts,
        "total_sales_receipts": eff_sales_receipts,
        "period_cash_from_sales": eff_sales_receipts,
        "transaction_count": tx_count,
        "total_purchases": float(total_purchases),
        "total_customer_payments": float(total_customer_payments),
        "total_accounts_receivable": float(total_accounts_receivable),
        "total_accounts_payable": float(total_accounts_payable),
        "period_start": from_date,
        "period_end": to_date
    }

@router.get("/customer-dues")
async def get_customer_dues(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get customer dues (same as customer accounts)"""
    return await get_customer_accounts(current_user, db)

@router.post("/backfill-sales-transactions")
async def backfill_sales_transactions(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Backfill account transactions from existing sales"""
    from app.models.sale import Sale
    from app.models.account import AccountTransaction, TransactionType
    from app.services.account_service import create_account_transaction
    
    sales = db.query(Sale).filter(
        Sale.amount_received > 0
    ).all()
    
    inserted = 0
    skipped = 0
    
    for sale in sales:
        # Check if transaction already exists
        existing = db.query(AccountTransaction).filter(
            AccountTransaction.reference_id == sale.id,
            AccountTransaction.reference_type == "sale"
        ).first()
        
        if existing:
            skipped += 1
            continue
        
        # Create account transaction
        create_account_transaction(
            db=db,
            description=f"Sale receipt - Invoice #{sale.invoice_number}",
            transaction_type=TransactionType.SALE_RECEIPT.value,
            amount=sale.amount_received,
            reference_id=sale.id,
            reference_type="sale",
            customer_id=sale.customer_id,
            created_by=sale.user_id,
            date=sale.created_at
        )
        inserted += 1
    
    db.commit()
    
    return {
        "inserted": inserted,
        "skipped": skipped,
        "message": f"Backfill completed: {inserted} transactions added, {skipped} skipped"
    }

@router.get("/profit-loss")
async def get_profit_loss(
    date_from: Optional[date] = Query(None),
    date_to: Optional[date] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get profit and loss statement"""
    from app.models.sale import Sale, SaleItem
    from app.models.batch import Batch
    
    # Calculate revenue
    sales_query = db.query(func.sum(Sale.net_amount))
    if date_from:
        sales_query = sales_query.filter(Sale.created_at >= date_from)
    if date_to_excl:
        sales_query = sales_query.filter(Sale.created_at < date_to_excl)
    revenue = sales_query.scalar() or 0
    
    # Calculate cost of goods sold (simplified)
    # This would need proper cost tracking
    cogs = 0  # Placeholder
    
    return {
        "revenue": float(revenue),
        "cost_of_goods_sold": float(cogs),
        "gross_profit": float(revenue - cogs),
        "expenses": 0.0,
        "net_profit": float(revenue - cogs),
        "period": {
            "from": date_from.isoformat() if date_from else None,
            "to": date_to.isoformat() if date_to else None
        }
    }

