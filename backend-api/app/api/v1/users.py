"""
Users Management Routes
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query, Body
from sqlalchemy.orm import Session
from typing import Optional, List
import uuid

from sqlalchemy import text

from app.core.database import get_db
from app.core.dependencies import get_current_active_user
from app.models.user import User, Profile, UserRole, AppRole
from app.schemas.auth import UserResponse
from app.api.v1.auth import _load_user_tenant_context


def _require_tenant_id(current_user: User, db: Session) -> str:
    """Return the active tenant id or reject the request."""
    tenant_id = _load_user_tenant_context(current_user.id, db).get("tenant_id")
    if not tenant_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Active tenant is required",
        )
    return str(tenant_id)


def _tenant_user_ids(db: Session, tenant_id: str) -> list:
    rows = db.execute(
        text("SELECT user_id FROM public.tenant_members WHERE tenant_id = :tid"),
        {"tid": tenant_id},
    ).fetchall()
    return [row[0] for row in rows]

router = APIRouter()

@router.get("")
@router.get("/")
async def get_users(
    search: Optional[str] = Query(None, description="Search by email"),
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get all users with profiles and roles (admin only)"""
    tenant_id = _require_tenant_id(current_user, db)
    member_ids = _tenant_user_ids(db, tenant_id)
    if not member_ids:
        return []
    query = db.query(User).filter(User.id.in_(member_ids))
    
    if is_active is not None:
        query = query.filter(User.is_active == is_active)
    
    if search:
        query = query.filter(User.email.ilike(f"%{search}%"))
    
    users = query.order_by(User.created_at.desc()).all()
    
    # Get all profiles and roles
    from sqlalchemy import select
    profiles = db.query(Profile).all()
    roles = db.query(UserRole).all()
    
    # Create lookup dictionaries
    profile_map = {str(p.user_id): p for p in profiles}
    role_map = {str(r.user_id): r for r in roles}
    
    # Build response with profile and role info
    result = []
    for user in users:
        user_id_str = str(user.id)
        profile = profile_map.get(user_id_str)
        user_role = role_map.get(user_id_str)
        
        result.append({
            "id": str(user.id),
            "email": user.email,
            "is_active": user.is_active,
            "created_at": user.created_at.isoformat() if user.created_at else None,
            "profile": {
                "id": str(profile.id) if profile else None,
                "user_id": user_id_str,
                "display_name": profile.display_name if profile else None,
                "phone": profile.phone if profile else None,
                "avatar_url": profile.avatar_url if profile else None,
            } if profile else None,
            "role": user_role.role.value.lower() if user_role and hasattr(user_role.role, 'value') else (str(user_role.role).lower() if user_role else None),
            "role_id": str(user_role.id) if user_role else None,
        })
    
    return result

@router.get("/roles")
async def get_user_roles(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get all user roles"""
    tenant_id = _require_tenant_id(current_user, db)
    member_ids = _tenant_user_ids(db, tenant_id)
    if not member_ids:
        return []
    roles = db.query(UserRole).filter(UserRole.user_id.in_(member_ids)).all()
    return [
        {
            "id": str(role.id),
            "user_id": str(role.user_id),
            "role": role.role.value if hasattr(role.role, 'value') else str(role.role)
        }
        for role in roles
    ]

@router.patch("/roles")
async def update_user_role(
    role_id: uuid.UUID = Query(..., description="Role ID to update"),
    role: str = Body(..., description="New role"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Update user role"""
    
    # Convert string to AppRole enum
    try:
        new_role = AppRole(role)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid role: {role}. Must be one of: {[r.value for r in AppRole]}"
        )
    
    tenant_id = _require_tenant_id(current_user, db)
    member_ids = {str(uid) for uid in _tenant_user_ids(db, tenant_id)}
    user_role = db.query(UserRole).filter(UserRole.id == role_id).first()
    if not user_role or str(user_role.user_id) not in member_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User role not found"
        )
    
    user_role.role = new_role
    db.commit()
    db.refresh(user_role)
    
    return {
        "id": str(user_role.id),
        "user_id": str(user_role.user_id),
        "role": user_role.role.value if hasattr(user_role.role, 'value') else str(user_role.role)
    }

@router.get("/pending-approvals")
async def get_pending_approvals(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get pending staff/customer membership approvals for the active tenant"""
    from sqlalchemy import text
    tenant_id = _require_tenant_id(current_user, db)
    try:
        rows = db.execute(
            text(
                """
                SELECT tm.id, tm.user_id, tm.tenant_id, tm.member_role, tm.status, tm.created_at,
                       u.email, p.display_name, p.phone
                FROM public.tenant_members tm
                JOIN public.users u ON u.id = tm.user_id
                LEFT JOIN public.profiles p ON p.user_id = u.id
                WHERE tm.status = 'invited'
                  AND tm.tenant_id = :tid
                ORDER BY tm.created_at DESC
                """
            ),
            {"tid": tenant_id},
        ).mappings().all()
        return [
            {
                "id": str(r["id"]),
                "membership_id": str(r["id"]),
                "user_id": str(r["user_id"]),
                "tenant_id": str(r["tenant_id"]),
                "email": r["email"],
                "display_name": r["display_name"] or r["email"],
                "phone": r["phone"],
                "member_role": r["member_role"],
                "status": r["status"],
                "created_at": r["created_at"].isoformat() if r["created_at"] else None,
            }
            for r in rows
        ]
    except Exception:
        return []

@router.get("/{user_id}", response_model=UserResponse)
async def get_user(
    user_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get user by ID"""
    tenant_id = _require_tenant_id(current_user, db)
    member_ids = {str(uid) for uid in _tenant_user_ids(db, tenant_id)}
    user = db.query(User).filter(User.id == user_id).first()
    if not user or str(user.id) not in member_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )
    return user

@router.put("/{user_id}/activate")
async def activate_user(
    user_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Activate a user"""
    tenant_id = _require_tenant_id(current_user, db)
    member_ids = {str(uid) for uid in _tenant_user_ids(db, tenant_id)}
    user = db.query(User).filter(User.id == user_id).first()
    if not user or str(user.id) not in member_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )
    
    user.is_active = True
    db.commit()
    return {"message": "User activated successfully"}

@router.put("/{user_id}/deactivate")
async def deactivate_user(
    user_id: uuid.UUID,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Deactivate a user"""
    tenant_id = _require_tenant_id(current_user, db)
    member_ids = {str(uid) for uid in _tenant_user_ids(db, tenant_id)}
    user = db.query(User).filter(User.id == user_id).first()
    if not user or str(user.id) not in member_ids:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )
    
    user.is_active = False
    db.commit()
    return {"message": "User deactivated successfully"}
