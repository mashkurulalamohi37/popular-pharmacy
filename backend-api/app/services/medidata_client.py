"""
Read-only HTTP client for Medidata Hub Master Data API.
Connects via POST /auth/login (JWT) and performs GET-only requests for live master data.
"""
from __future__ import annotations

import asyncio
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.core.config import settings
from app.core.logging import logger

MEDIDATA_PRODUCT_NAMESPACE = uuid.UUID("7f3d5c8e-9a4b-4c2e-8f1a-6b2d9e4a1c3f")


def medidata_product_uuid(product_id: Any) -> uuid.UUID:
    """Deterministic UUIDv5 for a Medidata Hub numeric product id."""
    return uuid.uuid5(MEDIDATA_PRODUCT_NAMESPACE, f"medidata-product-{product_id}")


def _to_float(val: Any) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def _parse_iso(val: Any) -> str:
    if isinstance(val, str) and val.strip():
        return val
    return datetime.now(timezone.utc).isoformat()


def map_product_to_medicine(item: Dict[str, Any]) -> Dict[str, Any]:
    """Map a Medidata Hub /products/ row into the Pharmacy Medicine response shape."""
    prod_id = item.get("id")
    unit_price = _to_float(item.get("unit_price"))
    mrp_unit = _to_float(item.get("mrp_of_unit"))
    mrp_strip = _to_float(item.get("mrp_of_strip"))
    trade_price = _to_float(item.get("trade_price")) or _to_float(item.get("cost_price"))
    sales_price = _to_float(item.get("sales_price")) or mrp_unit or unit_price
    mrp = mrp_unit if mrp_unit is not None else (unit_price if unit_price is not None else mrp_strip)

    dosage_form = item.get("dosage_form_name") or None
    unit_label = dosage_form or "Piece"
    barcode = item.get("barcode") or item.get("sku") or (f"MD-{prod_id}" if prod_id is not None else None)
    now_iso = datetime.now(timezone.utc).isoformat()
    created_at = _parse_iso(item.get("created_at") or now_iso)
    updated_at = _parse_iso(item.get("updated_at") or created_at)

    return {
        "id": str(medidata_product_uuid(prod_id)),
        "medidata_product_id": prod_id,
        "barcode": barcode,
        "item_code": item.get("sku") or barcode,
        "name": item.get("name") or "",
        "generic_name": item.get("generic_name"),
        "generic_name_id": item.get("generic_name_id"),
        "dosage_form": dosage_form,
        "dosage_form_id": item.get("dosage_form_id"),
        "manufacturer": item.get("manufacturer_name") or item.get("company_name"),
        "company_name": item.get("company_name"),
        "company_id": item.get("company_id"),
        "category": item.get("category_name") or (item.get("medicine_collection_type") or "MEDICINE").upper(),
        "pharma_type": item.get("medicine_collection_type"),
        "unit": unit_label,
        "uom_name": unit_label,
        "pack_size": item.get("pack_size"),
        "dar": item.get("dar_number"),
        "mrp": mrp,
        "unit_price": unit_price,
        "mrp_of_strip": mrp_strip,
        "trade_price": trade_price,
        "sell_price": sales_price,
        "vat_value": _to_float(item.get("vat_amount")),
        "description": item.get("description"),
        "medicine_description": item.get("description"),
        "storage_condition": item.get("storage_condition"),
        "schedule_type": None,
        "requires_prescription": False,
        "reorder_level": int(item.get("reorder_point") or item.get("min_stock_level") or 10),
        "is_active": bool(item.get("is_active", True)),
        "approved": True,
        "expirable": True,
        "demand_flag": False,
        "source": "medidata_hub",
        "created_at": created_at,
        "updated_at": updated_at,
    }


