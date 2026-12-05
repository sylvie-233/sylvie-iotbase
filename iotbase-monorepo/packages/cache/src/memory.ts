export interface CacheBackend {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(...keys: string[]): Promise<void>;
  incrBy(key: string, delta: number, ttlSeconds?: number): Promise<number>;
  ttl(key: string): Promise<number>;
  delByPrefix(prefix: string): Promise<void>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

interface MemoryEntry {
  value: string;
  expiresAt: number | null;
}

export class MemoryBackend implements CacheBackend {
  private store = new Map<string, MemoryEntry>();

  private alive(entry: MemoryEntry | undefined): entry is MemoryEntry {
    return !!entry && (entry.expiresAt === null || entry.expiresAt > Date.now());
  }

  /** 内存后端没有 Redis 的主动过期策略，达到阈值时清扫一次，避免长期运行内存无界增长 */
  private sweepExpired(): void {
    if (this.store.size < 1000) return;
    const now = Date.now();
    for (const [key, entry] of this.store) {
      if (entry.expiresAt !== null && entry.expiresAt <= now) this.store.delete(key);
    }
  }

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!this.alive(entry)) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    this.sweepExpired();
    this.store.set(key, {
      value,
      expiresAt: ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null,
    });
  }

  async del(...keys: string[]): Promise<void> {
    for (const key of keys) this.store.delete(key);
  }

  async incrBy(key: string, delta: number, ttlSeconds?: number): Promise<number> {
    this.sweepExpired();
    const entry = this.store.get(key);
    const current = this.alive(entry) ? Number(entry.value) || 0 : 0;
    const next = current + delta;
    const expiresAt =
      this.alive(entry) && entry.expiresAt !== null
        ? entry.expiresAt
        : ttlSeconds && ttlSeconds > 0
          ? Date.now() + ttlSeconds * 1000
          : null;
    this.store.set(key, { value: String(next), expiresAt });
    return next;
  }

  async ttl(key: string): Promise<number> {
    const entry = this.store.get(key);
    if (!this.alive(entry) || entry.expiresAt === null) return -1;
    return Math.max(0, Math.ceil((entry.expiresAt - Date.now()) / 1000));
  }

  async delByPrefix(prefix: string): Promise<void> {
    for (const key of [...this.store.keys()]) {
      if (key.startsWith(prefix)) this.store.delete(key);
    }
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async close(): Promise<void> {
    this.store.clear();
  }
}
