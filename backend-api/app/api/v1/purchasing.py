"""
Purchasing Routes
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
from typing import Optional, List
import uuid

from app.core.database import get_db
from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.models.supplier import Supplier
from app.models.purchase import PurchaseOrder, PurchaseOrderItem
from app.models.location import Location
from app.models.medicine import Medicine
from app.schemas.purchase import (
    SupplierCreate, SupplierUpdate, SupplierPatch, SupplierResponse,
    PurchaseOrderCreate, PurchaseOrderUpdate, PurchaseOrderResponse,
    PurchaseOrderItemCreate, PurchaseOrderItemResponse
)
from datetime import datetime, date
from decimal import Decimal

router = APIRouter()

@router.get("/suppliers", response_model=List[SupplierResponse])
async def get_suppliers(
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    search: Optional[str] = Query(None, description="Search by company name, phone, or email"),
    order: Optional[str] = Query("company_name", description="Order by field"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get suppliers"""
    query = db.query(Supplier)
    
    if is_active is not None:
        query = query.filter(Supplier.is_active == is_active)
    
    if search:
        search_term = f"%{search.lower()}%"
        query = query.filter(
            or_(
                func.lower(Supplier.company_name).like(search_term),
                func.lower(Supplier.phone).like(search_term) if Supplier.phone else False,
                func.lower(Supplier.email).like(search_term) if Supplier.email else False
            )
        )
    
    # Ordering
    allowed_order_fields = ["company_name", "created_at", "updated_at"]
    if order and order in allowed_order_fields:
        if order == "company_name":
            query = query.order_by(Supplier.company_name)
        elif order == "created_at":
            query = query.order_by(Supplier.created_at.desc())
        elif order == "updated_at":
            query = query.order_by(Supplier.updated_at.desc())
    else:
        query = query.order_by(Supplier.company_name)
    
    suppliers = query.all()
    return suppliers

