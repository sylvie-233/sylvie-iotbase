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

export interface AlarmStats {
  active: number;
  acknowledged: number;
  cleared: number;
  total: number;
  byLevel: Record<AlarmLevel, number>;
}
