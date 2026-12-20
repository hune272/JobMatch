import Redis from 'ioredis';
import type { HttpCache } from './http-client';

/** HTTP responses cached in Redis, so the cache survives worker restarts. */
export class RedisCache implements HttpCache {
  constructor(private readonly redis: Redis) {}

  async get(key: string) {
    return this.redis.get(`jobmatch:${key}`);
  }

  async set(key: string, value: string, ttlSec: number) {
    await this.redis.set(`jobmatch:${key}`, value, 'EX', Math.max(1, Math.round(ttlSec)));
  }
}