@router.get("/suppliers/{supplier_id}", response_model=SupplierResponse)
async def get_supplier(
    supplier_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get a supplier by ID"""
    supplier = db.query(Supplier).filter(Supplier.id == supplier_id).first()
    if not supplier:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Supplier not found"
        )
    return supplier

@router.post("/suppliers", response_model=SupplierResponse)
async def create_supplier(
    supplier_data: SupplierCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create a new supplier"""
    new_supplier = Supplier(
        company_name=supplier_data.company_name,
        email=supplier_data.email,
        phone=supplier_data.phone,
        address=supplier_data.address,
        city=supplier_data.city,
        state=supplier_data.state,
        postal_code=supplier_data.postal_code,
        country=supplier_data.country,
        tax_id=supplier_data.tax_id,
        website=supplier_data.website,
        notes=supplier_data.notes,
        is_active=True
    )
    db.add(new_supplier)
    db.commit()
    db.refresh(new_supplier)
    return new_supplier

@router.put("/suppliers/{supplier_id}", response_model=SupplierResponse)
async def update_supplier(
    supplier_id: uuid.UUID,
    supplier_data: SupplierUpdate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Update a supplier"""
    supplier = db.query(Supplier).filter(Supplier.id == supplier_id).first()
    if not supplier:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Supplier not found"
        )
    
    # Update fields
    if supplier_data.company_name is not None:
        supplier.company_name = supplier_data.company_name
    if supplier_data.email is not None:
        supplier.email = supplier_data.email
    if supplier_data.phone is not None:
        supplier.phone = supplier_data.phone
    if supplier_data.address is not None:
        supplier.address = supplier_data.address
    if supplier_data.city is not None:
        supplier.city = supplier_data.city
    if supplier_data.state is not None:
        supplier.state = supplier_data.state
    if supplier_data.postal_code is not None:
        supplier.postal_code = supplier_data.postal_code
    if supplier_data.country is not None:
        supplier.country = supplier_data.country
    if supplier_data.tax_id is not None:
        supplier.tax_id = supplier_data.tax_id
    if supplier_data.website is not None:
        supplier.website = supplier_data.website
    if supplier_data.notes is not None:
        supplier.notes = supplier_data.notes
    if supplier_data.is_active is not None:
        supplier.is_active = supplier_data.is_active
    
    db.commit()
    db.refresh(supplier)
    return supplier

@router.patch("/suppliers", response_model=SupplierResponse)
async def patch_supplier(
    supplier_data: SupplierPatch,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Update a supplier (PATCH endpoint that accepts ID in body)"""
    try:
        supplier_uuid = uuid.UUID(supplier_data.id) if isinstance(supplier_data.id, str) else supplier_data.id
    except (ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid supplier ID format"
        )
    
    supplier = db.query(Supplier).filter(Supplier.id == supplier_uuid).first()
    if not supplier:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Supplier not found"
        )
    
    # Update fields
    if supplier_data.company_name is not None:
        supplier.company_name = supplier_data.company_name
    if supplier_data.email is not None:
        supplier.email = supplier_data.email
    if supplier_data.phone is not None:
        supplier.phone = supplier_data.phone
    if supplier_data.address is not None:
        supplier.address = supplier_data.address
    if supplier_data.city is not None:
        supplier.city = supplier_data.city
    if supplier_data.state is not None:
        supplier.state = supplier_data.state
    if supplier_data.postal_code is not None:
        supplier.postal_code = supplier_data.postal_code
    if supplier_data.country is not None:
        supplier.country = supplier_data.country
    if supplier_data.tax_id is not None:
        supplier.tax_id = supplier_data.tax_id
    if supplier_data.website is not None:
        supplier.website = supplier_data.website
    if supplier_data.notes is not None:
        supplier.notes = supplier_data.notes
    if supplier_data.is_active is not None:
        supplier.is_active = supplier_data.is_active
    
    db.commit()
    db.refresh(supplier)
    return supplier

@router.delete("/suppliers/{supplier_id}")
async def delete_supplier(
    supplier_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Delete a supplier (soft delete by setting is_active=False)"""
    supplier = db.query(Supplier).filter(Supplier.id == supplier_id).first()
    if not supplier:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Supplier not found"
        )
    
    supplier.is_active = False
    db.commit()
    return {"message": "Supplier deleted successfully"}

# ==================== Purchase Orders ====================

def generate_po_number(db: Session) -> str:
    """Generate Purchase Order number in format: PODHN{YYMMDD}{5 digits}"""
    today = datetime.now()
    date_prefix = today.strftime("%y%m%d")
    
    # Find the last PO number for today
    last_po = db.query(PurchaseOrder).filter(
        PurchaseOrder.po_number.like(f"PODHN{date_prefix}%")
    ).order_by(PurchaseOrder.po_number.desc()).first()
    
    if last_po and last_po.po_number:
        try:
            last_num = int(last_po.po_number[-5:])
            next_num = last_num + 1
        except ValueError:
            next_num = 1
    else:
        next_num = 1
    
    return f"PODHN{date_prefix}{next_num:05d}"

@router.get("/purchase-orders")
async def get_purchase_orders(
    status_filter: Optional[str] = Query(None, alias="status", description="Filter by status"),
    supplier_id: Optional[uuid.UUID] = Query(None, description="Filter by supplier"),
    location_id: Optional[uuid.UUID] = Query(None, description="Filter by location"),
    po_number: Optional[str] = Query(None, description="Search by PO number"),
    date_from: Optional[date] = Query(None, description="Filter from date"),
    date_to: Optional[date] = Query(None, description="Filter to date"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get purchase orders"""
    try:
        from sqlalchemy.orm import joinedload
        
        query = db.query(PurchaseOrder).options(joinedload(PurchaseOrder.items))
        
        if status_filter:
            query = query.filter(PurchaseOrder.status == status_filter)
        if supplier_id:
            query = query.filter(PurchaseOrder.supplier_id == supplier_id)
        if location_id:
            query = query.filter(PurchaseOrder.location_id == location_id)
        if po_number:
            query = query.filter(PurchaseOrder.po_number.ilike(f"%{po_number}%"))
        if date_from:
            query = query.filter(PurchaseOrder.created_at >= datetime.combine(date_from, datetime.min.time()))
        if date_to:
            query = query.filter(PurchaseOrder.created_at <= datetime.combine(date_to, datetime.max.time()))
        
        orders = query.order_by(PurchaseOrder.created_at.desc()).all()
        
        # Manually serialize to avoid Decimal serialization issues
        result = []
        for order in orders:
            result.append({
                "id": str(order.id),
                "po_number": order.po_number,
                "supplier_id": str(order.supplier_id),
                "location_id": str(order.location_id),
                "status": order.status,
                "total_amount": float(order.total_amount) if order.total_amount else None,
                "notes": order.notes,
                "expected_date": order.expected_date.isoformat() if order.expected_date else None,
                "user_id": str(order.user_id) if order.user_id else None,
                "created_at": order.created_at.isoformat() if order.created_at else None,
                "updated_at": order.updated_at.isoformat() if order.updated_at else None,
                "items": [
                    {
                        "id": str(item.id),
                        "purchase_order_id": str(item.purchase_order_id),
                        "medicine_id": str(item.medicine_id) if item.medicine_id else None,
                        "medicine_name": item.medicine_name,
                        "quantity_ordered": item.quantity_ordered,
                        "quantity_received": item.quantity_received,
                        "unit_price": float(item.unit_price) if item.unit_price else None,
                        "line_total": float(item.line_total) if item.line_total else None,
                        "created_at": item.created_at.isoformat() if item.created_at else None,
                        "updated_at": item.updated_at.isoformat() if item.updated_at else None,
                    }
                    for item in order.items
                ]
            })
        
        return result
    except Exception as e:
        import traceback
        error_trace = traceback.format_exc()
        print(f"Error getting purchase orders: {str(e)}")
        print(f"Traceback: {error_trace}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to get purchase orders: {str(e)}"
        )

@router.get("/purchase-orders/{order_id}", response_model=PurchaseOrderResponse)
async def get_purchase_order(
    order_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get a purchase order by ID"""
    from sqlalchemy.orm import joinedload
    
    order = db.query(PurchaseOrder).options(joinedload(PurchaseOrder.items)).filter(
        PurchaseOrder.id == order_id
    ).first()
    
    if not order:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Purchase order not found"
        )
    return order

@router.post("/purchase-orders", response_model=PurchaseOrderResponse)
async def create_purchase_order(
    order_data: PurchaseOrderCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create a new purchase order"""
    # Validate supplier exists
    supplier = db.query(Supplier).filter(Supplier.id == order_data.supplier_id).first()
    if not supplier:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Supplier not found"
        )
    
    # Validate location exists
    location = db.query(Location).filter(Location.id == order_data.location_id).first()
    if not location:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Location not found"
        )
    
    if not order_data.items or len(order_data.items) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one item is required"
        )
    
    # Generate PO number
    po_number = generate_po_number(db)
    
    # Calculate total amount
    total_amount = Decimal(0)
    for item in order_data.items:
        line_total = Decimal(item.quantity_ordered) * Decimal(item.unit_price)
        if item.vat:
            line_total += Decimal(item.vat)
        if item.discount:
            line_total -= Decimal(item.discount)
        total_amount += line_total
    
    # Create purchase order
    new_order = PurchaseOrder(
        po_number=po_number,
        supplier_id=order_data.supplier_id,
        location_id=order_data.location_id,
        status="draft",
        total_amount=total_amount,
        notes=order_data.notes,
        expected_date=order_data.delivery_date,
        user_id=current_user.id
    )
    db.add(new_order)
    db.flush()  # Get the ID
    
    # Create purchase order items
    for item_data in order_data.items:
        # Validate medicine exists
        medicine = db.query(Medicine).filter(Medicine.id == item_data.medicine_id).first()
        if not medicine:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Medicine {item_data.medicine_id} not found"
            )
        
        line_total = Decimal(item_data.quantity_ordered) * Decimal(item_data.unit_price)
        if item_data.vat:
            line_total += Decimal(item_data.vat)
        if item_data.discount:
            line_total -= Decimal(item_data.discount)
        
        new_item = PurchaseOrderItem(
            purchase_order_id=new_order.id,
            medicine_id=item_data.medicine_id,
            medicine_name=item_data.medicine_name,
            quantity_ordered=item_data.quantity_ordered,
            quantity_received=0,
            unit_price=item_data.unit_price,
            line_total=line_total
        )
        db.add(new_item)
    
    db.commit()
    db.refresh(new_order)
    
    # Reload with items
    from sqlalchemy.orm import joinedload
    order = db.query(PurchaseOrder).options(joinedload(PurchaseOrder.items)).filter(
        PurchaseOrder.id == new_order.id
    ).first()
    
    return order

