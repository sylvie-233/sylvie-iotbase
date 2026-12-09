import { createHash, randomBytes } from 'node:crypto';
import type { ApiKeyCreateInput, ApiKeyItem, ApiKeyScope, AuthUser } from '@iotbase/types';
import { API_KEY_SCOPES } from '@iotbase/types';
import { formatDateTime, nowDateTime } from '@iotbase/utils';
import { cache, db } from '../clients.js';
import {
  sqlDeleteApiKey,
  sqlInsertApiKey,
  sqlSelectApiKeyByHash,
  sqlSelectApiKeys,
  sqlTouchApiKey,
  type ApiKeyRow,
} from '../sql/api-key.sql.js';
import { badRequest, notFound } from '../utils/errors.js';

const ALLOWED_SCOPES = new Set<string>(API_KEY_SCOPES);
const DEFAULT_RATE_PER_MINUTE = 60;
const DEFAULT_RATE_PER_DAY = 10_000;

export type ApiKeyAuthResult =
  | { ok: true; keyId: number; keyName: string; user: AuthUser }
  | { ok: false; reason: 'invalid' | 'quota'; retryAfter?: number };

function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

function parseScopes(raw: unknown): ApiKeyScope[] {
  let values: unknown = raw;
  if (typeof raw === 'string') {
    try {
      values = JSON.parse(raw);
    } catch {
      values = [];
    }
  }
  if (!Array.isArray(values)) return [];
  return values.map(String).filter((scope): scope is ApiKeyScope => ALLOWED_SCOPES.has(scope));
}

function toItem(row: ApiKeyRow): ApiKeyItem {
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.key_prefix,
    scopes: parseScopes(row.scopes),
    ratePerMinute: Number(row.rate_per_minute) || 0,
    ratePerDay: Number(row.rate_per_day) || 0,
    enabled: Boolean(row.enabled),
    expiresAt: row.expires_at,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
  };
}

function normalizeLimit(value: number | undefined, fallback: number, max: number): number {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return fallback;
  return Math.min(max, Math.floor(number));
}

class ApiKeyService {
  async list(): Promise<ApiKeyItem[]> {
    const rows = await db.rows<ApiKeyRow>(sqlSelectApiKeys().sql);
    return rows.map(toItem);
  }

  async create(
    input: ApiKeyCreateInput,
    operatorId: number,
  ): Promise<{ item: ApiKeyItem; key: string }> {
    const name = input.name.trim();
    if (!name) throw badRequest('请输入 API Key 名称');
    const scopes = [...new Set((input.scopes ?? []).filter((scope) => ALLOWED_SCOPES.has(scope)))];
    if (scopes.length === 0) throw badRequest('请至少选择一个权限范围');

    const key = `iotb_ak_${randomBytes(24).toString('base64url')}`;
    const keyPrefix = key.slice(0, 16);
    const days = Number(input.expiresInDays ?? 0);
    const expiresAt =
      Number.isFinite(days) && days > 0
        ? formatDateTime(new Date(Date.now() + Math.min(365, days) * 86_400_000))
        : null;
    const ratePerMinute = normalizeLimit(input.ratePerMinute, DEFAULT_RATE_PER_MINUTE, 10_000);
    const ratePerDay = normalizeLimit(input.ratePerDay, DEFAULT_RATE_PER_DAY, 1_000_000);
    const at = nowDateTime();
    const fragment = sqlInsertApiKey({
      name: name.slice(0, 64),
      keyPrefix,
      keyHash: hashKey(key),
      scopes,
      ratePerMinute,
      ratePerDay,
      expiresAt,
      createdBy: operatorId,
      at,
    });
    const result = await db.execute(fragment.sql, fragment.params);
    const rows = await db.rows<ApiKeyRow>('SELECT * FROM sys_api_key WHERE id = ?', [
      result.insertId,
    ]);
    const row = rows[0];
    if (!row) throw notFound('API Key 创建失败');
    return { item: toItem(row), key };
  }

  async authenticate(key: string): Promise<ApiKeyAuthResult> {
    if (!key) return { ok: false, reason: 'invalid' };
    const lookup = sqlSelectApiKeyByHash(hashKey(key));
    const row = await db.first<ApiKeyRow>(lookup.sql, lookup.params);
    if (!row || !row.enabled) return { ok: false, reason: 'invalid' };
    if (row.expires_at && row.expires_at < nowDateTime()) return { ok: false, reason: 'invalid' };

    const minuteLimit = Number(row.rate_per_minute) || 0;
    if (minuteLimit > 0) {
      const minuteBucket = Math.floor(Date.now() / 60_000);
      const result = await cache.rateLimit(
        `apikey:rate:min:${row.id}:${minuteBucket}`,
        minuteLimit,
        70,
      );
      if (!result.allowed) return { ok: false, reason: 'quota', retryAfter: result.resetSeconds };
    }
    const dayLimit = Number(row.rate_per_day) || 0;
    if (dayLimit > 0) {
      const dayBucket = nowDateTime().slice(0, 10);
      const result = await cache.rateLimit(
        `apikey:rate:day:${row.id}:${dayBucket}`,
        dayLimit,
        90_000,
      );
      if (!result.allowed) return { ok: false, reason: 'quota', retryAfter: result.resetSeconds };
    }

    const touch = sqlTouchApiKey(row.id, nowDateTime());
    void db.execute(touch.sql, touch.params).catch(() => undefined);

    const permissions = parseScopes(row.scopes);
    return {
      ok: true,
      keyId: row.id,
      keyName: row.name,
      user: {
        id: 0,
        username: `apikey:${row.name}`,
        name: row.name,
        email: null,
        roles: ['api-key'],
        permissions,
        isSuperAdmin: false,
      },
    };
  }

  async remove(id: number): Promise<void> {
    const result = await db.execute(sqlDeleteApiKey(id).sql, [id]);
    if (result.affectedRows === 0) throw notFound('API Key 不存在');
  }
}

export const apiKeyService = new ApiKeyService();
