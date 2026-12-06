import { nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  SETTING_DEFINITIONS,
  getSettingDefinition,
  settingGroupOrder,
  type SettingDefinition,
  type SettingOption,
  type SettingType,
} from '../config/settings.js';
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
  label: string;
  group: string;
  type: SettingType;
  defaultValue: unknown;
  options?: SettingOption[];
  min?: number;
  max?: number;
}

export interface BrandingInfo {
  platformName: string;
  shortName: string;
  tagline: string;
  loginNotice: string;
  broker: string;
  telemetryDefaultRange: string;
  features: {
    emulator: boolean;
  };
}

const KEY_RE = /^[a-z][a-z0-9_.]{1,63}$/;

const DEFINITION_ORDER = new Map(SETTING_DEFINITIONS.map((item, index) => [item.key, index]));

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
  const definition = getSettingDefinition(row.config_key);
  return {
    key: row.config_key,
    value: parseJson(row.config_value, null),
    description: row.description ?? definition?.description ?? null,
    updatedAt: row.updated_at,
    label: definition?.label ?? row.config_key,
    group: definition?.group ?? 'advanced',
    type: definition?.type ?? 'json',
    defaultValue: definition?.defaultValue ?? null,
    options: definition?.options,
    min: definition?.min,
    max: definition?.max,
  };
}

function defaultItem(definition: SettingDefinition): SystemConfigItem {
  return {
    key: definition.key,
    value: definition.defaultValue,
    description: definition.description,
    updatedAt: '',
    label: definition.label,
    group: definition.group,
    type: definition.type,
    defaultValue: definition.defaultValue,
    options: definition.options,
    min: definition.min,
    max: definition.max,
  };
}

function assertValue(definition: SettingDefinition, value: unknown): void {
  if (definition.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw badRequest(`${definition.label} 必须是数字`);
    }
    if (definition.min !== undefined && value < definition.min) {
      throw badRequest(`${definition.label} 不能小于 ${definition.min}`);
    }
    if (definition.max !== undefined && value > definition.max) {
      throw badRequest(`${definition.label} 不能大于 ${definition.max}`);
    }
    return;
  }
  if (definition.type === 'boolean') {
    if (typeof value !== 'boolean') throw badRequest(`${definition.label} 必须是布尔值`);
    return;
  }
  if (definition.type === 'select') {
    if (!definition.options?.some((option) => option.value === value)) {
      throw badRequest(`${definition.label} 取值不合法`);
    }
    return;
  }
  if (definition.type === 'string' && typeof value !== 'string') {
    throw badRequest(`${definition.label} 必须是字符串`);
  }
}

class ConfigService {
  async list(): Promise<SystemConfigItem[]> {
    const rows = await db.rows<ConfigRow>(sqlSelectConfigs().sql);
    const byKey = new Map(rows.map((row) => [row.config_key, row]));
    const items: SystemConfigItem[] = [];

    // 先输出注册表中的定义（数据库缺失时使用默认值），再追加用户自定义键
    for (const definition of SETTING_DEFINITIONS) {
      const row = byKey.get(definition.key);
      items.push(row ? toItem(row) : defaultItem(definition));
      byKey.delete(definition.key);
    }
    for (const row of byKey.values()) items.push(toItem(row));

    return items.sort((a, b) => {
      const groupDiff = settingGroupOrder(a.group) - settingGroupOrder(b.group);
      if (groupDiff !== 0) return groupDiff;
      const orderDiff =
        (DEFINITION_ORDER.get(a.key) ?? Number.MAX_SAFE_INTEGER) -
        (DEFINITION_ORDER.get(b.key) ?? Number.MAX_SAFE_INTEGER);
      if (orderDiff !== 0) return orderDiff;
      return a.key.localeCompare(b.key);
    });
  }

  async get(key: string): Promise<SystemConfigItem> {
    const row = await db.first<ConfigRow>(...toArgs(sqlSelectConfigByKey(key)));
    if (row) return toItem(row);
    const definition = getSettingDefinition(key);
    if (!definition) throw notFound('配置项不存在');
    return defaultItem(definition);
  }

  async update(
    key: string,
    value: unknown,
    description?: string | null,
  ): Promise<SystemConfigItem> {
    if (!KEY_RE.test(key)) throw badRequest('配置键不合法');
    if (value === undefined) throw badRequest('配置值不能为空');
    const definition = getSettingDefinition(key);
    if (definition) assertValue(definition, value);
    const serialized = JSON.stringify(value);
    if (serialized && serialized.length > 4096) throw badRequest('配置值过大');
    const fragment = sqlUpsertConfig(key, value, description, nowDateTime());
    await db.execute(fragment.sql, fragment.params);
    return this.get(key);
  }

  /** 读取配置值，缺失时返回默认值 */
  async getValue<T>(key: string, fallback: T): Promise<T> {
    const row = await db.first<ConfigRow>(...toArgs(sqlSelectConfigByKey(key)));
    if (row) return parseJson<T>(row.config_value, fallback);
    const definition = getSettingDefinition(key);
    return definition ? (definition.defaultValue as T) : fallback;
  }

  /** 未登录页面（登录页等）可读取的品牌与展示参数 */
  async getBranding(): Promise<BrandingInfo> {
    const rows = await db.rows<ConfigRow>(sqlSelectConfigs().sql);
    const values = new Map(rows.map((row) => [row.config_key, parseJson(row.config_value, null)]));
    const read = <T>(key: string, fallback: T): T => {
      const value = values.get(key);
      if (value !== undefined && value !== null) return value as T;
      const definition = getSettingDefinition(key);
      return definition ? (definition.defaultValue as T) : fallback;
    };

    return {
      platformName: String(read('platform.name', 'Sylvie IoTBase')),
      shortName: String(read('platform.short_name', 'iotbase')),
      tagline: String(read('platform.tagline', '物联网基础平台')),
      loginNotice: String(read('platform.login_notice', '')),
      broker: String(read('mqtt.broker', 'mqtt://localhost:1883')),
      telemetryDefaultRange: String(read('telemetry.default_range', '1h')),
      features: {
        emulator: Boolean(read('feature.emulator_enabled', true)),
      },
    };
  }
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

export const configService = new ConfigService();
