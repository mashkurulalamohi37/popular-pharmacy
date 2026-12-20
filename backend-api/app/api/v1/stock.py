"""
Stock Routes - GRN and Stock Operations
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy import func, and_, or_, text
from typing import Optional, List
from datetime import datetime, date, timedelta
from decimal import Decimal
import uuid

from app.core.database import get_db
from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.models.location import Location
from app.models.supplier import Supplier
from app.models.medicine import Medicine
from app.models.batch import Batch
from app.schemas.stock import AdjustmentCreate, TransferInCreate, TransferOutCreate, SupplierReturnCreate, StockReturnReceiveCreate, OpeningStockCreate

router = APIRouter()

@router.get("/grn/next-number")
async def get_grn_next_number(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get next GRN number"""
    from sqlalchemy import text
    result = db.execute(text(
        "SELECT 'GRN' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(nextval('grn_number_seq')::TEXT, 3, '0') as grn_number"
    ))
    grn_number = result.scalar()
    return {"grn_number": grn_number}

@router.get("/grn")
async def get_grns(
    status: Optional[str] = Query(None, description="Filter by status"),
    receive_date_from: Optional[date] = Query(None, description="Filter by receive date from"),
    receive_date_to: Optional[date] = Query(None, description="Filter by receive date to"),
    supplier_id: Optional[uuid.UUID] = Query(None, description="Filter by supplier ID"),
    location_id: Optional[uuid.UUID] = Query(None, description="Filter by location ID"),
    challan_no: Optional[str] = Query(None, description="Filter by challan number"),
    grn_type: Optional[str] = Query(None, description="Filter by GRN type"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get GRN list with filters"""
    # Build query with filters
    query_parts = ["""
        SELECT 
            grn.id,
            grn.grn_number,
            grn.purchase_order_id,
            grn.supplier_id,
            grn.location_id,
            grn.invoice_number,
            grn.invoice_date,
            grn.total_amount,
            grn.notes,
            grn.grn_type,
            grn.challan_no,
            grn.status,
            grn.created_at,
            grn.submitted_at,
            grn.approved_at,
            grn.approved_by,
            s.company_name as supplier_name,
            l.name as location_name,
            po.po_number
        FROM public.goods_receipt_notes grn
        LEFT JOIN public.suppliers s ON grn.supplier_id = s.id
        LEFT JOIN public.locations l ON grn.location_id = l.id
        LEFT JOIN public.purchase_orders po ON grn.purchase_order_id = po.id
        WHERE 1=1
    """]
    
    params = {}
    param_count = 1
    
    if status:
        query_parts.append(f" AND grn.status = :status_{param_count}")
        params[f"status_{param_count}"] = status
        param_count += 1
    
    if supplier_id:
        query_parts.append(f" AND grn.supplier_id = :supplier_{param_count}")
        params[f"supplier_{param_count}"] = str(supplier_id)
        param_count += 1
    
    if location_id:
        query_parts.append(f" AND grn.location_id = :location_{param_count}")
        params[f"location_{param_count}"] = str(location_id)
        param_count += 1
    
    if challan_no:
        query_parts.append(f" AND grn.challan_no ILIKE :challan_{param_count}")
        params[f"challan_{param_count}"] = f"%{challan_no}%"
        param_count += 1
    
    if grn_type:
        query_parts.append(f" AND grn.grn_type = :grn_type_{param_count}")
        params[f"grn_type_{param_count}"] = grn_type
        param_count += 1
    
    if receive_date_from:
        query_parts.append(f" AND DATE(grn.created_at) >= :date_from_{param_count}")
        params[f"date_from_{param_count}"] = receive_date_from.isoformat()
        param_count += 1
    
    if receive_date_to:
        query_parts.append(f" AND DATE(grn.created_at) <= :date_to_{param_count}")
        params[f"date_to_{param_count}"] = receive_date_to.isoformat()
        param_count += 1
    
    query_parts.append(" ORDER BY grn.created_at DESC")
    
    final_query = " ".join(query_parts)
    result = db.execute(text(final_query), params)
    rows = result.fetchall()
    
    return [
        {
            "id": str(row[0]),
            "grn_number": row[1],
            "purchase_order_id": str(row[2]) if row[2] else None,
            "supplier_id": str(row[3]),
            "location_id": str(row[4]),
            "invoice_number": row[5],
            "invoice_date": row[6].isoformat() if row[6] else None,
            "total_amount": float(row[7]) if row[7] else 0.0,
            "notes": row[8],
            "grn_type": row[9],
            "challan_no": row[10],
            "status": row[11] or "draft",
            "created_at": row[12].isoformat() if row[12] else None,
            "submitted_at": row[13].isoformat() if row[13] else None,
            "approved_at": row[14].isoformat() if row[14] else None,
            "approved_by": str(row[15]) if row[15] else None,
            "supplier_name": row[16],
            "location_name": row[17],
            "po_number": row[18],
        }
        for row in rows
    ]

@router.get("/grn/{grn_id}")
async def get_grn(
    grn_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get a single GRN by ID"""
    result = db.execute(
        text("""
            SELECT 
                grn.id,
                grn.grn_number,
                grn.purchase_order_id,
                grn.supplier_id,
                grn.location_id,
                grn.invoice_number,
                grn.invoice_date,
                grn.total_amount,
                grn.notes,
                grn.grn_type,
                grn.challan_no,
                grn.status,
                grn.created_at,
                grn.submitted_at,
                grn.approved_at,
                grn.approved_by,
                s.company_name as supplier_name,
                l.name as location_name,
                po.po_number
            FROM public.goods_receipt_notes grn
            LEFT JOIN public.suppliers s ON grn.supplier_id = s.id
            LEFT JOIN public.locations l ON grn.location_id = l.id
            LEFT JOIN public.purchase_orders po ON grn.purchase_order_id = po.id
            WHERE grn.id = :grn_id
        """),
        {"grn_id": str(grn_id)}
    )
    row = result.fetchone()
    
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="GRN not found"
        )
    
    # Get batches for this GRN
    batches_result = db.execute(
        text("""
            SELECT 
                b.id,
                b.batch_number,
                b.medicine_id,
                b.expiry_date,
                b.quantity,
                b.cost_price,
                b.mrp,
                m.name as medicine_name
            FROM public.batches b
            LEFT JOIN public.medicines m ON b.medicine_id = m.id
            WHERE b.grn_id = :grn_id
            ORDER BY b.created_at
        """),
        {"grn_id": str(grn_id)}
    )
    batches = batches_result.fetchall()
    
    return {
        "id": str(row[0]),
        "grn_number": row[1],
        "purchase_order_id": str(row[2]) if row[2] else None,
        "supplier_id": str(row[3]),
        "location_id": str(row[4]),
        "invoice_number": row[5],
        "invoice_date": row[6].isoformat() if row[6] else None,
        "total_amount": float(row[7]) if row[7] else 0.0,
        "notes": row[8],
        "grn_type": row[9],
        "challan_no": row[10],
        "status": row[11] or "draft",
        "created_at": row[12].isoformat() if row[12] else None,
        "submitted_at": row[13].isoformat() if row[13] else None,
        "approved_at": row[14].isoformat() if row[14] else None,
        "approved_by": str(row[15]) if row[15] else None,
        "supplier_name": row[16],
        "location_name": row[17],
        "po_number": row[18],
        "batches": [
            {
                "id": str(batch[0]),
                "batch_number": batch[1],
                "medicine_id": str(batch[2]) if batch[2] else None,
                "expiry_date": batch[3].isoformat() if batch[3] else None,
                "quantity": float(batch[4]) if batch[4] else 0.0,
                "cost_price": float(batch[5]) if batch[5] else 0.0,
                "mrp": float(batch[6]) if batch[6] else 0.0,
                "medicine_name": batch[7],
                "receive_qty": float(batch[4]) if batch[4] else 0.0,
                "rate": float(batch[5]) if batch[5] else 0.0,
            }
            for batch in batches
        ]
    }

@router.post("/grn/{grn_id}/submit")
async def submit_grn(
    grn_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Submit a GRN for approval"""
    result = db.execute(
        text("""
            UPDATE public.goods_receipt_notes
            SET status = 'submitted', submitted_at = NOW()
            WHERE id = :grn_id AND status = 'draft'
            RETURNING *
        """),
        {"grn_id": str(grn_id)}
    )
    row = result.fetchone()
    
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="GRN not found or already submitted/approved"
        )
    
    db.commit()
    
    return {
        "id": str(row[0]),
        "status": row[11] or "submitted",
        "message": "GRN submitted successfully"
    }

@router.post("/grn/{grn_id}/approve")
async def approve_grn(
    grn_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Approve a submitted GRN"""
    result = db.execute(
        text("""
            UPDATE public.goods_receipt_notes
            SET status = 'approved', approved_at = NOW(), approved_by = :user_id
            WHERE id = :grn_id AND status = 'submitted'
            RETURNING *
        """),
        {"grn_id": str(grn_id), "user_id": str(current_user.id)}
    )
    row = result.fetchone()
    
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="GRN not found or not in submitted status"
        )
    
    # Get GRN details for account transaction
    grn_number = row[1] if len(row) > 1 else None
    total_amount = Decimal(str(row[7])) if len(row) > 7 and row[7] else Decimal("0")
    supplier_id = uuid.UUID(row[3]) if len(row) > 3 and row[3] else None
    
    # Create account transaction for purchase payment (negative for cash out)
    if total_amount > 0 and supplier_id:
        from app.services.account_service import create_account_transaction
        from app.models.account import TransactionType
        create_account_transaction(
            db=db,
            description=f"Purchase payment - GRN #{grn_number}",
            transaction_type=TransactionType.PURCHASE_PAYMENT.value,
            amount=-total_amount,  # Negative for cash out
            reference_id=grn_id,
            reference_type="grn",
            supplier_id=supplier_id,
            created_by=current_user.id
        )
    
    db.commit()
    
    return {
        "id": str(row[0]),
        "status": row[11] or "approved",
        "message": "GRN approved successfully"
    }

@router.post("/grn/{grn_id}/reject")
async def reject_grn(
    grn_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Reject a submitted GRN (set back to draft)"""
    result = db.execute(
        text("""
            UPDATE public.goods_receipt_notes
            SET status = 'draft', submitted_at = NULL
            WHERE id = :grn_id AND status = 'submitted'
            RETURNING *
        """),
        {"grn_id": str(grn_id)}
    )
    row = result.fetchone()
    
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="GRN not found or not in submitted status"
        )
    
    db.commit()
    
    return {
        "id": str(row[0]),
        "status": row[11] or "draft",
        "message": "GRN rejected and set back to draft"
    }

@router.get("/grn/purchase-orders")
async def get_purchase_orders_for_grn(
    supplier_id: Optional[uuid.UUID] = Query(None),
    location_id: Optional[uuid.UUID] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get purchase orders available for GRN"""
    from app.models.purchase import PurchaseOrder
    from sqlalchemy.orm import joinedload
    
    query = db.query(PurchaseOrder).filter(
        PurchaseOrder.status.in_(['draft', 'sent', 'partial'])
    )
    
    if supplier_id:
        query = query.filter(PurchaseOrder.supplier_id == supplier_id)
    
    if location_id:
        query = query.filter(PurchaseOrder.location_id == location_id)
    
    orders = query.order_by(PurchaseOrder.created_at.desc()).all()
    
    return [
        {
            "id": str(order.id),
            "po_number": order.po_number,
            "supplier_id": str(order.supplier_id),
            "location_id": str(order.location_id),
            "status": order.status,
            "total_amount": float(order.total_amount) if order.total_amount else None,
            "expected_date": order.expected_date.isoformat() if order.expected_date else None,
            "created_at": order.created_at.isoformat() if order.created_at else None,
        }
        for order in orders
    ]

@router.get("/grn/purchase-orders/{order_id}")
async def get_purchase_order_details(
    order_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get purchase order details with items"""
    from app.models.purchase import PurchaseOrder, PurchaseOrderItem
    from app.models.medicine import Medicine
    
    order = db.query(PurchaseOrder).filter(PurchaseOrder.id == order_id).first()
    if not order:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Purchase order not found"
        )
    
    items = db.query(PurchaseOrderItem).filter(
        PurchaseOrderItem.purchase_order_id == order_id
    ).all()
    
    # Get medicine details for items
    result_items = []
    for item in items:
        medicine = db.query(Medicine).filter(Medicine.id == item.medicine_id).first()
        quantity_ordered = item.quantity_ordered or 0
        quantity_received = item.quantity_received or 0
        remaining_qty = max(0, quantity_ordered - quantity_received)
        
        result_items.append({
            "id": str(item.id),
            "medicine_id": str(item.medicine_id) if item.medicine_id else None,
            "medicine_name": item.medicine_name,
            "medicine_unit": medicine.unit if medicine else None,
            "quantity_ordered": quantity_ordered,
            "quantity_received": quantity_received,
            "remaining_qty": remaining_qty,
            "unit_price": float(item.unit_price) if item.unit_price else 0.0,
            "line_total": float(item.line_total) if item.line_total else 0.0,
        })
    
    return {
        "id": str(order.id),
        "po_number": order.po_number,
        "supplier_id": str(order.supplier_id),
        "location_id": str(order.location_id),
        "status": order.status,
        "total_amount": float(order.total_amount) if order.total_amount else None,
        "expected_date": order.expected_date.isoformat() if order.expected_date else None,
        "created_at": order.created_at.isoformat() if order.created_at else None,
        "items": result_items
    }

# ==================== Stock Adjustments ====================

@router.post("/adjustment")
async def create_adjustment(
    adjustment_data: AdjustmentCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create stock adjustment entry"""
    from datetime import datetime
    
    # Validate store exists
    store = db.query(Location).filter(Location.id == adjustment_data.store_id).first()
    if not store:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Store not found"
        )
    
    # Validate items
    if not adjustment_data.items or len(adjustment_data.items) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one item is required"
        )
    
    # Generate chalan number if not provided
    chalan_no = adjustment_data.chalan_no
    if not chalan_no:
        chalan_no = f"ADJ{datetime.now().strftime('%Y%m%d%H%M%S')}"
    
    entry_date = adjustment_data.entry_date or date.today()
    
    try:
        # Insert adjustment entry
        entry_result = db.execute(
            text("""
                INSERT INTO public.stock_adjustments 
                (chalan_no, entry_date, store_id, status, notes, created_by)
                VALUES (:chalan_no, :entry_date, :store_id, 'draft', :notes, :created_by)
                RETURNING id
            """),
            {
                "chalan_no": chalan_no,
                "entry_date": entry_date,
                "store_id": str(adjustment_data.store_id),
                "notes": adjustment_data.notes,
                "created_by": str(current_user.id)
            }
        )
        entry_row = entry_result.fetchone()
        if not entry_row:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create adjustment entry"
            )
        entry_id = entry_row[0]
        
        # Insert adjustment items
        for item in adjustment_data.items:
            # Validate medicine exists
            medicine = db.query(Medicine).filter(Medicine.id == item.medicine_id).first()
            if not medicine:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Medicine with ID {item.medicine_id} not found"
                )
            
            # Validate batch exists if provided
            if item.batch_id:
                batch = db.query(Batch).filter(Batch.id == item.batch_id).first()
                if not batch:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"Batch with ID {item.batch_id} not found"
                    )
            
            # Insert item
            db.execute(
                text("""
                    INSERT INTO public.stock_adjustment_items
                    (adjustment_id, medicine_id, batch_id, adjusted_qty, adjust_type, adjust_reason, remarks)
                    VALUES (:adjustment_id, :medicine_id, :batch_id, :adjusted_qty, :adjust_type, :adjust_reason, :remarks)
                """),
                {
                    "adjustment_id": entry_id,
                    "medicine_id": str(item.medicine_id),
                    "batch_id": str(item.batch_id) if item.batch_id else None,
                    "adjusted_qty": item.adjusted_qty,
                    "adjust_type": item.adjust_type,
                    "adjust_reason": item.adjust_reason,
                    "remarks": item.remarks
                }
            )
        
        db.commit()
        
        return {
            "id": str(entry_id),
            "chalan_no": chalan_no,
            "message": "Stock adjustment created successfully"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create adjustment: {str(e)}"
        )

