"""
Public Tenant Branding Routes
Resolves company workspace branding by company_code, subdomain_slug, or slug.
"""
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import text
from sqlalchemy.orm import Session
from typing import Optional

from app.core.database import get_db

router = APIRouter()

DEFAULT_TENANT_LOGO_PATH = "/pulse-pharma-logo.svg"


def _normalize_logo_url(logo_url: Optional[str]) -> Optional[str]:
    if not logo_url or not logo_url.strip():
        return None
    trimmed = logo_url.strip()
    if "wikimedia.org" in trimmed.lower():
        return DEFAULT_TENANT_LOGO_PATH
    return trimmed


def _resolve_tenant_branding(identifier: str, db: Session) -> dict:
    code = (identifier or "").strip()
    if not code:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Company code is required",
        )

    row = db.execute(
        text(
            """
            SELECT id, name, company_code, logo_url, theme_primary, subdomain_slug, status
            FROM public.tenants
            WHERE status IN ('active', 'pending_approval')
              AND (
                upper(company_code) = upper(:code)
                OR lower(COALESCE(subdomain_slug, '')) = lower(:code)
                OR lower(COALESCE(slug, '')) = lower(:code)
              )
            LIMIT 1
            """
        ),
        {"code": code},
    ).mappings().first()

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Company not found",
        )

    tenant_status = str(row["status"] or "active")
    theme_primary = str(row["theme_primary"]) if row["theme_primary"] else "#0d9488"
    name = str(row["name"])

    return {
        "tenant_id": str(row["id"]),
        "name": name,
        "company_name": name,
        "company_code": str(row["company_code"]),
        "logo_url": _normalize_logo_url(row["logo_url"]),
        "theme_primary": theme_primary,
        "theme_color": theme_primary,
        "subdomain_slug": str(row["subdomain_slug"]) if row["subdomain_slug"] else None,
        "login_enabled": True,
        "tenant_status": tenant_status,
        "pending_approval": tenant_status == "pending_approval",
    }


@router.get("/tenant-branding/{company_code}")
async def get_tenant_branding_by_path(
    company_code: str,
    db: Session = Depends(get_db),
):
    return _resolve_tenant_branding(company_code, db)


@router.get("/tenant-branding")
async def get_tenant_branding_by_query(
    code: Optional[str] = Query(default=None),
    workspace: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    return _resolve_tenant_branding(code or workspace or "", db)


@router.get("/tenant/{company_code}")
async def get_tenant_alias_by_path(
    company_code: str,
    db: Session = Depends(get_db),
):
    return _resolve_tenant_branding(company_code, db)


@router.get("/tenant")
async def get_tenant_alias_by_query(
    code: Optional[str] = Query(default=None),
    workspace: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    return _resolve_tenant_branding(code or workspace or "", db)
