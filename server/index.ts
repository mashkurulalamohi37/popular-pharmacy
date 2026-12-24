import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// Get the directory of the current module
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load .env file from the server directory, but don't override existing environment variables (useful for Lovable Cloud)
dotenv.config({ path: join(__dirname, '.env'), override: false });

// Validate required environment variables on startup
const requiredEnvVars = [
  'JWT_SECRET',
  'DB_HOST',
  'DB_NAME',
  'DB_USER',
  'DB_PASSWORD',
  'MINIO_ENDPOINT',
  'MINIO_PORT',
  'MINIO_ACCESS_KEY',
  'MINIO_SECRET_KEY',
  'MINIO_BUCKET',
];

const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);
if (missingVars.length > 0) {
  console.error('❌ Missing required environment variables:');
  missingVars.forEach(varName => console.error(`   - ${varName}`));
  console.error('\nPlease set these variables in your .env file.');
  console.error('See server/.env.example for reference.\n');
  process.exit(1);
}

// Handle unhandled promise rejections - log but don't crash
process.on('unhandledRejection', (reason, promise) => {
  console.error('⚠️ Unhandled Rejection:', reason);
  if (reason instanceof Error) {
    console.error('Error stack:', reason.stack);
  }
  if (process.env.NODE_ENV === 'production') {
    process.exit(1);
  }
});

// Handle uncaught exceptions - only exit for critical errors
process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught Exception:', error);
  console.error('Error stack:', error.stack);
  // Only exit for truly critical errors, otherwise log and continue
  // This prevents the server from crashing on non-critical errors
  if (error.message && error.message.includes('EADDRINUSE')) {
    console.error('Port already in use - exiting');
    process.exit(1);
  }
  if (process.env.NODE_ENV === 'production') {
    console.error('Exiting after uncaught exception in production');
    process.exit(1);
  }
  console.error('⚠️ Server will continue running despite the error above');
});

import authRoutes from './routes/auth.js';
import inventoryRoutes from './routes/inventory.js';
import productClassificationRoutes from './routes/product-classification.js';
import salesRoutes from './routes/sales.js';
import customersRoutes from './routes/customers.js';
import purchasingRoutes from './routes/purchasing.js';
import stockRoutes from './routes/stock.js';
import usersRoutes from './routes/users.js';
import tenantRolesRoutes from './routes/tenant-roles.js';
import dashboardRoutes from './routes/dashboard.js';
import pharmacyReportsRoutes from './routes/pharmacy-reports.js';
import requisitionsRoutes from './routes/requisitions.js';
import accountsRoutes from './routes/accounts.js';
import prescriptionsRoutes from './routes/prescriptions.js';
import patientsRoutes from './routes/patients.js';
import remindersRoutes from './routes/reminders.js';
import tenantsRoutes from './routes/tenants.js';
import publicTenantRoutes from './routes/public-tenant.js';
import saasAdminRoutes from './routes/saas-admin.js';
import billingRoutes from './routes/billing.js';
import tenantPlatformNotificationsRoutes from './routes/tenant-platform-notifications.js';
import medexCatalogRoutes from './routes/medex-catalog.js';
import { startReminderScheduler } from './lib/reminder-scheduler.js';
import redis from './lib/redis.js';
import { errorHandler } from './middleware/errorHandler.js';
import { assertProductionConfig } from './lib/production-guards.js';

assertProductionConfig();

const app = express();
const PORT = process.env.PORT || 3001;

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Nginx / Docker sets X-Forwarded-For. Required so express-rate-limit does not 500.
app.set('trust proxy', 1);

// Middleware
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5600,http://127.0.0.1:5600,http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174,http://localhost:8080,http://127.0.0.1:8080,http://localhost:8081')
  .split(',')
  .map(origin => origin.trim());

