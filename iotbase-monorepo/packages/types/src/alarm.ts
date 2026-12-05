import type { AlarmLevel, AlarmRuleType, AlarmStatus } from './enums.js';

export const ThresholdOperator = {
  GT: '>',
  GTE: '>=',
  LT: '<',
  LTE: '<=',
  EQ: '=',
  NE: '!=',
} as const;
export type ThresholdOperator = (typeof ThresholdOperator)[keyof typeof ThresholdOperator];

export interface AlarmRuleItem {
  id: number;
  name: string;
  ruleType: AlarmRuleType;
  level: AlarmLevel;
  enabled: boolean;
  productId: number | null;
  productName: string | null;
  devicePk: number | null;
  deviceName: string | null;
  identifier: string | null;
  operator: ThresholdOperator | null;
  threshold: number | null;
  eventLevelFilter: string | null;
  silenceMinutes: number;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AlarmRuleInput {
  name: string;
  ruleType: AlarmRuleType;
  level: AlarmLevel;
  enabled?: boolean;
  productId?: number | null;
  devicePk?: number | null;
  identifier?: string | null;
  operator?: ThresholdOperator | null;
  threshold?: number | null;
  eventLevelFilter?: string | null;
  silenceMinutes?: number;
  description?: string | null;
}

export interface AlarmRecordItem {
  id: number;
  ruleId: number;
  ruleName: string;
  ruleType: AlarmRuleType;
  devicePk: number;
  deviceId: string;
  deviceName: string;
  productKey: string;
  level: AlarmLevel;
  status: AlarmStatus;
  content: string;
  value: number | null;
  detail: unknown;
  firstAt: string;
  lastAt: string;
  count: number;
  acknowledgedAt: string | null;
  clearedAt: string | null;
  autoCleared: boolean;
  createdAt: string;
}

export interface AlarmTrendPoint {
  /** YYYY-MM-DD（北京时间） */
  date: string;
  total: number;
}

export interface AlarmStats {
  active: number;
  acknowledged: number;
  cleared: number;
  total: number;
  byLevel: Record<AlarmLevel, number>;
  /** 近 7 天新增告警数（含今天） */
  trend: AlarmTrendPoint[];
}

/** 告警通知渠道类型 */
export const NotifyChannelType = {
  GENERIC: 'generic',
  WECOM: 'wecom',
  DINGTALK: 'dingtalk',
  FEISHU: 'feishu',
} as const;
export type NotifyChannelType = (typeof NotifyChannelType)[keyof typeof NotifyChannelType];

export interface NotifyChannelItem {
  id: number;
  name: string;
  channelType: NotifyChannelType;
  webhookUrl: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotifyChannelInput {
  name: string;
  channelType: NotifyChannelType;
  webhookUrl: string;
  enabled?: boolean;
}
