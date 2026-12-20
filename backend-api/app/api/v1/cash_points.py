"""
Cash Point Routes
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy import text
from typing import Optional, List
import uuid

from app.core.database import get_db
from app.models.cash_point import CashPoint
from app.models.location import Location
from app.schemas.cash_point import CashPointCreate, CashPointUpdate, CashPointResponse

router = APIRouter()

@router.get("", response_model=List[CashPointResponse])
@router.get("/", response_model=List[CashPointResponse])
async def get_cash_points(
    location_id: Optional[uuid.UUID] = Query(None, description="Filter by location ID"),
    is_enabled: Optional[bool] = Query(None, description="Filter by enabled status"),
    db: Session = Depends(get_db)
):
    """Get all cash points"""
    query = db.query(CashPoint)
    if location_id:
        query = query.filter(CashPoint.location_id == location_id)
    if is_enabled is not None:
        query = query.filter(CashPoint.is_enabled == is_enabled)
    
    cash_points = query.order_by(CashPoint.name).all()
    results = []
    for cp in cash_points:
        loc_name = cp.location.name if cp.location else None
        results.append(
            CashPointResponse(
                id=cp.id,
                name=cp.name,
                short_name=cp.short_name,
                location_id=cp.location_id,
                type=cp.type,
                is_enabled=cp.is_enabled,
                branch_name=loc_name,
                created_at=cp.created_at,
                updated_at=cp.updated_at
            )
        )
    return results

@router.post("", response_model=CashPointResponse, status_code=status.HTTP_201_CREATED)
@router.post("/", response_model=CashPointResponse, status_code=status.HTTP_201_CREATED)
async def create_cash_point(
    data: CashPointCreate,
    db: Session = Depends(get_db)
):
    """Create a new cash point"""
    # Verify location exists if provided
    loc_name = None
    if data.location_id:
        loc = db.query(Location).filter(Location.id == data.location_id).first()
        if loc:
            loc_name = loc.name

    cp = CashPoint(
        name=data.name.strip(),
        short_name=data.short_name.strip(),
        location_id=data.location_id,
        type=data.type,
        is_enabled=data.is_enabled
    )
    db.add(cp)
    db.commit()
    db.refresh(cp)

    return CashPointResponse(
        id=cp.id,
        name=cp.name,
        short_name=cp.short_name,
        location_id=cp.location_id,
        type=cp.type,
        is_enabled=cp.is_enabled,
        branch_name=loc_name,
        created_at=cp.created_at,
        updated_at=cp.updated_at
    )

@router.put("/{id}", response_model=CashPointResponse)
async def update_cash_point(
    id: uuid.UUID,
    data: CashPointUpdate,
    db: Session = Depends(get_db)
):
    """Update an existing cash point"""
    cp = db.query(CashPoint).filter(CashPoint.id == id).first()
    if not cp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cash point not found")

    if data.name is not None:
        cp.name = data.name.strip()
    if data.short_name is not None:
        cp.short_name = data.short_name.strip()
    if data.location_id is not None:
        cp.location_id = data.location_id
    if data.type is not None:
        cp.type = data.type
    if data.is_enabled is not None:
        cp.is_enabled = data.is_enabled

    db.commit()
    db.refresh(cp)

    loc_name = cp.location.name if cp.location else None
    return CashPointResponse(
        id=cp.id,
        name=cp.name,
        short_name=cp.short_name,
        location_id=cp.location_id,
        type=cp.type,
        is_enabled=cp.is_enabled,
        branch_name=loc_name,
        created_at=cp.created_at,
        updated_at=cp.updated_at
    )

@router.delete("/{id}")
async def delete_cash_point(
    id: uuid.UUID,
    db: Session = Depends(get_db)
):
    """Delete a cash point"""
    cp = db.query(CashPoint).filter(CashPoint.id == id).first()
    if not cp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cash point not found")

    db.delete(cp)
    db.commit()
    return {"message": "Cash point deleted successfully", "id": str(id)}
