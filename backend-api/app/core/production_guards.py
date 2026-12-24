"""Fail fast when production is started with insecure defaults."""
from __future__ import annotations

import os

WEAK_JWT_SECRETS = {
    "your-secret-key-change-in-production",
    "change-this-in-production",
    "secret",
    "jwt-secret",
    "popular-pharmacy-prod-secret-2026",
}

WEAK_DB_PASSWORDS = {"", "postgres", "password", "admin"}
WEAK_ADMIN_PASSWORDS = {"", "admin", "admin123", "password"}


def is_production() -> bool:
    return os.getenv("NODE_ENV", "development").strip().lower() == "production"


def assert_production_config() -> None:
    """Abort process start when production secrets are missing or weak."""
    if not is_production():
        return

    jwt_secret = str(os.getenv("JWT_SECRET") or "")
    if len(jwt_secret) < 32 or jwt_secret in WEAK_JWT_SECRETS:
        raise RuntimeError("JWT_SECRET must be a unique value of at least 32 characters in production.")

    if not str(os.getenv("FRONTEND_URL") or "").strip():
        raise RuntimeError("FRONTEND_URL must be set in production.")

    db_password = str(os.getenv("DB_PASSWORD") or "")
    if db_password in WEAK_DB_PASSWORDS:
        raise RuntimeError("DB_PASSWORD must be changed from the default in production.")

    admin_password = str(os.getenv("ADMIN_PASSWORD") or "")
    if admin_password and admin_password in WEAK_ADMIN_PASSWORDS:
        raise RuntimeError("ADMIN_PASSWORD must be changed from the default in production.")
