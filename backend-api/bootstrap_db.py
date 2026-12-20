"""
Idempotent PostgreSQL bootstrapper for Popular Pharmacy FastAPI server deployment.
Runs SQL migrations on first boot and ensures the default tenant and admin user exist.
"""
import os
import re
import time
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


def run_sql_file(conn, path: Path):
    sql = path.read_text(encoding="utf-8", errors="ignore").strip()
    if not sql:
        return
    try:
        with conn.cursor() as cur:
            cur.execute(sql)
    except Exception as exc:
        print(f"[bootstrap] Note on {path.name}: {str(exc).splitlines()[0]}")
        try:
            with conn.cursor() as cur:
                cur.execute("ROLLBACK;")
        except Exception:
            pass
    else:
        try:
            with conn.cursor() as cur:
                cur.execute("ROLLBACK;")
        except Exception:
            pass


def bootstrap():
    conn = connect_with_retry()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT to_regclass('auth.users');")
            has_auth = cur.fetchone()[0] is not None

        migrations_root = Path(os.getenv("MIGRATIONS_ROOT", "/app/db_migrations"))
        server_migrations = migrations_root / "server"
        supabase_migrations = migrations_root / "supabase"

        if not has_auth and migrations_root.exists():
            print("[bootstrap] Fresh database detected — running migrations...")
            auth_sql = server_migrations / "001_create_auth_schema.sql"
            if not auth_sql.exists():
                auth_sql = server_migrations / "000_create_auth_schema.sql"
            if auth_sql.exists():
                run_sql_file(conn, auth_sql)

            if supabase_migrations.exists():
                for f in sorted(supabase_migrations.glob("*.sql"), key=lambda p: natural_key(p.name)):
                    run_sql_file(conn, f)

            if server_migrations.exists():
                for f in sorted(server_migrations.glob("*.sql"), key=lambda p: natural_key(p.name)):
                    if f.name.startswith(("000_", "001_")):
                        continue
                    run_sql_file(conn, f)
            print("[bootstrap] SQL migrations finished.")
        else:
            print("[bootstrap] Database already initialized; ensuring default tenant & admin...")

        # Ensure default tenant and admin user
        admin_email = os.getenv("ADMIN_EMAIL", "admin@mediflow.com").strip().lower()
        admin_password = os.getenv("ADMIN_PASSWORD", "admin123")
        pw_hash = bcrypt.hashpw(admin_password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")

        with conn.cursor() as cur:
            cur.execute("""
                CREATE TABLE IF NOT EXISTS public.tenants (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    name TEXT NOT NULL,
                    slug TEXT NOT NULL UNIQUE,
                    company_code TEXT,
                    plan_code TEXT DEFAULT 'professional',
                    status TEXT NOT NULL DEFAULT 'active',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
                );
            """)
            cur.execute("SELECT id FROM public.tenants WHERE slug = 'default' LIMIT 1;")
            row = cur.fetchone()
            if row:
                tenant_id = row[0]
                cur.execute(
                    "UPDATE public.tenants SET company_code = COALESCE(company_code, 'DEFAULT'), status = 'active' WHERE id = %s;",
                    (tenant_id,),
                )
            else:
                cur.execute("""
                    INSERT INTO public.tenants (id, name, slug, company_code, plan_code, status)
                    VALUES ('00000000-0000-0000-0000-000000000001', 'Popular Diagnostic Centre Ltd', 'default', 'DEFAULT', 'professional', 'active')
                    RETURNING id;
                """)
                tenant_id = cur.fetchone()[0]

            cur.execute("SELECT id FROM auth.users WHERE lower(email) = %s LIMIT 1;", (admin_email,))
            urow = cur.fetchone()
            if urow:
                user_id = urow[0]
            else:
                cur.execute(
                    """
                    INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
                    VALUES (%s, %s, NOW(), NOW(), NOW())
                    RETURNING id;
                    """,
                    (admin_email, pw_hash),
                )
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
                    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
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
                ON CONFLICT (tenant_id, user_id) DO UPDATE SET status = 'active', member_role = 'owner';
                """,
                (tenant_id, user_id),
            )
        print(f"[bootstrap] Ready! Default tenant=DEFAULT, admin={admin_email}")
    finally:
        conn.close()


if __name__ == "__main__":
    bootstrap()