// CORS configuration - comprehensive setup for all scenarios
const corsOptions = {
  origin: (origin, callback) => {
    // Always allow requests with no origin (same-origin, mobile apps, etc.)
    if (!origin) {
      return callback(null, true);
    }
    
    // In development, allow all localhost origins
    if (process.env.NODE_ENV !== 'production') {
      // Allow all localhost variants - return the origin explicitly
      if (origin.startsWith('http://localhost:') || 
          origin.startsWith('http://127.0.0.1:') ||
          origin.startsWith('http://0.0.0.0:') ||
          origin.includes('localhost')) {
        // Return the origin explicitly so cors sets Access-Control-Allow-Origin header
        return callback(null, origin);
      }
    }
    
    // In production, check against allowed origins
    if (allowedOrigins.includes(origin)) {
      // Return the origin explicitly so cors sets Access-Control-Allow-Origin header
      return callback(null, origin);
    }
    
    // Reject if not allowed
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
  allowedHeaders: [
    'Content-Type', 
    'Authorization', 
    'X-Requested-With', 
    'Accept', 
    'Origin',
    'Access-Control-Request-Method',
    'Access-Control-Request-Headers',
    'X-CSRF-Token',
    'X-Tenant-Id',
    'Cache-Control',
    'Pragma'
  ],
  exposedHeaders: [
    'Content-Range', 
    'X-Content-Range',
    'X-Total-Count',
    'X-Page-Count'
  ],
  maxAge: 86400, // 24 hours - cache preflight requests
  preflightContinue: false, // Let cors handle preflight, don't pass to next middleware
  optionsSuccessStatus: 204 // Use 204 for successful OPTIONS requests
};

// Apply CORS middleware - this handles all CORS including preflight requests
app.use(cors(corsOptions));

// Increase body size limit for image uploads (50MB)
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Rate limiting - Disabled in development, enabled in production
if (process.env.NODE_ENV === 'production') {
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 3000, // Dashboard makes many parallel API calls per page
    message: 'Too many requests from this IP, please try again later.',
    standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
    legacyHeaders: false, // Disable the `X-RateLimit-*` headers
    validate: { xForwardedForHeader: false, trustProxy: false },
    skip: (req) => {
      const p = `${req.path || ''} ${req.originalUrl || ''}`;
      return p.includes('/auth/me') || p.includes('/tenant-branding');
    },
  });

  // Apply rate limiting to all API routes
  app.use('/api/', limiter);

  // Stricter rate limiting for sign-in / sign-up only (not /auth/me session checks)
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 30,
    message: 'Too many authentication attempts, please try again later.',
    skipSuccessfulRequests: true, // Don't count successful requests
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, trustProxy: false },
    skip: (req) => {
      const p = `${req.path || ''} ${req.originalUrl || ''}`;
      return p.includes('/me') && !p.includes('/signin') && !p.includes('/signup');
    },
  });

  app.use('/api/auth/', authLimiter);
  console.log('✅ Rate limiting enabled (production mode)');
} else {
  console.log('⚠️ Rate limiting disabled (development mode)');
}

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/public', publicTenantRoutes);
app.use('/api/tenants', tenantsRoutes);
app.use('/api/saas-admin', saasAdminRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/tenant-notifications', tenantPlatformNotificationsRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/inventory', productClassificationRoutes);
app.use('/api/inventory/medex-catalog', medexCatalogRoutes);

// Debug: Log all registered inventory routes
if (process.env.NODE_ENV === 'development') {
  const routes = inventoryRoutes.stack
    ?.filter((r: any) => r.route)
    .map((r: any) => `${r.route.stack[0].method.toUpperCase()} ${r.route.path}`)
    .filter(Boolean) || [];
  console.log('Registered /api/inventory routes:', routes);
  console.log('Total inventory routes:', routes.length);
}
app.use('/api/sales', salesRoutes);
app.use('/api/customers', customersRoutes);
app.use('/api/purchasing', purchasingRoutes);
app.use('/api/stock', stockRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/profiles', usersRoutes); // Alias for backward compatibility
app.use('/api/tenant-roles', tenantRolesRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/pharmacy-reports', pharmacyReportsRoutes);
console.log('Registered routes: /api/users and /api/profiles');
app.use('/api/requisitions', requisitionsRoutes);
app.use('/api/accounts', accountsRoutes);
app.use('/api/prescriptions', prescriptionsRoutes);
app.use('/api/patients', patientsRoutes);
app.use('/api/reminders', remindersRoutes);

// Health check
app.get('/api/health', async (req, res) => {
  try {
    // Check Redis connection (optional)
    let redisStatus = 'disconnected';
    try {
      await redis.ping();
      redisStatus = 'connected';
    } catch {
      redisStatus = 'disconnected';
    }
    
    // Check database connection
    let dbStatus = 'disconnected';
    let dbError: string | undefined = undefined;
    try {
      const { query } = await import('./config/database.js');
      await query('SELECT 1');
      dbStatus = 'connected';
    } catch (error) {
      dbStatus = 'disconnected';
      dbError = error instanceof Error ? error.message : String(error);
    }
    
    const isHealthy = dbStatus === 'connected';
    
    const services: any = {
      redis: redisStatus,
      database: dbStatus,
    };
    if (dbError && process.env.NODE_ENV !== 'production') {
      services.databaseError = dbError;
    }
    
    res.status(isHealthy ? 200 : 503).json({ 
      status: isHealthy ? 'ok' : 'unhealthy', 
      timestamp: new Date().toISOString(),
      services
    });
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      ...(process.env.NODE_ENV === 'production'
        ? {}
        : { error: error instanceof Error ? error.message : String(error) }),
    });
  }
});

// Metrics endpoint for Prometheus. Hidden in production unless METRICS_TOKEN is set.
app.get('/api/metrics', async (req, res) => {
  try {
    if (process.env.NODE_ENV === 'production') {
      const expected = String(process.env.METRICS_TOKEN || '').trim();
      const provided = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
      if (!expected || provided !== expected) {
        return res.status(404).json({ error: 'Not Found' });
      }
    }
    const metrics = {
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      timestamp: new Date().toISOString(),
    };
    res.json(metrics);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

// 404 handler for API routes (must be after all other routes)
app.use('/api/*', (req, res) => {
  if (process.env.NODE_ENV === 'development') {
    console.log('=== 404 NOT FOUND ===');
    console.log('Method:', req.method);
    console.log('Path:', req.path);
    console.log('Original URL:', req.originalUrl);
    console.log('Base URL:', req.baseUrl);
    console.log('All registered inventory routes:', inventoryRoutes.stack?.filter((r: any) => r.route).map((r: any) => `${r.route.stack[0].method.toUpperCase()} ${r.route.path}`) || []);
  }
  res.status(404).json({ error: 'Not Found', path: req.path, originalUrl: req.originalUrl });
});

// Error handling middleware (must be last)
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  
  // Start reminder scheduler (checks every 5 minutes)
  startReminderScheduler(5);
  console.log('Reminder scheduler started');
});

