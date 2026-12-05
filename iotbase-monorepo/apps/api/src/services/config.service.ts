import { nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlSelectConfigByKey,
  sqlSelectConfigs,
  sqlUpsertConfig,
  type ConfigRow,
} from '../sql/config.sql.js';
import { badRequest, notFound } from '../utils/errors.js';

export interface SystemConfigItem {
  key: string;
  value: unknown;
  description: string | null;
  updatedAt: string;
}

const KEY_RE = /^[a-z][a-z0-9_.]{1,63}$/;

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

function toItem(row: ConfigRow): SystemConfigItem {
  return {
    key: row.config_key,
    value: parseJson(row.config_value, null),
    description: row.description,
    updatedAt: row.updated_at,
  };
}

class ConfigService {
  async list(): Promise<SystemConfigItem[]> {
    const rows = await db.rows<ConfigRow>(sqlSelectConfigs().sql);
    return rows.map(toItem);
  }

  async get(key: string): Promise<SystemConfigItem> {
    const row = await db.first<ConfigRow>(...toArgs(sqlSelectConfigByKey(key)));
    if (!row) throw notFound('配置项不存在');
    return toItem(row);
  }

  async update(
    key: string,
    value: unknown,
    description?: string | null,
  ): Promise<SystemConfigItem> {
    if (!KEY_RE.test(key)) throw badRequest('配置键不合法');
    if (value === undefined) throw badRequest('配置值不能为空');
    const serialized = JSON.stringify(value);
    if (serialized && serialized.length > 4096) throw badRequest('配置值过大');
    const fragment = sqlUpsertConfig(key, value, description, nowDateTime());
    await db.execute(fragment.sql, fragment.params);
    return this.get(key);
  }

  /** 读取配置值，缺失时返回默认值 */
  async getValue<T>(key: string, fallback: T): Promise<T> {
    const row = await db.first<ConfigRow>(...toArgs(sqlSelectConfigByKey(key)));
    return row ? parseJson<T>(row.config_value, fallback) : fallback;
  }
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

export const configService = new ConfigService();
