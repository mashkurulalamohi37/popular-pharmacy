"""
Inventory Audit Routes
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import Optional, List
from datetime import date
from decimal import Decimal
import uuid

from app.core.database import get_db
from app.models.inventory_audit import InventoryAudit, InventoryAuditItem
from app.models.location import Location
from app.models.medicine import Medicine
from app.models.batch import Batch
from app.schemas.inventory_audit import (
    InventoryAuditCreate,
    InventoryAuditResponse,
    AuditItemCreate,
    AuditItemResponse
)

router = APIRouter()

@router.get("", response_model=List[InventoryAuditResponse])
@router.get("/", response_model=List[InventoryAuditResponse])
async def get_inventory_audits(
    location_id: Optional[uuid.UUID] = Query(None, description="Filter by location ID"),
    status_filter: Optional[str] = Query(None, alias="status", description="Filter by status"),
    db: Session = Depends(get_db)
):
    """List all inventory audits"""
    query = db.query(InventoryAudit)
    if location_id:
        query = query.filter(InventoryAudit.location_id == location_id)
    if status_filter:
        query = query.filter(InventoryAudit.status == status_filter.upper())

    audits = query.order_by(InventoryAudit.created_at.desc()).all()
    results = []
    for a in audits:
        loc_name = a.location.name if a.location else None
        results.append(
            InventoryAuditResponse(
                id=a.id,
                audit_no=a.audit_no,
                location_id=a.location_id,
                location_name=loc_name,
                start_date=a.start_date,
                close_date=a.close_date,
                status=a.status,
                total_items=a.total_items,
                discrepancies=a.discrepancies,
                notes=a.notes,
                created_at=a.created_at,
                updated_at=a.updated_at
            )
        )
    return results

@router.post("", response_model=InventoryAuditResponse, status_code=status.HTTP_201_CREATED)
@router.post("/", response_model=InventoryAuditResponse, status_code=status.HTTP_201_CREATED)
async def create_inventory_audit(
    data: InventoryAuditCreate,
    db: Session = Depends(get_db)
):
    """Start a new inventory audit and snapshot current stock"""
    count = db.query(func.count(InventoryAudit.id)).scalar() or 0
    seq = count + 1
    while db.query(InventoryAudit).filter(InventoryAudit.audit_no == f"AUD-{date.today().year}-{seq:03d}").first():
        seq += 1
    audit_no = f"AUD-{date.today().year}-{seq:03d}"

    audit = InventoryAudit(
        audit_no=audit_no,
        location_id=data.location_id,
        start_date=date.today(),
        status="OPEN",
        notes=data.notes,
        total_items=0,
        discrepancies=0
    )
    db.add(audit)
    db.flush()

    # Pre-populate items from active batches for this location
    batches = db.query(Batch).filter(
        Batch.location_id == data.location_id,
        Batch.quantity > 0
    ).all()

    total_items = 0
    for b in batches:
        unit_cost = Decimal(str(b.cost_price or b.medicine.cost_price or 0.00)) if b.medicine else Decimal("0.00")
        item = InventoryAuditItem(
            audit_id=audit.id,
            medicine_id=b.medicine_id,
            batch_id=b.id,
            system_qty=Decimal(str(b.quantity)),
            physical_qty=Decimal(str(b.quantity)), # Default equal before counting
            discrepancy_qty=Decimal("0.00"),
            unit_cost=unit_cost
        )
        db.add(item)
        total_items += 1

    audit.total_items = total_items
    db.commit()
    db.refresh(audit)

    loc_name = audit.location.name if audit.location else None
    return InventoryAuditResponse(
        id=audit.id,
        audit_no=audit.audit_no,
        location_id=audit.location_id,
        location_name=loc_name,
        start_date=audit.start_date,
        close_date=audit.close_date,
        status=audit.status,
        total_items=audit.total_items,
        discrepancies=audit.discrepancies,
        notes=audit.notes,
        created_at=audit.created_at,
        updated_at=audit.updated_at
    )

@router.get("/{id}", response_model=InventoryAuditResponse)
async def get_inventory_audit_detail(
    id: uuid.UUID,
    db: Session = Depends(get_db)
):
    """Get single audit with counted items"""
    audit = db.query(InventoryAudit).filter(InventoryAudit.id == id).first()
    if not audit:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory audit not found")

    items_res = []
    for item in audit.items:
        items_res.append(
            AuditItemResponse(
                id=item.id,
                medicine_id=item.medicine_id,
                medicine_name=item.medicine.name if item.medicine else None,
                batch_id=item.batch_id,
                batch_number=item.batch.batch_number if item.batch else None,
                system_qty=item.system_qty,
                physical_qty=item.physical_qty,
                discrepancy_qty=item.discrepancy_qty,
                unit_cost=item.unit_cost,
                notes=item.notes
            )
        )

    loc_name = audit.location.name if audit.location else None
    return InventoryAuditResponse(
        id=audit.id,
        audit_no=audit.audit_no,
        location_id=audit.location_id,
        location_name=loc_name,
        start_date=audit.start_date,
        close_date=audit.close_date,
        status=audit.status,
        total_items=audit.total_items,
        discrepancies=audit.discrepancies,
        notes=audit.notes,
        items=items_res,
        created_at=audit.created_at,
        updated_at=audit.updated_at
    )

@router.post("/{id}/close")
async def close_inventory_audit(
    id: uuid.UUID,
    db: Session = Depends(get_db)
):
    """Lock and close audit, computing final discrepancies"""
    audit = db.query(InventoryAudit).filter(InventoryAudit.id == id).first()
    if not audit:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory audit not found")

    if audit.status == "CLOSED":
        return {"message": "Audit already closed", "audit_no": audit.audit_no}

    # Count discrepancies
    discrepancy_count = 0
    for item in audit.items:
        diff = item.physical_qty - item.system_qty
        item.discrepancy_qty = diff
        if diff != Decimal("0.00"):
            discrepancy_count += 1

    audit.discrepancies = discrepancy_count
    audit.status = "CLOSED"
    audit.close_date = date.today()

    db.commit()
    return {
        "message": f"Inventory audit {audit.audit_no} successfully closed and locked.",
        "audit_no": audit.audit_no,
        "total_items": audit.total_items,
        "discrepancies": audit.discrepancies
    }
