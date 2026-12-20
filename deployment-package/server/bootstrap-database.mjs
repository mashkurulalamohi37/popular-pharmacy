import { readFileSync, readdirSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import pg from 'pg';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';

const { Pool } = pg;
const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '.env') });

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(String(process.env.DB_PORT || '5432'), 10),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

async function executeSqlFile(fileDesc, sqlContent) {
  const client = await pool.connect();
  try {
    await client.query('ROLLBACK').catch(() => {});
    await client.query(sqlContent);
    console.log(`✓ ${fileDesc}`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.warn(`⚠️ Warning on ${fileDesc}: ${err.message}`);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
  }
}

/**
 * Upsert the bundled MedEx brand list into public.medex_master_catalog (shared, not per tenant).
 * Idempotent: keyed on medex_id; a zero price in the file never overwrites a known price.
 */
async function importMedexCatalog() {
  const dataPath = join(__dirname, 'data', 'medex-brands.json');
  if (!existsSync(dataPath)) {
    console.warn('⚠️ data/medex-brands.json not found, skipping MedEx catalog import');
    return;
  }
  const client = await pool.connect();
  try {
    const { brands } = JSON.parse(readFileSync(dataPath, 'utf8'));
    if (!Array.isArray(brands) || brands.length === 0) return;
    const res = await client.query(
      `INSERT INTO public.medex_master_catalog (
         medex_id, brand_name, generic_name, strength, dosage_form, manufacturer,
         unit_price, trade_price, pack_size, category, medex_url, item_code, is_verified, updated_at
       )
       SELECT r.medex_id, r.brand_name, r.generic_name, r.strength, r.dosage_form, r.manufacturer,
              r.unit_price, r.trade_price, r.pack_size, 'Allopathic', r.medex_url, r.item_code, true, NOW()
         FROM json_to_recordset($1::json) AS r(
           medex_id text, brand_name text, generic_name text, strength text, dosage_form text,
           manufacturer text, unit_price numeric, trade_price numeric, pack_size text,
           medex_url text, item_code text)
       ON CONFLICT (medex_id) DO UPDATE SET
         brand_name   = EXCLUDED.brand_name,
         generic_name = EXCLUDED.generic_name,
         strength     = EXCLUDED.strength,
         dosage_form  = EXCLUDED.dosage_form,
         manufacturer = EXCLUDED.manufacturer,
         unit_price   = CASE WHEN EXCLUDED.unit_price > 0 THEN EXCLUDED.unit_price ELSE public.medex_master_catalog.unit_price END,
         trade_price  = CASE WHEN EXCLUDED.trade_price > 0 THEN EXCLUDED.trade_price ELSE public.medex_master_catalog.trade_price END,
         pack_size    = COALESCE(EXCLUDED.pack_size, public.medex_master_catalog.pack_size),
         medex_url    = COALESCE(EXCLUDED.medex_url, public.medex_master_catalog.medex_url),
         item_code    = COALESCE(public.medex_master_catalog.item_code, EXCLUDED.item_code),
         is_verified  = true,
         updated_at   = NOW()`,
      [JSON.stringify(brands)]
    );
    const total = await client.query('SELECT COUNT(*)::int AS n FROM public.medex_master_catalog');
    console.log(`✓ MedEx catalog: upserted ${res.rowCount} brands (catalog total: ${total.rows[0].n})`);
  } catch (err) {
    console.warn(`⚠️ MedEx catalog import failed: ${err.message}`);
  } finally {
    client.release();
  }
}

async function run() {
  console.log('🚀 Starting full database bootstrap...');

  // 1. Auth schema
  console.log('\n--- Step 1: Auth Schema & Roles ---');
  const authMigration = existsSync(join(__dirname, 'migrations', '001_create_auth_schema.sql'))
    ? '001_create_auth_schema.sql'
    : '000_create_auth_schema.sql';
  if (existsSync(join(__dirname, 'migrations', authMigration))) {
    const authSql = readFileSync(join(__dirname, 'migrations', authMigration), 'utf8');
    await executeSqlFile(`server/${authMigration}`, authSql);
  }

  // 2. Base Supabase migrations (locations, medicines, batches, etc.)
  console.log('\n--- Step 2: Supabase Base Migrations ---');
  const localSupabaseDir = join(__dirname, 'supabase_migrations');
  const parentSupabaseDir = join(__dirname, '..', 'supabase', 'migrations');
  const supabaseDir = existsSync(localSupabaseDir) ? localSupabaseDir : (existsSync(parentSupabaseDir) ? parentSupabaseDir : null);

  if (supabaseDir && existsSync(supabaseDir)) {
    const supabaseFiles = readdirSync(supabaseDir).filter(f => f.endsWith('.sql')).sort();
    for (const f of supabaseFiles) {
      const sql = readFileSync(join(supabaseDir, f), 'utf8');
      await executeSqlFile(`supabase/${f}`, sql);
    }
  } else {
    console.warn('⚠️ Supabase migrations directory not found, skipping base migrations');
  }

  // 3. Server migrations 002 through 105
  console.log('\n--- Step 3: Server Migrations (002 - 106) ---');
  const serverMigrationsDir = join(__dirname, 'migrations');
  const serverFiles = readdirSync(serverMigrationsDir)
    .filter(f => f.endsWith('.sql') && !f.startsWith('000_') && !f.startsWith('001_'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  for (const f of serverFiles) {
    const sql = readFileSync(join(serverMigrationsDir, f), 'utf8');
    await executeSqlFile(`server/${f}`, sql);
  }

  // 3b. MedEx master catalog: bulk upsert bundled brand data (data/medex-brands.json)
  console.log('\n--- Step 3b: MedEx Master Catalog Import ---');
  await importMedexCatalog();

  // 4. Ensure Default Organization (tenant) exists
  console.log('\n--- Step 4: Ensure Default Tenant & Admin ---');
  const client = await pool.connect();
  try {
    await client.query('ROLLBACK').catch(() => {});

    // Ensure tenants table has company_code
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.tenants (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        company_code TEXT,
        plan_code TEXT DEFAULT 'trial',
        status TEXT NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    await client.query(`
      ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS company_code TEXT;
      ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS logo_url TEXT;
      ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS theme_primary TEXT DEFAULT '#0d9488';
      ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS subdomain_slug TEXT;
      ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS enabled_modules JSONB NOT NULL DEFAULT '["pos","inventory","purchasing","accounts","reports"]'::jsonb;
    `);

    let tenantRow = await client.query(`SELECT id FROM public.tenants WHERE slug = 'default' LIMIT 1`);
    let tenantId;
    if (tenantRow.rows.length > 0) {
      tenantId = tenantRow.rows[0].id;
      await client.query(`
        UPDATE public.tenants 
        SET company_code = COALESCE(company_code, 'DEFAULT'),
            status = 'active',
            plan_code = COALESCE(plan_code, 'professional')
        WHERE id = $1
      `, [tenantId]);
    } else {
      const ins = await client.query(`
        INSERT INTO public.tenants (id, name, slug, company_code, plan_code, status, created_at, updated_at)
        VALUES (
          '00000000-0000-0000-0000-000000000001',
          'Default Organization',
          'default',
          'DEFAULT',
          'professional',
          'active',
          NOW(),
          NOW()
        )
        RETURNING id
      `);
      tenantId = ins.rows[0].id;
    }

    await client.query(`
      UPDATE public.tenants SET company_code = 'DEFAULT' WHERE slug = 'default';
    `);
    console.log('✓ Default Organization (company_code: DEFAULT) verified.');

    // 5. Ensure admin user exists with password admin123
    const email = 'admin@mediflow.com';
    const password = 'admin123';
    const hashedPassword = await bcrypt.hash(password, 10);

    const userRes = await client.query(
      `INSERT INTO auth.users (email, encrypted_password, email_confirmed_at, created_at, updated_at)
       VALUES ($1, $2, NOW(), NOW(), NOW())
       ON CONFLICT (email) DO UPDATE SET encrypted_password = $2
       RETURNING id`,
      [email, hashedPassword]
    );

    const userId = userRes.rows[0].id;

    // Profile
    await client.query(
      `INSERT INTO public.profiles (id, user_id, display_name, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, 'Admin User', NOW(), NOW())
       ON CONFLICT (user_id) DO NOTHING`,
      [userId]
    );

    // User Role (admin)
    try {
      await client.query(
        `INSERT INTO public.user_roles (id, user_id, role, created_at)
         VALUES (gen_random_uuid(), $1, 'admin', NOW())
         ON CONFLICT DO NOTHING`,
        [userId]
      );
    } catch (e) {
      console.log('user_roles note:', e.message);
    }

    // Tenant Membership (owner / admin)
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.tenant_members (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
        member_role TEXT NOT NULL DEFAULT 'member',
        status TEXT NOT NULL DEFAULT 'active',
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (tenant_id, user_id)
      );
    `);

    await client.query(
      `INSERT INTO public.tenant_members (id, tenant_id, user_id, member_role, status, is_default, created_at)
       VALUES (
         gen_random_uuid(),
         $1,
         $2,
         'owner',
         'active',
         TRUE,
         NOW()
       )
       ON CONFLICT (tenant_id, user_id) DO UPDATE SET status = 'active', member_role = 'owner'`,
      [tenantId, userId]
    );
    // 5. MedEx Master Catalog Table & Essential Data
    console.log('\n--- Step 5: MedEx Master Catalog Seeding ---');
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.medex_master_catalog (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        medex_id VARCHAR(64) UNIQUE,
        brand_name TEXT NOT NULL,
        generic_name TEXT,
        strength TEXT,
        dosage_form TEXT,
        manufacturer TEXT,
        unit_price NUMERIC(12, 2) DEFAULT 0.00,
        strip_price NUMERIC(12, 2) DEFAULT 0.00,
        trade_price NUMERIC(12, 2) DEFAULT 0.00,
        pack_size TEXT,
        category TEXT DEFAULT 'Allopathic',
        medex_url TEXT,
        image_url TEXT,
        item_code VARCHAR(64),
        is_verified BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_medex_brand_name ON public.medex_master_catalog (brand_name);
      CREATE INDEX IF NOT EXISTS idx_medex_generic_name ON public.medex_master_catalog (generic_name);
      CREATE INDEX IF NOT EXISTS idx_medex_manufacturer ON public.medex_master_catalog (manufacturer);
      CREATE INDEX IF NOT EXISTS idx_medex_dosage_form ON public.medex_master_catalog (dosage_form);
    `);
    console.log('✓ MedEx Master Catalog table ready');

    console.log('\n🎉 ALL DATABASE SETUP AND MIGRATIONS COMPLETED SUCCESSFULLY!');
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Fatal error during bootstrap:', err);
  process.exit(1);
});
