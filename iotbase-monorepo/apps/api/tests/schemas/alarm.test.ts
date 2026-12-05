import { describe, expect, it } from 'vitest';
import {
  alarmRecordQuerySchema,
  alarmRuleInputSchema,
} from '../../src/schemas/alarm.schema.js';

describe('alarm schemas', () => {
  it('阈值规则字段校验', () => {
    const base = {
      name: '高温告警',
      ruleType: 'threshold',
      level: 'major',
      productId: 1,
      identifier: 'temperature',
      operator: '>',
      threshold: 80,
    };
    expect(alarmRuleInputSchema.safeParse(base).success).toBe(true);
    expect(
      alarmRuleInputSchema.safeParse({ ...base, operator: '==' }).success,
    ).toBe(false);
    expect(alarmRuleInputSchema.safeParse({ ...base, level: 'urgent' }).success).toBe(false);
    expect(alarmRuleInputSchema.safeParse({ ...base, ruleType: 'cron' }).success).toBe(false);
  });

  it('事件 / 离线规则字段', () => {
    expect(
      alarmRuleInputSchema.safeParse({
        name: '事件告警',
        ruleType: 'event',
        level: 'critical',
        productId: 1,
        identifier: 'high_temperature',
        eventLevelFilter: 'warn',
      }).success,
    ).toBe(true);
    expect(
      alarmRuleInputSchema.safeParse({
        name: '离线告警',
        ruleType: 'offline',
        level: 'minor',
        productId: null,
        devicePk: null,
      }).success,
    ).toBe(true);
  });

  it('告警列表查询枚举', () => {
    expect(alarmRecordQuerySchema.safeParse({ status: 'active', level: 'major' }).success).toBe(
      true,
    );
    expect(alarmRecordQuerySchema.safeParse({ status: 'open' }).success).toBe(false);
  });
});
