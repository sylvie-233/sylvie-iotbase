import { createHash, randomBytes } from 'node:crypto';
import type { AiApiKeyCreateInput, AiApiKeyItem } from '@iotbase/types';
import { formatDateTime, nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlDeleteAiApiKey,
  sqlInsertAiApiKey,
  sqlSelectAiApiKeyByHash,
  sqlSelectAiApiKeys,
  sqlTouchAiApiKey,
  type AiApiKeyRow,
} from '../sql/ai.sql.js';
import { badRequest, notFound } from '../utils/errors.js';

export interface AiApiKeyAuth {
  keyId: number;
  keyName: string;
  username: string;
  permissions: string[];
}

function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

function parseScopes(raw: unknown): string[] {
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(raw) ? raw.map(String) : [];
}

function toItem(row: Omit<AiApiKeyRow, 'key_hash'>): AiApiKeyItem {
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.key_prefix,
    scopes: parseScopes(row.scopes),
    enabled: Boolean(row.enabled),
    expiresAt: row.expires_at,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
  };
}

class AiApiKeyService {
  async list(): Promise<AiApiKeyItem[]> {
    const rows = await db.rows<Omit<AiApiKeyRow, 'key_hash'>>(sqlSelectAiApiKeys().sql);
    return rows.map(toItem);
  }

  async create(
    input: AiApiKeyCreateInput,
    operatorId: number,
  ): Promise<{ item: AiApiKeyItem; key: string }> {
    const name = input.name.trim();
    if (!name) throw badRequest('请输入 API Key 名称');
    const key = `iotb_sk_${randomBytes(24).toString('base64url')}`;
    const keyPrefix = key.slice(0, 16);
    const days = Number(input.expiresInDays ?? 0);
    const expiresAt =
      Number.isFinite(days) && days > 0
        ? formatDateTime(new Date(Date.now() + Math.min(365, days) * 86_400_000))
        : null;
    const at = nowDateTime();
    const fragment = sqlInsertAiApiKey({
      name,
      keyPrefix,
      keyHash: hashKey(key),
      scopes: input.scopes ?? [
        'device:view',
        'product:view',
        'telemetry:view',
        'alarm:view',
        'scene:view',
      ],
      enabled: 1,
      expiresAt,
      createdBy: operatorId,
      at,
    });
    const result = await db.execute(fragment.sql, fragment.params);
    const rows = await db.rows<Omit<AiApiKeyRow, 'key_hash'>>(
      'SELECT id, name, key_prefix, scopes, enabled, expires_at, last_used_at, created_at FROM iot_ai_api_key WHERE id = ?',
      [result.insertId],
    );
    const row = rows[0];
    if (!row) throw notFound('API Key 创建失败');
    return { item: toItem(row), key };
  }

  async authenticate(key: string): Promise<AiApiKeyAuth | null> {
    if (!key) return null;
    const lookup = sqlSelectAiApiKeyByHash(hashKey(key));
    const row = await db.first<AiApiKeyRow>(lookup.sql, lookup.params);
    if (!row || !row.enabled) return null;
    if (row.expires_at && row.expires_at < nowDateTime()) return null;
    const touch = sqlTouchAiApiKey(row.id, nowDateTime());
    void db.execute(touch.sql, touch.params).catch(() => undefined);
    return {
      keyId: row.id,
      keyName: row.name,
      username: `mcp:${row.name}`,
      permissions: parseScopes(row.scopes),
    };
  }

  async remove(id: number): Promise<void> {
    const result = await db.execute(sqlDeleteAiApiKey(id).sql, [id]);
    if (result.affectedRows === 0) throw notFound('API Key 不存在');
  }
}

export const aiApiKeyService = new AiApiKeyService();
