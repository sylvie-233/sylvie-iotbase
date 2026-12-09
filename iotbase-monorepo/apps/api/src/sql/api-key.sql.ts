import type { SqlFragment } from '@iotbase/db';

export interface ApiKeyRow {
  id: number;
  name: string;
  key_prefix: string;
  key_hash: string;
  scopes: unknown;
  rate_per_minute: number;
  rate_per_day: number;
  enabled: number;
  expires_at: string | null;
  last_used_at: string | null;
  created_by: number | null;
  created_at: string;
}

export const sqlSelectApiKeys = (): SqlFragment => ({
  sql: `SELECT id, name, key_prefix, key_hash, scopes, rate_per_minute, rate_per_day,
               enabled, expires_at, last_used_at, created_by, created_at
        FROM sys_api_key ORDER BY created_at DESC, id DESC`,
  params: [],
});

export const sqlSelectApiKeyByHash = (hash: string): SqlFragment => ({
  sql: 'SELECT * FROM sys_api_key WHERE key_hash = ?',
  params: [hash],
});

export const sqlInsertApiKey = (input: {
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: string[];
  ratePerMinute: number;
  ratePerDay: number;
  expiresAt: string | null;
  createdBy: number;
  at: string;
}): SqlFragment => ({
  sql: `INSERT INTO sys_api_key
        (name, key_prefix, key_hash, scopes, rate_per_minute, rate_per_day, enabled, expires_at, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
  params: [
    input.name,
    input.keyPrefix,
    input.keyHash,
    JSON.stringify(input.scopes),
    input.ratePerMinute,
    input.ratePerDay,
    input.expiresAt,
    input.createdBy,
    input.at,
  ],
});

export const sqlDeleteApiKey = (id: number): SqlFragment => ({
  sql: 'DELETE FROM sys_api_key WHERE id = ?',
  params: [id],
});

export const sqlTouchApiKey = (id: number, at: string): SqlFragment => ({
  sql: 'UPDATE sys_api_key SET last_used_at = ? WHERE id = ?',
  params: [at, id],
});