class MedidataClient:
    """Async read-only client for Medidata Hub with token management and TTL cache."""

    def __init__(self) -> None:
        self._token: Optional[str] = None
        self._token_lock = asyncio.Lock()
        self._cache: Dict[str, Tuple[float, Any]] = {}

    @property
    def base_url(self) -> str:
        return settings.MEDIDATA_API_URL.rstrip("/")

    async def _login(self, client: httpx.AsyncClient) -> str:
        url = f"{self.base_url}/auth/login"
        resp = await client.post(
            url,
            json={
                "username": settings.MEDIDATA_USERNAME,
                "password": settings.MEDIDATA_PASSWORD,
            },
            headers={"Content-Type": "application/json", "Accept": "application/json"},
        )
        resp.raise_for_status()
        data = resp.json()
        token = data.get("access_token")
        if not token:
            raise RuntimeError("Medidata Hub login did not return access_token")
        self._token = token
        return token

    async def _ensure_token(self, client: httpx.AsyncClient, force_refresh: bool = False) -> str:
        async with self._token_lock:
            if not force_refresh and self._token:
                return self._token
            return await self._login(client)

    def _cache_key(self, path: str, params: Optional[Dict[str, Any]]) -> str:
        if not params:
            return path
        parts = "&".join(f"{k}={v}" for k, v in sorted(params.items()) if v is not None)
        return f"{path}?{parts}"

    async def get(
        self,
        path: str,
        params: Optional[Dict[str, Any]] = None,
        use_cache: bool = True,
    ) -> Any:
        """Perform an authenticated READ-ONLY GET against Medidata Hub."""
        if not settings.MEDIDATA_ENABLED:
            raise RuntimeError("Medidata Hub integration is disabled")

        clean_params = {k: v for k, v in (params or {}).items() if v is not None}
        key = self._cache_key(path, clean_params)
        now = time.monotonic()

        if use_cache and key in self._cache:
            exp, cached = self._cache[key]
            if now < exp:
                return cached

        url = f"{self.base_url}{path if path.startswith('/') else '/' + path}"
        timeout = httpx.Timeout(settings.MEDIDATA_TIMEOUT_SECONDS)

        async with httpx.AsyncClient(timeout=timeout) as client:
            token = await self._ensure_token(client)
            headers = {
                "Authorization": f"Bearer {token}",
                "Accept": "application/json",
            }
            resp = await client.get(url, params=clean_params, headers=headers)
            if resp.status_code == 401:
                token = await self._ensure_token(client, force_refresh=True)
                headers["Authorization"] = f"Bearer {token}"
                resp = await client.get(url, params=clean_params, headers=headers)

            resp.raise_for_status()
            data = resp.json()

        if use_cache:
            self._cache[key] = (now + settings.MEDIDATA_CACHE_TTL_SECONDS, data)
        return data

    async def get_products(
        self,
        skip: int = 0,
        limit: int = 200,
        search: Optional[str] = None,
        is_active: Optional[bool] = None,
        category_id: Optional[int] = None,
        company_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {
            "skip": max(0, skip),
            "limit": min(max(1, limit), 1000),
        }
        if search:
            params["search"] = search.strip()
        if is_active is not None:
            params["is_active"] = str(is_active).lower()
        if category_id is not None:
            params["category_id"] = category_id
        if company_id:
            params["company_id"] = company_id
        return await self.get("/products/", params=params)

    async def get_product_by_id(self, product_id: int) -> Dict[str, Any]:
        return await self.get(f"/products/{product_id}")

    async def get_dosage_forms(
        self,
        skip: int = 0,
        limit: int = 500,
        search: Optional[str] = None,
        status_filter: Optional[int] = None,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {"skip": skip, "limit": min(limit, 1000)}
        if search:
            params["search"] = search.strip()
        if status_filter is not None:
            params["status_filter"] = status_filter
        return await self.get("/medicine-setup/dosage-form/", params=params)

    async def get_generic_names(
        self,
        skip: int = 0,
        limit: int = 100,
        search: Optional[str] = None,
        status_filter: Optional[int] = None,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {"skip": skip, "limit": min(limit, 1000)}
        if search:
            params["search"] = search.strip()
        if status_filter is not None:
            params["status_filter"] = status_filter
        return await self.get("/medicine-setup/generic-name/", params=params)

    async def get_companies(
        self,
        skip: int = 0,
        limit: int = 500,
        search: Optional[str] = None,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {"skip": skip, "limit": min(limit, 1000)}
        if search:
            params["search"] = search.strip()
        return await self.get("/companies/", params=params)

    async def get_uom(
        self,
        skip: int = 0,
        limit: int = 200,
        search: Optional[str] = None,
        status_filter: Optional[int] = None,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {"skip": skip, "limit": min(limit, 1000)}
        if search:
            params["search"] = search.strip()
        if status_filter is not None:
            params["status_filter"] = status_filter
        return await self.get("/medicine-setup/uom/", params=params)

    async def get_brand_strengths(
        self,
        skip: int = 0,
        limit: int = 500,
        search: Optional[str] = None,
        status_filter: Optional[int] = None,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {"skip": skip, "limit": min(limit, 1000)}
        if search:
            params["search"] = search.strip()
        if status_filter is not None:
            params["status_filter"] = status_filter
        return await self.get("/medicine-setup/brand-strength/", params=params)

    async def get_pack_sizes(
        self,
        skip: int = 0,
        limit: int = 200,
        search: Optional[str] = None,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {"skip": skip, "limit": min(limit, 1000)}
        if search:
            params["search"] = search.strip()
        return await self.get("/medicine-setup/pack-size/", params=params)

    async def get_therapeutic_classes(
        self,
        skip: int = 0,
        limit: int = 200,
        search: Optional[str] = None,
    ) -> Dict[str, Any]:
        params: Dict[str, Any] = {"skip": skip, "limit": min(limit, 1000)}
        if search:
            params["search"] = search.strip()
        return await self.get("/medicine-setup/therapeutic-class/", params=params)


medidata_client = MedidataClient()
