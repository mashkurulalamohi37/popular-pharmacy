import { Redis } from 'ioredis';

// Make Redis optional - only log errors once
let redisErrorLogged = false;

const redis = new Redis({
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(String(process.env.REDIS_PORT || '6379')),
  retryStrategy: (times) => {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
  maxRetriesPerRequest: 3,
  lazyConnect: true, // Don't connect immediately
  enableOfflineQueue: false, // Don't queue commands when offline
});

redis.on('connect', () => {
  console.log('✅ Redis connected');
  redisErrorLogged = false;
});

redis.on('error', (err) => {
  if (!redisErrorLogged) {
    console.warn('⚠️  Redis connection error (Redis is optional - server will continue without it):', err.message);
    console.warn('   To start Redis: docker-compose up -d redis');
    redisErrorLogged = true;
  }
});

// Try to connect, but don't fail if it doesn't
redis.connect().catch(() => {
  // Silently fail - Redis is optional
});

export default redis;

