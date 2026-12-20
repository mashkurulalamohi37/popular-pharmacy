"""
Reminders Routes - Customer Purchase Reminders
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy import text, func
from typing import Optional, List
from datetime import date, datetime, timedelta
import uuid

from app.core.database import get_db
from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.models.customer import Customer
from app.models.medicine import Medicine

router = APIRouter()

@router.get("/patterns")
async def get_all_patterns(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get all purchase patterns"""
    try:
        result = db.execute(
            text("""
                SELECT 
                    pp.id,
                    pp.customer_id,
                    pp.medicine_id,
                    pp.pattern_type,
                    pp.frequency_days,
                    pp.last_purchase_date,
                    pp.next_expected_date,
                    pp.confidence_score,
                    c.name AS customer_name,
                    m.name AS medicine_name
                FROM public.purchase_patterns pp
                LEFT JOIN public.customers c ON pp.customer_id = c.id
                LEFT JOIN public.medicines m ON pp.medicine_id = m.id
                ORDER BY pp.confidence_score DESC, pp.next_expected_date ASC
            """)
        )
        rows = result.fetchall()
        
        patterns = []
        for row in rows:
            patterns.append({
                "id": str(row[0]),
                "customer_id": str(row[1]),
                "medicine_id": str(row[2]) if row[2] else None,
                "pattern_type": row[3],
                "frequency_days": row[4],
                "last_purchase_date": row[5].isoformat() if row[5] else None,
                "next_expected_date": row[6].isoformat() if row[6] else None,
                "confidence_score": float(row[7]) if row[7] else 0.0,
                "customer_name": row[8],
                "medicine_name": row[9]
            })
        
        return patterns
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch patterns: {str(e)}"
        )

@router.get("/patterns/customer/{customer_id}")
async def get_customer_patterns(
    customer_id: str,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get purchase patterns for a specific customer"""
    try:
        # Validate customer exists
        customer = db.query(Customer).filter(Customer.id == customer_id).first()
        if not customer:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Customer not found"
            )
        
        result = db.execute(
            text("""
                SELECT 
                    pp.id,
                    pp.customer_id,
                    pp.medicine_id,
                    pp.pattern_type,
                    pp.frequency_days,
                    pp.last_purchase_date,
                    pp.next_expected_date,
                    pp.confidence_score,
                    m.name AS medicine_name
                FROM public.purchase_patterns pp
                LEFT JOIN public.medicines m ON pp.medicine_id = m.id
                WHERE pp.customer_id = :customer_id
                ORDER BY pp.confidence_score DESC, pp.next_expected_date ASC
            """),
            {"customer_id": customer_id}
        )
        rows = result.fetchall()
        
        patterns = []
        for row in rows:
            patterns.append({
                "id": str(row[0]),
                "customer_id": str(row[1]),
                "medicine_id": str(row[2]) if row[2] else None,
                "pattern_type": row[3],
                "frequency_days": row[4],
                "last_purchase_date": row[5].isoformat() if row[5] else None,
                "next_expected_date": row[6].isoformat() if row[6] else None,
                "confidence_score": float(row[7]) if row[7] else 0.0,
                "medicine_name": row[8]
            })
        
        return patterns
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch customer patterns: {str(e)}"
        )

@router.get("/schedules")
async def get_reminder_schedules(
    customer_id: Optional[str] = Query(None, description="Filter by customer ID"),
    status_filter: Optional[str] = Query(None, description="Filter by status"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get reminder schedules"""
    try:
        filters = []
        params = {}
        
        if customer_id:
            filters.append("rs.customer_id = :customer_id")
            params["customer_id"] = customer_id
        if status_filter:
            filters.append("rs.status = :status")
            params["status"] = status_filter
        
        where_clause = "WHERE " + " AND ".join(filters) if filters else ""
        
        result = db.execute(
            text(f"""
                SELECT 
                    rs.id,
                    rs.customer_id,
                    rs.medicine_id,
                    rs.schedule_type,
                    rs.frequency_days,
                    rs.next_reminder_date,
                    rs.status,
                    rs.notes,
                    rs.created_at,
                    rs.updated_at,
                    c.name AS customer_name,
                    m.name AS medicine_name
                FROM public.reminder_schedules rs
                LEFT JOIN public.customers c ON rs.customer_id = c.id
                LEFT JOIN public.medicines m ON rs.medicine_id = m.id
                {where_clause}
                ORDER BY rs.next_reminder_date ASC
            """),
            params
        )
        rows = result.fetchall()
        
        schedules = []
        for row in rows:
            schedules.append({
                "id": str(row[0]),
                "customer_id": str(row[1]),
                "medicine_id": str(row[2]) if row[2] else None,
                "schedule_type": row[3],
                "frequency_days": row[4],
                "next_reminder_date": row[5].isoformat() if row[5] else None,
                "status": row[6],
                "notes": row[7],
                "created_at": row[8].isoformat() if row[8] else None,
                "updated_at": row[9].isoformat() if row[9] else None,
                "customer_name": row[10],
                "medicine_name": row[11]
            })
        
        return schedules
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch reminder schedules: {str(e)}"
        )

