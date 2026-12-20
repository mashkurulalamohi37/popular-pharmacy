"""
Sales Routes
"""
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import func, text
from typing import Optional, List
from decimal import Decimal
import uuid
from datetime import datetime

from app.core.database import get_db
from app.core.dependencies import get_current_active_user
from app.core.logging import logger
from app.models.user import User
from app.models.sale import Sale, SaleItem
from app.models.location import Location
from app.models.customer import Customer
from app.models.batch import Batch
from app.schemas.sale import SaleCreate, SaleCreateResponse, SaleResponse, SaleItemResponse
from app.services.account_service import create_account_transaction
from app.models.account import TransactionType

router = APIRouter()


def _generate_invoice_number(db: Session) -> str:
    """Generate invoice like INV-YYYYMMDD-0001."""
    date_prefix = datetime.utcnow().strftime("INV-%Y%m%d-")
    latest = (
        db.query(Sale.invoice_number)
        .filter(Sale.invoice_number.like(f"{date_prefix}%"))
        .order_by(Sale.created_at.desc())
        .first()
    )

    next_seq = 1
    if latest and latest[0]:
        try:
            next_seq = int(str(latest[0]).split("-")[-1]) + 1
        except Exception:
            next_seq = 1

    return f"{date_prefix}{next_seq:04d}"

