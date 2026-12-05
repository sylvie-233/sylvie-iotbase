import { describe, expect, it } from 'vitest';
import {
  createProductSchema,
  thingModelSchema,
  thingPropertySchema,
} from '../../src/schemas/product.schema.js';

describe('product schemas', () => {
  it('校验 ProductKey 格式', () => {
    expect(createProductSchema.safeParse({ name: '传感器' }).success).toBe(true);
    expect(
      createProductSchema.safeParse({ name: '传感器', productKey: 'ABCD1234' }).success,
    ).toBe(true);
    expect(createProductSchema.safeParse({ name: '传感器', productKey: 'abc' }).success).toBe(
      false,
    );
    expect(createProductSchema.safeParse({ name: '' }).success).toBe(false);
  });

  it('校验物模型标识符规则', () => {
    const base = {
      identifier: 'temperature',
      name: '温度',
      dataType: 'double',
      accessMode: 'r',
    };
    expect(thingPropertySchema.safeParse(base).success).toBe(true);
    expect(thingPropertySchema.safeParse({ ...base, identifier: '1abc' }).success).toBe(false);
    expect(thingPropertySchema.safeParse({ ...base, identifier: 'temp-value' }).success).toBe(
      false,
    );
    expect(thingPropertySchema.safeParse({ ...base, dataType: 'string' }).success).toBe(false);
  });

  it('物模型默认空集合', () => {
    const result = thingModelSchema.parse({});
    expect(result).toEqual({ properties: [], services: [], events: [] });
  });
});
