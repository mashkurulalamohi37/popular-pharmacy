"""
Authentication Routes
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func, text
from typing import Optional
import uuid

from app.core.database import get_db
from app.core.security import verify_password, get_password_hash, create_access_token
from app.core.dependencies import get_current_active_user
from app.models.user import User, Profile, UserRole, AppRole
from app.schemas.auth import UserSignup, UserLogin, TokenResponse, UserResponse

router = APIRouter()

@router.post("/signup", response_model=TokenResponse)
async def signup(user_data: UserSignup, db: Session = Depends(get_db)):
    """Create a new user account"""
    # Check if user exists
    existing_user = db.query(User).filter(func.lower(User.email) == user_data.email.lower()).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User already exists"
        )
    
    # Create user
    hashed_password = get_password_hash(user_data.password)
    from datetime import datetime
    new_user = User(
        email=user_data.email.lower().strip(),
        encrypted_password=hashed_password,
        email_confirmed_at=datetime.utcnow(),
        is_active=True,
        is_superuser=False
    )
    db.add(new_user)
    db.flush()  # Get the user ID
    
    # Create profile
    profile = Profile(
        user_id=new_user.id,
        display_name=user_data.display_name or user_data.email.split('@')[0]
    )
    db.add(profile)
    
    # Assign default role (cashier)
    user_role = UserRole(
        user_id=new_user.id,
        role=AppRole.CASHIER
    )
    db.add(user_role)
    
    db.commit()
    db.refresh(new_user)
    db.refresh(profile)
    db.refresh(user_role)
    
    # Generate token
    token = create_access_token(data={"sub": str(new_user.id), "email": new_user.email})
    
    return TokenResponse(
        token=token,
        user={
            "id": str(new_user.id),
            "email": new_user.email,
            "is_active": new_user.is_active,
            "created_at": new_user.created_at.isoformat()
        },
        profile={
            "id": str(profile.id),
            "display_name": profile.display_name,
            "phone": profile.phone,
            "avatar_url": profile.avatar_url
        } if profile else None,
        role=getattr(user_role.role, 'value', user_role.role) if user_role else None
    )

def _load_user_tenant_context(user_id, db: Session, company_code: Optional[str] = None):
    try:
        rows = db.execute(
            text(
                """
                SELECT
                    tm.id AS membership_id,
                    tm.tenant_id,
                    tm.member_role,
                    COALESCE(tm.status, 'active') AS membership_status,
                    COALESCE(tm.is_default, false) AS is_default,
                    t.name,
                    t.slug,
                    t.company_code,
                    t.plan_code,
                    t.status AS tenant_status,
                    t.logo_url,
                    t.theme_primary,
                    t.contact_person,
                    t.phone,
                    t.email,
                    t.address,
                    t.billing_email,
                    COALESCE(t.feature_flags, '{}'::jsonb) AS feature_flags,
                    COALESCE(t.enabled_modules, '["pos","inventory","purchasing","accounts","reports"]'::jsonb) AS enabled_modules
                FROM public.tenant_members tm
                JOIN public.tenants t ON t.id = tm.tenant_id
                WHERE tm.user_id = :user_id
                ORDER BY tm.is_default DESC, tm.created_at ASC
                """
            ),
            {"user_id": str(user_id)},
        ).mappings().all()
    except Exception:
        db.rollback()
        return {
            "tenant_id": None,
            "membership_id": None,
            "tenant": None,
            "tenants": [],
            "tenant_role": "owner",
            "membership_status": "active",
        }

    def _row_to_tenant(r):
        return {
            "id": str(r["tenant_id"]),
            "name": str(r["name"]),
            "slug": str(r["slug"]),
            "company_code": str(r["company_code"] or r["slug"]),
            "plan_code": str(r["plan_code"] or "professional"),
            "status": str(r["tenant_status"] or "active"),
            "logo_url": r["logo_url"],
            "theme_primary": str(r["theme_primary"] or "#3484bf"),
            "contact_person": r.get("contact_person"),
            "phone": r.get("phone"),
            "email": r.get("email"),
            "address": r.get("address"),
            "billing_email": r.get("billing_email"),
            "feature_flags": r.get("feature_flags") or {},
            "enabled_modules": r.get("enabled_modules") or ["pos", "inventory", "purchasing", "accounts", "reports"],
            "member_role": str(r["member_role"] or "owner"),
            "is_default": bool(r["is_default"]),
        }

    tenants = [_row_to_tenant(r) for r in rows]

    chosen = None
    if company_code:
        code_upper = company_code.strip().upper()
        for r in rows:
            if str(r["company_code"] or "").upper() == code_upper or str(r["slug"] or "").upper() == code_upper:
                chosen = r
                break
    if not chosen and rows:
        chosen = rows[0]

    if not chosen:
        fallback = db.execute(
            text(
                """
                SELECT id, name, slug, company_code, plan_code, status, logo_url, theme_primary,
                       contact_person, phone, email, address, billing_email,
                       COALESCE(feature_flags, '{}'::jsonb) AS feature_flags,
                       COALESCE(enabled_modules, '["pos","inventory","purchasing","accounts","reports"]'::jsonb) AS enabled_modules
                FROM public.tenants
                WHERE status = 'active'
                ORDER BY (upper(company_code) = 'DEFAULT') DESC, created_at ASC
                LIMIT 1
                """
            )
        ).mappings().first()
        if fallback:
            t_obj = {
                "id": str(fallback["id"]),
                "name": str(fallback["name"]),
                "slug": str(fallback["slug"]),
                "company_code": str(fallback["company_code"] or fallback["slug"]),
                "plan_code": str(fallback["plan_code"] or "professional"),
                "status": str(fallback["status"] or "active"),
                "logo_url": fallback["logo_url"],
                "theme_primary": str(fallback["theme_primary"] or "#3484bf"),
                "contact_person": fallback.get("contact_person"),
                "phone": fallback.get("phone"),
                "email": fallback.get("email"),
                "address": fallback.get("address"),
                "billing_email": fallback.get("billing_email"),
                "feature_flags": fallback.get("feature_flags") or {},
                "enabled_modules": fallback.get("enabled_modules") or ["pos", "inventory", "purchasing", "accounts", "reports"],
                "member_role": "owner",
                "is_default": True,
            }
            return {
                "tenant_id": str(fallback["id"]),
                "membership_id": str(user_id),
                "tenant": t_obj,
                "tenants": [t_obj],
                "tenant_role": "owner",
                "membership_status": "active",
            }
        return {
            "tenant_id": None,
            "membership_id": None,
            "tenant": None,
            "tenants": [],
            "tenant_role": "owner",
            "membership_status": "active",
        }

    t_obj = _row_to_tenant(chosen)
    return {
        "tenant_id": str(chosen["tenant_id"]),
        "membership_id": str(chosen["membership_id"]),
        "tenant": t_obj,
        "tenants": tenants,
        "tenant_role": str(chosen["member_role"] or "owner"),
        "membership_status": str(chosen["membership_status"] or "active"),
    }


@router.post("/signin", response_model=TokenResponse)
async def signin(credentials: UserLogin, db: Session = Depends(get_db)):
    """Sign in user"""
    # Find user
    user = db.query(User).filter(func.lower(User.email) == credentials.email.lower()).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )
    
    # Verify password
    if not verify_password(credentials.password, user.encrypted_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )
    
    # Check if user is active
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive"
        )
    
    # Get profile, role, and tenant membership
    profile = db.query(Profile).filter(Profile.user_id == user.id).first()
    user_role = db.query(UserRole).filter(UserRole.user_id == user.id).first()
    tenant_ctx = _load_user_tenant_context(user.id, db, credentials.companyCode)
    
    # Generate token with tenantId & membershipId so frontend guards recognize active workspace
    token_payload = {"sub": str(user.id), "email": user.email}
    if tenant_ctx["tenant_id"]:
        token_payload["tenantId"] = tenant_ctx["tenant_id"]
    if tenant_ctx["membership_id"]:
        token_payload["membershipId"] = tenant_ctx["membership_id"]
    token = create_access_token(data=token_payload)

    user_dict = {
        "id": str(user.id),
        "email": user.email,
        "is_active": user.is_active,
        "created_at": user.created_at.isoformat()
    }
    
    return TokenResponse(
        token=token,
        user=user_dict,
        session={"access_token": token, "user": user_dict},
        profile={
            "id": str(profile.id),
            "display_name": profile.display_name,
            "phone": profile.phone,
            "avatar_url": profile.avatar_url
        } if profile else None,
        role=getattr(user_role.role, 'value', user_role.role) if user_role else "admin",
        tenant_role=tenant_ctx["tenant_role"],
        tenant=tenant_ctx["tenant"],
        tenants=tenant_ctx["tenants"],
        membership_status=tenant_ctx["membership_status"],
        organization_in_token=True,
        menu_access_unrestricted=True,
    )

@router.get("/me", response_model=TokenResponse)
async def get_current_user_info(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """Get current user information with profile and role"""
    # Get profile, role, and tenant membership
    profile = db.query(Profile).filter(Profile.user_id == current_user.id).first()
    user_role = db.query(UserRole).filter(UserRole.user_id == current_user.id).first()
    tenant_ctx = _load_user_tenant_context(current_user.id, db)
    
    # Generate a fresh token with tenantId & membershipId
    token_payload = {"sub": str(current_user.id), "email": current_user.email}
    if tenant_ctx["tenant_id"]:
        token_payload["tenantId"] = tenant_ctx["tenant_id"]
    if tenant_ctx["membership_id"]:
        token_payload["membershipId"] = tenant_ctx["membership_id"]
    token = create_access_token(data=token_payload)

    user_dict = {
        "id": str(current_user.id),
        "email": current_user.email,
        "is_active": current_user.is_active,
        "created_at": current_user.created_at.isoformat()
    }
    
    return TokenResponse(
        token=token,
        user=user_dict,
        session={"access_token": token, "user": user_dict},
        profile={
            "id": str(profile.id),
            "display_name": profile.display_name,
            "phone": profile.phone,
            "avatar_url": profile.avatar_url
        } if profile else None,
        role=getattr(user_role.role, 'value', user_role.role) if user_role else "admin",
        tenant_role=tenant_ctx["tenant_role"],
        tenant=tenant_ctx["tenant"],
        tenants=tenant_ctx["tenants"],
        membership_status=tenant_ctx["membership_status"],
        organization_in_token=True,
        menu_access_unrestricted=True,
    )

