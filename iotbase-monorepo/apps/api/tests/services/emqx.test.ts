import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceItem, ProductDetail } from '@iotbase/types';

vi.mock('../../src/services/device.service.js', () => ({
  deviceService: { authenticateDevice: vi.fn() },
}));
vi.mock('../../src/services/product.service.js', () => ({
  productService: { get: vi.fn() },
}));

import { deviceService } from '../../src/services/device.service.js';
import { productService } from '../../src/services/product.service.js';
import { authenticateEmqxClient, authorizeEmqxTopic } from '../../src/services/emqx.service.js';

const mockedAuthDevice = vi.mocked(deviceService.authenticateDevice);
const mockedGetProduct = vi.mocked(productService.get);

const device: DeviceItem = {
  id: 1,
  productId: 10,
  productKey: 'PK12345678',
  productName: '温湿度传感器',
  deviceId: 'aabbccdd00112233',
  deviceName: '设备1',
  status: 'offline',
  tags: [],
  remark: null,
  firmwareVersion: null,
  lastSeenAt: null,
  createdAt: '2026-12-05 10:00:00',
  updatedAt: '2026-12-05 10:00:00',
};

const product = { status: 'published' } as ProductDetail;

describe('authorizeEmqxTopic', () => {
  it('设备只能访问自己 productKey + deviceId 下的 thing 主题', () => {
    const base = { clientid: device.deviceId, username: device.productKey };
    expect(
      authorizeEmqxTopic({
        ...base,
        topic: `iot/${device.productKey}/${device.deviceId}/thing/property/post`,
        action: 'publish',
      }),
    ).toBe(true);
    expect(
      authorizeEmqxTopic({
        ...base,
        topic: `iot/${device.productKey}/${device.deviceId}/thing/service/reboot/call`,
        action: 'subscribe',
      }),
    ).toBe(true);
    expect(
      authorizeEmqxTopic({
        ...base,
        topic: `iot/${device.productKey}/otherdevice/thing/property/post`,
        action: 'publish',
      }),
    ).toBe(false);
    expect(
      authorizeEmqxTopic({ ...base, topic: '$SYS/brokers', action: 'subscribe' }),
    ).toBe(false);
  });

  it('服务账号放行全部主题', () => {
    expect(
      authorizeEmqxTopic({
        clientid: 'iotbase-api-1234',
        username: 'iotbase-service',
        topic: 'iot/anything/anything/thing/property/post',
        action: 'subscribe',
      }),
    ).toBe(true);
  });
});

describe('authenticateEmqxClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('服务账号通过并标记超管', async () => {
    const result = await authenticateEmqxClient({
      clientid: 'iotbase-api-1',
      username: 'iotbase-service',
      password: 'iotbase-service-secret',
    });
    expect(result).toEqual({ allow: true, isSuperuser: true });
  });

  it('一机一密校验通过的设备放行', async () => {
    mockedAuthDevice.mockResolvedValue(device);
    mockedGetProduct.mockResolvedValue(product);
    const result = await authenticateEmqxClient({
      clientid: device.deviceId,
      username: device.productKey,
      password: 'secret',
    });
    expect(result.allow).toBe(true);
    expect(result.isSuperuser).toBe(false);
  });

  it('ProductKey 不匹配、产品停用、设备不存在时拒绝', async () => {
    mockedAuthDevice.mockResolvedValue(device);
    mockedGetProduct.mockResolvedValue(product);
    expect(
      (
        await authenticateEmqxClient({
          clientid: device.deviceId,
          username: 'WRONGKEY1234',
          password: 'secret',
        })
      ).allow,
    ).toBe(false);

    mockedGetProduct.mockResolvedValue({ status: 'disabled' } as ProductDetail);
    expect(
      (
        await authenticateEmqxClient({
          clientid: device.deviceId,
          username: device.productKey,
          password: 'secret',
        })
      ).allow,
    ).toBe(false);

    mockedAuthDevice.mockResolvedValue(null);
    expect(
      (
        await authenticateEmqxClient({
          clientid: device.deviceId,
          username: device.productKey,
          password: 'secret',
        })
      ).allow,
    ).toBe(false);
  });
});
