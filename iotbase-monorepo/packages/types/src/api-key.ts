/** 开放 API Key 可授予的权限范围（以只读与设备运维为主） */
export const API_KEY_SCOPES = [
  'dashboard:view',
  'product:view',
  'device:view',
  'device:command',
  'telemetry:view',
  'telemetry:import',
  'alarm:view',
  'alarm:manage',
  'scene:view',
  'scene:manage',
  'ota:view',
  'report:view',
  'webhook:view',
  'resource:view',
] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export interface ApiKeyItem {
  id: number;
  name: string;
  keyPrefix: string;
  scopes: ApiKeyScope[];
  /** 每分钟调用上限；0 表示不限 */
  ratePerMinute: number;
  /** 每日调用上限；0 表示不限 */
  ratePerDay: number;
  enabled: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface ApiKeyCreateInput {
  name: string;
  scopes: ApiKeyScope[];
  ratePerMinute?: number;
  ratePerDay?: number;
  expiresInDays?: number;
}
