"""
Inventory Routes
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import and_, or_, func
from typing import Optional, List
from decimal import Decimal
import uuid

from app.core.config import settings
from app.core.database import get_db
from app.core.dependencies import get_current_active_user
from app.core.logging import logger
from app.services.medidata_client import medidata_client, map_product_to_medicine
from app.models.user import User
from app.models.location import Location
from app.models.medicine import Medicine
from app.models.batch import Batch
from app.models.generic_name import GenericName
from app.schemas.inventory import (
    LocationCreate, LocationResponse,
    MedicineCreate, MedicineResponse,
    BatchResponse, StockReportItem
)

router = APIRouter()

# ==================== Locations ====================

@router.get("/locations", response_model=List[LocationResponse])
async def get_locations(
    active_only: Optional[bool] = Query(True, description="Filter active locations only"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get locations"""
    query = db.query(Location)
    if active_only:
        query = query.filter(Location.is_active == True)
    locations = query.order_by(Location.name).all()
    return locations

@router.post("/locations", response_model=LocationResponse)
async def create_location(
    location_data: LocationCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create a new location"""
    new_location = Location(
        name=location_data.name,
        address=location_data.address,
        phone=location_data.phone,
        is_active=True
    )
    db.add(new_location)
    db.commit()
    db.refresh(new_location)
    return new_location

@router.delete("/locations")
async def delete_location(
    id: uuid.UUID = Query(..., description="Location ID to delete"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Delete a location (soft delete by setting is_active=False)"""
    location = db.query(Location).filter(Location.id == id).first()
    if not location:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Location not found"
        )
    
    location.is_active = False
    db.commit()
    return {"message": "Location deleted successfully"}

# ==================== Medicines ====================

