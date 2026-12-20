"""
Requisitions Routes
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query, Body
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import text, func
from typing import Optional, List
from datetime import date, datetime
import uuid
import re

from app.core.database import get_db
from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.models.location import Location

router = APIRouter()

class RequisitionItemCreate(BaseModel):
    medicineId: str
    itemCode: Optional[str] = None
    itemName: Optional[str] = None
    dosageForm: Optional[str] = None
    au: Optional[str] = None
    category: Optional[str] = None
    currentStock: Optional[float] = None
    requisitionQty: float
    issueQty: Optional[float] = None

class RequisitionCreate(BaseModel):
    date: str
    reqFrom: str
    reqTo: str
    items: List[RequisitionItemCreate]
    notes: Optional[str] = None
    templateName: Optional[str] = None

@router.get("/")
async def get_requisitions(
    req_from: Optional[str] = Query(None, alias="req_from", description="Filter by requisition from location ID"),
    from_date: Optional[date] = Query(None, alias="from_date", description="Filter by date from"),
    to_date: Optional[date] = Query(None, alias="to_date", description="Filter by date to"),
    status: Optional[str] = Query(None, description="Filter by status"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get all requisitions"""
    try:
        # Build query
        query_parts = ["""
            SELECT 
                esr.stockreceive_pk_no,
                esr.chalan_no,
                esr.chalan_date,
                esr.recieve_date,
                esr.su_pk_no as requisition_to,
                esr.received_from_su_pk_no as requisition_from,
                esr.submit_ind,
                esr.received_ind,
                esr.approved_ind,
                esr.submit_by,
                esr.notes,
                esr.created_at,
                from_loc.name as from_location_name,
                to_loc.name as to_location_name,
                u.email as entry_by_email
            FROM edi_stock_receive esr
            LEFT JOIN locations from_loc ON esr.received_from_su_pk_no = from_loc.id
            LEFT JOIN locations to_loc ON esr.su_pk_no = to_loc.id
            LEFT JOIN users u ON esr.submit_by = u.id
            WHERE esr.receive_type = 'requisition'
        """]
        
        params = {}
        param_count = 1
        
        if req_from:
            query_parts.append(f" AND esr.received_from_su_pk_no = :req_from_{param_count}")
            params[f"req_from_{param_count}"] = str(uuid.UUID(req_from))
            param_count += 1
        
        if from_date:
            query_parts.append(f" AND DATE(esr.chalan_date) >= :from_date_{param_count}")
            params[f"from_date_{param_count}"] = from_date.isoformat()
            param_count += 1
        
        if to_date:
            query_parts.append(f" AND DATE(esr.chalan_date) <= :to_date_{param_count}")
            params[f"to_date_{param_count}"] = to_date.isoformat()
            param_count += 1
        
        if status:
            # Map status to submit_ind and received_ind
            if status == "draft":
                query_parts.append(" AND esr.submit_ind = 0")
            elif status == "submitted":
                query_parts.append(" AND esr.submit_ind = 1 AND esr.received_ind = 0")
            elif status == "received":
                query_parts.append(" AND esr.received_ind = 1")
        
        query_parts.append(" ORDER BY esr.created_at DESC")
        
        final_query = " ".join(query_parts)
        result = db.execute(text(final_query), params)
        rows = result.fetchall()
        
        # Format response
        requisitions = []
        for row in rows:
            # Determine status
            if row[6] == 0:  # submit_ind
                req_status = "draft"
            elif row[7] == 1:  # received_ind
                req_status = "received"
            elif row[6] == 1:  # submit_ind
                req_status = "submitted"
            else:
                req_status = "draft"
            
            # Safely format date
            requisition_date = ""
            try:
                if row[2] and hasattr(row[2], 'isoformat'):  # chalan_date
                    requisition_date = row[2].isoformat()
                elif row[3] and hasattr(row[3], 'isoformat'):  # recieve_date
                    requisition_date = row[3].isoformat()
            except (AttributeError, ValueError) as e:
                print(f"Error formatting date for requisition {row[0]}: {e}")
                requisition_date = ""
            
            requisitions.append({
                "id": str(row[0]),  # stockreceive_pk_no
                "requisition_number": row[1] or "",  # chalan_no
                "requisition_date": requisition_date,
                "requisition_from": str(row[5]) if row[5] else "",  # received_from_su_pk_no
                "requisition_to": str(row[4]) if row[4] else "",  # su_pk_no
                "status": req_status,
                "issue_number": None,  # Not implemented yet
                "issue_date": None,  # Not implemented yet
                "entry_by": str(row[9]) if row[9] else None,  # submit_by
                "requisition_from_location": {
                    "name": row[12] or ""
                } if row[12] else None,
                "requisition_to_location": {
                    "name": row[13] or ""
                } if row[13] else None,
                "entry_by_user": {
                    "email": row[14] or ""
                } if row[14] else None,
            })
        
        return requisitions
    except Exception as e:
        import traceback
        error_trace = traceback.format_exc()
        print(f"Error getting requisitions: {str(e)}")
        print(f"Traceback: {error_trace}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to get requisitions: {str(e)}"
        )

