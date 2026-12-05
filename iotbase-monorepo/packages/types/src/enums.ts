/** 产品状态 */
export const ProductStatus = {
  DEV: 'dev',
  PUBLISHED: 'published',
  DISABLED: 'disabled',
} as const;
export type ProductStatus = (typeof ProductStatus)[keyof typeof ProductStatus];

/** 设备生命周期状态 */
export const DeviceStatus = {
  /** 已注册未激活（尚未首次连接） */
  INACTIVE: 'inactive',
  ONLINE: 'online',
  OFFLINE: 'offline',
  DISABLED: 'disabled',
} as const;
export type DeviceStatus = (typeof DeviceStatus)[keyof typeof DeviceStatus];

/** 物模型数据类型 */
export const DataType = {
  INT: 'int',
  FLOAT: 'float',
  DOUBLE: 'double',
  BOOL: 'bool',
  TEXT: 'text',
  DATE: 'date',
  /** 结构体（JSON） */
  STRUCT: 'struct',
  ARRAY: 'array',
} as const;
export type DataType = (typeof DataType)[keyof typeof DataType];

/** 物模型元素类型（属性 / 服务 / 事件） */
export const ThingKind = {
  PROPERTY: 'property',
  SERVICE: 'service',
  EVENT: 'event',
} as const;
export type ThingKind = (typeof ThingKind)[keyof typeof ThingKind];

/** 属性读写模式 */
export const AccessMode = {
  R: 'r',
  RW: 'rw',
} as const;
export type AccessMode = (typeof AccessMode)[keyof typeof AccessMode];

/** 事件级别（物模型定义） */
export const EventLevel = {
  INFO: 'info',
  WARN: 'warn',
  ERROR: 'error',
} as const;
export type EventLevel = (typeof EventLevel)[keyof typeof EventLevel];

/** 告警级别 */
export const AlarmLevel = {
  CRITICAL: 'critical',
  MAJOR: 'major',
  MINOR: 'minor',
  INFO: 'info',
} as const;
export type AlarmLevel = (typeof AlarmLevel)[keyof typeof AlarmLevel];

/** 告警状态 */
export const AlarmStatus = {
  ACTIVE: 'active',
  ACKNOWLEDGED: 'acknowledged',
  CLEARED: 'cleared',
} as const;
export type AlarmStatus = (typeof AlarmStatus)[keyof typeof AlarmStatus];

/** 告警规则类型 */
export const AlarmRuleType = {
  THRESHOLD: 'threshold',
  EVENT: 'event',
  OFFLINE: 'offline',
} as const;
export type AlarmRuleType = (typeof AlarmRuleType)[keyof typeof AlarmRuleType];

/** 指令（服务调用）状态 */
export const CommandStatus = {
  PENDING: 'pending',
  SENT: 'sent',
  SUCCESS: 'success',
  FAILED: 'failed',
  TIMEOUT: 'timeout',
} as const;
export type CommandStatus = (typeof CommandStatus)[keyof typeof CommandStatus];

/** 消息类型（上行 / 下行） */
export const MessageType = {
  PROPERTY_POST: 'property.post',
  PROPERTY_SET: 'property.set',
  EVENT_POST: 'event.post',
  SERVICE_CALL: 'service.call',
  SERVICE_REPLY: 'service.reply',
} as const;
export type MessageType = (typeof MessageType)[keyof typeof MessageType];