@router.get("/medicines")
async def get_medicines(
    active_only: Optional[bool] = Query(True, description="Filter active medicines only"),
    approved_only: Optional[bool] = Query(None, description="Filter approved medicines only"),
    search: Optional[str] = Query(None, description="Search by name, generic, or barcode"),
    skip: int = Query(0, ge=0, description="Pagination offset"),
    limit: int = Query(200, ge=1, le=1000, description="Page size"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get medicines (live from Medidata Hub read-only API, merged with local DB medicines)"""
    results = []
    seen_ids = set()
    seen_keys = set()

    if settings.MEDIDATA_ENABLED and approved_only is not False:
        try:
            payload = await medidata_client.get_products(
                skip=skip,
                limit=limit,
                search=search,
                is_active=True if active_only else None,
            )
            raw_items = payload.get("items", []) if isinstance(payload, dict) else (payload or [])
            for item in raw_items:
                mapped = map_product_to_medicine(item)
                mid = mapped["id"]
                key = (mapped["name"].strip().lower(), (mapped.get("barcode") or "").strip().lower())
                seen_ids.add(mid)
                seen_keys.add(key)
                results.append(mapped)
        except Exception as exc:
            logger.warning(f"Medidata Hub /products/ unavailable, falling back to local DB: {exc}")

    try:
        query = db.query(Medicine)
        if active_only:
            query = query.filter(Medicine.is_active == True)
        if approved_only is not None:
            query = query.filter(Medicine.approved == approved_only)
        if search:
            search_term = f"%{search.lower()}%"
            query = query.filter(
                or_(
                    func.lower(Medicine.name).like(search_term),
                    func.lower(func.coalesce(Medicine.barcode, "")).like(search_term),
                    func.lower(func.coalesce(Medicine.generic_name, "")).like(search_term),
                )
            )
        local_medicines = query.order_by(Medicine.name).all()
        for m in local_medicines:
            mid = str(m.id)
            key = ((m.name or "").strip().lower(), (m.barcode or "").strip().lower())
            if mid in seen_ids or key in seen_keys:
                continue
            results.append({
                "id": mid,
                "barcode": m.barcode,
                "item_code": m.barcode,
                "name": m.name,
                "generic_name": m.generic_name,
                "manufacturer": m.manufacturer,
                "category": m.category,
                "unit": m.unit,
                "uom_name": m.unit,
                "schedule_type": m.schedule_type,
                "requires_prescription": m.requires_prescription,
                "reorder_level": m.reorder_level,
                "is_active": m.is_active,
                "approved": m.approved,
                "source": "local",
                "created_at": m.created_at.isoformat() if m.created_at else None,
                "updated_at": m.updated_at.isoformat() if m.updated_at else None,
            })
    except Exception as exc:
        logger.warning(f"Local medicines query failed: {exc}")

    return results

@router.post("/medicines", response_model=MedicineResponse)
async def create_medicine(
    medicine_data: MedicineCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create a new medicine"""
    # Check if barcode already exists (if provided)
    if medicine_data.barcode:
        existing = db.query(Medicine).filter(Medicine.barcode == medicine_data.barcode).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Medicine with this barcode already exists"
            )
    
    new_medicine = Medicine(
        name=medicine_data.name,
        barcode=medicine_data.barcode,
        generic_name=medicine_data.generic_name,
        manufacturer=medicine_data.manufacturer,
        category=medicine_data.category or "MEDICINE",  # Default to MEDICINE if not provided
        unit=medicine_data.unit,
        schedule_type=medicine_data.schedule_type,
        requires_prescription=medicine_data.requires_prescription,
        reorder_level=medicine_data.reorder_level,
        is_active=True,
        approved=False  # New medicines start as unapproved
    )
    db.add(new_medicine)
    db.commit()
    db.refresh(new_medicine)
    return new_medicine

@router.get("/generate-barcode")
async def generate_barcode(
    dosage_form: str = Query(..., description="Dosage form to generate barcode for"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Generate a unique barcode for a medicine based on dosage form"""
    # Get dosage form code mapping (matching frontend static list)
    dosage_form_codes = {
        "tablet": "01",
        "capsule": "02",
        "syrup": "03",
        "injection": "04",
        "drops": "05",
        "cream": "06",
        "ointment": "07",
        "suspension": "08",
        "powder": "09",
        "solution": "10"
    }
    
    # Get code for dosage form (case insensitive)
    dosage_code = dosage_form_codes.get(dosage_form.lower(), "00")
    
    # Format: M{dosage_code}{number} e.g., M01000001, M02000001
    prefix = f"M{dosage_code}"
    
    # Query existing barcodes with this prefix
    existing_barcodes = db.query(Medicine.barcode).filter(
        Medicine.barcode.like(f"{prefix}%")
    ).all()
    
    # Extract numbers and find the max
    max_num = 0
    for (barcode,) in existing_barcodes:
        if barcode and barcode.startswith(prefix) and len(barcode) >= len(prefix) + 6:
            try:
                num_part = barcode[len(prefix):]
                num = int(num_part) if num_part.isdigit() else 0
                max_num = max(max_num, num)
            except (ValueError, IndexError):
                continue
    
    # Generate new barcode (format: M01000001)
    new_num = max_num + 1
    new_barcode = f"{prefix}{new_num:06d}"
    
    return {"barcode": new_barcode}

@router.patch("/medicines", response_model=MedicineResponse)
async def patch_medicine(
    medicine_data: dict,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Update a medicine (PATCH endpoint that accepts ID in body)"""
    if "id" not in medicine_data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Medicine ID is required"
        )
    
    try:
        medicine_uuid = uuid.UUID(medicine_data["id"]) if isinstance(medicine_data["id"], str) else medicine_data["id"]
    except (ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid medicine ID format"
        )
    
    medicine = db.query(Medicine).filter(Medicine.id == medicine_uuid).first()
    if not medicine:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Medicine not found"
        )
    
    # Update fields
    if "name" in medicine_data and medicine_data["name"] is not None:
        medicine.name = medicine_data["name"]
    if "barcode" in medicine_data and medicine_data["barcode"] is not None:
        # Check if barcode already exists for another medicine
        existing = db.query(Medicine).filter(
            Medicine.barcode == medicine_data["barcode"],
            Medicine.id != medicine_uuid
        ).first()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Barcode already exists for another medicine"
            )
        medicine.barcode = medicine_data["barcode"]
    if "generic_name" in medicine_data:
        medicine.generic_name = medicine_data["generic_name"]
    if "manufacturer" in medicine_data:
        medicine.manufacturer = medicine_data["manufacturer"]
    if "category" in medicine_data and medicine_data["category"] is not None:
        medicine.category = medicine_data["category"]
    if "unit" in medicine_data and medicine_data["unit"] is not None:
        medicine.unit = medicine_data["unit"]
    if "schedule_type" in medicine_data:
        medicine.schedule_type = medicine_data["schedule_type"]
    if "requires_prescription" in medicine_data:
        medicine.requires_prescription = medicine_data["requires_prescription"]
    if "reorder_level" in medicine_data and medicine_data["reorder_level"] is not None:
        medicine.reorder_level = medicine_data["reorder_level"]
    if "is_active" in medicine_data:
        medicine.is_active = medicine_data["is_active"]
    
    db.commit()
    db.refresh(medicine)
    return medicine

