import { readFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import pkg from 'pg';
const { Pool } = pkg;
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(String(process.env.DB_PORT || '5432'), 10),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
});

async function executeMigrationFile(client, migrationFile) {
  const migrationPath = join(__dirname, 'migrations', migrationFile);
  const sql = readFileSync(migrationPath, 'utf8');
  await client.query('BEGIN');
  await client.query(sql);
  await client.query('COMMIT');
}

async function runAllMigrations() {
  const files = readdirSync(join(__dirname, 'migrations'))
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  console.log(`Found ${files.length} migration file(s). Running in order...\n`);

  for (const file of files) {
    const client = await pool.connect();
    try {
      console.log(`Running migration ${file}...`);
      await executeMigrationFile(client, file);
      console.log(`✓ ${file}\n`);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      console.error(`\n✗ Failed on: ${file}`);
      console.error(error.message);
      process.exit(1);
    } finally {
      client.release();
    }
  }

  await pool.end();
  console.log('All migrations completed successfully.');
}

async function runSingleMigration(migrationFile) {
  const client = await pool.connect();
  try {
    console.log(`Running migration ${migrationFile}...`);
    await executeMigrationFile(client, migrationFile);
    console.log('Migration completed successfully!');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Migration failed:', error.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

const arg = process.argv[2];
if (!arg) {
  console.error('Usage: node run-migration.js <migration-file.sql>');
  console.error('   or: node run-migration.js --all');
  console.error('Example: node run-migration.js 026_create_edi_itemstock_tables.sql');
  process.exit(1);
}

if (arg === '--all') {
  runAllMigrations().catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else {
  runSingleMigration(arg);
}
