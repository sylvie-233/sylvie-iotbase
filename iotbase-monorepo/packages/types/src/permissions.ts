/** 权限点编码（与 sys_permission.code 一致） */
export const Permissions = {
  DASHBOARD_VIEW: 'dashboard:view',

  PRODUCT_VIEW: 'product:view',
  PRODUCT_CREATE: 'product:create',
  PRODUCT_UPDATE: 'product:update',
  PRODUCT_DELETE: 'product:delete',

  DEVICE_VIEW: 'device:view',
  DEVICE_CREATE: 'device:create',
  DEVICE_UPDATE: 'device:update',
  DEVICE_DELETE: 'device:delete',
  DEVICE_COMMAND: 'device:command',

  SCENE_VIEW: 'scene:view',
  SCENE_MANAGE: 'scene:manage',

  RESOURCE_VIEW: 'resource:view',
  RESOURCE_MANAGE: 'resource:manage',

  OTA_VIEW: 'ota:view',
  OTA_MANAGE: 'ota:manage',

  AI_VIEW: 'ai:view',
  AI_CHAT: 'ai:chat',
  AI_MANAGE: 'ai:manage',

  TELEMETRY_VIEW: 'telemetry:view',
  TELEMETRY_IMPORT: 'telemetry:import',

  REPORT_VIEW: 'report:view',

  WEBHOOK_VIEW: 'webhook:view',
  WEBHOOK_MANAGE: 'webhook:manage',

  APIKEY_VIEW: 'apikey:view',
  APIKEY_MANAGE: 'apikey:manage',

  ALARM_VIEW: 'alarm:view',
  ALARM_MANAGE: 'alarm:manage',

  USER_VIEW: 'user:view',
  USER_MANAGE: 'user:manage',
  ROLE_MANAGE: 'role:manage',
  AUDIT_VIEW: 'audit:view',
  SYSTEM_MANAGE: 'system:manage',
} as const;

export type PermissionCode = (typeof Permissions)[keyof typeof Permissions];