@router.put("/purchase-orders/{order_id}", response_model=PurchaseOrderResponse)
async def update_purchase_order(
    order_id: uuid.UUID,
    order_data: PurchaseOrderUpdate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Update a purchase order"""
    order = db.query(PurchaseOrder).filter(PurchaseOrder.id == order_id).first()
    if not order:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Purchase order not found"
        )
    
    if order_data.status:
        order.status = order_data.status
    if order_data.notes is not None:
        order.notes = order_data.notes
    if order_data.expected_date:
        order.expected_date = order_data.expected_date
    
    db.commit()
    db.refresh(order)
    
    # Reload with items
    from sqlalchemy.orm import joinedload
    order = db.query(PurchaseOrder).options(joinedload(PurchaseOrder.items)).filter(
        PurchaseOrder.id == order_id
    ).first()
    
    return order

@router.delete("/purchase-orders/{order_id}")
async def delete_purchase_order(
    order_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Delete a purchase order"""
    order = db.query(PurchaseOrder).filter(PurchaseOrder.id == order_id).first()
    if not order:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Purchase order not found"
        )
    
    # Only allow deletion of draft orders
    if order.status != "draft":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only draft purchase orders can be deleted"
        )
    
    db.delete(order)
    db.commit()
    return {"message": "Purchase order deleted successfully"}

