"""
Idempotent PostgreSQL bootstrapper for Popular Pharmacy FastAPI server deployment.
Runs SQL migrations + SQLAlchemy metadata create_all on boot and ensures the
default tenant, location, and admin user exist in both public.users and auth.users.
"""
import os
import re
import time
import uuid
from pathlib import Path
import bcrypt
import psycopg2


def natural_key(name: str):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", name)]


def connect_with_retry():
    for attempt in range(30):
        try:
            conn = psycopg2.connect(
                host=os.getenv("DB_HOST", "popular-pharmacy-postgres"),
                port=int(os.getenv("DB_PORT", "5432")),
                dbname=os.getenv("DB_NAME", "mediflow"),
                user=os.getenv("DB_USER", "postgres"),
                password=os.getenv("DB_PASSWORD", "postgres"),
            )
            conn.autocommit = True
            return conn
        except Exception as exc:
            print(f"[bootstrap] Waiting for PostgreSQL ({attempt + 1}/30): {exc}")
            time.sleep(2)
    raise RuntimeError("Could not connect to PostgreSQL after 30 attempts")


def run_sql_file(conn, path: Path) -> bool:
    """Execute one SQL file. Returns True when the file applied cleanly."""
    sql = path.read_text(encoding="utf-8", errors="ignore").strip()
    if not sql:
        return True
    try:
        with conn.cursor() as cur:
            cur.execute(sql)
        return True
    except Exception as exc:
        print(f"[bootstrap] Note on {path.name}: {str(exc).splitlines()[0]}")
        try:
            with conn.cursor() as cur:
                cur.execute("ROLLBACK;")
        except Exception:
            pass
        return False


def ensure_sqlalchemy_tables(conn):
    """Ensure all FastAPI SQLAlchemy model tables and BaseModel timestamps exist."""
    try:
        from app.core.database import Base, engine
        import app.models  # noqa: F401 - register all SQLAlchemy models
        Base.metadata.create_all(bind=engine)
        with conn.cursor() as cur:
            for tbl_name, tbl in Base.metadata.tables.items():
                if "." in tbl_name:
                    continue
                if "created_at" in tbl.c:
                    try:
                        cur.execute(
                            f'ALTER TABLE public."{tbl_name}" ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();'
                        )
                    except Exception:
                        pass
                if "updated_at" in tbl.c:
                    try:
                        cur.execute(
                            f'ALTER TABLE public."{tbl_name}" ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();'
                        )
                    except Exception:
                        pass
        print("[bootstrap] SQLAlchemy tables & timestamp columns verified.")
    except Exception as exc:
        print(f"[bootstrap] SQLAlchemy create_all note: {exc}")


def migration_number(name: str) -> int:
    """Return the numeric prefix of a migration filename, or 0 when absent."""
    prefix = name.split("_", 1)[0]
    return int(prefix) if prefix.isdigit() else 0


def ensure_schema_migrations(conn) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS public.schema_migrations (
                filename TEXT PRIMARY KEY,
                applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            """
        )


def applied_migrations(conn) -> set[str]:
    with conn.cursor() as cur:
        cur.execute("SELECT filename FROM public.schema_migrations;")
        return {row[0] for row in cur.fetchall()}


def mark_migration(conn, filename: str) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO public.schema_migrations (filename)
            VALUES (%s)
            ON CONFLICT (filename) DO NOTHING;
            """,
            (filename,),
        )


def apply_migrations(conn, has_auth, migrations_root: Path, server_migrations: Path, supabase_migrations: Path) -> None:
    """Run fresh-database migrations, then apply any pending numbered files."""
    ensure_schema_migrations(conn)
    applied = applied_migrations(conn)

    if not has_auth and migrations_root.exists():
        print("[bootstrap] Fresh database detected — running migrations...")
        auth_sql = server_migrations / "001_create_auth_schema.sql"
        if not auth_sql.exists():
            auth_sql = server_migrations / "000_create_auth_schema.sql"
        if auth_sql.exists() and run_sql_file(conn, auth_sql):
            mark_migration(conn, auth_sql.name)

        if supabase_migrations.exists():
            for f in sorted(supabase_migrations.glob("*.sql"), key=lambda p: natural_key(p.name)):
                if run_sql_file(conn, f):
                    mark_migration(conn, f"supabase/{f.name}")

        if server_migrations.exists():
            for f in sorted(server_migrations.glob("*.sql"), key=lambda p: natural_key(p.name)):
                if f.name.startswith(("000_", "001_")):
                    continue
                if run_sql_file(conn, f):
                    mark_migration(conn, f.name)
        print("[bootstrap] SQL migrations finished.")
        return

    print("[bootstrap] Database already initialized; applying pending migrations...")
    if not applied and server_migrations.exists():
        for f in server_migrations.glob("*.sql"):
            if migration_number(f.name) <= 106:
                mark_migration(conn, f.name)
        applied = applied_migrations(conn)

    if server_migrations.exists():
        for f in sorted(server_migrations.glob("*.sql"), key=lambda p: natural_key(p.name)):
            if f.name in applied:
                continue
            # FastAPI still maps public.batches.cost_price on a real table.
            # Migration 108 converts that table into a view with trade_price.
            if f.name.startswith("108_"):
                print("[bootstrap] Skipping 108 batches-view conversion on this FastAPI stack.")
                continue
            if run_sql_file(conn, f):
                mark_migration(conn, f.name)
            else:
                print(f"[bootstrap] Pending migration failed: {f.name}")
    print("[bootstrap] Pending migrations finished.")


