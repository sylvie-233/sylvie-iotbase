import { describe, expect, it } from 'vitest';
import {
  commandListQuerySchema,
  propertySetCommandSchema,
  serviceCommandSchema,
} from '../../src/schemas/command.schema.js';

describe('command schemas', () => {
  it('服务调用需要合法标识符，params 默认空对象', () => {
    const parsed = serviceCommandSchema.parse({ serviceId: 'set_interval' });
    expect(parsed.params).toEqual({});
    expect(serviceCommandSchema.safeParse({ serviceId: '1bad' }).success).toBe(false);
    expect(
      serviceCommandSchema.safeParse({ serviceId: 'ok', params: { interval: 30 } }).success,
    ).toBe(true);
  });

  it('属性设置至少包含一个属性', () => {
    expect(propertySetCommandSchema.safeParse({ params: { report_interval: 60 } }).success).toBe(
      true,
    );
    expect(propertySetCommandSchema.safeParse({ params: {} }).success).toBe(false);
  });

  it('指令状态过滤枚举', () => {
    expect(commandListQuerySchema.safeParse({ status: 'success' }).success).toBe(true);
    expect(commandListQuerySchema.safeParse({ status: 'unknown' }).success).toBe(false);
  });
});
