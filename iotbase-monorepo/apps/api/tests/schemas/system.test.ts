import { describe, expect, it } from 'vitest';
import { configKeyParamSchema, configUpdateSchema } from '../../src/schemas/system.schema.js';

describe('system config schemas', () => {
  it('配置键格式校验', () => {
    expect(configKeyParamSchema.safeParse({ key: 'platform.name' }).success).toBe(true);
    expect(configKeyParamSchema.safeParse({ key: 'BadKey' }).success).toBe(false);
    expect(configKeyParamSchema.safeParse({ key: '.leading' }).success).toBe(false);
  });

  it('配置值支持任意 JSON 并提示描述长度', () => {
    expect(configUpdateSchema.safeParse({ value: { a: 1 } }).success).toBe(true);
    expect(configUpdateSchema.safeParse({ value: 30 }).success).toBe(true);
    expect(
      configUpdateSchema.safeParse({ value: 'x', description: 'a'.repeat(300) }).success,
    ).toBe(false);
  });
});
