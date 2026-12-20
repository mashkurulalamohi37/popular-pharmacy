"""
Tenant Billing / Subscription & SaaS Super Admin Routes
"""
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
import json
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.v1.auth import _load_user_tenant_context
from app.core.database import get_db
from app.core.dependencies import get_current_active_user
from app.models.user import User

billing_router = APIRouter()
saas_admin_router = APIRouter()
tenant_extra_router = APIRouter()


def _ensure_billing_tables(db: Session) -> None:
    try:
        db.execute(text("""
            CREATE TABLE IF NOT EXISTS public.subscription_plans (
                code TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                max_users INTEGER NOT NULL DEFAULT 5,
                max_locations INTEGER NOT NULL DEFAULT 1,
                price_monthly NUMERIC(10, 2) NOT NULL DEFAULT 0,
                features JSONB NOT NULL DEFAULT '{}'::jsonb,
                is_active BOOLEAN NOT NULL DEFAULT TRUE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            INSERT INTO public.subscription_plans (code, name, max_users, max_locations, price_monthly, features, is_active)
            VALUES
                ('trial', 'Trial', 3, 1, 0, '{"trial_days": 14}'::jsonb, TRUE),
                ('starter', 'Starter', 10, 2, 49, '{}'::jsonb, TRUE),
                ('professional', 'Professional', 50, 10, 149, '{}'::jsonb, TRUE),
                ('enterprise', 'Enterprise', -1, -1, 499, '{"priority_support": true}'::jsonb, TRUE)
            ON CONFLICT (code) DO NOTHING;

            CREATE TABLE IF NOT EXISTS public.tenant_subscription_orders (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
                plan_code TEXT NOT NULL,
                amount NUMERIC(12, 2) DEFAULT 0,
                currency TEXT DEFAULT 'BDT',
                period_months INTEGER DEFAULT 1,
                valid_from TIMESTAMPTZ DEFAULT now(),
                valid_until TIMESTAMPTZ,
                payment_method TEXT,
                reference_no TEXT,
                notes TEXT,
                status TEXT DEFAULT 'paid',
                invoice_number TEXT,
                created_at TIMESTAMPTZ DEFAULT now()
            );
        """))
        db.commit()
    except Exception:
        db.rollback()


def _plan_row_to_dict(r: Any) -> Dict[str, Any]:
    return {
        "code": str(r["code"]),
        "name": str(r["name"]),
        "max_users": int(r["max_users"] if r["max_users"] is not None else 10),
        "max_locations": int(r["max_locations"] if r["max_locations"] is not None else 1),
        "price_monthly": float(r["price_monthly"] or 0),
        "features": r["features"] or {},
        "is_active": bool(r["is_active"] if r["is_active"] is not None else True),
    }


# ==================== Billing / Subscription ====================