@router.post("/schedules")
async def create_reminder_schedule(
    schedule_data: dict,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Create a new reminder schedule"""
    try:
        customer_id = schedule_data.get("customer_id")
        if not customer_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="customer_id is required"
            )
        
        # Validate customer exists
        customer = db.query(Customer).filter(Customer.id == customer_id).first()
        if not customer:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Customer not found"
            )
        
        # Calculate next reminder date
        next_date = schedule_data.get("next_reminder_date")
        if not next_date:
            next_date = date.today() + timedelta(days=schedule_data.get("frequency_days", 30))
        elif isinstance(next_date, str):
            next_date = datetime.strptime(next_date, "%Y-%m-%d").date()
        
        result = db.execute(
            text("""
                INSERT INTO public.reminder_schedules
                (customer_id, medicine_id, schedule_type, frequency_days, next_reminder_date, status, notes, created_by)
                VALUES (:customer_id, :medicine_id, :schedule_type, :frequency_days, :next_reminder_date, :status, :notes, :created_by)
                RETURNING id
            """),
            {
                "customer_id": customer_id,
                "medicine_id": schedule_data.get("medicine_id"),
                "schedule_type": schedule_data.get("schedule_type", "custom"),
                "frequency_days": schedule_data.get("frequency_days"),
                "next_reminder_date": next_date,
                "status": schedule_data.get("status", "active"),
                "notes": schedule_data.get("notes"),
                "created_by": str(current_user.id)
            }
        )
        schedule_id = result.fetchone()[0]
        db.commit()
        
        return {
            "id": str(schedule_id),
            "message": "Reminder schedule created successfully"
        }
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create reminder schedule: {str(e)}"
        )

@router.get("/schedules/upcoming")
async def get_upcoming_reminders(
    days: int = Query(7, description="Number of days to look ahead"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get upcoming reminders"""
    try:
        end_date = date.today() + timedelta(days=days)
        
        result = db.execute(
            text("""
                SELECT 
                    rs.id,
                    rs.customer_id,
                    rs.medicine_id,
                    rs.schedule_type,
                    rs.next_reminder_date,
                    rs.status,
                    rs.notes,
                    c.name AS customer_name,
                    c.phone AS customer_phone,
                    m.name AS medicine_name
                FROM public.reminder_schedules rs
                LEFT JOIN public.customers c ON rs.customer_id = c.id
                LEFT JOIN public.medicines m ON rs.medicine_id = m.id
                WHERE rs.status = 'active'
                  AND rs.next_reminder_date BETWEEN :start_date AND :end_date
                ORDER BY rs.next_reminder_date ASC
            """),
            {
                "start_date": date.today(),
                "end_date": end_date
            }
        )
        rows = result.fetchall()
        
        reminders = []
        for row in rows:
            reminders.append({
                "id": str(row[0]),
                "customer_id": str(row[1]),
                "medicine_id": str(row[2]) if row[2] else None,
                "schedule_type": row[3],
                "next_reminder_date": row[4].isoformat() if row[4] else None,
                "status": row[5],
                "notes": row[6],
                "customer_name": row[7],
                "customer_phone": row[8],
                "medicine_name": row[9]
            })
        
        return reminders
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch upcoming reminders: {str(e)}"
        )

@router.patch("/schedules/{schedule_id}")
async def update_reminder_schedule(
    schedule_id: str,
    schedule_data: dict,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Update a reminder schedule"""
    try:
        # Build update query dynamically
        updates = []
        params = {"schedule_id": schedule_id}
        
        if "status" in schedule_data:
            updates.append("status = :status")
            params["status"] = schedule_data["status"]
        if "next_reminder_date" in schedule_data:
            updates.append("next_reminder_date = :next_reminder_date")
            next_date = schedule_data["next_reminder_date"]
            if isinstance(next_date, str):
                next_date = datetime.strptime(next_date, "%Y-%m-%d").date()
            params["next_reminder_date"] = next_date
        if "notes" in schedule_data:
            updates.append("notes = :notes")
            params["notes"] = schedule_data["notes"]
        if "frequency_days" in schedule_data:
            updates.append("frequency_days = :frequency_days")
            params["frequency_days"] = schedule_data["frequency_days"]
        
        if not updates:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No fields to update"
            )
        
        updates.append("updated_at = NOW()")
        
        result = db.execute(
            text(f"""
                UPDATE public.reminder_schedules
                SET {', '.join(updates)}
                WHERE id = :schedule_id
                RETURNING id
            """),
            params
        )
        
        if not result.fetchone():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Reminder schedule not found"
            )
        
        db.commit()
        
        return {
            "id": schedule_id,
            "message": "Reminder schedule updated successfully"
        }
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update reminder schedule: {str(e)}"
        )

@router.delete("/schedules/{schedule_id}")
async def delete_reminder_schedule(
    schedule_id: str,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Delete a reminder schedule"""
    try:
        result = db.execute(
            text("""
                DELETE FROM public.reminder_schedules
                WHERE id = :schedule_id
                RETURNING id
            """),
            {"schedule_id": schedule_id}
        )
        
        if not result.fetchone():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Reminder schedule not found"
            )
        
        db.commit()
        
        return {
            "id": schedule_id,
            "message": "Reminder schedule deleted successfully"
        }
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete reminder schedule: {str(e)}"
        )