@router.get("/adjustment")
async def get_adjustments(
    status_filter: Optional[str] = Query(None, alias="status"),
    store_id: Optional[uuid.UUID] = Query(None),
    date_from: Optional[date] = Query(None),
    date_to: Optional[date] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get stock adjustments"""
    try:
        filters = []
        params = {}
        
        if status_filter:
            filters.append("a.status = :status")
            params["status"] = status_filter
        if store_id:
            filters.append("a.store_id = :store_id")
            params["store_id"] = str(store_id)
        if date_from:
            filters.append("a.entry_date >= :date_from")
            params["date_from"] = date_from
        if date_to:
            filters.append("a.entry_date <= :date_to")
            params["date_to"] = date_to
        
        where_clause = "WHERE " + " AND ".join(filters) if filters else ""
        
        query_sql = f"""
            SELECT 
                a.id,
                a.chalan_no,
                a.entry_date,
                a.status,
                a.notes,
                a.created_at,
                a.submitted_at,
                a.approved_at,
                l.name AS store_name,
                u.email AS created_by_email,
                COUNT(i.id) AS item_count,
                COALESCE(json_agg(
                    json_build_object(
                        'id', i.id,
                        'medicine_id', i.medicine_id,
                        'batch_id', i.batch_id,
                        'adjusted_qty', i.adjusted_qty,
                        'adjust_type', i.adjust_type,
                        'adjust_reason', i.adjust_reason,
                        'remarks', i.remarks,
                        'medicine_name', m.name
                    )
                ) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
            FROM public.stock_adjustments a
            LEFT JOIN public.locations l ON a.store_id = l.id
            LEFT JOIN users u ON a.created_by = u.id
            LEFT JOIN public.stock_adjustment_items i ON a.id = i.adjustment_id
            LEFT JOIN public.medicines m ON i.medicine_id = m.id
            {where_clause}
            GROUP BY a.id, l.name, u.email
            ORDER BY a.entry_date DESC, a.created_at DESC
        """
        
        result = db.execute(text(query_sql), params)
        rows = result.fetchall()
        
        adjustments = []
        for row in rows:
            adjustments.append({
                "id": str(row[0]),
                "chalan_no": row[1],
                "entry_date": row[2].isoformat() if row[2] else None,
                "status": row[3],
                "notes": row[4],
                "created_at": row[5].isoformat() if row[5] else None,
                "submitted_at": row[6].isoformat() if row[6] else None,
                "approved_at": row[7].isoformat() if row[7] else None,
                "store_name": row[8],
                "created_by_email": row[9],
                "item_count": row[10],
                "items": row[11] if row[11] else []
            })
        
        return adjustments
        
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch adjustments: {str(e)}"
        )

# ==================== Stock Transfers ====================

@router.get("/transfer-ins/next-number")
async def get_transfer_in_next_number(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get next transfer in number"""
    result = db.execute(text(
        "SELECT 'TI' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(nextval('transfer_in_seq')::TEXT, 3, '0') as ti_number"
    ))
    ti_number = result.scalar() or f"TI{datetime.now().strftime('%Y%m%d')}001"
    return {"ti_number": ti_number}

@router.post("/transfer-ins")
async def create_transfer_in(
    transfer_data: TransferInCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create transfer in"""
    from datetime import datetime
    
    # Validate stores exist
    from_store = db.query(Location).filter(Location.id == transfer_data.from_store).first()
    to_store = db.query(Location).filter(Location.id == transfer_data.store_id).first()
    
    if not from_store or not to_store:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Store not found"
        )
    
    if not transfer_data.items or len(transfer_data.items) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one item is required"
        )
    
    # Generate TI number if not provided
    ti_number = transfer_data.ti_number
    if not ti_number:
        ti_number = f"TI{datetime.now().strftime('%Y%m%d%H%M%S')}"
    
    try:
        # Insert transfer in order
        entry_result = db.execute(
            text("""
                INSERT INTO public.transfer_in_orders 
                (ti_number, from_store, to_store, status, notes, created_by)
                VALUES (:ti_number, :from_store, :to_store, 'draft', :notes, :created_by)
                RETURNING id
            """),
            {
                "ti_number": ti_number,
                "from_store": str(transfer_data.from_store),
                "to_store": str(transfer_data.store_id),
                "notes": transfer_data.notes,
                "created_by": str(current_user.id)
            }
        )
        entry_row = entry_result.fetchone()
        if not entry_row:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create transfer in order"
            )
        entry_id = entry_row[0]
        
        # Insert transfer items
        for item in transfer_data.items:
            # Validate medicine exists
            medicine = db.query(Medicine).filter(Medicine.id == item.medicine_id).first()
            if not medicine:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Medicine with ID {item.medicine_id} not found"
                )
            
            # Validate batch exists if provided
            if item.batch_id:
                batch = db.query(Batch).filter(Batch.id == item.batch_id).first()
                if not batch:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"Batch with ID {item.batch_id} not found"
                    )
            
            # Insert item
            db.execute(
                text("""
                    INSERT INTO public.transfer_in_items
                    (transfer_in_id, medicine_id, batch_id, quantity, notes)
                    VALUES (:transfer_in_id, :medicine_id, :batch_id, :quantity, :notes)
                """),
                {
                    "transfer_in_id": entry_id,
                    "medicine_id": str(item.medicine_id),
                    "batch_id": str(item.batch_id) if item.batch_id else None,
                    "quantity": item.quantity,
                    "notes": item.notes
                }
            )
        
        db.commit()
        
        return {
            "id": str(entry_id),
            "ti_number": ti_number,
            "message": "Transfer in created successfully"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create transfer in: {str(e)}"
        )

@router.get("/transfer-ins")
async def get_transfer_ins(
    status_filter: Optional[str] = Query(None, alias="status"),
    store_id: Optional[uuid.UUID] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get transfer ins"""
    try:
        filters = []
        params = {}
        
        if status_filter:
            filters.append("t.status = :status")
            params["status"] = status_filter
        if store_id:
            filters.append("(t.from_store = :store_id OR t.to_store = :store_id)")
            params["store_id"] = str(store_id)
        
        where_clause = "WHERE " + " AND ".join(filters) if filters else ""
        
        query_sql = f"""
            SELECT 
                t.id,
                t.ti_number,
                t.from_store,
                t.to_store,
                t.status,
                t.notes,
                t.created_at,
                t.submitted_at,
                t.approved_at,
                l1.name AS from_store_name,
                l2.name AS to_store_name,
                u.email AS created_by_email,
                COUNT(i.id) AS item_count,
                COALESCE(json_agg(
                    json_build_object(
                        'id', i.id,
                        'medicine_id', i.medicine_id,
                        'batch_id', i.batch_id,
                        'quantity', i.quantity,
                        'notes', i.notes,
                        'medicine_name', m.name
                    )
                ) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
            FROM public.transfer_in_orders t
            LEFT JOIN public.locations l1 ON t.from_store = l1.id
            LEFT JOIN public.locations l2 ON t.to_store = l2.id
            LEFT JOIN users u ON t.created_by = u.id
            LEFT JOIN public.transfer_in_items i ON t.id = i.transfer_in_id
            LEFT JOIN public.medicines m ON i.medicine_id = m.id
            {where_clause}
            GROUP BY t.id, l1.name, l2.name, u.email
            ORDER BY t.created_at DESC
        """
        
        result = db.execute(text(query_sql), params)
        rows = result.fetchall()
        
        transfers = []
        for row in rows:
            transfers.append({
                "id": str(row[0]),
                "ti_number": row[1],
                "from_store": str(row[2]),
                "to_store": str(row[3]),
                "status": row[4],
                "notes": row[5],
                "created_at": row[6].isoformat() if row[6] else None,
                "submitted_at": row[7].isoformat() if row[7] else None,
                "approved_at": row[8].isoformat() if row[8] else None,
                "from_store_name": row[9],
                "to_store_name": row[10],
                "created_by_email": row[11],
                "item_count": row[12],
                "items": row[13] if row[13] else []
            })
        
        return transfers
        
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch transfer ins: {str(e)}"
        )

@router.post("/transfer-outs")
async def create_transfer_out(
    transfer_data: TransferOutCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create transfer out"""
    from datetime import datetime
    
    # Validate stores exist
    from_store = db.query(Location).filter(Location.id == transfer_data.store_id).first()
    to_store = db.query(Location).filter(Location.id == transfer_data.to_store).first()
    
    if not from_store or not to_store:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Store not found"
        )
    
    if not transfer_data.items or len(transfer_data.items) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one item is required"
        )
    
    # Generate TO number if not provided
    to_number = transfer_data.to_number
    if not to_number:
        to_number = f"TO{datetime.now().strftime('%Y%m%d%H%M%S')}"
    
    try:
        # Insert transfer out order
        entry_result = db.execute(
            text("""
                INSERT INTO public.transfer_out_orders 
                (to_number, from_store, to_store, status, notes, created_by)
                VALUES (:to_number, :from_store, :to_store, 'draft', :notes, :created_by)
                RETURNING id
            """),
            {
                "to_number": to_number,
                "from_store": str(transfer_data.store_id),
                "to_store": str(transfer_data.to_store),
                "notes": transfer_data.notes,
                "created_by": str(current_user.id)
            }
        )
        entry_row = entry_result.fetchone()
        if not entry_row:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create transfer out order"
            )
        entry_id = entry_row[0]
        
        # Insert transfer items
        for item in transfer_data.items:
            # Validate medicine exists
            medicine = db.query(Medicine).filter(Medicine.id == item.medicine_id).first()
            if not medicine:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Medicine with ID {item.medicine_id} not found"
                )
            
            # Validate batch exists if provided
            if item.batch_id:
                batch = db.query(Batch).filter(Batch.id == item.batch_id).first()
                if not batch:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"Batch with ID {item.batch_id} not found"
                    )
            
            # Insert item
            db.execute(
                text("""
                    INSERT INTO public.transfer_out_items
                    (transfer_out_id, medicine_id, batch_id, quantity, notes)
                    VALUES (:transfer_out_id, :medicine_id, :batch_id, :quantity, :notes)
                """),
                {
                    "transfer_out_id": entry_id,
                    "medicine_id": str(item.medicine_id),
                    "batch_id": str(item.batch_id) if item.batch_id else None,
                    "quantity": item.quantity,
                    "notes": item.notes
                }
            )
        
        db.commit()
        
        return {
            "id": str(entry_id),
            "to_number": to_number,
            "message": "Transfer out created successfully"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create transfer out: {str(e)}"
        )

@router.get("/transfer-outs")
async def get_transfer_outs(
    status_filter: Optional[str] = Query(None, alias="status"),
    store_id: Optional[uuid.UUID] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get transfer outs"""
    try:
        filters = []
        params = {}
        
        if status_filter:
            filters.append("t.status = :status")
            params["status"] = status_filter
        if store_id:
            filters.append("(t.from_store = :store_id OR t.to_store = :store_id)")
            params["store_id"] = str(store_id)
        
        where_clause = "WHERE " + " AND ".join(filters) if filters else ""
        
        query_sql = f"""
            SELECT 
                t.id,
                t.to_number,
                t.from_store,
                t.to_store,
                t.status,
                t.notes,
                t.created_at,
                t.submitted_at,
                t.approved_at,
                l1.name AS from_store_name,
                l2.name AS to_store_name,
                u.email AS created_by_email,
                COUNT(i.id) AS item_count,
                COALESCE(json_agg(
                    json_build_object(
                        'id', i.id,
                        'medicine_id', i.medicine_id,
                        'batch_id', i.batch_id,
                        'quantity', i.quantity,
                        'notes', i.notes,
                        'medicine_name', m.name
                    )
                ) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
            FROM public.transfer_out_orders t
            LEFT JOIN public.locations l1 ON t.from_store = l1.id
            LEFT JOIN public.locations l2 ON t.to_store = l2.id
            LEFT JOIN users u ON t.created_by = u.id
            LEFT JOIN public.transfer_out_items i ON t.id = i.transfer_out_id
            LEFT JOIN public.medicines m ON i.medicine_id = m.id
            {where_clause}
            GROUP BY t.id, l1.name, l2.name, u.email
            ORDER BY t.created_at DESC
        """
        
        result = db.execute(text(query_sql), params)
        rows = result.fetchall()
        
        transfers = []
        for row in rows:
            transfers.append({
                "id": str(row[0]),
                "to_number": row[1],
                "from_store": str(row[2]),
                "to_store": str(row[3]),
                "status": row[4],
                "notes": row[5],
                "created_at": row[6].isoformat() if row[6] else None,
                "submitted_at": row[7].isoformat() if row[7] else None,
                "approved_at": row[8].isoformat() if row[8] else None,
                "from_store_name": row[9],
                "to_store_name": row[10],
                "created_by_email": row[11],
                "item_count": row[12],
                "items": row[13] if row[13] else []
            })
        
        return transfers
        
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch transfer outs: {str(e)}"
        )

# ==================== Supplier Returns ====================

@router.get("/supplier-returns/next-number")
async def get_supplier_return_next_number(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get next supplier return number"""
    result = db.execute(text(
        "SELECT 'SR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(COALESCE((SELECT MAX(CAST(SUBSTRING(return_number FROM 9) AS INTEGER)) FROM public.supplier_returns WHERE return_number LIKE 'SR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || '%'), 0) + 1, 3, '0') as return_number"
    ))
    return_number = result.scalar() or f"SR{datetime.now().strftime('%Y%m%d')}001"
    return {"return_number": return_number}

@router.post("/supplier-returns")
async def create_supplier_return(
    return_data: SupplierReturnCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create a supplier return"""
    from decimal import Decimal
    
    # Generate return number if not provided
    result = db.execute(text(
        "SELECT 'SR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(COALESCE((SELECT MAX(CAST(SUBSTRING(return_number FROM 9) AS INTEGER)) FROM public.supplier_returns WHERE return_number LIKE 'SR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || '%'), 0) + 1, 3, '0') as return_number"
    ))
    return_number = result.scalar() or f"SR{datetime.now().strftime('%Y%m%d')}001"
    
    # Calculate total amount
    total_amount = Decimal(0)
    for item in return_data.items:
        total_amount += Decimal(item.total_price)
    
    # Create supplier return record
    return_id = uuid.uuid4()
    db.execute(
        text("""
            INSERT INTO public.supplier_returns (
                id, return_number, supplier_id, location_id, return_date, 
                reason, status, notes, total_amount, created_by
            ) VALUES (
                :id, :return_number, :supplier_id, :store_id, CURRENT_DATE,
                :reason, 'draft', :notes, :total_amount, :created_by
            )
        """),
        {
            "id": str(return_id),
            "return_number": return_number,
            "supplier_id": str(return_data.supplier_id),
            "store_id": str(return_data.store_id),
            "reason": "Supplier Return",
            "notes": return_data.notes or "",
            "total_amount": float(total_amount),
            "created_by": str(current_user.id)
        }
    )
    
    # Create return items
    for item in return_data.items:
        item_id = uuid.uuid4()
        db.execute(
            text("""
                INSERT INTO public.supplier_return_items (
                    id, return_id, batch_id, quantity, reason
                ) VALUES (
                    :id, :return_id, :batch_id, :quantity, :reason
                )
            """),
            {
                "id": str(item_id),
                "return_id": str(return_id),
                "batch_id": str(item.batch_id),
                "quantity": item.quantity,
                "reason": item.reason or "Supplier Return"
            }
        )
        
        # Update batch quantity (reduce stock)
        db.execute(
            text("""
                UPDATE public.batches
                SET quantity = quantity - :qty
                WHERE id = :batch_id AND quantity >= :qty
            """),
            {
                "batch_id": str(item.batch_id),
                "qty": item.quantity
            }
        )
    
    db.commit()
    
    return {
        "id": str(return_id),
        "return_number": return_number,
        "supplier_id": str(return_data.supplier_id),
        "store_id": str(return_data.store_id),
        "total_amount": float(total_amount),
        "status": "draft",
        "message": "Supplier return created successfully"
    }

@router.get("/supplier-returns")
async def get_supplier_returns(
    status: Optional[str] = Query(None),
    supplier_id: Optional[uuid.UUID] = Query(None),
    store_id: Optional[uuid.UUID] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get supplier returns list"""
    query_parts = ["""
        SELECT 
            sr.id,
            sr.return_number,
            sr.supplier_id,
            sr.location_id,
            sr.return_date,
            sr.reason,
            sr.status,
            sr.total_amount,
            sr.created_at,
            s.company_name as supplier_name,
            l.name as location_name
        FROM public.supplier_returns sr
        LEFT JOIN public.suppliers s ON sr.supplier_id = s.id
        LEFT JOIN public.locations l ON sr.location_id = l.id
        WHERE 1=1
    """]
    
    params = {}
    param_count = 1
    
    if status:
        query_parts.append(f" AND sr.status = :status_{param_count}")
        params[f"status_{param_count}"] = status
        param_count += 1
    
    if supplier_id:
        query_parts.append(f" AND sr.supplier_id = :supplier_{param_count}")
        params[f"supplier_{param_count}"] = str(supplier_id)
        param_count += 1
    
    if store_id:
        query_parts.append(f" AND sr.location_id = :store_{param_count}")
        params[f"store_{param_count}"] = str(store_id)
        param_count += 1
    
    query_parts.append(" ORDER BY sr.created_at DESC")
    
    final_query = " ".join(query_parts)
    result = db.execute(text(final_query), params)
    rows = result.fetchall()
    
    return [
        {
            "id": str(row[0]),
            "return_number": row[1],
            "supplier_id": str(row[2]),
            "location_id": str(row[3]),
            "return_date": row[4].isoformat() if row[4] else None,
            "reason": row[5],
            "status": row[6] or "draft",
            "total_amount": float(row[7]) if row[7] else 0.0,
            "created_at": row[8].isoformat() if row[8] else None,
            "supplier_name": row[9],
            "location_name": row[10],
        }
        for row in rows
    ]

@router.get("/supplier-returns/{return_id}")
async def get_supplier_return(
    return_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get a single supplier return by ID"""
    result = db.execute(
        text("""
            SELECT 
                sr.id,
                sr.return_number,
                sr.supplier_id,
                sr.location_id,
                sr.return_date,
                sr.reason,
                sr.status,
                sr.total_amount,
                sr.notes,
                sr.created_at,
                s.company_name as supplier_name,
                l.name as location_name
            FROM public.supplier_returns sr
            LEFT JOIN public.suppliers s ON sr.supplier_id = s.id
            LEFT JOIN public.locations l ON sr.location_id = l.id
            WHERE sr.id = :return_id
        """),
        {"return_id": str(return_id)}
    )
    row = result.fetchone()
    
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Supplier return not found"
        )
    
    # Get return items
    items_result = db.execute(
        text("""
            SELECT 
                sri.id,
                sri.batch_id,
                sri.quantity,
                sri.reason,
                b.batch_number,
                b.medicine_id,
                b.cost_price,
                b.mrp,
                m.name as medicine_name,
                m.barcode as medicine_barcode,
                m.unit as medicine_unit
            FROM public.supplier_return_items sri
            LEFT JOIN public.batches b ON sri.batch_id = b.id
            LEFT JOIN public.medicines m ON b.medicine_id = m.id
            WHERE sri.return_id = :return_id
            ORDER BY sri.created_at
        """),
        {"return_id": str(return_id)}
    )
    items = items_result.fetchall()
    
    return {
        "id": str(row[0]),
        "return_number": row[1],
        "supplier_id": str(row[2]),
        "location_id": str(row[3]),
        "return_date": row[4].isoformat() if row[4] else None,
        "reason": row[5],
        "status": row[6] or "draft",
        "total_amount": float(row[7]) if row[7] else 0.0,
        "notes": row[8],
        "created_at": row[9].isoformat() if row[9] else None,
        "supplier_name": row[10],
        "location_name": row[11],
        "items": [
            {
                "id": str(item[0]),
                "batch_id": str(item[1]) if item[1] else None,
                "quantity": int(item[2]) if item[2] else 0,
                "reason": item[3],
                "batch_number": item[4],
                "medicine_id": str(item[5]) if item[5] else None,
                "cost_price": float(item[6]) if item[6] else 0.0,
                "mrp": float(item[7]) if item[7] else 0.0,
                "medicine_name": item[8],
                "medicine_barcode": item[9],
                "medicine_unit": item[10],
            }
            for item in items
        ]
    }

@router.put("/supplier-returns/{return_id}")
async def update_supplier_return(
    return_id: uuid.UUID,
    return_data: SupplierReturnCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Update a supplier return"""
    from decimal import Decimal
    
    # Check if return exists
    existing = db.execute(
        text("SELECT id, status FROM public.supplier_returns WHERE id = :return_id"),
        {"return_id": str(return_id)}
    ).fetchone()
    
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Supplier return not found"
        )
    
    if existing[1] not in ['draft']:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Can only update draft returns"
        )
    
    # Calculate total amount
    total_amount = Decimal(0)
    for item in return_data.items:
        total_amount += Decimal(item.total_price)
    
    # Update supplier return record
    db.execute(
        text("""
            UPDATE public.supplier_returns
            SET supplier_id = :supplier_id,
                location_id = :store_id,
                notes = :notes,
                total_amount = :total_amount
            WHERE id = :return_id
        """),
        {
            "return_id": str(return_id),
            "supplier_id": str(return_data.supplier_id),
            "store_id": str(return_data.store_id),
            "notes": return_data.notes or "",
            "total_amount": float(total_amount),
        }
    )
    
    # Delete existing items
    db.execute(
        text("DELETE FROM public.supplier_return_items WHERE return_id = :return_id"),
        {"return_id": str(return_id)}
    )
    
    # Create new return items
    for item in return_data.items:
        item_id = uuid.uuid4()
        db.execute(
            text("""
                INSERT INTO public.supplier_return_items (
                    id, return_id, batch_id, quantity, reason
                ) VALUES (
                    :id, :return_id, :batch_id, :quantity, :reason
                )
            """),
            {
                "id": str(item_id),
                "return_id": str(return_id),
                "batch_id": str(item.batch_id),
                "quantity": item.quantity,
                "reason": item.reason or "Supplier Return"
            }
        )
    
    db.commit()
    
    return {
        "id": str(return_id),
        "message": "Supplier return updated successfully"
    }

@router.delete("/supplier-returns/{return_id}")
async def delete_supplier_return(
    return_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Delete a supplier return"""
    # Check if return exists
    existing = db.execute(
        text("SELECT id, status FROM public.supplier_returns WHERE id = :return_id"),
        {"return_id": str(return_id)}
    ).fetchone()
    
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Supplier return not found"
        )
    
    if existing[1] not in ['draft']:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Can only delete draft returns"
        )
    
    # Get items to restore batch quantities
    items_result = db.execute(
        text("""
            SELECT batch_id, quantity
            FROM public.supplier_return_items
            WHERE return_id = :return_id
        """),
        {"return_id": str(return_id)}
    )
    items = items_result.fetchall()
    
    # Restore batch quantities
    for item in items:
        db.execute(
            text("""
                UPDATE public.batches
                SET quantity = quantity + :qty
                WHERE id = :batch_id
            """),
            {
                "batch_id": str(item[0]),
                "qty": int(item[1])
            }
        )
    
    # Delete return (items will be deleted by CASCADE)
    db.execute(
        text("DELETE FROM public.supplier_returns WHERE id = :return_id"),
        {"return_id": str(return_id)}
    )
    
    db.commit()
    
    return {
        "message": "Supplier return deleted successfully"
    }

@router.post("/supplier-returns/{return_id}/submit")
async def submit_supplier_return(
    return_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Submit a supplier return for approval"""
    result = db.execute(
        text("""
            UPDATE public.supplier_returns
            SET status = 'submitted'
            WHERE id = :return_id AND status = 'draft'
            RETURNING id, status
        """),
        {"return_id": str(return_id)}
    )
    row = result.fetchone()
    
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Supplier return not found or already submitted/approved"
        )
    
    db.commit()
    
    return {
        "id": str(row[0]),
        "status": row[1] or "submitted",
        "message": "Supplier return submitted successfully"
    }

@router.post("/supplier-returns/{return_id}/approve")
async def approve_supplier_return(
    return_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Approve a submitted supplier return"""
    result = db.execute(
        text("""
            UPDATE public.supplier_returns
            SET status = 'approved'
            WHERE id = :return_id AND status = 'submitted'
            RETURNING id, status
        """),
        {"return_id": str(return_id)}
    )
    row = result.fetchone()
    
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Supplier return not found or not in submitted status"
        )
    
    db.commit()
    
    return {
        "id": str(row[0]),
        "status": row[1] or "approved",
        "message": "Supplier return approved successfully"
    }

# ==================== Stock Return Receives ====================

@router.get("/stock-return-receives/next-number")
async def get_stock_return_receive_next_number(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get next stock return receive number"""
    result = db.execute(text(
        "SELECT 'SRR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD((COALESCE((SELECT MAX(CAST(SUBSTRING(receive_number FROM 10) AS INTEGER)) FROM public.stock_return_receives WHERE receive_number LIKE 'SRR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || '%'), 0) + 1)::TEXT, 3, '0') as receive_number"
    ))
    receive_number = result.scalar() or f"SRR{datetime.now().strftime('%Y%m%d')}001"
    return {"receive_number": receive_number}

@router.post("/stock-return-receives")
async def create_stock_return_receive(
    receive_data: StockReturnReceiveCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create a stock return receive"""
    from decimal import Decimal
    
    # Generate receive number when client does not supply one (UI treats Return No as required)
    result = db.execute(text(
        "SELECT 'SRR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || LPAD(COALESCE((SELECT MAX(CAST(SUBSTRING(receive_number FROM 10) AS INTEGER)) FROM public.stock_return_receives WHERE receive_number LIKE 'SRR' || TO_CHAR(CURRENT_DATE, 'YYMMDD') || '%'), 0) + 1, 3, '0') as receive_number"
    ))
    generated_receive_number = result.scalar() or f"SRR{datetime.now().strftime('%Y%m%d')}001"
    user_rn = (receive_data.return_number or "").strip()
    receive_number = user_rn if user_rn else generated_receive_number
    
    # Calculate total amount
    total_amount = Decimal(0)
    for item in receive_data.items:
        total_amount += Decimal(item.total_amount)
    
    # Create stock return receive record
    receive_id = uuid.uuid4()
    db.execute(
        text("""
            INSERT INTO public.stock_return_receives (
                id, receive_number, grn_number, supplier_invoice_no, supplier_id,
                location_id, supplier_invoice_date, receive_date, status, notes,
                total_amount, created_by
            ) VALUES (
                :id, :receive_number, :grn_number, :supplier_invoice_no, :supplier_id,
                :store_id, :supplier_invoice_date, CURRENT_DATE, 'draft', :notes,
                :total_amount, :created_by
            )
        """),
        {
            "id": str(receive_id),
            "receive_number": receive_number,
            "grn_number": receive_data.grn_number or None,
            "supplier_invoice_no": receive_data.supplier_invoice_no or None,
            "supplier_id": str(receive_data.supplier_id) if receive_data.supplier_id else None,
            "store_id": str(receive_data.store_id),
            "supplier_invoice_date": receive_data.supplier_invoice_date.isoformat() if receive_data.supplier_invoice_date else None,
            "notes": receive_data.notes or "",
            "total_amount": float(total_amount),
            "created_by": str(current_user.id)
        }
    )
    
    # Create receive items and batches
    for item in receive_data.items:
        item_id = uuid.uuid4()
        db.execute(
            text("""
                INSERT INTO public.stock_return_receive_items (
                    id, receive_id, medicine_id, batch_id, batch_number,
                    item_code, item_name, generic, uom, receive_qty,
                    rate, expiry_date, total_amount
                ) VALUES (
                    :id, :receive_id, :medicine_id, :batch_id, :batch_number,
                    :item_code, :item_name, :generic, :uom, :receive_qty,
                    :rate, :expiry_date, :total_amount
                )
            """),
            {
                "id": str(item_id),
                "receive_id": str(receive_id),
                "medicine_id": str(item.medicine_id),
                "batch_id": str(item.batch_id) if item.batch_id else None,
                "batch_number": item.batch_number or None,
                "item_code": item.item_code or None,
                "item_name": item.item_name,
                "generic": item.generic or None,
                "uom": item.uom or None,
                "receive_qty": item.receive_qty,
                "rate": float(item.rate),
                "expiry_date": item.expiry_date.isoformat() if item.expiry_date else None,
                "total_amount": float(item.total_amount),
            }
        )
        
        # Create or update batch if batch_id is provided
        effective_batch_id = None
        if item.batch_id:
            # Update existing batch quantity (increase stock)
            db.execute(
                text("""
                    UPDATE public.batches
                    SET quantity = quantity + :qty
                    WHERE id = :batch_id
                """),
                {
                    "batch_id": str(item.batch_id),
                    "qty": item.receive_qty
                }
            )
            effective_batch_id = str(item.batch_id)
        elif item.batch_number and item.expiry_date:
            # Create new batch
            batch_id = uuid.uuid4()
            db.execute(
                text("""
                    INSERT INTO public.batches (
                        id, batch_number, medicine_id, expiry_date, quantity,
                        cost_price, mrp, location_id
                    ) VALUES (
                        :id, :batch_number, :medicine_id, :expiry_date, :quantity,
                        :cost_price, :mrp, :location_id
                    )
                """),
                {
                    "id": str(batch_id),
                    "batch_number": item.batch_number,
                    "medicine_id": str(item.medicine_id),
                    "expiry_date": item.expiry_date.isoformat(),
                    "quantity": item.receive_qty,
                    "cost_price": float(item.rate),
                    "mrp": float(item.rate) * 1.2,  # Default MRP 20% above cost
                    "location_id": str(receive_data.store_id)
                }
            )
            effective_batch_id = str(batch_id)
            
            # Update item with batch_id
            db.execute(
                text("""
                    UPDATE public.stock_return_receive_items
                    SET batch_id = :batch_id
                    WHERE id = :item_id
                """),
                {
                    "batch_id": str(batch_id),
                    "item_id": str(item_id)
                }
            )

        if effective_batch_id:
            db.execute(
                text("""
                    INSERT INTO public.stock_movements (
                        batch_id, location_id, movement_type, quantity, reference_number, notes, user_id
                    ) VALUES (
                        CAST(:batch_id AS uuid),
                        CAST(:location_id AS uuid),
                        'stock_return_receive',
                        :qty,
                        :ref,
                        :notes,
                        CAST(:user_id AS uuid)
                    )
                """),
                {
                    "batch_id": effective_batch_id,
                    "location_id": str(receive_data.store_id),
                    "qty": item.receive_qty,
                    "ref": receive_number,
                    "notes": f"Stock return receive {receive_number}",
                    "user_id": str(current_user.id),
                }
            )
    
    db.commit()
    
    return {
        "id": str(receive_id),
        "receive_number": receive_number,
        "supplier_id": str(receive_data.supplier_id) if receive_data.supplier_id else None,
        "store_id": str(receive_data.store_id),
        "total_amount": float(total_amount),
        "status": "draft",
        "message": "Stock return receive created successfully"
    }

@router.get("/stock-return-receives")
async def get_stock_return_receives(
    status: Optional[str] = Query(None),
    grn_number: Optional[str] = Query(None),
    receive_date_from: Optional[date] = Query(None),
    receive_date_to: Optional[date] = Query(None),
    supplier_id: Optional[uuid.UUID] = Query(None),
    store_id: Optional[uuid.UUID] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get stock return receives list"""
    query_parts = ["""
        SELECT 
            srr.id,
            srr.receive_number,
            srr.grn_number,
            srr.supplier_invoice_no,
            srr.supplier_id,
            srr.location_id,
            srr.receive_date,
            srr.status,
            srr.total_amount,
            srr.created_at,
            srr.submitted_at,
            srr.approved_at,
            s.company_name as supplier_name,
            l.name as location_name
        FROM public.stock_return_receives srr
        LEFT JOIN public.suppliers s ON srr.supplier_id = s.id
        LEFT JOIN public.locations l ON srr.location_id = l.id
        WHERE 1=1
    """]
    
    params = {}
    param_count = 1
    
    if status:
        query_parts.append(f" AND srr.status = :status_{param_count}")
        params[f"status_{param_count}"] = status
        param_count += 1
    
    if grn_number:
        query_parts.append(f" AND srr.grn_number ILIKE :grn_{param_count}")
        params[f"grn_{param_count}"] = f"%{grn_number}%"
        param_count += 1
    
    if receive_date_from:
        query_parts.append(f" AND srr.receive_date >= :date_from_{param_count}")
        params[f"date_from_{param_count}"] = receive_date_from.isoformat()
        param_count += 1
    
    if receive_date_to:
        query_parts.append(f" AND srr.receive_date <= :date_to_{param_count}")
        params[f"date_to_{param_count}"] = receive_date_to.isoformat()
        param_count += 1
    
    if supplier_id:
        query_parts.append(f" AND srr.supplier_id = :supplier_{param_count}")
        params[f"supplier_{param_count}"] = str(supplier_id)
        param_count += 1
    
    if store_id:
        query_parts.append(f" AND srr.location_id = :store_{param_count}")
        params[f"store_{param_count}"] = str(store_id)
        param_count += 1
    
    query_parts.append(" ORDER BY srr.created_at DESC")
    
    final_query = " ".join(query_parts)
    result = db.execute(text(final_query), params)
    rows = result.fetchall()
    
    return [
        {
            "id": str(row[0]),
            "receive_number": row[1],
            "grn_number": row[2],
            "supplier_invoice_no": row[3],
            "supplier_id": str(row[4]) if row[4] else None,
            "location_id": str(row[5]),
            "receive_date": row[6].isoformat() if row[6] else None,
            "status": row[7] or "draft",
            "total_amount": float(row[8]) if row[8] else 0.0,
            "created_at": row[9].isoformat() if row[9] else None,
            "submitted_at": row[10].isoformat() if row[10] else None,
            "approved_at": row[11].isoformat() if row[11] else None,
            "supplier_name": row[12],
            "location_name": row[13],
        }
        for row in rows
    ]

@router.get("/stock-return-receives/{receive_id}")
async def get_stock_return_receive(
    receive_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get a single stock return receive by ID"""
    result = db.execute(
        text("""
            SELECT 
                srr.id,
                srr.receive_number,
                srr.grn_number,
                srr.supplier_invoice_no,
                srr.supplier_id,
                srr.location_id,
                srr.supplier_invoice_date,
                srr.receive_date,
                srr.status,
                srr.total_amount,
                srr.notes,
                srr.created_at,
                s.company_name as supplier_name,
                l.name as location_name
            FROM public.stock_return_receives srr
            LEFT JOIN public.suppliers s ON srr.supplier_id = s.id
            LEFT JOIN public.locations l ON srr.location_id = l.id
            WHERE srr.id = :receive_id
        """),
        {"receive_id": str(receive_id)}
    )
    row = result.fetchone()
    
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stock return receive not found"
        )
    
    # Get receive items
    items_result = db.execute(
        text("""
            SELECT 
                srri.id,
                srri.medicine_id,
                srri.batch_id,
                srri.batch_number,
                srri.item_code,
                srri.item_name,
                srri.generic,
                srri.uom,
                srri.receive_qty,
                srri.rate,
                srri.expiry_date,
                srri.total_amount,
                m.name as medicine_name,
                m.barcode as medicine_barcode
            FROM public.stock_return_receive_items srri
            LEFT JOIN public.medicines m ON srri.medicine_id = m.id
            WHERE srri.receive_id = :receive_id
            ORDER BY srri.created_at
        """),
        {"receive_id": str(receive_id)}
    )
    items = items_result.fetchall()
    
    return {
        "id": str(row[0]),
        "receive_number": row[1],
        "grn_number": row[2],
        "supplier_invoice_no": row[3],
        "supplier_id": str(row[4]) if row[4] else None,
        "location_id": str(row[5]),
        "supplier_invoice_date": row[6].isoformat() if row[6] else None,
        "receive_date": row[7].isoformat() if row[7] else None,
        "status": row[8] or "draft",
        "total_amount": float(row[9]) if row[9] else 0.0,
        "notes": row[10],
        "created_at": row[11].isoformat() if row[11] else None,
        "supplier_name": row[12],
        "location_name": row[13],
        "items": [
            {
                "id": str(item[0]),
                "medicine_id": str(item[1]) if item[1] else None,
                "batch_id": str(item[2]) if item[2] else None,
                "batch_number": item[3],
                "item_code": item[4],
                "item_name": item[5],
                "generic": item[6],
                "uom": item[7],
                "receive_qty": int(item[8]) if item[8] else 0,
                "rate": float(item[9]) if item[9] else 0.0,
                "expiry_date": item[10].isoformat() if item[10] else None,
                "total_amount": float(item[11]) if item[11] else 0.0,
                "medicine_name": item[12],
                "medicine_barcode": item[13],
            }
            for item in items
        ]
    }

@router.put("/stock-return-receives/{receive_id}")
async def update_stock_return_receive(
    receive_id: uuid.UUID,
    receive_data: StockReturnReceiveCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Update a stock return receive"""
    from decimal import Decimal
    
    # Check if receive exists
    existing = db.execute(
        text("SELECT id, status FROM public.stock_return_receives WHERE id = :receive_id"),
        {"receive_id": str(receive_id)}
    ).fetchone()
    
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stock return receive not found"
        )
    
    if existing[1] not in ['draft']:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Can only update draft receives"
        )
    
    # Calculate total amount
    total_amount = Decimal(0)
    for item in receive_data.items:
        total_amount += Decimal(item.total_amount)
    
    # Update stock return receive record
    db.execute(
        text("""
            UPDATE public.stock_return_receives
            SET grn_number = :grn_number,
                supplier_invoice_no = :supplier_invoice_no,
                supplier_id = :supplier_id,
                location_id = :store_id,
                supplier_invoice_date = :supplier_invoice_date,
                notes = :notes,
                total_amount = :total_amount
            WHERE id = :receive_id
        """),
        {
            "receive_id": str(receive_id),
            "grn_number": receive_data.grn_number or None,
            "supplier_invoice_no": receive_data.supplier_invoice_no or None,
            "supplier_id": str(receive_data.supplier_id) if receive_data.supplier_id else None,
            "store_id": str(receive_data.store_id),
            "supplier_invoice_date": receive_data.supplier_invoice_date.isoformat() if receive_data.supplier_invoice_date else None,
            "notes": receive_data.notes or "",
            "total_amount": float(total_amount),
        }
    )
    
    # Get existing items to restore batch quantities
    existing_items = db.execute(
        text("""
            SELECT batch_id, receive_qty
            FROM public.stock_return_receive_items
            WHERE receive_id = :receive_id AND batch_id IS NOT NULL
        """),
        {"receive_id": str(receive_id)}
    ).fetchall()
    
    # Restore batch quantities
    for item in existing_items:
        db.execute(
            text("""
                UPDATE public.batches
                SET quantity = quantity - :qty
                WHERE id = :batch_id
            """),
            {
                "batch_id": str(item[0]),
                "qty": int(item[1])
            }
        )
    
    # Delete existing items
    db.execute(
        text("DELETE FROM public.stock_return_receive_items WHERE receive_id = :receive_id"),
        {"receive_id": str(receive_id)}
    )
    
    # Create new receive items
    for item in receive_data.items:
        item_id = uuid.uuid4()
        db.execute(
            text("""
                INSERT INTO public.stock_return_receive_items (
                    id, receive_id, medicine_id, batch_id, batch_number,
                    item_code, item_name, generic, uom, receive_qty,
                    rate, expiry_date, total_amount
                ) VALUES (
                    :id, :receive_id, :medicine_id, :batch_id, :batch_number,
                    :item_code, :item_name, :generic, :uom, :receive_qty,
                    :rate, :expiry_date, :total_amount
                )
            """),
            {
                "id": str(item_id),
                "receive_id": str(receive_id),
                "medicine_id": str(item.medicine_id),
                "batch_id": str(item.batch_id) if item.batch_id else None,
                "batch_number": item.batch_number or None,
                "item_code": item.item_code or None,
                "item_name": item.item_name,
                "generic": item.generic or None,
                "uom": item.uom or None,
                "receive_qty": item.receive_qty,
                "rate": float(item.rate),
                "expiry_date": item.expiry_date.isoformat() if item.expiry_date else None,
                "total_amount": float(item.total_amount),
            }
        )
        
        # Update batch quantity if batch_id is provided
        if item.batch_id:
            db.execute(
                text("""
                    UPDATE public.batches
                    SET quantity = quantity + :qty
                    WHERE id = :batch_id
                """),
                {
                    "batch_id": str(item.batch_id),
                    "qty": item.receive_qty
                }
            )
    
    db.commit()
    
    return {
        "id": str(receive_id),
        "message": "Stock return receive updated successfully"
    }

@router.delete("/stock-return-receives/{receive_id}")
async def delete_stock_return_receive(
    receive_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Delete a stock return receive"""
    # Check if receive exists
    existing = db.execute(
        text("SELECT id, status FROM public.stock_return_receives WHERE id = :receive_id"),
        {"receive_id": str(receive_id)}
    ).fetchone()
    
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stock return receive not found"
        )
    
    if existing[1] not in ['draft']:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Can only delete draft receives"
        )

    rn_row = db.execute(
        text("SELECT receive_number FROM public.stock_return_receives WHERE id = :receive_id"),
        {"receive_id": str(receive_id)}
    ).fetchone()
    receive_no = rn_row[0] if rn_row else None
    if receive_no:
        db.execute(
            text("""
                DELETE FROM public.stock_movements
                WHERE reference_number = :ref AND movement_type = 'stock_return_receive'
            """),
            {"ref": receive_no}
        )
    
    # Get items to restore batch quantities
    items_result = db.execute(
        text("""
            SELECT batch_id, receive_qty
            FROM public.stock_return_receive_items
            WHERE receive_id = :receive_id AND batch_id IS NOT NULL
        """),
        {"receive_id": str(receive_id)}
    )
    items = items_result.fetchall()
    
    # Restore batch quantities
    for item in items:
        db.execute(
            text("""
                UPDATE public.batches
                SET quantity = quantity - :qty
                WHERE id = :batch_id
            """),
            {
                "batch_id": str(item[0]),
                "qty": int(item[1])
            }
        )
    
    # Delete receive (items will be deleted by CASCADE)
    db.execute(
        text("DELETE FROM public.stock_return_receives WHERE id = :receive_id"),
        {"receive_id": str(receive_id)}
    )
    
    db.commit()
    
    return {
        "message": "Stock return receive deleted successfully"
    }

@router.post("/stock-return-receives/{receive_id}/submit")
async def submit_stock_return_receive(
    receive_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Submit a stock return receive for approval"""
    result = db.execute(
        text("""
            UPDATE public.stock_return_receives
            SET status = 'submitted', submitted_at = NOW()
            WHERE id = :receive_id AND status = 'draft'
            RETURNING id, status
        """),
        {"receive_id": str(receive_id)}
    )
    row = result.fetchone()
    
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stock return receive not found or already submitted/approved"
        )
    
    db.commit()
    
    return {
        "id": str(row[0]),
        "status": row[1] or "submitted",
        "message": "Stock return receive submitted successfully"
    }

@router.post("/stock-return-receives/{receive_id}/approve")
async def approve_stock_return_receive(
    receive_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Approve a submitted stock return receive"""
    result = db.execute(
        text("""
            UPDATE public.stock_return_receives
            SET status = 'approved', approved_at = NOW(), approved_by = :user_id
            WHERE id = :receive_id AND status = 'submitted'
            RETURNING id, status
        """),
        {"receive_id": str(receive_id), "user_id": str(current_user.id)}
    )
    row = result.fetchone()
    
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stock return receive not found or not in submitted status"
        )
    
    db.commit()
    
    return {
        "id": str(row[0]),
        "status": row[1] or "approved",
        "message": "Stock return receive approved successfully"
    }

# Opening Stock Endpoints
@router.post("/opening")
async def create_opening_stock(
    payload: OpeningStockCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create opening stock entry"""
    try:
        # Validate store exists
        store = db.query(Location).filter(Location.id == payload.storeId).first()
        if not store:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Store not found"
            )
        
        # Validate items
        if not payload.items or len(payload.items) == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="At least one item is required"
            )
        
        # Generate chalan number if not provided
        chalan_no = payload.chalanNo
        if not chalan_no:
            from datetime import datetime
            timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
            chalan_no = f"OS{timestamp}"
        
        # Use provided entry date or current date
        entry_date = payload.entryDate or date.today()
        
        try:
            # Insert opening stock entry into edi_stock_receive
            entry_result = db.execute(
                text("""
                    INSERT INTO public.edi_stock_receive 
                    (chalan_no, chalan_date, recieve_date, receive_type, su_pk_no, submit_by, submit_ind, notes)
                    VALUES (:chalan_no, :chalan_date, :recieve_date, 'opening', :su_pk_no, :submit_by, 0, :notes)
                    RETURNING stockreceive_pk_no
                """),
                {
                    "chalan_no": chalan_no,
                    "chalan_date": entry_date,
                    "recieve_date": entry_date,
                    "su_pk_no": str(payload.storeId),
                    "submit_by": str(current_user.id),
                    "notes": payload.notes
                }
            )
            entry_row = entry_result.fetchone()
            if not entry_row:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to create opening stock entry"
                )
            entry_id = entry_row[0]
            
            # Insert opening stock items into edi_stock_receive_dtl
            for item in payload.items:
                # Validate medicine exists
                medicine = db.query(Medicine).filter(Medicine.id == item.medicineId).first()
                if not medicine:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail=f"Medicine with ID {item.medicineId} not found"
                    )
                
                # Get current stock for balance_qty
                current_stock = item.currentStock or 0
                
                # Insert item
                db.execute(
                    text("""
                        INSERT INTO public.edi_stock_receive_dtl
                        (stockreceive_pk_no, item_pk_no, item_barcode, batch_no, expiry_date, 
                         item_rate, item_qty, balance_qty, remarks)
                        VALUES (:stockreceive_pk_no, :item_pk_no, :item_barcode, :batch_no, :expiry_date,
                                :item_rate, :item_qty, :balance_qty, :remarks)
                    """),
                    {
                        "stockreceive_pk_no": entry_id,
                        "item_pk_no": str(item.medicineId),
                        "item_barcode": medicine.barcode if hasattr(medicine, 'barcode') else None,
                        "batch_no": item.batchNumber,
                        "expiry_date": item.expiryDate,
                        "item_rate": float(item.costPrice) if item.costPrice else 0.0,
                        "item_qty": item.quantity,
                        "balance_qty": current_stock,
                        "remarks": item.category or None
                    }
                )
            
            db.commit()
            
            return {
                "entryId": str(entry_id),
                "message": "Opening stock entry created successfully"
            }
            
        except Exception as e:
            db.rollback()
            import traceback
            print(f"Error creating opening stock entry: {str(e)}")
            print(traceback.format_exc())
            raise e
            
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        import traceback
        print(f"Error in opening stock creation: {str(e)}")
        print(traceback.format_exc())
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create opening stock: {str(e)}"
        )

@router.get("/opening")
async def get_opening_stocks(
    status: Optional[str] = Query(None, description="Filter by status"),
    chalanNo: Optional[str] = Query(None, description="Filter by challan number"),
    storeId: Optional[uuid.UUID] = Query(None, description="Filter by store ID"),
    dateFrom: Optional[str] = Query(None, description="Filter by date from"),
    dateTo: Optional[str] = Query(None, description="Filter by date to"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get opening stock entries"""
    try:
        # Build query with filters
        filters = ["e.receive_type = 'opening'"]
        params = {}
        
        if status:
            # Map status to submit_ind and approved_ind
            if status == 'draft':
                filters.append("e.submit_ind = 0 AND e.approved_ind = 0")
            elif status == 'submitted':
                filters.append("e.submit_ind = 1 AND e.approved_ind = 0")
            elif status == 'approved':
                filters.append("e.approved_ind = 1")
        if storeId:
            filters.append("e.su_pk_no = :store_id")
            params["store_id"] = str(storeId)
        if chalanNo:
            filters.append("e.chalan_no ILIKE :chalan_no")
            params["chalan_no"] = f"%{chalanNo}%"
        if dateFrom:
            filters.append("e.chalan_date >= :date_from")
            params["date_from"] = dateFrom
        if dateTo:
            filters.append("e.chalan_date <= :date_to")
            params["date_to"] = dateTo
        
        where_clause = "WHERE " + " AND ".join(filters) if filters else ""
        
        query_sql = f"""
            SELECT 
                e.stockreceive_pk_no,
                e.chalan_no,
                e.chalan_date,
                CASE 
                    WHEN e.approved_ind = 1 THEN 'approved'
                    WHEN e.submit_ind = 1 THEN 'submitted'
                    ELSE 'draft'
                END AS status,
                e.notes,
                e.created_at,
                CASE WHEN e.submit_ind = 1 THEN e.created_at ELSE NULL END AS submitted_at,
                e.approved_date AS approved_at,
                e.approved_by,
                l.name AS store_name,
                u.email AS created_by_email,
                COUNT(i.stockreceive_dtl_pk_no) AS no_of_item,
                COALESCE(SUM(i.item_qty * COALESCE(i.item_rate, 0)), 0) AS total_amt,
                e.submit_ind,
                e.approved_ind,
                COALESCE(json_agg(
                    json_build_object(
                        'id', i.stockreceive_dtl_pk_no,
                        'medicine_id', i.item_pk_no,
                        'batch_number', i.batch_no,
                        'quantity', i.item_qty,
                        'au', m.unit,
                        'category', m.category,
                        'mrp', NULL,
                        'cost_price', i.item_rate,
                        'current_stock', i.balance_qty,
                        'expiry_date', i.expiry_date,
                        'medicine_name', m.name,
                        'supplier_name', s.company_name
                    )
                ) FILTER (WHERE i.stockreceive_dtl_pk_no IS NOT NULL), '[]') AS items
            FROM public.edi_stock_receive e
            LEFT JOIN public.locations l ON e.su_pk_no = l.id
            LEFT JOIN users u ON e.submit_by = u.id
            LEFT JOIN public.edi_stock_receive_dtl i ON e.stockreceive_pk_no = i.stockreceive_pk_no
            LEFT JOIN public.medicines m ON i.item_pk_no = m.id
            LEFT JOIN public.suppliers s ON e.supplier_pk_no = s.id
            {where_clause}
            GROUP BY e.stockreceive_pk_no, l.name, u.email
            ORDER BY e.chalan_date DESC, e.created_at DESC
        """
        
        result = db.execute(text(query_sql), params)
        rows = result.fetchall()
        
        entries = []
        for row in rows:
            entries.append({
                "id": str(row[0]),
                "chalan_no": row[1],
                "entry_date": row[2].isoformat() if row[2] else None,
                "status": row[3],
                "notes": row[4],
                "created_at": row[5].isoformat() if row[5] else None,
                "submitted_at": row[6].isoformat() if row[6] else None,
                "approved_at": row[7].isoformat() if row[7] else None,
                "approved_by": str(row[8]) if row[8] else None,
                "store_name": row[9],
                "created_by_email": row[10],
                "no_of_item": row[11],
                "total_amt": float(row[12]) if row[12] else 0.0,
                "submit_ind": row[13],
                "approved_ind": row[14],
                "items": row[15] if row[15] else []
            })
        
        return entries
        
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch opening stock entries: {str(e)}"
        )

@router.get("/opening/{id}")
async def get_opening_stock(
    id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get single opening stock entry"""
    try:
        result = db.execute(
            text("""
                SELECT 
                    e.stockreceive_pk_no,
                    e.chalan_no,
                    e.chalan_date,
                    CASE 
                        WHEN e.approved_ind = 1 THEN 'approved'
                        WHEN e.submit_ind = 1 THEN 'submitted'
                        ELSE 'draft'
                    END AS status,
                    e.notes,
                    e.created_at,
                    CASE WHEN e.submit_ind = 1 THEN e.created_at ELSE NULL END AS submitted_at,
                    e.approved_date AS approved_at,
                    e.approved_by,
                    l.name AS store_name,
                    u.email AS created_by_email,
                    COALESCE(json_agg(
                        json_build_object(
                            'id', i.stockreceive_dtl_pk_no,
                            'medicine_id', i.item_pk_no,
                            'batch_number', i.batch_no,
                            'quantity', i.item_qty,
                            'au', m.unit,
                            'category', m.category,
                            'mrp', NULL,
                            'cost_price', i.item_rate,
                            'current_stock', i.balance_qty,
                            'expiry_date', i.expiry_date,
                            'medicine_name', m.name,
                            'barcode', m.barcode,
                            'supplier_name', s.company_name
                        )
                    ) FILTER (WHERE i.stockreceive_dtl_pk_no IS NOT NULL), '[]') AS items
                FROM public.edi_stock_receive e
                LEFT JOIN public.locations l ON e.su_pk_no = l.id
                LEFT JOIN users u ON e.submit_by = u.id
                LEFT JOIN public.edi_stock_receive_dtl i ON e.stockreceive_pk_no = i.stockreceive_pk_no
                LEFT JOIN public.medicines m ON i.item_pk_no = m.id
                LEFT JOIN public.suppliers s ON e.supplier_pk_no = s.id
                WHERE e.stockreceive_pk_no = :entry_id AND e.receive_type = 'opening'
                GROUP BY e.stockreceive_pk_no, l.name, u.email
            """),
            {"entry_id": str(id)}
        )
        row = result.fetchone()
        
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Opening stock entry not found"
            )
        
        return {
            "id": str(row[0]),
            "chalan_no": row[1],
            "entry_date": row[2].isoformat() if row[2] else None,
            "status": row[3],
            "notes": row[4],
            "created_at": row[5].isoformat() if row[5] else None,
            "submitted_at": row[6].isoformat() if row[6] else None,
            "approved_at": row[7].isoformat() if row[7] else None,
            "approved_by": str(row[8]) if row[8] else None,
            "store_name": row[9],
            "created_by_email": row[10],
            "items": row[11] if row[11] else []
        }
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch opening stock entry: {str(e)}"
        )

@router.post("/opening/{id}/submit")
async def submit_opening_stock(
    id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Submit opening stock entry"""
    try:
        result = db.execute(
            text("""
                UPDATE public.edi_stock_receive
                SET submit_ind = 1
                WHERE stockreceive_pk_no = :entry_id 
                  AND receive_type = 'opening'
                  AND submit_ind = 0 
                  AND approved_ind = 0
                RETURNING stockreceive_pk_no, submit_ind
            """),
            {"entry_id": str(id)}
        )
        row = result.fetchone()
        
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Opening stock entry not found or already submitted/approved"
            )
        
        db.commit()
        
        return {
            "id": str(row[0]),
            "status": "submitted",
            "message": "Opening stock submitted successfully"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to submit opening stock: {str(e)}"
        )

@router.post("/opening/{id}/approve")
async def approve_opening_stock(
    id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Approve opening stock entry and create/update batches"""
    try:
        # Get entry details
        entry_result = db.execute(
            text("""
                SELECT stockreceive_pk_no, su_pk_no, supplier_pk_no, approved_ind, submit_ind
                FROM public.edi_stock_receive
                WHERE stockreceive_pk_no = :entry_id 
                  AND receive_type = 'opening'
                  AND submit_ind = 1 
                  AND approved_ind = 0
            """),
            {"entry_id": str(id)}
        )
        entry_row = entry_result.fetchone()
        
        if not entry_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Opening stock entry not found or not in submitted status"
            )
        
        store_id = entry_row[1]
        supplier_id = entry_row[2]
        
        # Get all items for this entry
        items_result = db.execute(
            text("""
                SELECT 
                    i.stockreceive_dtl_pk_no,
                    i.item_pk_no,
                    i.batch_no,
                    i.expiry_date,
                    i.item_rate,
                    i.item_qty,
                    m.name AS medicine_name,
                    m.expirable_ind
                FROM public.edi_stock_receive_dtl i
                JOIN public.medicines m ON i.item_pk_no = m.id
                WHERE i.stockreceive_pk_no = :entry_id
            """),
            {"entry_id": str(id)}
        )
        items = items_result.fetchall()
        
        if not items:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No items found for this opening stock entry"
            )
        
        # Process each item - create or update batches
        for item in items:
            medicine_id = item[1]
            batch_number = item[2]
            expiry_date = item[3]
            cost_price = float(item[4]) if item[4] else 0.0
            quantity = item[5]
            is_expirable = item[7] if item[7] else False
            
            # Validate batch number and expiry for expirable medicines
            if is_expirable:
                if not batch_number or not batch_number.strip():
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Batch number is required for expirable medicine: {item[6]}"
                    )
                if not expiry_date:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Expiry date is required for expirable medicine: {item[6]}"
                    )
            
            # Generate batch number if not provided
            if not batch_number:
                expiry_for_batch = expiry_date or (date.today() + timedelta(days=365))
                if isinstance(expiry_for_batch, str):
                    expiry_for_batch = datetime.strptime(expiry_for_batch, "%Y-%m-%d").date()
                batch_number = f"B{datetime.now().strftime('%Y%m%d')}{expiry_for_batch.strftime('%m%y')}"
            
            # Set default expiry if not provided and handle date conversion
            if not expiry_date:
                expiry_date = date.today() + timedelta(days=365)
            elif isinstance(expiry_date, str):
                try:
                    # Try parsing as date string (YYYY-MM-DD)
                    expiry_date = datetime.strptime(expiry_date, "%Y-%m-%d").date()
                except ValueError:
                    # Try parsing as datetime string
                    try:
                        expiry_date = datetime.fromisoformat(expiry_date.replace('Z', '+00:00')).date()
                    except:
                        expiry_date = date.today() + timedelta(days=365)
            elif isinstance(expiry_date, datetime):
                expiry_date = expiry_date.date()
            # If it's already a date object, keep it as is
            
            # Calculate MRP (20% above cost or use existing)
            mrp = cost_price * 1.2 if cost_price > 0 else 0.0
            
            # Check if batch already exists
            batch_check = db.execute(
                text("""
                    SELECT id, quantity
                    FROM public.batches
                    WHERE medicine_id = :medicine_id
                      AND location_id = :location_id
                      AND batch_number = :batch_number
                """),
                {
                    "medicine_id": str(medicine_id),
                    "location_id": str(store_id),
                    "batch_number": batch_number
                }
            )
            existing_batch = batch_check.fetchone()
            
            if existing_batch:
                # Update existing batch quantity
                db.execute(
                    text("""
                        UPDATE public.batches
                        SET quantity = quantity + :qty,
                            cost_price = :cost_price,
                            mrp = :mrp,
                            expiry_date = :expiry_date
                        WHERE id = :batch_id
                    """),
                    {
                        "batch_id": str(existing_batch[0]),
                        "qty": quantity,
                        "cost_price": cost_price,
                        "mrp": mrp,
                        "expiry_date": expiry_date
                    }
                )
            else:
                # Create new batch
                batch_id = uuid.uuid4()
                db.execute(
                    text("""
                        INSERT INTO public.batches
                        (id, medicine_id, location_id, batch_number, expiry_date, 
                         mrp, cost_price, quantity, supplier_id, received_date)
                        VALUES (:id, :medicine_id, :location_id, :batch_number, :expiry_date,
                                :mrp, :cost_price, :quantity, :supplier_id, :received_date)
                    """),
                    {
                        "id": str(batch_id),
                        "medicine_id": str(medicine_id),
                        "location_id": str(store_id),
                        "batch_number": batch_number,
                        "expiry_date": expiry_date,
                        "mrp": mrp,
                        "cost_price": cost_price,
                        "quantity": quantity,
                        "supplier_id": str(supplier_id) if supplier_id else None,
                        "received_date": date.today()
                    }
                )
        
        # Update entry status to approved
        db.execute(
            text("""
                UPDATE public.edi_stock_receive
                SET approved_ind = 1, approved_date = NOW(), approved_by = :user_id
                WHERE stockreceive_pk_no = :entry_id
            """),
            {"entry_id": str(id), "user_id": str(current_user.id)}
        )
        
        db.commit()
        
        return {
            "id": str(id),
            "status": "approved",
            "message": "Opening stock approved successfully and batches created/updated"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        import traceback
        print(f"Error approving opening stock: {str(e)}")
        print(traceback.format_exc())
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to approve opening stock: {str(e)}"
        )

@router.post("/opening/{id}/reject")
async def reject_opening_stock(
    id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Reject opening stock entry"""
    try:
        # For rejection, we can set submit_ind back to 0 or add a rejected_ind field
        # For now, we'll just set submit_ind = 0 to effectively "reject" it
        result = db.execute(
            text("""
                UPDATE public.edi_stock_receive
                SET submit_ind = 0, approved_ind = 0
                WHERE stockreceive_pk_no = :entry_id 
                  AND receive_type = 'opening'
                  AND approved_ind = 0
                RETURNING stockreceive_pk_no
            """),
            {"entry_id": str(id)}
        )
        row = result.fetchone()
        
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Opening stock entry not found or already approved"
            )
        
        db.commit()
        
        return {
            "id": str(row[0]),
            "status": "rejected",
            "message": "Opening stock rejected successfully"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to reject opening stock: {str(e)}"
        )


# ==================== Sales Returns ====================

@router.get("/sales-returns/next-number")
async def get_sales_return_next_number(db: Session = Depends(get_db)):
    """Get next Sales Return number"""
    from datetime import date
    count = db.execute(text("SELECT COUNT(*) FROM public.sales_return_orders")).scalar() or 0
    sr_number = f"SR{date.today().strftime('%y%m%d')}{count + 1:03d}"
    return {"sr_number": sr_number}

@router.get("/sales-returns")
async def get_sales_returns(
    status: Optional[str] = Query(None),
    invoice_number: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """Get sales return orders with medicine names joined"""
    sql = text("""
        SELECT 
            sro.id,
            sro.sr_number,
            sro.sale_id,
            s.invoice_number AS sale_invoice_number,
            COALESCE(c.name, sro.customer_name, s.customer_name, 'Walk-in Customer') AS customer_name,
            COALESCE(c.phone, s.customer_phone, '-') AS customer_phone,
            COALESCE(sro.total_amount, 0)::float AS total_amount,
            0::float AS discount_return,
            COALESCE(sro.total_amount, 0)::float AS refund_amount,
            sro.status,
            COALESCE(sro.notes, 'Patient Return') AS reason,
            sro.store_id,
            sro.created_at,
            s.created_at AS invoice_date,
            COALESCE(
                json_agg(
                    json_build_object(
                        'id', sri.id,
                        'medicine_id', sri.medicine_id,
                        'medicine_name', m.name,
                        'quantity', sri.quantity,
                        'unit_price', sri.unit_price,
                        'total_price', sri.total_price,
                        'reason', sri.reason
                    )
                ) FILTER (WHERE sri.id IS NOT NULL), '[]'::json
            ) as items
        FROM public.sales_return_orders sro
        LEFT JOIN public.sales s ON s.id = sro.sale_id
        LEFT JOIN public.customers c ON c.id = sro.customer_id
        LEFT JOIN public.sales_return_items sri ON sro.id = sri.sales_return_order_id
        LEFT JOIN public.medicines m ON m.id = sri.medicine_id
        GROUP BY sro.id, sro.sr_number, sro.sale_id, s.invoice_number, c.name, sro.customer_name, s.customer_name, c.phone, s.customer_phone, sro.total_amount, sro.status, sro.notes, sro.store_id, sro.created_at, s.created_at
        ORDER BY sro.created_at DESC
        LIMIT 100
    """)
    rows = db.execute(sql).mappings().all()
    return [dict(r) for r in rows]

@router.get("/sales-returns/{id}")
async def get_sales_return_detail(id: str, db: Session = Depends(get_db)):
    """Get detail of single sales return"""
    sql = text("""
        SELECT 
            sro.id,
            sro.sr_number,
            sro.sale_id,
            sro.customer_id,
            COALESCE(c.name, sro.customer_name, s.customer_name, 'Walk-in Customer') AS customer_name,
            COALESCE(c.phone, s.customer_phone, '-') AS customer_phone,
            sro.status,
            sro.notes,
            COALESCE(sro.notes, 'Patient Return') AS reason,
            COALESCE(sro.total_amount, 0)::float AS total_amount,
            0::float AS discount_return,
            COALESCE(sro.total_amount, 0)::float AS refund_amount,
            sro.store_id,
            sro.created_at,
            s.invoice_number AS sale_invoice_number,
            COALESCE(
                json_agg(
                    json_build_object(
                        'id', sri.id,
                        'medicine_id', sri.medicine_id,
                        'medicine_name', m.name,
                        'quantity', sri.quantity,
                        'unit_price', sri.unit_price,
                        'total_price', sri.total_price,
                        'reason', sri.reason
                    )
                ) FILTER (WHERE sri.id IS NOT NULL), '[]'::json
            ) as items
        FROM public.sales_return_orders sro
        LEFT JOIN public.sales s ON s.id = sro.sale_id
        LEFT JOIN public.customers c ON c.id = sro.customer_id
        LEFT JOIN public.sales_return_items sri ON sro.id = sri.sales_return_order_id
        LEFT JOIN public.medicines m ON m.id = sri.medicine_id
        WHERE sro.id = :id
        GROUP BY sro.id, sro.sr_number, sro.sale_id, sro.customer_id, c.name, sro.customer_name, s.customer_name, c.phone, s.customer_phone, sro.status, sro.notes, sro.total_amount, sro.store_id, sro.created_at, s.invoice_number
    """)
    row = db.execute(sql, {"id": id}).mappings().first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sales return not found")
    return dict(row)

from pydantic import BaseModel
class SalesReturnItemInput(BaseModel):
    medicine_id: uuid.UUID
    quantity: int
    unit_price: float
    total_price: Optional[float] = None
    reason: Optional[str] = None
    sale_item_id: Optional[uuid.UUID] = None

class SalesReturnCreateInput(BaseModel):
    customer_id: Optional[uuid.UUID] = None
    customer_name: Optional[str] = None
    sale_id: Optional[uuid.UUID] = None
    store_id: Optional[uuid.UUID] = None
    notes: Optional[str] = None
    items: List[SalesReturnItemInput]

@router.post("/sales-returns")
async def create_sales_return_order(
    payload: SalesReturnCreateInput,
    db: Session = Depends(get_db)
):
    """Create a new sales return order"""
    import uuid
    from datetime import date
    count = db.execute(text("SELECT COUNT(*) FROM public.sales_return_orders")).scalar() or 0
    sr_number = f"SR{date.today().strftime('%y%m%d')}{count + 1:03d}"
    sro_id = str(uuid.uuid4())

    total_amount = sum(item.quantity * item.unit_price for item in payload.items)

    ins_sro = text("""
        INSERT INTO public.sales_return_orders 
        (id, sr_number, sale_id, customer_id, customer_name, store_id, total_amount, status, notes)
        VALUES (:id, :sr_number, :sale_id, :customer_id, :customer_name, :store_id, :total_amount, 'draft', :notes)
    """)
    db.execute(ins_sro, {
        "id": sro_id,
        "sr_number": sr_number,
        "sale_id": payload.sale_id,
        "customer_id": payload.customer_id,
        "customer_name": payload.customer_name,
        "store_id": payload.store_id,
        "total_amount": total_amount,
        "notes": payload.notes
    })

    for item in payload.items:
        sri_id = str(uuid.uuid4())
        tot = item.total_price if item.total_price is not None else (item.quantity * item.unit_price)
        db.execute(text("""
            INSERT INTO public.sales_return_items
            (id, sales_return_order_id, medicine_id, quantity, unit_price, total_price, reason, sale_item_id)
            VALUES (:id, :sro_id, :medicine_id, :quantity, :unit_price, :total_price, :reason, :sale_item_id)
        """), {
            "id": sri_id,
            "sro_id": sro_id,
            "medicine_id": item.medicine_id,
            "quantity": item.quantity,
            "unit_price": item.unit_price,
            "total_price": tot,
            "reason": item.reason,
            "sale_item_id": item.sale_item_id
        })

    db.commit()
    return {
        "id": sro_id,
        "sr_number": sr_number,
        "total_amount": total_amount,
        "message": "Sales return recorded successfully"
    }