@router.get("/{requisition_id}")
async def get_requisition(
    requisition_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get a single requisition by ID"""
    try:
        # Get requisition header
        req_result = db.execute(text("""
            SELECT 
                esr.stockreceive_pk_no,
                esr.chalan_no,
                esr.chalan_date,
                esr.recieve_date,
                esr.su_pk_no as requisition_to,
                esr.received_from_su_pk_no as requisition_from,
                esr.submit_ind,
                esr.received_ind,
                esr.approved_ind,
                esr.submit_by,
                esr.notes,
                esr.created_at,
                from_loc.name as from_location_name,
                to_loc.name as to_location_name,
                u.email as entry_by_email
            FROM edi_stock_receive esr
            LEFT JOIN locations from_loc ON esr.received_from_su_pk_no = from_loc.id
            LEFT JOIN locations to_loc ON esr.su_pk_no = to_loc.id
            LEFT JOIN users u ON esr.submit_by = u.id
            WHERE esr.stockreceive_pk_no = :requisition_id
            AND esr.receive_type = 'requisition'
        """), {"requisition_id": str(requisition_id)})
        
        req_row = req_result.fetchone()
        
        if not req_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Requisition not found"
            )
        
        # Determine status
        if req_row[6] == 0:  # submit_ind
            req_status = "draft"
        elif req_row[7] == 1:  # received_ind
            req_status = "received"
        elif req_row[6] == 1:  # submit_ind
            req_status = "submitted"
        else:
            req_status = "draft"
        
        # Get requisition items
        items_result = db.execute(text("""
            SELECT 
                esrd.stockreceive_dtl_pk_no,
                esrd.item_pk_no,
                esrd.item_qty,
                esrd.balance_qty,
                esrd.remarks,
                m.name as medicine_name,
                m.barcode,
                m.unit,
                m.category
            FROM edi_stock_receive_dtl esrd
            LEFT JOIN medicines m ON esrd.item_pk_no = m.id
            WHERE esrd.stockreceive_pk_no = :requisition_id
            ORDER BY esrd.created_at
        """), {"requisition_id": str(requisition_id)})
        
        items_rows = items_result.fetchall()
        
        # Parse items - extract requisition_qty and issue_qty from remarks if available
        items = []
        for item_row in items_rows:
            # Parse remarks to get requisition_qty and issue_qty if available
            # Format: "Req: {qty}, Issue: {qty}" or just use item_qty for both
            requisition_qty = item_row[2]  # item_qty (default)
            issue_qty = item_row[2]  # item_qty (default)
            
            if item_row[4]:  # remarks
                remarks = item_row[4]
                # Try to parse "Req: X, Issue: Y" format
                req_match = re.search(r'Req:\s*([0-9.]+)', remarks)
                issue_match = re.search(r'Issue:\s*([0-9.]+)', remarks)
                if req_match:
                    requisition_qty = float(req_match.group(1))
                if issue_match:
                    issue_qty = float(issue_match.group(1))
            
            items.append({
                "id": str(item_row[0]),
                "medicine_id": str(item_row[1]) if item_row[1] else None,
                "item_code": item_row[6] if item_row[6] else None,  # barcode
                "item_name": item_row[5] or "Unknown",  # medicine_name
                "dosage_form": item_row[7] if item_row[7] else None,  # unit
                "au": item_row[7] if item_row[7] else None,  # unit
                "category": item_row[8] if item_row[8] else None,
                "requisition_qty": requisition_qty,
                "issue_qty": issue_qty,
                "current_stock": item_row[3] if item_row[3] else 0,  # balance_qty
                "medicine": {
                    "id": str(item_row[1]) if item_row[1] else None,
                    "name": item_row[5] or "Unknown",
                    "barcode": item_row[6] if item_row[6] else None,
                } if item_row[1] else None,
            })
        
        # Safely format date
        requisition_date = ""
        try:
            if req_row[2] and hasattr(req_row[2], 'isoformat'):  # chalan_date
                requisition_date = req_row[2].isoformat()
            elif req_row[3] and hasattr(req_row[3], 'isoformat'):  # recieve_date
                requisition_date = req_row[3].isoformat()
        except (AttributeError, ValueError) as e:
            print(f"Error formatting date for requisition {requisition_id}: {e}")
            requisition_date = ""
        
        return {
            "id": str(req_row[0]),
            "requisition_number": req_row[1] or "",
            "requisition_date": requisition_date,
            "requisition_from": str(req_row[5]) if req_row[5] else "",
            "requisition_to": str(req_row[4]) if req_row[4] else "",
            "status": req_status,
            "notes": req_row[10] if req_row[10] else None,
            "requisition_from_location": {
                "name": req_row[12] or ""
            } if req_row[12] else None,
            "requisition_to_location": {
                "name": req_row[13] or ""
            } if req_row[13] else None,
            "entry_by_user": {
                "email": req_row[14] or ""
            } if req_row[14] else None,
            "items": items,
        }
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        error_trace = traceback.format_exc()
        print(f"Error getting requisition: {str(e)}")
        print(f"Traceback: {error_trace}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to get requisition: {str(e)}"
        )

@router.post("/")
async def create_requisition(
    requisition_data: RequisitionCreate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create a new requisition"""
    try:
        # Generate requisition number
        result = db.execute(text(
            "SELECT COALESCE(MAX(CAST(SUBSTRING(chalan_no FROM 'REQ-([0-9]+)') AS INTEGER)), 0) + 1 "
            "FROM edi_stock_receive WHERE receive_type = 'requisition' AND chalan_no ~ '^REQ-[0-9]+$'"
        ))
        next_num = result.scalar() or 1
        requisition_number = f"REQ-{next_num:06d}"
        
        # Parse date
        requisition_date = datetime.strptime(requisition_data.date, "%Y-%m-%d").date()
        
        # Validate locations
        from_location = db.query(Location).filter(Location.id == uuid.UUID(requisition_data.reqFrom)).first()
        to_location = db.query(Location).filter(Location.id == uuid.UUID(requisition_data.reqTo)).first()
        
        if not from_location:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid 'from' location")
        if not to_location:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid 'to' location")
        
        # Get auth.users ID for submit_by (foreign key constraint requires auth.users)
        # Try to find matching user in auth.users by email, or use a default admin user
        auth_user_result = db.execute(text("""
            SELECT id FROM auth.users WHERE email = :email LIMIT 1
        """), {"email": current_user.email})
        auth_user_row = auth_user_result.fetchone()
        submit_by_id = str(auth_user_row[0]) if auth_user_row else None
        
        # If no auth user found, try to use a default admin user from auth.users
        if not submit_by_id:
            default_auth_user = db.execute(text("""
                SELECT id FROM auth.users ORDER BY created_at LIMIT 1
            """))
            default_row = default_auth_user.fetchone()
            submit_by_id = str(default_row[0]) if default_row else None
        
        # Create requisition in edi_stock_receive table (using receive_type='requisition')
        requisition_id_result = db.execute(text("""
            INSERT INTO edi_stock_receive (
                chalan_no, chalan_date, recieve_date, receive_type,
                su_pk_no, received_from_su_pk_no, submit_by, submit_ind, notes
            ) VALUES (
                :chalan_no, :chalan_date, :recieve_date, :receive_type,
                :su_pk_no, :received_from_su_pk_no, :submit_by, :submit_ind, :notes
            ) RETURNING stockreceive_pk_no
        """), {
            "chalan_no": requisition_number,
            "chalan_date": requisition_date,
            "recieve_date": requisition_date,
            "receive_type": "requisition",
            "su_pk_no": str(uuid.UUID(requisition_data.reqTo)),  # receiving location
            "received_from_su_pk_no": str(uuid.UUID(requisition_data.reqFrom)),  # requesting location
            "submit_by": submit_by_id,  # Use auth.users ID
            "submit_ind": 0,  # draft
            "notes": requisition_data.notes or ""
        })
        requisition_id = requisition_id_result.scalar()
        
        if not requisition_id:
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Failed to create requisition")
        
        # Insert requisition items
        for item in requisition_data.items:
            issue_qty = item.issueQty if item.issueQty is not None else item.requisitionQty
            db.execute(text("""
                INSERT INTO edi_stock_receive_dtl (
                    stockreceive_pk_no, item_pk_no, item_qty, balance_qty,
                    remarks, created_at
                ) VALUES (
                    :stockreceive_pk_no, :item_pk_no, :item_qty, :balance_qty,
                    :remarks, NOW()
                )
            """), {
                "stockreceive_pk_no": str(requisition_id),
                "item_pk_no": str(uuid.UUID(item.medicineId)),
                "item_qty": int(issue_qty),  # Use issue_qty as the main quantity
                "balance_qty": int(item.currentStock or 0),  # Store current stock
                "remarks": f"Req: {item.requisitionQty}, Issue: {issue_qty}" if item.requisitionQty != issue_qty else None
            })
        
        db.commit()
        
        return {
            "id": str(requisition_id),
            "requisition_number": requisition_number,
            "message": "Requisition created successfully"
        }
        
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        import traceback
        error_trace = traceback.format_exc()
        print(f"Error creating requisition: {str(e)}")
        print(f"Traceback: {error_trace}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create requisition: {str(e)}"
        )

class RequisitionStatusUpdate(BaseModel):
    status: str
    issue_date: Optional[str] = None

@router.patch("/{requisition_id}/status")
async def update_requisition_status(
    requisition_id: uuid.UUID,
    status_data: RequisitionStatusUpdate,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Update requisition status"""
    # TODO: Implement requisitions table and logic
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="Requisition status update not yet implemented"
    )

@router.delete("/{requisition_id}")
async def delete_requisition(
    requisition_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Delete a requisition"""
    # TODO: Implement requisitions table and logic
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="Requisition deletion not yet implemented"
    )

@router.get("/templates/list")
async def get_requisition_templates(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get requisition templates"""
    # TODO: Implement requisition templates
    return []