@billing_router.get("/subscription")
async def get_tenant_billing_subscription(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    """Organization Account: My Subscription, Billing History, Invoices & Pending Payments."""
    _ensure_billing_tables(db)
    ctx = _load_user_tenant_context(current_user.id, db)
    tenant = ctx.get("tenant") or {}
    tenant_id = ctx.get("tenant_id")
    plan_code = str(tenant.get("plan_code") or "professional")

    plan_row = db.execute(
        text("SELECT code, name, max_users, max_locations, price_monthly, features, is_active FROM public.subscription_plans WHERE code = :c LIMIT 1"),
        {"c": plan_code},
    ).mappings().first()
    plan = _plan_row_to_dict(plan_row) if plan_row else {
        "code": plan_code,
        "name": plan_code.title(),
        "max_users": 50,
        "max_locations": 10,
        "price_monthly": 149.0,
        "features": {},
        "is_active": True,
    }

    orders_rows = []
    if tenant_id:
        try:
            orders_rows = db.execute(
                text("""
                    SELECT o.id, o.plan_code, p.name AS plan_name, o.amount, o.currency,
                           o.period_months, o.valid_from, o.valid_until, o.payment_method,
                           o.reference_no, o.notes, COALESCE(o.status, 'paid') AS status,
                           o.invoice_number, o.created_at
                    FROM public.tenant_subscription_orders o
                    LEFT JOIN public.subscription_plans p ON p.code = o.plan_code
                    WHERE o.tenant_id = :tid
                    ORDER BY o.created_at DESC
                """),
                {"tid": tenant_id},
            ).mappings().all()
        except Exception:
            db.rollback()
            orders_rows = []

    subscription_orders = []
    subscription_invoices = []
    pending_payments = []
    pending_total = 0.0

    for o in orders_rows:
        st = str(o["status"] or "paid").lower()
        amt = float(o["amount"] or 0)
        cur = str(o["currency"] or "BDT")
        inv_no = o["invoice_number"] or f"SUB-{str(o['id'])[:8].upper()}"
        created_iso = o["created_at"].isoformat() if o["created_at"] else datetime.now(timezone.utc).isoformat()
        valid_from_iso = o["valid_from"].isoformat() if o["valid_from"] else created_iso
        valid_until_iso = o["valid_until"].isoformat() if o["valid_until"] else created_iso

        subscription_orders.append({
            "id": str(o["id"]),
            "plan_code": str(o["plan_code"]),
            "plan_name": str(o["plan_name"] or o["plan_code"]),
            "amount": amt,
            "currency": cur,
            "period_months": int(o["period_months"] or 1),
            "valid_from": valid_from_iso,
            "valid_until": valid_until_iso,
            "payment_method": o["payment_method"],
            "reference_no": o["reference_no"],
            "notes": o["notes"],
            "created_at": created_iso,
        })
        subscription_invoices.append({
            "id": str(o["id"]),
            "invoice_number": inv_no,
            "amount": amt,
            "currency": cur,
            "status": st,
            "issued_at": created_iso,
            "paid_at": created_iso if st == "paid" else None,
            "notes": o["notes"],
        })
        if st in ("pending", "unpaid"):
            pending_total += amt
            pending_payments.append({
                "id": str(o["id"]),
                "plan_code": str(o["plan_code"]),
                "plan_name": str(o["plan_name"] or o["plan_code"]),
                "amount": amt,
                "currency": cur,
                "invoice_number": inv_no,
                "created_at": created_iso,
            })

    users_count = db.execute(text("SELECT COUNT(*) FROM public.users")).scalar() or 1
    locations_count = db.execute(text("SELECT COUNT(*) FROM public.locations WHERE is_active = TRUE")).scalar() or 1

    valid_until = None
    days_remaining = None
    if tenant_id:
        t_dates = db.execute(
            text("SELECT plan_valid_until, trial_ends_at FROM public.tenants WHERE id = :tid"),
            {"tid": tenant_id},
        ).mappings().first()
        dt = (t_dates["plan_valid_until"] or t_dates["trial_ends_at"]) if t_dates else None
        if dt:
            valid_until = dt.isoformat()
            now = datetime.now(timezone.utc)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            days_remaining = max(0, (dt - now).days)

    return {
        "tenant": tenant,
        "plan": plan,
        "subscription_summary": {
            "plan_code": plan_code,
            "days_remaining": days_remaining,
            "valid_until": valid_until,
            "is_trial": plan_code == "trial",
            "status": str(tenant.get("status") or "active"),
        },
        "subscription_invoices": subscription_invoices,
        "pending_payments": pending_payments,
        "pending_payments_total": pending_total,
        "subscription_orders": subscription_orders,
        "usage": {
            "users": int(users_count),
            "locations": int(locations_count),
        },
    }


# ==================== Public / Tenant Plans & Platform Helpers ====================

@tenant_extra_router.get("/plans")
async def get_public_plans(db: Session = Depends(get_db)):
    _ensure_billing_tables(db)
    rows = db.execute(
        text("SELECT code, name, max_users, max_locations, price_monthly, features, is_active FROM public.subscription_plans WHERE is_active = TRUE ORDER BY price_monthly ASC")
    ).mappings().all()
    return [_plan_row_to_dict(r) for r in rows]


@tenant_extra_router.get("/slug-available/{slug}")
async def check_slug_available(slug: str, db: Session = Depends(get_db)):
    cleaned = slug.strip().lower()
    exists = db.execute(
        text("SELECT 1 FROM public.tenants WHERE lower(slug) = :s LIMIT 1"),
        {"s": cleaned},
    ).first()
    return {"slug": cleaned, "available": exists is None}


@tenant_extra_router.get("/platform/all")
async def get_platform_all_tenants(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return await list_saas_tenants(current_user=current_user, db=db)


@tenant_extra_router.patch("/platform/{tenant_id}/status")
async def patch_platform_tenant_status(
    tenant_id: str,
    payload: Dict[str, Any],
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    new_status = str(payload.get("status") or "active")
    db.execute(
        text("UPDATE public.tenants SET status = :st, updated_at = NOW() WHERE id::text = :tid"),
        {"st": new_status, "tid": tenant_id},
    )
    db.commit()
    return {"ok": True, "id": tenant_id, "status": new_status}


@tenant_extra_router.patch("/platform/{tenant_id}/plan")
async def patch_platform_tenant_plan(
    tenant_id: str,
    payload: Dict[str, Any],
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    plan_code = str(payload.get("plan_code") or "professional")
    db.execute(
        text("UPDATE public.tenants SET plan_code = :pc, updated_at = NOW() WHERE id::text = :tid"),
        {"pc": plan_code, "tid": tenant_id},
    )
    db.commit()
    return {"ok": True, "id": tenant_id, "plan_code": plan_code}


# ==================== SaaS Super Admin Routes ====================

@saas_admin_router.get("/tenants")
async def list_saas_tenants(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    _ensure_billing_tables(db)
    rows = db.execute(
        text("""
            SELECT t.id, t.name, t.slug, t.company_code, t.plan_code, t.status,
                   t.contact_person, t.phone, t.email, t.address, t.billing_email,
                   t.logo_url, t.theme_primary, t.plan_valid_until, t.created_at,
                   (SELECT COUNT(*) FROM public.tenant_members tm WHERE tm.tenant_id = t.id) AS member_count
            FROM public.tenants t
            WHERE COALESCE(t.status, 'active') <> 'deleted'
            ORDER BY t.created_at DESC
        """)
    ).mappings().all()
    return [
        {
            "id": str(r["id"]),
            "name": str(r["name"]),
            "slug": str(r["slug"]),
            "company_code": str(r["company_code"] or r["slug"]),
            "plan_code": str(r["plan_code"] or "professional"),
            "status": str(r["status"] or "active"),
            "contact_person": r["contact_person"],
            "phone": r["phone"],
            "email": r["email"] or r["billing_email"],
            "address": r["address"],
            "logo_url": r["logo_url"],
            "theme_primary": str(r["theme_primary"] or "#3484bf"),
            "plan_valid_until": r["plan_valid_until"].isoformat() if r["plan_valid_until"] else None,
            "member_count": int(r["member_count"] or 0),
            "created_at": r["created_at"].isoformat() if r["created_at"] else None,
        }
        for r in rows
    ]


@saas_admin_router.post("/tenants")
async def create_saas_tenant(
    payload: Dict[str, Any],
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    _ensure_billing_tables(db)
    name = str(payload.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Organization name is required")
    slug = str(payload.get("slug") or name.lower().replace(" ", "-"))[:40]
    code = str(payload.get("company_code") or f"PH-{uuid.uuid4().hex[:6].upper()}").upper().strip()
    plan_code = str(payload.get("plan_code") or "professional")
    tid = str(uuid.uuid4())
    db.execute(
        text("""
            INSERT INTO public.tenants (id, name, slug, company_code, plan_code, status, contact_person, phone, email, address, billing_email, theme_primary)
            VALUES (:id, :name, :slug, :code, :plan, 'active', :cp, :phone, :email, :addr, :email, '#3484bf')
        """),
        {
            "id": tid,
            "name": name,
            "slug": f"{slug}-{uuid.uuid4().hex[:4]}",
            "code": code,
            "plan": plan_code,
            "cp": payload.get("contact_person"),
            "phone": payload.get("phone"),
            "email": payload.get("email") or payload.get("billing_email"),
            "addr": payload.get("address"),
        },
    )
    db.commit()
    return {"tenant": {"id": tid, "name": name, "company_code": code, "plan_code": plan_code, "status": "active"}, "company_code": code}


@saas_admin_router.patch("/tenants/{tenant_id}")
async def update_saas_tenant(
    tenant_id: str,
    payload: Dict[str, Any],
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    updates = ["updated_at = NOW()"]
    params: Dict[str, Any] = {"tid": tenant_id}
    for col in ("name", "status", "plan_code", "contact_person", "phone", "email", "address", "company_code"):
        if col in payload:
            updates.append(f"{col} = :{col}")
            params[col] = payload[col]
    db.execute(text(f"UPDATE public.tenants SET {', '.join(updates)} WHERE id::text = :tid"), params)
    db.commit()
    return {"ok": True, "id": tenant_id}


@saas_admin_router.get("/tenants/{tenant_id}/employees")
async def get_saas_tenant_employees(
    tenant_id: str,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        text("""
            SELECT tm.user_id, u.email, p.display_name, p.phone, tm.member_role, COALESCE(tm.status, 'active') AS status
            FROM public.tenant_members tm
            JOIN public.users u ON u.id = tm.user_id
            LEFT JOIN public.profiles p ON p.user_id = tm.user_id
            WHERE tm.tenant_id::text = :tid
            ORDER BY u.email
        """),
        {"tid": tenant_id},
    ).mappings().all()
    return [
        {
            "user_id": str(r["user_id"]),
            "email": r["email"],
            "display_name": r["display_name"],
            "phone": r["phone"],
            "member_role": r["member_role"],
            "status": r["status"],
        }
        for r in rows
    ]


@saas_admin_router.post("/tenants/{tenant_id}/allocate-plan")
async def allocate_saas_tenant_plan(
    tenant_id: str,
    payload: Dict[str, Any],
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    _ensure_billing_tables(db)
    plan_code = str(payload.get("plan_code") or "professional")
    months = int(payload.get("period_months") or 1)
    amount = float(payload.get("amount") or 0)
    currency = str(payload.get("currency") or "BDT")
    now = datetime.now(timezone.utc)
    valid_until = now + timedelta(days=30 * months)
    order_id = str(uuid.uuid4())
    inv_no = f"SUB-{now.strftime('%Y%m%d')}-{order_id[:4].upper()}"

    db.execute(
        text("UPDATE public.tenants SET plan_code = :pc, plan_valid_until = :vu, status = 'active', updated_at = NOW() WHERE id::text = :tid"),
        {"pc": plan_code, "vu": valid_until, "tid": tenant_id},
    )
    db.execute(
        text("""
            INSERT INTO public.tenant_subscription_orders
                (id, tenant_id, plan_code, amount, currency, period_months, valid_from, valid_until, payment_method, reference_no, notes, status, invoice_number)
            VALUES
                (:id, CAST(:tid AS uuid), :pc, :amt, :cur, :mo, :vf, :vu, :pm, :ref, :notes, 'paid', :inv)
        """),
        {
            "id": order_id,
            "tid": tenant_id,
            "pc": plan_code,
            "amt": amount,
            "cur": currency,
            "mo": months,
            "vf": now,
            "vu": valid_until,
            "pm": payload.get("payment_method") or "manual",
            "ref": payload.get("reference_no"),
            "notes": payload.get("notes"),
            "inv": inv_no,
        },
    )
    db.commit()
    return {
        "tenant": {"id": tenant_id, "plan_code": plan_code, "plan_valid_until": valid_until.isoformat()},
        "order": {"id": order_id, "invoice_number": inv_no, "plan_code": plan_code, "amount": amount},
    }


@saas_admin_router.get("/plans")
async def list_saas_plans(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    _ensure_billing_tables(db)
    rows = db.execute(
        text("SELECT code, name, max_users, max_locations, price_monthly, features, is_active FROM public.subscription_plans ORDER BY price_monthly ASC")
    ).mappings().all()
    return [_plan_row_to_dict(r) for r in rows]


@saas_admin_router.post("/plans")
async def create_saas_plan(
    payload: Dict[str, Any],
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    _ensure_billing_tables(db)
    code = str(payload.get("code") or "").strip().lower()
    name = str(payload.get("name") or "").strip()
    if not code or not name:
        raise HTTPException(status_code=400, detail="code and name are required")
    db.execute(
        text("""
            INSERT INTO public.subscription_plans (code, name, max_users, max_locations, price_monthly, features, is_active)
            VALUES (:code, :name, :mu, :ml, :pm, CAST(:feat AS jsonb), :act)
            ON CONFLICT (code) DO UPDATE SET
                name = EXCLUDED.name,
                max_users = EXCLUDED.max_users,
                max_locations = EXCLUDED.max_locations,
                price_monthly = EXCLUDED.price_monthly,
                is_active = EXCLUDED.is_active
        """),
        {
            "code": code,
            "name": name,
            "mu": int(payload.get("max_users") or 10),
            "ml": int(payload.get("max_locations") or 1),
            "pm": float(payload.get("price_monthly") or 0),
            "feat": json.dumps(payload.get("features") or {}),
            "act": bool(payload.get("is_active", True)),
        },
    )
    db.commit()
    return {
        "code": code,
        "name": name,
        "max_users": int(payload.get("max_users") or 10),
        "max_locations": int(payload.get("max_locations") or 1),
        "price_monthly": float(payload.get("price_monthly") or 0),
        "is_active": bool(payload.get("is_active", True)),
    }


@saas_admin_router.patch("/plans/{code}")
async def update_saas_plan(
    code: str,
    payload: Dict[str, Any],
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    _ensure_billing_tables(db)
    updates = []
    params: Dict[str, Any] = {"code": code}
    for col in ("name", "max_users", "max_locations", "price_monthly", "is_active"):
        if col in payload:
            updates.append(f"{col} = :{col}")
            params[col] = payload[col]
    if updates:
        db.execute(text(f"UPDATE public.subscription_plans SET {', '.join(updates)} WHERE code = :code"), params)
        db.commit()
    row = db.execute(
        text("SELECT code, name, max_users, max_locations, price_monthly, features, is_active FROM public.subscription_plans WHERE code = :code"),
        {"code": code},
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Plan not found")
    return _plan_row_to_dict(row)


@saas_admin_router.delete("/plans/{code}")
async def delete_saas_plan(
    code: str,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    _ensure_billing_tables(db)
    db.execute(text("UPDATE public.subscription_plans SET is_active = FALSE WHERE code = :code"), {"code": code})
    db.commit()
    return {"deactivated": True}


@saas_admin_router.get("/users")
async def list_saas_admin_users(
    search: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    where = ""
    params: Dict[str, Any] = {"lim": limit}
    if search and search.strip():
        where = "WHERE lower(u.email) LIKE :q OR lower(COALESCE(p.display_name, '')) LIKE :q"
        params["q"] = f"%{search.strip().lower()}%"

    user_rows = db.execute(
        text(f"""
            SELECT u.id AS user_id, u.email, p.display_name, p.phone
            FROM public.users u
            LEFT JOIN public.profiles p ON p.user_id = u.id
            {where}
            ORDER BY u.email
            LIMIT :lim
        """),
        params,
    ).mappings().all()

    m_rows = db.execute(
        text("""
            SELECT tm.user_id, tm.tenant_id, t.name AS tenant_name, t.company_code,
                   tm.member_role, COALESCE(tm.status, 'active') AS status
            FROM public.tenant_members tm
            JOIN public.tenants t ON t.id = tm.tenant_id
        """)
    ).mappings().all()

    by_user: Dict[str, List[Dict[str, Any]]] = {}
    for m in m_rows:
        uid = str(m["user_id"])
        by_user.setdefault(uid, []).append({
            "tenant_id": str(m["tenant_id"]),
            "tenant_name": str(m["tenant_name"]),
            "company_code": str(m["company_code"] or ""),
            "member_role": str(m["member_role"] or "member"),
            "status": str(m["status"] or "active"),
        })

    return [
        {
            "user_id": str(u["user_id"]),
            "email": str(u["email"]),
            "display_name": u["display_name"],
            "phone": u["phone"],
            "memberships": by_user.get(str(u["user_id"]), []),
        }
        for u in user_rows
    ]


@saas_admin_router.patch("/users/{user_id}/membership-status")
async def update_saas_user_membership_status(
    user_id: str,
    payload: Dict[str, Any],
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    st = str(payload.get("status") or "active")
    tid = payload.get("tenant_id")
    if tid:
        db.execute(
            text("UPDATE public.tenant_members SET status = :st WHERE user_id::text = :uid AND tenant_id::text = :tid"),
            {"st": st, "uid": user_id, "tid": str(tid)},
        )
    else:
        db.execute(
            text("UPDATE public.tenant_members SET status = :st WHERE user_id::text = :uid"),
            {"st": st, "uid": user_id},
        )
    db.commit()
    return {"ok": True}


@saas_admin_router.get("/notifications")
async def list_saas_admin_notifications(
    tenant_id: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    where = "WHERE n.tenant_id::text = :tid" if tenant_id else ""
    params: Dict[str, Any] = {"lim": limit}
    if tenant_id:
        params["tid"] = tenant_id
    try:
        rows = db.execute(
            text(f"""
                SELECT n.id, n.tenant_id, t.name AS tenant_name, t.company_code,
                       n.title, n.message, n.severity, n.is_read, n.created_at
                FROM public.tenant_platform_notifications n
                LEFT JOIN public.tenants t ON t.id = n.tenant_id
                {where}
                ORDER BY n.created_at DESC
                LIMIT :lim
            """),
            params,
        ).mappings().all()
    except Exception:
        db.rollback()
        return []

    return [
        {
            "id": str(r["id"]),
            "tenant_id": str(r["tenant_id"]),
            "tenant_name": r["tenant_name"],
            "company_code": r["company_code"],
            "title": r["title"],
            "message": r["message"],
            "severity": r["severity"] or "info",
            "is_read": bool(r["is_read"]),
            "created_at": r["created_at"].isoformat() if r["created_at"] else None,
        }
        for r in rows
    ]


@saas_admin_router.post("/notifications")
async def send_saas_admin_notification(
    payload: Dict[str, Any],
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    title = str(payload.get("title") or "").strip()
    message = str(payload.get("message") or "").strip()
    severity = str(payload.get("severity") or "info")
    if not title or not message:
        raise HTTPException(status_code=400, detail="title and message are required")

    target_ids: List[str] = []
    if payload.get("broadcast_all"):
        rows = db.execute(text("SELECT id FROM public.tenants WHERE COALESCE(status,'active') <> 'deleted'")).fetchall()
        target_ids = [str(r[0]) for r in rows]
    elif payload.get("tenant_ids"):
        target_ids = [str(x) for x in payload["tenant_ids"]]
    elif payload.get("tenant_id"):
        target_ids = [str(payload["tenant_id"])]

    for tid in target_ids:
        db.execute(
            text("""
                INSERT INTO public.tenant_platform_notifications (id, tenant_id, title, message, severity, source)
                VALUES (gen_random_uuid(), CAST(:tid AS uuid), :title, :msg, :sev, 'platform')
            """),
            {"tid": tid, "title": title, "msg": message, "sev": severity},
        )
    db.commit()
    return {"count": len(target_ids)}