@router.post("", response_model=SaleCreateResponse)
@router.post("/", response_model=SaleCreateResponse)
async def create_sale(
    sale_data: SaleCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create a new sale"""
    try:
        # Resolve or create customer (by phone) before saving the sale
        resolved_customer_id = sale_data.customer_id
        resolved_customer_name = sale_data.customer_name
        resolved_customer_phone = sale_data.customer_phone
        
        if sale_data.customer_phone and not resolved_customer_id:
            existing_customer = db.query(Customer).filter(
                Customer.phone == sale_data.customer_phone
            ).first()
            
            if existing_customer:
                resolved_customer_id = existing_customer.id
                resolved_customer_phone = existing_customer.phone
                resolved_customer_name = resolved_customer_name or existing_customer.name
                
                # Keep customer name up to date when provided
                if sale_data.customer_name and sale_data.customer_name != existing_customer.name:
                    existing_customer.name = sale_data.customer_name
                    db.flush()
                    resolved_customer_name = sale_data.customer_name
            else:
                # Create new customer
                new_customer = Customer(
                    name=sale_data.customer_name or "Walk-in Customer",
                    phone=sale_data.customer_phone
                )
                db.add(new_customer)
                db.flush()
                resolved_customer_id = new_customer.id
                resolved_customer_name = new_customer.name
                resolved_customer_phone = new_customer.phone
        
        # Resolve location: use provided locationId or derive from first batch
        resolved_location_id = sale_data.location_id
        if not resolved_location_id and sale_data.items:
            # Try to get location from any batch in items
            for item in sale_data.items:
                if item.batch_id:
                    batch = db.query(Batch).filter(Batch.id == item.batch_id).first()
                    if batch and batch.location_id:
                        resolved_location_id = batch.location_id
                        break
        
        # If still no location, get default active location
        if not resolved_location_id:
            default_location = db.query(Location).filter(
                Location.is_active == True
            ).order_by(Location.created_at.asc()).first()
            
            if default_location:
                resolved_location_id = default_location.id
            else:
                # Last resort: get ANY location
                any_location = db.query(Location).order_by(Location.created_at.asc()).first()
                if any_location:
                    resolved_location_id = any_location.id
                else:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="No location found. Please set up a location first."
                    )
        
        # Calculate amount due (for credit tracking)
        final_amount_received = sale_data.amount_received or sale_data.grand_total
        amount_due = sale_data.grand_total - final_amount_received
        invoice_number = _generate_invoice_number(db)
        
        # Create sale
        new_sale = Sale(
            invoice_number=invoice_number,
            customer_id=resolved_customer_id,
            customer_name=resolved_customer_name,
            customer_phone=resolved_customer_phone,
            patient_id=sale_data.patient_id,
            location_id=resolved_location_id,
            user_id=current_user.id,
            subtotal=sale_data.subtotal,
            discount_type=sale_data.discount_type,
            discount_value=sale_data.discount_value,
            discount_amount=sale_data.discount_amount,
            tax_amount=sale_data.tax_amount,
            grand_total=sale_data.grand_total,
            payment_method=sale_data.payment_method,
            amount_received=final_amount_received,
            change_amount=sale_data.change_amount or Decimal("0"),
            status="completed",
            amount_due=amount_due,
            net_amount=sale_data.grand_total
        )
        db.add(new_sale)
        db.flush()
        
        # Create sale items
        for item in sale_data.items:
            line_total = item.mrp * item.quantity * (1 - (item.discount or Decimal("0")) / Decimal("100"))
            
            sale_item = SaleItem(
                sale_id=new_sale.id,
                medicine_id=item.medicine_id,
                batch_id=item.batch_id,
                medicine_name=item.name,
                batch_number=item.batch_no,
                expiry_date=item.expiry,
                quantity=item.quantity,
                unit_price=item.mrp,
                discount_percent=item.discount or Decimal("0"),
                line_total=line_total
            )
            db.add(sale_item)
            
            # Deduct sold quantity from batch stock (works on both batches table and batches view)
            if item.batch_id and item.quantity and int(item.quantity) > 0:
                try:
                    db.execute(
                        text(
                            """
                            UPDATE public.batches
                            SET quantity = GREATEST(0, COALESCE(quantity, 0) - :qty)
                            WHERE id = :bid
                            """
                        ),
                        {"qty": int(item.quantity), "bid": str(item.batch_id)},
                    )
                except Exception as stock_err:
                    logger.warning(f"Batch quantity deduction skipped for {item.batch_id}: {stock_err}")
        
        # Create account transaction for sale receipt (if payment received).
        # Do not fail the sale if accounts posting has a configuration issue.
        if final_amount_received > 0:
            try:
                from app.models.account import TransactionType
                create_account_transaction(
                    db=db,
                    description=f"Sale receipt - Invoice #{new_sale.invoice_number}",
                    transaction_type=TransactionType.SALE_RECEIPT.value,
                    amount=final_amount_received,  # Positive for cash in
                    reference_id=new_sale.id,
                    reference_type="sale",
                    customer_id=resolved_customer_id,
                    created_by=current_user.id,
                    date=new_sale.created_at
                )
            except Exception as account_error:
                print(f"Warning: Failed to create account transaction for sale {new_sale.id}: {account_error}")
        
        # If there's amount due, it will be tracked separately when customer pays
        
        db.commit()
        db.refresh(new_sale)
        
        return SaleCreateResponse(
            id=new_sale.id,
            invoice_number=new_sale.invoice_number
        )
        
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create sale: {str(e)}"
        )

@router.get("", response_model=List[SaleResponse])
@router.get("/", response_model=List[SaleResponse])
async def get_sales(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    payment_method: Optional[str] = None,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get sales with filters"""
    query = db.query(Sale)
    
    if date_from:
        query = query.filter(Sale.created_at >= date_from)
    if date_to:
        query = query.filter(Sale.created_at <= date_to)
    if payment_method and payment_method != "all":
        query = query.filter(Sale.payment_method == payment_method)
    
    sales = query.order_by(Sale.created_at.desc()).all()
    
    # Load items for each sale
    result = []
    for sale in sales:
        sale_dict = {
            "id": sale.id,
            "invoice_number": sale.invoice_number,
            "customer_name": sale.customer_name,
            "customer_phone": sale.customer_phone,
            "patient_id": sale.patient_id,
            "location_id": sale.location_id,
            "user_id": sale.user_id,
            "subtotal": sale.subtotal,
            "discount_type": sale.discount_type,
            "discount_value": sale.discount_value,
            "discount_amount": sale.discount_amount,
            "tax_amount": sale.tax_amount,
            "grand_total": sale.grand_total,
            "payment_method": sale.payment_method,
            "amount_received": sale.amount_received,
            "change_amount": sale.change_amount,
            "status": sale.status,
            "amount_due": sale.amount_due,
            "net_amount": sale.net_amount,
            "created_at": sale.created_at,
            "updated_at": sale.updated_at,
            "items": []
        }
        
        # Get sale items
        items = db.query(SaleItem).filter(SaleItem.sale_id == sale.id).all()
        for item in items:
            sale_dict["items"].append({
                "id": item.id,
                "sale_id": item.sale_id,
                "medicine_id": item.medicine_id,
                "batch_id": item.batch_id,
                "medicine_name": item.medicine_name,
                "batch_number": item.batch_number,
                "expiry_date": item.expiry_date,
                "quantity": item.quantity,
                "unit_price": item.unit_price,
                "discount_percent": item.discount_percent,
                "line_total": item.line_total,
                "created_at": item.created_at
            })
        
        result.append(sale_dict)
    
    return result

@router.get("/lookup")
async def lookup_sale_by_invoice(
    invoice: str = Query(..., description="Invoice number to look up"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    """Look up a sale and its items by invoice number"""
    sale = db.query(Sale).filter(func.lower(Sale.invoice_number) == invoice.strip().lower()).first()
    if not sale:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Invoice {invoice} not found")
    items = db.query(SaleItem).filter(SaleItem.sale_id == sale.id).all()
    return {
        "id": str(sale.id),
        "invoice_number": sale.invoice_number,
        "customer_id": str(sale.customer_id) if sale.customer_id else None,
        "customer_name": sale.customer_name,
        "customer_phone": sale.customer_phone,
        "subtotal": float(sale.subtotal or 0),
        "discount_amount": float(sale.discount_amount or 0),
        "tax_amount": float(sale.tax_amount or 0),
        "grand_total": float(sale.grand_total or 0),
        "payment_method": sale.payment_method or "cash",
        "amount_received": float(sale.amount_received or sale.grand_total or 0),
        "change_amount": float(sale.change_amount or 0),
        "amount_due": float(sale.amount_due or 0),
        "payment_status": "partial" if float(sale.amount_due or 0) > 0 else "completed",
        "created_at": sale.created_at.isoformat() if sale.created_at else None,
        "items": [
            {
                "id": str(it.id),
                "medicine_id": str(it.medicine_id) if it.medicine_id else None,
                "batch_id": str(it.batch_id) if it.batch_id else None,
                "medicine_name": it.medicine_name,
                "batch_number": it.batch_number,
                "expiry_date": it.expiry_date.isoformat() if it.expiry_date else None,
                "quantity": int(it.quantity or 0),
                "unit_price": float(it.unit_price or 0),
                "mrp": float(it.unit_price or 0),
                "discount": float(it.discount_percent or 0),
                "total": float(it.line_total or 0),
            }
            for it in items
        ],
    }
