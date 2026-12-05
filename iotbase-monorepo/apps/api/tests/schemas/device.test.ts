import { describe, expect, it } from 'vitest';
import {
  createDeviceSchema,
  batchCreateDeviceSchema,
  deviceStatusEnum,
} from '../../src/schemas/device.schema.js';

describe('device schemas', () => {
  it('注册设备必填产品与名称', () => {
    expect(createDeviceSchema.safeParse({ productId: 1, deviceName: '传感器-01' }).success).toBe(
      true,
    );
    expect(createDeviceSchema.safeParse({ deviceName: '传感器-01' }).success).toBe(false);
    expect(createDeviceSchema.safeParse({ productId: 0, deviceName: 'x' }).success).toBe(false);
    expect(createDeviceSchema.safeParse({ productId: 1, deviceName: '' }).success).toBe(false);
  });

  it('标签数量与长度受限', () => {
    expect(
      createDeviceSchema.safeParse({
        productId: 1,
        deviceName: 'x',
        tags: ['车间A', '产线1'],
      }).success,
    ).toBe(true);
    expect(
      createDeviceSchema.safeParse({
        productId: 1,
        deviceName: 'x',
        tags: Array.from({ length: 21 }, (_, index) => `tag${index}`),
      }).success,
    ).toBe(false);
  });

  it('批量注册数量上限 50', () => {
    expect(batchCreateDeviceSchema.safeParse({ productId: 1, count: 50 }).success).toBe(true);
    expect(batchCreateDeviceSchema.safeParse({ productId: 1, count: 51 }).success).toBe(false);
  });

  it('设备状态枚举', () => {
    expect(deviceStatusEnum.safeParse('online').success).toBe(true);
    expect(deviceStatusEnum.safeParse('deleted').success).toBe(false);
  });
});
