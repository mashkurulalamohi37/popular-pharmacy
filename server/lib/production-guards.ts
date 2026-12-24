const WEAK_JWT_SECRETS = new Set([
  'your-secret-key-change-in-production',
  'change-this-in-production',
  'secret',
  'jwt-secret',
]);

/** Fail fast when production is started with insecure defaults. */
export function assertProductionConfig(): void {
  if (process.env.NODE_ENV !== 'production') return;

  const jwtSecret = String(process.env.JWT_SECRET || '');
  if (jwtSecret.length < 32 || WEAK_JWT_SECRETS.has(jwtSecret)) {
    console.error('JWT_SECRET must be a unique value of at least 32 characters in production.');
    process.exit(1);
  }

  if (!String(process.env.FRONTEND_URL || '').trim()) {
    console.error('FRONTEND_URL must be set in production.');
    process.exit(1);
  }

  const dbPassword = String(process.env.DB_PASSWORD || '');
  if (!dbPassword || dbPassword === 'postgres') {
    console.error('DB_PASSWORD must be changed from the default in production.');
    process.exit(1);
  }

  const webhookSecret = String(process.env.BILLING_WEBHOOK_SECRET || '').trim();
  if (webhookSecret.length < 16) {
    console.error('BILLING_WEBHOOK_SECRET must be at least 16 characters in production.');
    process.exit(1);
  }

  const minioSecret = String(process.env.MINIO_SECRET_KEY || '');
  if (!minioSecret || minioSecret === 'minioadmin123' || minioSecret === 'minioadmin') {
    console.error('MINIO_SECRET_KEY must be changed from the default in production.');
    process.exit(1);
  }
}
