import Redis from 'ioredis';
import type { RedisOptions } from 'ioredis';
import { env } from './env.js';

const redisUrl = new URL(env.REDIS_URL);
const useTls = redisUrl.protocol === 'rediss:';

const baseOptions: RedisOptions = {
  maxRetriesPerRequest: null,
  enableOfflineQueue: false,
  commandTimeout: 5000,
  connectTimeout: 10000,
  ...(useTls && {
    tls: {
      rejectUnauthorized: false,
    },
  }),
};

// Shared client for cache, scan progress and locks. The scan queue itself
// runs in-process (see jobs/queue.ts), so Redis traffic stays low enough
// for free tiers like Upstash.
export const redis = new Redis(env.REDIS_URL, baseOptions);

redis.on('connect', () => {
  console.log('✅ Redis connected');
});

redis.on('error', (err) => {
  console.error('❌ Redis connection error:', err);
});

