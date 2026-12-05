import { MemoryBackend, type CacheBackend } from './memory.js';
import { RedisBackend, type RedisOptions } from './redis.js';

export { MemoryBackend, RedisBackend };
export type { CacheBackend, RedisOptions };

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** 当前窗口剩余秒数 */
  resetSeconds: number;
}

/** 缓存键分段：cacheKey('auth', 'user', id) => 'auth:user:123' */
export function cacheKey(...parts: Array<string | number>): string {
  return parts.join(':');
}

/**
 * 缓存门面：Redis 故障时自动降级放行，不阻断业务。
 */
export class Cache {
  constructor(private readonly backend: CacheBackend) {}

  static memory(): Cache {
    return new Cache(new MemoryBackend());
  }

  static redis(options: RedisOptions): Cache {
    return new Cache(new RedisBackend(options));
  }

  async getJson<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.backend.get(key);
      return raw === null ? null : (JSON.parse(raw) as T);
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    try {
      await this.backend.set(key, JSON.stringify(value), ttlSeconds);
    } catch {
      // 缓存写失败不影响主流程
    }
  }

  async get(key: string): Promise<string | null> {
    try {
      return await this.backend.get(key);
    } catch {
      return null;
    }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    try {
      await this.backend.set(key, value, ttlSeconds);
    } catch {
      // ignore
    }
  }

  async del(...keys: string[]): Promise<void> {
    try {
      await this.backend.del(...keys);
    } catch {
      // ignore
    }
  }

  async delByPrefix(prefix: string): Promise<void> {
    try {
      await this.backend.delByPrefix(prefix);
    } catch {
      // ignore
    }
  }

  /** 防击穿：未命中时执行 loader 并回填 */
  async remember<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
    const cached = await this.getJson<T>(key);
    if (cached !== null) return cached;
    const value = await loader();
    await this.setJson(key, value, ttlSeconds);
    return value;
  }

  async increment(key: string, delta = 1, ttlSeconds?: number): Promise<number> {
    try {
      return await this.backend.incrBy(key, delta, ttlSeconds);
    } catch {
      return 0;
    }
  }

  async ttl(key: string): Promise<number> {
    try {
      return await this.backend.ttl(key);
    } catch {
      return -1;
    }
  }

  /** 固定窗口限流：故障时放行 */
  async rateLimit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    try {
      const count = await this.backend.incrBy(key, 1, windowSeconds);
      const ttl = await this.backend.ttl(key);
      return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
        resetSeconds: ttl > 0 ? ttl : windowSeconds,
      };
    } catch {
      return { allowed: true, remaining: limit, resetSeconds: windowSeconds };
    }
  }

  async ping(): Promise<boolean> {
    return this.backend.ping();
  }

  async close(): Promise<void> {
    await this.backend.close();
  }
}
