import EmbeddedPostgres from 'embedded-postgres';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, '..', 'data', 'embedded-db');

console.log('Starting Embedded PostgreSQL with UTF-8 on port 5432...');

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'postgres',
  password: 'postgres',
  port: 5432,
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
});

try {
  await pg.initialise();
  console.log('✅ Cluster initialized with UTF-8.');
} catch (err) {
  console.log('Cluster already initialized or note:', err.message);
}

try {
  await pg.start();
  console.log('✅ Embedded PostgreSQL running on port 5432!');
} catch (err) {
  console.error('Failed to start postgres:', err.message);
  process.exit(1);
}

try {
  await pg.createDatabase('mediflow');
  console.log('✅ Database "mediflow" created.');
} catch (err) {
  console.log('ℹ️  Database "mediflow" already exists or note:', err.message);
}

console.log('🚀 PostgreSQL is ready for connections on port 5432 (user: postgres, db: mediflow).');

// Keep process alive
process.on('SIGINT', async () => {
  console.log('Stopping PostgreSQL...');
  await pg.stop();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('Stopping PostgreSQL...');
  await pg.stop();
  process.exit(0);
});

setInterval(() => {}, 60000);
