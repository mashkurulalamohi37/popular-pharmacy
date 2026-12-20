"""
Store Supplier Discount Routes
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import Optional, List
import uuid

from app.core.database import get_db
from app.models.supplier_discount import StoreSupplierDiscount
from app.models.location import Location
from app.models.supplier import Supplier
from app.models.medicine import Medicine
from app.schemas.supplier_discount import (
    StoreSupplierDiscountCreate,
    StoreSupplierDiscountUpdate,
    StoreSupplierDiscountResponse
)

router = APIRouter()

@router.get("", response_model=List[StoreSupplierDiscountResponse])
@router.get("/", response_model=List[StoreSupplierDiscountResponse])
async def get_supplier_discounts(
    location_id: Optional[uuid.UUID] = Query(None, description="Filter by location ID"),
    supplier_id: Optional[uuid.UUID] = Query(None, description="Filter by supplier ID"),
    is_active: Optional[bool] = Query(None, description="Filter active discounts"),
    db: Session = Depends(get_db)
):
    """Get all store-supplier discounts"""
    query = db.query(StoreSupplierDiscount)
    if location_id:
        query = query.filter(StoreSupplierDiscount.location_id == location_id)
    if supplier_id:
        query = query.filter(StoreSupplierDiscount.supplier_id == supplier_id)
    if is_active is not None:
        query = query.filter(StoreSupplierDiscount.is_active == is_active)

    records = query.order_by(StoreSupplierDiscount.created_at.desc()).all()
    results = []
    for r in records:
        branch_name = r.location.name if r.location else None
        supp_name = r.supplier.name if r.supplier else None
        item_name = r.medicine.name if r.medicine else "All Medicines"
        results.append(
            StoreSupplierDiscountResponse(
                id=r.id,
                location_id=r.location_id,
                supplier_id=r.supplier_id,
                item_id=r.item_id,
                med_disc_pct=r.med_disc_pct,
                med_disc_amt=r.med_disc_amt,
                non_med_disc_pct=r.non_med_disc_pct,
                non_med_disc_amt=r.non_med_disc_amt,
                is_active=r.is_active,
                branch_name=branch_name,
                supplier_name=supp_name,
                item_name=item_name,
                created_at=r.created_at,
                updated_at=r.updated_at
            )
        )
    return results

@router.post("", response_model=StoreSupplierDiscountResponse, status_code=status.HTTP_201_CREATED)
@router.post("/", response_model=StoreSupplierDiscountResponse, status_code=status.HTTP_201_CREATED)
async def create_supplier_discount(
    data: StoreSupplierDiscountCreate,
    db: Session = Depends(get_db)
):
    """Create a new store-supplier discount rule"""
    disc = StoreSupplierDiscount(
        location_id=data.location_id,
        supplier_id=data.supplier_id,
        item_id=data.item_id,
        med_disc_pct=data.med_disc_pct,
        med_disc_amt=data.med_disc_amt,
        non_med_disc_pct=data.non_med_disc_pct,
        non_med_disc_amt=data.non_med_disc_amt,
        is_active=data.is_active
    )
    db.add(disc)
    db.commit()
    db.refresh(disc)

    branch_name = disc.location.name if disc.location else None
    supp_name = disc.supplier.name if disc.supplier else None
    item_name = disc.medicine.name if disc.medicine else "All Medicines"

    return StoreSupplierDiscountResponse(
        id=disc.id,
        location_id=disc.location_id,
        supplier_id=disc.supplier_id,
        item_id=disc.item_id,
        med_disc_pct=disc.med_disc_pct,
        med_disc_amt=disc.med_disc_amt,
        non_med_disc_pct=disc.non_med_disc_pct,
        non_med_disc_amt=disc.non_med_disc_amt,
        is_active=disc.is_active,
        branch_name=branch_name,
        supplier_name=supp_name,
        item_name=item_name,
        created_at=disc.created_at,
        updated_at=disc.updated_at
    )

@router.put("/{id}", response_model=StoreSupplierDiscountResponse)
async def update_supplier_discount(
    id: uuid.UUID,
    data: StoreSupplierDiscountUpdate,
    db: Session = Depends(get_db)
):
    """Update store-supplier discount rule"""
    disc = db.query(StoreSupplierDiscount).filter(StoreSupplierDiscount.id == id).first()
    if not disc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Discount rule not found")

    if data.location_id is not None:
        disc.location_id = data.location_id
    if data.supplier_id is not None:
        disc.supplier_id = data.supplier_id
    if data.item_id is not None:
        disc.item_id = data.item_id
    if data.med_disc_pct is not None:
        disc.med_disc_pct = data.med_disc_pct
    if data.med_disc_amt is not None:
        disc.med_disc_amt = data.med_disc_amt
    if data.non_med_disc_pct is not None:
        disc.non_med_disc_pct = data.non_med_disc_pct
    if data.non_med_disc_amt is not None:
        disc.non_med_disc_amt = data.non_med_disc_amt
    if data.is_active is not None:
        disc.is_active = data.is_active

    db.commit()
    db.refresh(disc)

    branch_name = disc.location.name if disc.location else None
    supp_name = disc.supplier.name if disc.supplier else None
    item_name = disc.medicine.name if disc.medicine else "All Medicines"

    return StoreSupplierDiscountResponse(
        id=disc.id,
        location_id=disc.location_id,
        supplier_id=disc.supplier_id,
        item_id=disc.item_id,
        med_disc_pct=disc.med_disc_pct,
        med_disc_amt=disc.med_disc_amt,
        non_med_disc_pct=disc.non_med_disc_pct,
        non_med_disc_amt=disc.non_med_disc_amt,
        is_active=disc.is_active,
        branch_name=branch_name,
        supplier_name=supp_name,
        item_name=item_name,
        created_at=disc.created_at,
        updated_at=disc.updated_at
    )

@router.delete("/{id}")
async def delete_supplier_discount(
    id: uuid.UUID,
    db: Session = Depends(get_db)
):
    """Delete a store-supplier discount rule"""
    disc = db.query(StoreSupplierDiscount).filter(StoreSupplierDiscount.id == id).first()
    if not disc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Discount rule not found")

    db.delete(disc)
    db.commit()
    return {"message": "Discount rule deleted successfully", "id": str(id)}