@router.post("/schedules/{schedule_id}/send")
async def send_reminder(
    schedule_id: str,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Send a reminder immediately"""
    try:
        # Get schedule
        result = db.execute(
            text("""
                SELECT customer_id, medicine_id, next_reminder_date
                FROM public.reminder_schedules
                WHERE id = :schedule_id
            """),
            {"schedule_id": schedule_id}
        )
        schedule = result.fetchone()
        
        if not schedule:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Reminder schedule not found"
            )
        
        # Create notification
        notification_result = db.execute(
            text("""
                INSERT INTO public.reminder_notifications
                (schedule_id, customer_id, notification_type, status, message, sent_at)
                VALUES (:schedule_id, :customer_id, 'sms', 'sent', :message, NOW())
                RETURNING id
            """),
            {
                "schedule_id": schedule_id,
                "customer_id": str(schedule[0]),
                "message": f"Reminder: Your medicine is due for purchase"
            }
        )
        notification_id = notification_result.fetchone()[0]
        
        # Update next reminder date
        db.execute(
            text("""
                UPDATE public.reminder_schedules
                SET next_reminder_date = next_reminder_date + (frequency_days || ' days')::interval,
                    updated_at = NOW()
                WHERE id = :schedule_id
            """),
            {"schedule_id": schedule_id}
        )
        
        db.commit()
        
        return {
            "id": schedule_id,
            "notification_id": str(notification_id),
            "message": "Reminder sent successfully"
        }
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to send reminder: {str(e)}"
        )

@router.get("/notifications")
async def get_reminder_notifications(
    customer_id: Optional[str] = Query(None, description="Filter by customer ID"),
    status_filter: Optional[str] = Query(None, description="Filter by status"),
    limit: int = Query(50, description="Limit number of results"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get reminder notifications"""
    try:
        filters = []
        params = {"limit": limit}
        
        if customer_id:
            filters.append("rn.customer_id = :customer_id")
            params["customer_id"] = customer_id
        if status_filter:
            filters.append("rn.status = :status")
            params["status"] = status_filter
        
        where_clause = "WHERE " + " AND ".join(filters) if filters else ""
        
        result = db.execute(
            text(f"""
                SELECT 
                    rn.id,
                    rn.schedule_id,
                    rn.customer_id,
                    rn.notification_type,
                    rn.status,
                    rn.sent_at,
                    rn.message,
                    rn.created_at,
                    c.name AS customer_name,
                    c.phone AS customer_phone
                FROM public.reminder_notifications rn
                LEFT JOIN public.customers c ON rn.customer_id = c.id
                {where_clause}
                ORDER BY rn.created_at DESC
                LIMIT :limit
            """),
            params
        )
        rows = result.fetchall()
        
        notifications = []
        for row in rows:
            notifications.append({
                "id": str(row[0]),
                "schedule_id": str(row[1]) if row[1] else None,
                "customer_id": str(row[2]),
                "notification_type": row[3],
                "status": row[4],
                "sent_at": row[5].isoformat() if row[5] else None,
                "message": row[6],
                "created_at": row[7].isoformat() if row[7] else None,
                "customer_name": row[8],
                "customer_phone": row[9]
            })
        
        return notifications
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch notifications: {str(e)}"
        )

@router.get("/suggestions/{customer_id}")
async def get_customer_suggestions(
    customer_id: str,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get reminder suggestions for a customer"""
    try:
        # Validate customer exists
        customer = db.query(Customer).filter(Customer.id == customer_id).first()
        if not customer:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Customer not found"
            )
        
        # Get purchase patterns for suggestions
        result = db.execute(
            text("""
                SELECT 
                    pp.medicine_id,
                    pp.pattern_type,
                    pp.frequency_days,
                    pp.last_purchase_date,
                    pp.next_expected_date,
                    pp.confidence_score,
                    m.name AS medicine_name
                FROM public.purchase_patterns pp
                LEFT JOIN public.medicines m ON pp.medicine_id = m.id
                WHERE pp.customer_id = :customer_id
                  AND pp.next_expected_date <= :future_date
                ORDER BY pp.next_expected_date ASC, pp.confidence_score DESC
                LIMIT 10
            """),
            {
                "customer_id": customer_id,
                "future_date": date.today() + timedelta(days=30)
            }
        )
        rows = result.fetchall()
        
        suggestions = []
        for row in rows:
            suggestions.append({
                "medicine_id": str(row[0]) if row[0] else None,
                "medicine_name": row[6],
                "pattern_type": row[1],
                "frequency_days": row[2],
                "last_purchase_date": row[3].isoformat() if row[3] else None,
                "next_expected_date": row[4].isoformat() if row[4] else None,
                "confidence_score": float(row[5]) if row[5] else 0.0,
                "suggestion": f"Consider purchasing {row[6]} - last purchased {row[3] if row[3] else 'never'}"
            })
        
        return suggestions
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch suggestions: {str(e)}"
        )