def bootstrap():
    conn = connect_with_retry()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT to_regclass('auth.users');")
            has_auth = cur.fetchone()[0] is not None

        migrations_root = Path(os.getenv("MIGRATIONS_ROOT", "/app/db_migrations"))
        server_migrations = migrations_root / "server"
        supabase_migrations = migrations_root / "supabase"

        apply_migrations(conn, has_auth, migrations_root, server_migrations, supabase_migrations)

        # Ensure all FastAPI SQLAlchemy tables (public.users, user_roles.updated_at, etc.) exist
        ensure_sqlalchemy_tables(conn)

        admin_email = os.getenv("ADMIN_EMAIL", "admin@mediflow.com").strip().lower()
        admin_password = os.getenv("ADMIN_PASSWORD", "").strip()

        with conn.cursor() as cur:
            # Ensure public.users table & columns expected by FastAPI User model
            cur.execute("""
                CREATE TABLE IF NOT EXISTS public.users (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    email TEXT UNIQUE NOT NULL,
                    encrypted_password TEXT NOT NULL,
                    email_confirmed_at TIMESTAMPTZ,
                    is_active BOOLEAN NOT NULL DEFAULT TRUE,
                    is_superuser BOOLEAN NOT NULL DEFAULT FALSE,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
                );
                ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
                ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_superuser BOOLEAN NOT NULL DEFAULT FALSE;
                ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email_confirmed_at TIMESTAMPTZ;
                ALTER TABLE public.users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
                ALTER TABLE public.users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
            """)

            # Ensure public.tenants table & columns
            cur.execute("""
                CREATE TABLE IF NOT EXISTS public.tenants (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    name TEXT NOT NULL,
                    slug TEXT NOT NULL UNIQUE,
                    company_code TEXT,
                    plan_code TEXT DEFAULT 'professional',
                    status TEXT NOT NULL DEFAULT 'active',
                    logo_url TEXT,
                    theme_primary TEXT DEFAULT '#0d9488',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
                );
                ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS company_code TEXT;
                ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS logo_url TEXT;
                ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS theme_primary TEXT DEFAULT '#3484bf';
                ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS contact_person TEXT;
                ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS phone TEXT;
                ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS email TEXT;
                ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS address TEXT;
                ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS billing_email TEXT;
                ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS feature_flags JSONB NOT NULL DEFAULT '{}'::jsonb;
                ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS enabled_modules JSONB NOT NULL DEFAULT '["pos","inventory","purchasing","accounts","reports"]'::jsonb;
            """)
            cur.execute("SELECT id FROM public.tenants WHERE slug = 'default' LIMIT 1;")
            row = cur.fetchone()
            if row:
                tenant_id = row[0]
                cur.execute(
                    """
                    UPDATE public.tenants
                    SET company_code = COALESCE(company_code, 'DEFAULT'),
                        name = CASE WHEN lower(name) LIKE '%%popular%%' THEN 'PulseFlow Pharmacy' ELSE name END,
                        status = 'active'
                    WHERE id = %s;
                    """,
                    (tenant_id,),
                )
            else:
                cur.execute("""
                    INSERT INTO public.tenants (id, name, slug, company_code, plan_code, status)
                    VALUES ('00000000-0000-0000-0000-000000000001', 'PulseFlow Pharmacy', 'default', 'DEFAULT', 'professional', 'active')
                    RETURNING id;
                """)
                tenant_id = cur.fetchone()[0]

            # Resolve or create admin UUID and upsert into BOTH auth.users and public.users
            cur.execute("SELECT id FROM public.users WHERE lower(email) = %s LIMIT 1;", (admin_email,))
            pu_row = cur.fetchone()
            cur.execute("SELECT id FROM auth.users WHERE lower(email) = %s LIMIT 1;", (admin_email,))
            au_row = cur.fetchone()

            user_id = (pu_row[0] if pu_row else None) or (au_row[0] if au_row else None) or str(uuid.uuid4())
            admin_exists = bool(pu_row or au_row)
            if not admin_exists:
                if not admin_password or admin_password in {"admin", "admin123", "password"}:
                    raise RuntimeError("ADMIN_PASSWORD must be set to a strong value before creating the admin user.")
                pw_hash = bcrypt.hashpw(admin_password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
            else:
                cur.execute(
                    "SELECT encrypted_password FROM public.users WHERE lower(email) = %s LIMIT 1;",
                    (admin_email,),
                )
                existing_hash = cur.fetchone()
                if not existing_hash:
                    cur.execute(
                        "SELECT encrypted_password FROM auth.users WHERE lower(email) = %s LIMIT 1;",
                        (admin_email,),
                    )
                    existing_hash = cur.fetchone()
                pw_hash = existing_hash[0]

            cur.execute(
                """
                INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, created_at, updated_at)
                VALUES (%s, %s, %s, NOW(), NOW(), NOW())
                ON CONFLICT (email) DO NOTHING;
                """,
                (user_id, admin_email, pw_hash),
            )
            cur.execute(
                """
                INSERT INTO public.users (id, email, encrypted_password, email_confirmed_at, is_active, is_superuser, created_at, updated_at)
                VALUES (%s, %s, %s, NOW(), TRUE, TRUE, NOW(), NOW())
                ON CONFLICT (email) DO UPDATE SET
                    is_active = TRUE,
                    is_superuser = TRUE;
                """,
                (user_id, admin_email, pw_hash),
            )

            # Re-read canonical public.users id
            cur.execute("SELECT id FROM public.users WHERE lower(email) = %s LIMIT 1;", (admin_email,))
            user_id = cur.fetchone()[0]

            cur.execute(
                """
                INSERT INTO public.profiles (id, user_id, display_name, created_at, updated_at)
                VALUES (gen_random_uuid(), %s, 'Admin User', NOW(), NOW())
                ON CONFLICT (user_id) DO NOTHING;
                """,
                (user_id,),
            )
            try:
                cur.execute(
                    """
                    INSERT INTO public.user_roles (id, user_id, role, created_at)
                    VALUES (gen_random_uuid(), %s, 'admin', NOW())
                    ON CONFLICT DO NOTHING;
                    """,
                    (user_id,),
                )
            except Exception as exc:
                print(f"[bootstrap] user_roles note: {exc}")

            cur.execute("""
                CREATE TABLE IF NOT EXISTS public.tenant_members (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
                    user_id UUID NOT NULL,
                    member_role TEXT NOT NULL DEFAULT 'owner',
                    status TEXT NOT NULL DEFAULT 'active',
                    is_default BOOLEAN NOT NULL DEFAULT TRUE,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    UNIQUE (tenant_id, user_id)
                );
            """)
            cur.execute(
                """
                INSERT INTO public.tenant_members (id, tenant_id, user_id, member_role, status, is_default, created_at)
                VALUES (gen_random_uuid(), %s, %s, 'owner', 'active', TRUE, NOW())
                ON CONFLICT (tenant_id, user_id) DO UPDATE SET status = 'active', member_role = 'owner', is_default = TRUE;
                """,
                (tenant_id, user_id),
            )

            # Ensure at least one active store location exists
            cur.execute(
                "UPDATE public.locations SET name = 'Main Pharmacy Store' WHERE name = 'Popular Pharmacy - Main Store';"
            )
            cur.execute("SELECT COUNT(*) FROM public.locations WHERE is_active = TRUE;")
            if cur.fetchone()[0] == 0:
                cur.execute(
                    """
                    INSERT INTO public.locations (id, name, address, phone, is_active, created_at, updated_at)
                    VALUES (gen_random_uuid(), 'Main Pharmacy Store', 'Main Branch', '01700000000', TRUE, NOW(), NOW());
                    """
                )

        print(f"[bootstrap] Ready! Default tenant=DEFAULT, admin={admin_email}")
    finally:
        conn.close()


if __name__ == "__main__":
    bootstrap()