@router.post("/purchase-orders/{order_id}/submit", response_model=PurchaseOrderResponse)
async def submit_purchase_order(
    order_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Submit a purchase order for approval"""
    from sqlalchemy.orm import joinedload
    
    order = db.query(PurchaseOrder).filter(PurchaseOrder.id == order_id).first()
    if not order:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Purchase order not found"
        )
    
    if order.status != "draft":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot submit purchase order with status: {order.status}. Only draft orders can be submitted."
        )
    
    if not order.items or len(order.items) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot submit purchase order without items"
        )
    
    order.status = "submitted"
    db.commit()
    db.refresh(order)
    
    # Reload with items
    order = db.query(PurchaseOrder).options(joinedload(PurchaseOrder.items)).filter(
        PurchaseOrder.id == order_id
    ).first()
    
    return order

@router.post("/purchase-orders/{order_id}/approve", response_model=PurchaseOrderResponse)
async def approve_purchase_order(
    order_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Approve a submitted purchase order"""
    from sqlalchemy.orm import joinedload
    
    order = db.query(PurchaseOrder).filter(PurchaseOrder.id == order_id).first()
    if not order:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Purchase order not found"
        )
    
    if order.status != "submitted":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot approve purchase order with status: {order.status}. Only submitted orders can be approved."
        )
    
    order.status = "sent"  # Change status to "sent" after approval
    db.commit()
    db.refresh(order)
    
    # Reload with items
    order = db.query(PurchaseOrder).options(joinedload(PurchaseOrder.items)).filter(
        PurchaseOrder.id == order_id
    ).first()
    
    return order
