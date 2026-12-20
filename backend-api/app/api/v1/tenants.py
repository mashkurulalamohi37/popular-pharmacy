"""
Tenant Context, Roles & Platform Notifications Routes
"""
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import text
from sqlalchemy.orm import Session
from typing import Any, Dict
import json

from app.core.database import get_db
from app.core.dependencies import get_current_active_user
from app.models.user import User
from app.api.v1.auth import _load_user_tenant_context

router = APIRouter()
roles_router = APIRouter()
notifications_router = APIRouter()


@router.get("/mine")
async def get_my_tenants(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    ctx = _load_user_tenant_context(current_user.id, db)
    return ctx["tenants"]


@router.get("/current")
async def get_current_tenant(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    ctx = _load_user_tenant_context(current_user.id, db)
    tenant = ctx["tenant"]
    users_count = db.execute(text("SELECT COUNT(*) FROM public.users")).scalar() or 1
    locations_count = db.execute(text("SELECT COUNT(*) FROM public.locations")).scalar() or 1
    return {
        "tenant": tenant,
        "plan": {
            "code": (tenant or {}).get("plan_code", "professional"),
            "name": "Enterprise",
            "max_users": 100,
            "max_locations": 50,
        },
        "usage": {
            "users": int(users_count),
            "locations": int(locations_count),
        },
        "member_role": ctx["tenant_role"] or "owner",
    }


@router.patch("/current")
async def update_current_tenant(
    payload: Dict[str, Any],
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    """Update current tenant profile and feature_flags (pharmacy, notifications, security, hospital)."""
    ctx = _load_user_tenant_context(current_user.id, db)
    tenant_id = ctx.get("tenant_id")
    if not tenant_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Active tenant not found")

    existing_flags = dict((ctx.get("tenant") or {}).get("feature_flags") or {})
    for flag_key in ("pharmacy", "notifications", "security", "hospital", "receipt"):
        if flag_key in payload and isinstance(payload[flag_key], dict):
            merged = dict(existing_flags.get(flag_key) or {})
            merged.update(payload[flag_key])
            existing_flags[flag_key] = merged

    updates = ["feature_flags = CAST(:feature_flags AS jsonb)", "updated_at = NOW()"]
    params: Dict[str, Any] = {"tid": tenant_id, "feature_flags": json.dumps(existing_flags)}

    for col in ("name", "contact_person", "phone", "email", "address", "logo_url", "theme_primary"):
        if col in payload:
            updates.append(f"{col} = :{col}")
            params[col] = payload[col]

    db.execute(
        text(f"UPDATE public.tenants SET {', '.join(updates)} WHERE id = :tid"),
        params,
    )
    db.commit()

    refreshed = _load_user_tenant_context(current_user.id, db)
    return {"tenant": refreshed["tenant"], "ok": True}


@roles_router.get("")
@roles_router.get("/")
async def list_tenant_roles(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    ctx = _load_user_tenant_context(current_user.id, db)
    tenant_id = ctx.get("tenant_id")
    if not tenant_id:
        return []
    rows = db.execute(
        text(
            """
            SELECT id, tenant_id, name, slug, description, is_system, is_full_access,
                   legacy_app_role, created_at, updated_at
            FROM public.tenant_roles
            WHERE tenant_id = :tenant_id
            ORDER BY is_system DESC, name ASC
            """
        ),
        {"tenant_id": tenant_id},
    ).mappings().all()

    result = []
    for r in rows:
        menu_keys = []
        try:
            mk_rows = db.execute(
                text("SELECT menu_key FROM public.tenant_role_menu_keys WHERE tenant_role_id = :rid"),
                {"rid": str(r["id"])},
            ).fetchall()
            menu_keys = [m[0] for m in mk_rows]
        except Exception:
            db.rollback()
        result.append({
            "id": str(r["id"]),
            "tenant_id": str(r["tenant_id"]),
            "name": r["name"],
            "slug": r["slug"],
            "description": r["description"],
            "is_system": bool(r["is_system"]),
            "is_full_access": bool(r["is_full_access"]),
            "legacy_app_role": r["legacy_app_role"],
            "menu_keys": menu_keys,
            "created_at": r["created_at"].isoformat() if r["created_at"] else None,
            "updated_at": r["updated_at"].isoformat() if r["updated_at"] else None,
        })
    return result


@notifications_router.get("")
@notifications_router.get("/")
async def list_tenant_notifications(
    unread: bool = Query(default=False),
    limit: int = Query(default=50, le=100),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    ctx = _load_user_tenant_context(current_user.id, db)
    tenant_id = ctx.get("tenant_id")
    if not tenant_id:
        return {"notifications": [], "unread_count": 0}
    unread_sql = "AND is_read = FALSE" if unread else ""
    rows = db.execute(
        text(
            f"""
            SELECT id, tenant_id, title, message, severity, is_read, read_at, source, metadata, created_at
            FROM public.tenant_platform_notifications
            WHERE tenant_id = :tenant_id {unread_sql}
            ORDER BY created_at DESC
            LIMIT :limit
            """
        ),
        {"tenant_id": tenant_id, "limit": limit},
    ).mappings().all()
    unread_count = db.execute(
        text(
            """
            SELECT COUNT(*) FROM public.tenant_platform_notifications
            WHERE tenant_id = :tenant_id AND is_read = FALSE
            """
        ),
        {"tenant_id": tenant_id},
    ).scalar() or 0
    return {
        "notifications": [
            {
                "id": str(r["id"]),
                "tenant_id": str(r["tenant_id"]),
                "title": r["title"],
                "message": r["message"],
                "severity": r["severity"],
                "is_read": bool(r["is_read"]),
                "read_at": r["read_at"].isoformat() if r["read_at"] else None,
                "source": r["source"],
                "metadata": r["metadata"],
                "created_at": r["created_at"].isoformat() if r["created_at"] else None,
            }
            for r in rows
        ],
        "unread_count": int(unread_count),
    }


@notifications_router.patch("/{notification_id}/read")
async def mark_notification_read(
    notification_id: str,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    ctx = _load_user_tenant_context(current_user.id, db)
    tenant_id = ctx.get("tenant_id")
    db.execute(
        text(
            """
            UPDATE public.tenant_platform_notifications
            SET is_read = TRUE, read_at = NOW(), read_by_user_id = :uid
            WHERE id::text = :nid AND tenant_id::text = :tid
            """
        ),
        {"uid": str(current_user.id), "nid": notification_id, "tid": str(tenant_id or "")},
    )
    db.commit()
    return {"ok": True}


@notifications_router.post("/read-all")
async def mark_all_notifications_read(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    ctx = _load_user_tenant_context(current_user.id, db)
    tenant_id = ctx.get("tenant_id")
    if tenant_id:
        db.execute(
            text(
                """
                UPDATE public.tenant_platform_notifications
                SET is_read = TRUE, read_at = NOW(), read_by_user_id = :uid
                WHERE tenant_id = :tid AND is_read = FALSE
                """
            ),
            {"uid": str(current_user.id), "tid": tenant_id},
        )
        db.commit()
    return {"ok": True}
