import { Redis } from 'ioredis';
import type { CacheBackend } from './memory.js';

export interface RedisOptions {
  host: string;
  port: number;
  password?: string;
  db?: number;
  /** 所有键的统一前缀，如 `iotbase:` */
  keyPrefix?: string;
}

export class RedisBackend implements CacheBackend {
  readonly client: Redis;
  private readonly prefix: string;

  constructor(options: RedisOptions) {
    this.prefix = options.keyPrefix ?? '';
    this.client = new Redis({
      host: options.host,
      port: options.port,
      password: options.password,
      db: options.db ?? 0,
      lazyConnect: false,
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
    });
    this.client.on('error', () => {
      // 连接级错误由上层降级逻辑处理，避免进程崩溃
    });
  }

  private key(key: string): string {
    return `${this.prefix}${key}`;
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(this.key(key));
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds && ttlSeconds > 0) {
      await this.client.set(this.key(key), value, 'EX', ttlSeconds);
    } else {
      await this.client.set(this.key(key), value);
    }
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length > 0) await this.client.del(...keys.map((key) => this.key(key)));
  }

  async incrBy(key: string, delta: number, ttlSeconds?: number): Promise<number> {
    const fullKey = this.key(key);
    const value = await this.client.incrby(fullKey, delta);
    if (ttlSeconds && ttlSeconds > 0 && value === delta) {
      await this.client.expire(fullKey, ttlSeconds);
    }
    return value;
  }

  async ttl(key: string): Promise<number> {
    return this.client.ttl(this.key(key));
  }

  async delByPrefix(prefix: string): Promise<void> {
    const stream = this.client.scanStream({
      match: `${this.key(prefix)}*`,
      count: 200,
    });
    const keys: string[] = [];
    for await (const chunk of stream) {
      keys.push(...(chunk as string[]));
    }
    if (keys.length > 0) await this.client.del(...keys);
  }

  async ping(): Promise<boolean> {
    try {
      return (await this.client.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.client.quit().catch(() => undefined);
  }
}
