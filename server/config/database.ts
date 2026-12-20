import pkg from 'pg';
const { Pool } = pkg;
import dotenv from 'dotenv';

dotenv.config();

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'mediflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000, // Increased to 10 seconds
  // Retry connection on failure
  allowExitOnIdle: false, // Keep pool alive even when idle
});

pool.on('error', (err) => {
  console.error('⚠️ Database pool error (server will continue):', err.message);
  console.error('   This is usually a transient connection issue. The server will attempt to reconnect.');
  // Don't exit - let the pool handle reconnection automatically
  // The pool will retry connections automatically
});

export const query = async (text: string, params?: any[]) => {
  const start = Date.now();
  try {
    const res = await pool.query(text, params);
    const duration = Date.now() - start;
    // Only log queries in development mode
    if (process.env.NODE_ENV === 'development') {
      console.log('Executed query', { text, duration, rows: res.rowCount });
    }
    return res;
  } catch (error) {
    // Always log errors, but sanitize in production
    if (process.env.NODE_ENV === 'development') {
      console.error('Database query error', error);
    } else {
      console.error('Database query error:', error instanceof Error ? error.message : 'Unknown error');
    }
    throw error;
  }
};

export const getClient = async () => {
  const client = await pool.connect();
  const query = client.query.bind(client);
  const release = client.release.bind(client);

  // Set a timeout of 5 seconds, after which we will log this client's last query
  const timeout = setTimeout(() => {
    console.error('A client has been checked out for more than 5 seconds!');
  }, 5000);

  // Monkey patch the query method to log the query when a client is checked out
  client.query = ((...args: any[]) => {
    clearTimeout(timeout);
    return (query as any)(...args);
  }) as any;

  client.release = () => {
    clearTimeout(timeout);
    return release();
  };

  return client;
};

export default pool;

