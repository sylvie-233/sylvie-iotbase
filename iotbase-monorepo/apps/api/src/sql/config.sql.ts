import type { SqlFragment } from '@iotbase/db';

export interface ConfigRow {
  config_key: string;
  config_value: unknown;
  description: string | null;
  updated_at: string;
}

export const sqlSelectConfigs = (): SqlFragment => ({
  sql: 'SELECT * FROM sys_config ORDER BY config_key ASC',
  params: [],
});

export const sqlSelectConfigByKey = (key: string): SqlFragment => ({
  sql: 'SELECT * FROM sys_config WHERE config_key = ? LIMIT 1',
  params: [key],
});

export const sqlUpsertConfig = (
  key: string,
  value: unknown,
  description: string | null | undefined,
  at: string,
): SqlFragment => ({
  sql: `INSERT INTO sys_config (config_key, config_value, description, updated_at)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE config_value = ?, description = COALESCE(?, description), updated_at = ?`,
  params: [
    key,
    JSON.stringify(value),
    description ?? null,
    at,
    JSON.stringify(value),
    description ?? null,
    at,
  ],
});