@router.patch("/medicines/{medicine_id}/approve")
async def approve_medicine(
    medicine_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Approve a medicine"""
    medicine = db.query(Medicine).filter(Medicine.id == medicine_id).first()
    if not medicine:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Medicine not found"
        )
    
    medicine.approved = True
    db.commit()
    db.refresh(medicine)
    return medicine

@router.delete("/medicines/{id}")
async def delete_medicine(
    id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Delete a medicine (soft delete by setting is_active=False)"""
    medicine = db.query(Medicine).filter(Medicine.id == id).first()
    if not medicine:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Medicine not found"
        )
    
    # Check if medicine has batches with stock
    batches_with_stock = db.query(Batch).filter(
        Batch.medicine_id == id,
        Batch.quantity > 0
    ).count()
    
    if batches_with_stock > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete medicine with existing stock. Please clear stock first."
        )
    
    # Soft delete by setting is_active=False
    medicine.is_active = False
    db.commit()
    return {"message": "Medicine deleted successfully"}

# ==================== Batches ====================

@router.get("/batches", response_model=List[BatchResponse])
async def get_batches(
    quantity_gt: Optional[int] = Query(None, description="Filter by quantity greater than"),
    expiry_date_gte: Optional[str] = Query(None, description="Filter by expiry date greater than or equal"),
    order: Optional[str] = Query("expiry_date", description="Order by field"),
    order_dir: Optional[str] = Query("asc", description="Order direction (asc/desc)"),
    medicine_id: Optional[uuid.UUID] = Query(None, description="Filter by medicine ID"),
    location_id: Optional[uuid.UUID] = Query(None, description="Filter by location ID"),
    approved_only: Optional[bool] = Query(None, description="Filter by approved medicines only"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get batches for POS/inventory"""
    query = db.query(Batch).join(Medicine).filter(
        or_(Medicine.is_active == True, Medicine.is_active.is_(None))
    )
    
    if medicine_id:
        query = query.filter(Batch.medicine_id == medicine_id)
    
    if location_id:
        query = query.filter(Batch.location_id == location_id)
    
    if approved_only is not None:
        query = query.filter(Medicine.approved == approved_only)

    if quantity_gt is not None:
        query = query.filter(Batch.quantity > quantity_gt)
    
    if expiry_date_gte:
        query = query.filter(Batch.expiry_date >= expiry_date_gte)
    
    # Ordering
    if order == "expiry_date":
        if order_dir == "desc":
            query = query.order_by(Batch.expiry_date.desc())
        else:
            query = query.order_by(Batch.expiry_date.asc())
    else:
        query = query.order_by(Batch.expiry_date.asc())
    
    batches = query.options(joinedload(Batch.medicine)).all()
    
    # Format response with medicine data
    result = []
    for batch in batches:
        batch_dict = {
            "id": batch.id,
            "batch_number": batch.batch_number,
            "expiry_date": batch.expiry_date,
            "mrp": batch.mrp,
            "cost_price": batch.cost_price,
            "quantity": batch.quantity,
            "medicine_id": batch.medicine_id,
            "location_id": batch.location_id,
            "medicines": {
                "id": str(batch.medicine.id),
                "name": batch.medicine.name,
                "generic_name": batch.medicine.generic_name,
                "barcode": batch.medicine.barcode,
                "unit": batch.medicine.unit,
                "category": batch.medicine.category,
                "reorder_level": batch.medicine.reorder_level,
                "manufacturer": batch.medicine.manufacturer,
                "approved": batch.medicine.approved
            } if batch.medicine else None
        }
        result.append(batch_dict)
    
    return result

# ==================== Stock Reports ====================

@router.get("/batch-stock-report")
async def get_batch_stock_report(
    location_id: Optional[uuid.UUID] = Query(None),
    item_code: Optional[str] = Query(None),
    item_name: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    dosage_form: Optional[str] = Query(None),
    exp_from: Optional[str] = Query(None),
    exp_to: Optional[str] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get batch-level stock report"""
    query = db.query(
        Batch.medicine_id,
        Medicine.name.label("medicine_name"),
        Medicine.barcode.label("item_code"),
        Medicine.unit.label("dosage_form"),
        Medicine.category.label("item_category"),
        Batch.batch_number,
        Batch.expiry_date,
        Batch.quantity.label("balance_qty"),
        Batch.cost_price.label("item_rate"),
        Batch.id.label("batch_id")
    ).join(Medicine).filter(Medicine.is_active == True)
    
    if location_id:
        query = query.filter(Batch.location_id == location_id)
    
    if item_code:
        query = query.filter(Medicine.barcode.ilike(f"%{item_code}%"))
    
    if item_name:
        query = query.filter(Medicine.name.ilike(f"%{item_name}%"))
    
    if category:
        query = query.filter(Medicine.category == category)
    
    if dosage_form:
        query = query.filter(Medicine.unit == dosage_form)
    
    if exp_from:
        query = query.filter(Batch.expiry_date >= exp_from)
    
    if exp_to:
        query = query.filter(Batch.expiry_date <= exp_to)
    
    batches = query.order_by(Medicine.name, Batch.batch_number).all()
    
    result = []
    for idx, batch in enumerate(batches, 1):
        result.append({
            "sl": idx,
            "batch": batch.batch_number or "",
            "itemCode": batch.item_code or "",
            "dosageForm": batch.dosage_form or "Tab",
            "itemName": batch.medicine_name or "",
            "au": batch.dosage_form or "Nos",
            "expiryDate": batch.expiry_date.isoformat() if batch.expiry_date else None,
            "itemCategory": batch.item_category or "MEDICINE",
            "balanceQty": float(batch.balance_qty),
            "batchId": str(batch.batch_id),
            "medicineId": str(batch.medicine_id)
        })
    
    return result

@router.get("/stock-report")
async def get_stock_report(
    location_id: Optional[uuid.UUID] = Query(None),
    item_code: Optional[str] = Query(None),
    item_name: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    dosage_form: Optional[str] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get aggregated stock report by medicine"""
    # Use LEFT JOIN to include medicines without batches (with 0 stock)
    # If location_id is provided, filter batches by location, otherwise include all batches
    batch_join_condition = Batch.medicine_id == Medicine.id
    if location_id:
        batch_join_condition = and_(Batch.medicine_id == Medicine.id, Batch.location_id == location_id)
    
    query = db.query(
        Medicine.id.label("medicine_id"),
        Medicine.name.label("medicine_name"),
        Medicine.barcode.label("item_code"),
        Medicine.category,
        Medicine.unit.label("dosage_form"),
        func.coalesce(func.sum(Batch.quantity), 0).label("stock_qty")
    ).outerjoin(Batch, batch_join_condition).filter(
        Medicine.is_active == True
    ).group_by(
        Medicine.id, Medicine.name, Medicine.barcode, Medicine.category, Medicine.unit
    )
    
    if item_code:
        query = query.filter(Medicine.barcode.ilike(f"%{item_code}%"))
    
    if item_name:
        query = query.filter(Medicine.name.ilike(f"%{item_name}%"))
    
    if category:
        query = query.filter(Medicine.category == category)
    
    if dosage_form:
        query = query.filter(Medicine.unit == dosage_form)
    
    results = query.order_by(Medicine.name).all()
    
    # Format response to match frontend expectations
    result = []
    for idx, row in enumerate(results, 1):
        result.append({
            "sl": idx,
            "itemCode": row.item_code or "",
            "dosageForm": row.dosage_form or "Tab",
            "itemName": row.medicine_name or "",
            "au": row.dosage_form or "Nos",
            "itemCategory": row.category or "MEDICINE",
            "stockQty": float(row.stock_qty or 0)
        })
    
    return result

# ==================== Generic Names ====================

@router.get("/generic-names")
async def get_generic_names(
    search: Optional[str] = Query(None, description="Search generic name"),
    status: Optional[int] = Query(1, description="Filter by status (1=active, 0=inactive)"),
    limit: Optional[int] = Query(100, description="Limit results"),
    skip: Optional[int] = Query(0, description="Skip results"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get generic names (live from Medidata Hub read-only API, with local DB fallback)"""
    if settings.MEDIDATA_ENABLED:
        try:
            payload = await medidata_client.get_generic_names(
                skip=skip or 0,
                limit=limit or 100,
                search=search,
                status_filter=status,
            )
            raw_items = payload.get("items", []) if isinstance(payload, dict) else (payload or [])
            items = []
            for gn in raw_items:
                st = gn.get("status", 1)
                items.append({
                    "generic_name_id": str(gn.get("generic_name_dim_id") or gn.get("id") or ""),
                    "legacy_int_id": gn.get("generic_name_pk_no") or gn.get("legacy_int_id"),
                    "generic_name": gn.get("generic_name") or gn.get("name") or "",
                    "therapeutic_class": gn.get("therapeutic_class"),
                    "description": gn.get("description"),
                    "atc_code": gn.get("atc_code"),
                    "icd10_candidate": gn.get("icd10_candidate"),
                    "status": st,
                    "status_label": "Active" if st == 1 else "Inactive",
                    "total_products": 0,
                    "total_barcodes": 0,
                    "active_products": 0,
                    "active_barcodes": 0,
                })
            return {
                "items": items,
                "total": payload.get("total", len(items)) if isinstance(payload, dict) else len(items),
                "skip": skip or 0,
                "limit": limit or 100,
            }
        except Exception as exc:
            logger.warning(f"Medidata Hub generic-names unavailable, falling back to local DB: {exc}")

    query = db.query(GenericName)
    if status is not None:
        query = query.filter(GenericName.status == status)
    if search:
        search_term = f"%{search.lower()}%"
        query = query.filter(func.lower(GenericName.generic_name).like(search_term))
    total = query.count()
    query = query.order_by(GenericName.generic_name).offset(skip).limit(limit)
    generic_names = query.all()
    items = [
        {
            "generic_name_id": str(gn.id),
            "generic_name": gn.generic_name,
            "therapeutic_class": gn.therapeutic_class,
            "status": gn.status,
            "status_label": "Active" if gn.status == 1 else "Inactive",
            "total_products": 0,
            "total_barcodes": 0,
            "active_products": 0,
            "active_barcodes": 0,
        }
        for gn in generic_names
    ]
    return {"items": items, "total": total, "skip": skip, "limit": limit}


# ==================== Batch Expiry Update ====================

from pydantic import BaseModel
from datetime import date

class BatchExpiryUpdateRequest(BaseModel):
    batch_number: Optional[str] = None
    expiry_date: date
    medicine_id: Optional[uuid.UUID] = None

@router.patch("/batches/{id}/expiry")
async def update_batch_expiry(
    id: uuid.UUID,
    data: BatchExpiryUpdateRequest,
    db: Session = Depends(get_db)
):
    """Update batch number and expiry date in database"""
    batch = db.query(Batch).filter(Batch.id == id).first()
    if not batch:
        batch = db.query(Batch).filter(Batch.medicine_id == id).order_by(Batch.created_at.desc()).first()
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found")

    if data.batch_number:
        batch.batch_number = data.batch_number.strip()
    batch.expiry_date = data.expiry_date

    # Also sync medicine batch info if applicable
    if batch.medicine:
        batch.medicine.batch_number = batch.batch_number
        batch.medicine.expiry_date = batch.expiry_date

    db.commit()
    db.refresh(batch)

    return {
        "message": f"Batch {batch.batch_number} expiry updated to {batch.expiry_date}",
        "batch_id": str(batch.id),
        "batch_number": batch.batch_number,
        "expiry_date": str(batch.expiry_date)
    }

@router.post("/batch-expire-update")
async def post_batch_expire_update(
    data: BatchExpiryUpdateRequest,
    db: Session = Depends(get_db)
):
    """Update batch and expiry date from medicine batch form"""
    if not data.medicine_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="medicine_id is required")

    batch = db.query(Batch).filter(Batch.medicine_id == data.medicine_id).order_by(Batch.created_at.desc()).first()
    if not batch:
        # Create a new batch if none exists
        batch = Batch(
            medicine_id=data.medicine_id,
            batch_number=data.batch_number.strip() if data.batch_number else f"BAT-{uuid.uuid4().hex[:6].upper()}",
            expiry_date=data.expiry_date,
            quantity=100
        )
        db.add(batch)
    else:
        if data.batch_number:
            batch.batch_number = data.batch_number.strip()
        batch.expiry_date = data.expiry_date

    db.commit()
    db.refresh(batch)
    return {
        "message": f"Batch {batch.batch_number} updated to expire on {batch.expiry_date}",
        "batch_id": str(batch.id),
        "batch_number": batch.batch_number,
        "expiry_date": str(batch.expiry_date)
    }

# ==================== Product Classification Tree ====================

@router.get("/product-classification/tree")
async def get_product_classification_tree(db: Session = Depends(get_db)):
    """Get the full tree of Product Classes, Families, and Segments"""
    from sqlalchemy import text
    try:
        classes = db.execute(text(
            "SELECT id, code, name, description, sort_order, requires_dosage_form FROM public.product_classes WHERE is_active = true ORDER BY sort_order, code"
        )).mappings().all()

        families = db.execute(text(
            "SELECT id, product_class_id, code, name, sort_order FROM public.product_families WHERE is_active = true ORDER BY sort_order, code"
        )).mappings().all()

        segments = db.execute(text(
            "SELECT id, product_family_id, code, name, sort_order FROM public.product_segments WHERE is_active = true ORDER BY sort_order, code"
        )).mappings().all()

        fam_by_class = {}
        for f in families:
            cid = str(f["product_class_id"])
            fam_by_class.setdefault(cid, []).append(f)

        seg_by_fam = {}
        for s in segments:
            fid = str(s["product_family_id"])
            seg_by_fam.setdefault(fid, []).append(s)

        tree = []
        for c in classes:
            cid = str(c["id"])
            fam_list = []
            for f in fam_by_class.get(cid, []):
                fid = str(f["id"])
                fam_list.append({
                    "id": str(f["id"]),
                    "code": f["code"],
                    "name": f["name"],
                    "sort_order": f["sort_order"],
                    "segments": [
                        {
                            "id": str(s["id"]),
                            "code": s["code"],
                            "name": s["name"],
                            "sort_order": s["sort_order"]
                        }
                        for s in seg_by_fam.get(fid, [])
                    ]
                })

            tree.append({
                "id": str(c["id"]),
                "code": c["code"],
                "name": c["name"],
                "description": c["description"],
                "sort_order": c["sort_order"],
                "requires_dosage_form": c["requires_dosage_form"],
                "families": fam_list
            })
        return tree
    except Exception as e:
        return []

# ==================== Medidata Hub Master Data (Read-Only Live GET) ====================

@router.get("/dosage-forms")
async def get_dosage_forms(
    active_only: Optional[bool] = Query(True),
    search: Optional[str] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(500, ge=1, le=1000),
    current_user: User = Depends(get_current_active_user),
):
    """Live Dosage Forms from Medidata Hub GET /medicine-setup/dosage-form/"""
    from datetime import datetime, timezone
    now_iso = datetime.now(timezone.utc).isoformat()
    try:
        payload = await medidata_client.get_dosage_forms(
            skip=skip,
            limit=limit,
            search=search,
            status_filter=1 if active_only else None,
        )
        raw_items = payload.get("items", []) if isinstance(payload, dict) else (payload or [])
        return [
            {
                "id": str(it.get("dosage_form_pk_no") or it.get("id")),
                "dosage_form_pk_no": it.get("dosage_form_pk_no") or it.get("id"),
                "dosage_form_id": it.get("dosage_form_id"),
                "code": it.get("dosage_form_id") or it.get("list_primary_id"),
                "name": it.get("dosage_form_name") or it.get("name") or "",
                "unified_numeric_code": it.get("e_rx_dosage_form_num") or it.get("dosage_form_pk_no"),
                "description": it.get("description"),
                "brand_names_count": it.get("brand_names_count"),
                "status": it.get("status", 1),
                "is_active": it.get("status", 1) == 1,
                "created_at": now_iso,
                "updated_at": now_iso,
            }
            for it in raw_items
        ]
    except Exception as exc:
        logger.warning(f"Medidata Hub dosage-forms unavailable: {exc}")
        return []


@router.get("/pharma-manufacturers")
async def get_pharma_manufacturers(
    search: Optional[str] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(500, ge=1, le=1000),
    current_user: User = Depends(get_current_active_user),
):
    """Live Pharma Manufacturers / Companies from Medidata Hub GET /companies/"""
    from datetime import datetime, timezone
    now_iso = datetime.now(timezone.utc).isoformat()
    try:
        payload = await medidata_client.get_companies(skip=skip, limit=limit, search=search)
        raw_items = payload.get("items", []) if isinstance(payload, dict) else (payload or [])
        return [
            {
                "id": str(it.get("company_dim_id") or it.get("id")),
                "company_dim_id": it.get("company_dim_id") or it.get("id"),
                "name": it.get("company_name") or it.get("name") or "",
                "email": it.get("email"),
                "website": it.get("website"),
                "contact_number": it.get("contact_number"),
                "is_active": bool(it.get("is_active", it.get("status", 1) == 1)),
                "created_at": it.get("created_at") or now_iso,
                "updated_at": it.get("updated_at") or now_iso,
            }
            for it in raw_items
        ]
    except Exception as exc:
        logger.warning(f"Medidata Hub companies unavailable: {exc}")
        return []


@router.get("/uom")
async def get_uom_list(
    active_only: Optional[bool] = Query(True),
    search: Optional[str] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=1000),
    current_user: User = Depends(get_current_active_user),
):
    """Live Units of Measure from Medidata Hub GET /medicine-setup/uom/"""
    from datetime import datetime, timezone
    now_iso = datetime.now(timezone.utc).isoformat()
    try:
        payload = await medidata_client.get_uom(
            skip=skip,
            limit=limit,
            search=search,
            status_filter=1 if active_only else None,
        )
        raw_items = payload.get("items", []) if isinstance(payload, dict) else (payload or [])
        return [
            {
                "id": str(it.get("id") or it.get("uom_pk_no")),
                "uom_pk_no": it.get("uom_pk_no") or it.get("legacy_int_id"),
                "name": it.get("uom_name") or it.get("name") or "",
                "abbreviation": it.get("uom_name") or it.get("name") or "",
                "description": it.get("description"),
                "status": it.get("status", 1),
                "is_active": it.get("status", 1) == 1,
                "created_at": now_iso,
                "updated_at": now_iso,
            }
            for it in raw_items
        ]
    except Exception as exc:
        logger.warning(f"Medidata Hub UOM unavailable: {exc}")
        return []


@router.get("/medicine-strengths")
async def get_medicine_strengths(
    search: Optional[str] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(500, ge=1, le=1000),
    current_user: User = Depends(get_current_active_user),
):
    """Live Brand Strengths from Medidata Hub GET /medicine-setup/brand-strength/"""
    try:
        payload = await medidata_client.get_brand_strengths(
            skip=skip, limit=limit, search=search, status_filter=1
        )
        raw_items = payload.get("items", []) if isinstance(payload, dict) else (payload or [])
        return [
            {
                "id": str(it.get("id") or it.get("brand_strength_pk_no")),
                "brand_strength_pk_no": it.get("brand_strength_pk_no") or it.get("legacy_int_id"),
                "name": it.get("strength_name") or it.get("name") or "",
                "description": it.get("strength_description"),
                "status": it.get("status", 1),
                "is_active": it.get("status", 1) == 1,
            }
            for it in raw_items
        ]
    except Exception as exc:
        logger.warning(f"Medidata Hub brand-strength unavailable: {exc}")
        return []


@router.get("/medex-catalog")
async def get_medex_catalog(
    search: Optional[str] = Query(None),
    dosage_form: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=500),
    current_user: User = Depends(get_current_active_user),
):
    """Live paginated medicine catalog powered by Medidata Hub GET /products/"""
    skip = (page - 1) * limit
    try:
        payload = await medidata_client.get_products(
            skip=skip, limit=limit, search=search, is_active=True
        )
        raw_items = payload.get("items", []) if isinstance(payload, dict) else (payload or [])
        total = payload.get("total", len(raw_items)) if isinstance(payload, dict) else len(raw_items)
        items = []
        for it in raw_items:
            df = it.get("dosage_form_name") or ""
            if dosage_form and dosage_form.upper() != "ALL" and dosage_form.lower() not in df.lower():
                continue
            mapped = map_product_to_medicine(it)
            items.append({
                "id": mapped["id"],
                "medex_id": str(it.get("id")),
                "brand_name": mapped["name"],
                "generic_name": mapped["generic_name"] or "",
                "strength": mapped.get("pack_size") or "",
                "dosage_form": df,
                "manufacturer": mapped["manufacturer"] or "",
                "unit_price": mapped["unit_price"] or mapped["mrp"] or 0,
                "strip_price": mapped["mrp_of_strip"] or 0,
                "trade_price": mapped["trade_price"] or 0,
                "pack_size": mapped["pack_size"] or "",
                "category": mapped["category"] or "Allopathic",
                "item_code": mapped["item_code"] or "",
                "is_verified": True,
            })
        return {
            "data": items,
            "total": total,
            "page": page,
            "limit": limit,
            "totalPages": max(1, (total + limit - 1) // limit),
        }
    except Exception as exc:
        logger.warning(f"Medidata Hub catalog unavailable: {exc}")
        return {"data": [], "total": 0, "page": page, "limit": limit, "totalPages": 1}


@router.get("/medex-catalog/live-search")
async def live_search_medex_catalog(
    q: str = Query(..., min_length=1),
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_active_user),
):
    """Live search against Medidata Hub GET /products/?search=..."""
    try:
        payload = await medidata_client.get_products(skip=0, limit=limit, search=q, is_active=True)
        raw_items = payload.get("items", []) if isinstance(payload, dict) else (payload or [])
        results = []
        for it in raw_items:
            mapped = map_product_to_medicine(it)
            results.append({
                "id": mapped["id"],
                "medex_id": str(it.get("id")),
                "brand_name": mapped["name"],
                "generic_name": mapped["generic_name"] or "",
                "strength": mapped.get("pack_size") or "",
                "dosage_form": mapped["dosage_form"] or "",
                "manufacturer": mapped["manufacturer"] or "",
                "unit_price": mapped["unit_price"] or mapped["mrp"] or 0,
                "strip_price": mapped["mrp_of_strip"] or 0,
                "trade_price": mapped["trade_price"] or 0,
                "pack_size": mapped["pack_size"] or "",
                "category": mapped["category"] or "Allopathic",
                "item_code": mapped["item_code"] or "",
                "is_verified": True,
            })
        return {"results": results, "data": results, "total": payload.get("total", len(results))}
    except Exception as exc:
        logger.warning(f"Medidata Hub live-search unavailable: {exc}")
        return {"results": [], "data": [], "total": 0}

