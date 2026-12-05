import { createHash, timingSafeEqual } from 'node:crypto';
import type {
  BatchCreateDeviceInput,
  BatchDeviceResult,
  CreateDeviceInput,
  DeviceCredential,
  DeviceItem,
  DeviceShadow,
  Paginated,
  UpdateDeviceInput,
} from '@iotbase/types';
import {
  buildPaginated,
  generateDeviceId,
  generateDeviceSecret,
  normalizePage,
  nowDateTime,
} from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlCountDevices,
  sqlCountDevicesByProduct,
  sqlDeleteDevice,
  sqlDeleteShadow,
  sqlInsertDevice,
  sqlInsertShadow,
  sqlMergeDesired,
  sqlMergeReported,
  sqlSelectDeviceByDeviceId,
  sqlSelectDeviceById,
  sqlSelectDevices,
  sqlSelectShadow,
  sqlUpdateDevice,
  sqlUpdateDeviceSecret,
  sqlUpdateDeviceStatus,
  sqlUpdateDeviceStatusByDeviceId,
  sqlUpdateLastSeen,
  type DeviceRow,
  type DeviceShadowRow,
} from '../sql/device.sql.js';
import { conflict, notFound } from '../utils/errors.js';
import { productService } from './product.service.js';

export interface DeviceListQuery {
  page?: number;
  pageSize?: number;
  keyword?: string;
  productId?: number;
  status?: string;
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

function toDevice(row: DeviceRow): DeviceItem {
  return {
    id: row.id,
    productId: row.product_id,
    productKey: row.product_key,
    productName: row.product_name,
    deviceId: row.device_id,
    deviceName: row.device_name,
    status: row.status as DeviceItem['status'],
    tags: parseJson<string[]>(row.tags, []),
    remark: row.remark,
    firmwareVersion: row.firmware_version,
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toShadow(row: DeviceShadowRow | null): DeviceShadow {
  if (!row) {
    return { desired: {}, reported: {}, version: 0, updatedAt: null };
  }
  return {
    desired: parseJson<Record<string, unknown>>(row.desired, {}),
    reported: parseJson<Record<string, unknown>>(row.reported, {}),
    version: row.version,
    updatedAt: row.updated_at,
  };
}

function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

class DeviceService {
  async list(query: DeviceListQuery): Promise<Paginated<DeviceItem>> {
    const { page, pageSize, offset } = normalizePage(query);
    const filters = {
      keyword: query.keyword,
      productId: query.productId,
      status: query.status,
    };
    const listFragment = sqlSelectDevices(filters, pageSize, offset);
    const countFragment = sqlCountDevices(filters);
    const [rows, countRow] = await Promise.all([
      db.rows<DeviceRow>(listFragment.sql, listFragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    return buildPaginated(rows.map(toDevice), countRow?.total ?? 0, page, pageSize);
  }

  async get(devicePk: number): Promise<DeviceItem> {
    const row = await db.first<DeviceRow>(...toArgs(sqlSelectDeviceById(devicePk)));
    if (!row) throw notFound('设备不存在');
    return toDevice(row);
  }

  async getByDeviceId(deviceId: string): Promise<DeviceItem | null> {
    const row = await db.first<DeviceRow>(...toArgs(sqlSelectDeviceByDeviceId(deviceId)));
    return row ? toDevice(row) : null;
  }

  async create(input: CreateDeviceInput, operatorId: number): Promise<DeviceCredential> {
    const product = await productService.get(input.productId);
    if (product.status === 'disabled') {
      throw conflict('产品已停用，无法注册设备');
    }
    const deviceId = generateDeviceId();
    const secret = generateDeviceSecret();
    const at = nowDateTime();
    const insertFragment = sqlInsertDevice(
      input.productId,
      deviceId,
      input.deviceName,
      hashSecret(secret),
      input.tags ?? [],
      input.remark ?? null,
      operatorId,
      at,
    );
    const devicePk = await db.transaction(async (conn) => {
      const [result] = await conn.query(insertFragment.sql, insertFragment.params);
      const id = (result as { insertId: number }).insertId;
      const shadowFragment = sqlInsertShadow(id, at);
      await conn.query(shadowFragment.sql, shadowFragment.params);
      return id;
    });
    return { device: await this.get(devicePk), secret };
  }

  async batchCreate(
    input: BatchCreateDeviceInput,
    operatorId: number,
  ): Promise<BatchDeviceResult> {
    const count = Math.min(Math.max(Math.floor(input.count), 1), 50);
    const results: DeviceCredential[] = [];
    for (let index = 1; index <= count; index++) {
      const suffix = String(index).padStart(2, '0');
      const name = input.namePrefix
        ? `${input.namePrefix}-${suffix}`
        : `设备-${suffix}`;
      results.push(
        await this.create(
          {
            productId: input.productId,
            deviceName: name,
            tags: [],
            remark: null,
          },
          operatorId,
        ),
      );
    }
    return { devices: results, count: results.length };
  }

  async update(devicePk: number, input: UpdateDeviceInput): Promise<DeviceItem> {
    await this.get(devicePk);
    const fragment = sqlUpdateDevice(devicePk, input, nowDateTime());
    await db.execute(fragment.sql, fragment.params);
    return this.get(devicePk);
  }

  async setStatus(devicePk: number, status: 'inactive' | 'disabled'): Promise<DeviceItem> {
    const device = await this.get(devicePk);
    if (status === 'inactive' && device.status === 'online') {
      throw conflict('设备在线时不能重置为未激活，请等待设备离线');
    }
    const fragment = sqlUpdateDeviceStatus(devicePk, status, nowDateTime());
    await db.execute(fragment.sql, fragment.params);
    return this.get(devicePk);
  }

  async resetSecret(devicePk: number): Promise<DeviceCredential> {
    await this.get(devicePk);
    const secret = generateDeviceSecret();
    const fragment = sqlUpdateDeviceSecret(devicePk, hashSecret(secret), nowDateTime());
    await db.execute(fragment.sql, fragment.params);
    return { device: await this.get(devicePk), secret };
  }

  async remove(devicePk: number): Promise<void> {
    const device = await this.get(devicePk);
    if (device.status === 'online') {
      throw conflict('设备在线，请先停用或等待离线后再删除');
    }
    await db.transaction(async (conn) => {
      const shadowFragment = sqlDeleteShadow(devicePk);
      await conn.query(shadowFragment.sql, shadowFragment.params);
      const deviceFragment = sqlDeleteDevice(devicePk);
      await conn.query(deviceFragment.sql, deviceFragment.params);
    });
  }

  async getShadow(devicePk: number): Promise<DeviceShadow> {
    await this.get(devicePk);
    const row = await db.first<DeviceShadowRow>(...toArgs(sqlSelectShadow(devicePk)));
    return toShadow(row);
  }

  async setDesired(devicePk: number, desired: Record<string, unknown>): Promise<DeviceShadow> {
    await this.get(devicePk);
    const fragment = sqlMergeDesired(devicePk, desired, nowDateTime());
    await db.execute(fragment.sql, fragment.params);
    return this.getShadow(devicePk);
  }

  // ---- 供 MQTT 接入层调用 ----

  /** 校验一机一密凭证 */
  async authenticateDevice(deviceId: string, secret: string): Promise<DeviceItem | null> {
    const row = await db.first<DeviceRow>(...toArgs(sqlSelectDeviceByDeviceId(deviceId)));
    if (!row || row.status === 'disabled') return null;
    const expected = Buffer.from(row.secret_hash, 'hex');
    const actual = Buffer.from(hashSecret(secret), 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    return toDevice(row);
  }

  async markOnline(deviceId: string, ip: string | null): Promise<void> {
    const at = nowDateTime();
    await db.execute(...toArgs(sqlUpdateDeviceStatusByDeviceId(deviceId, 'online', at)));
    const seenFragment = sqlUpdateLastSeen(deviceId, at, ip);
    await db.execute(seenFragment.sql, seenFragment.params);
  }

  async markOffline(deviceId: string): Promise<void> {
    const row = await db.first<DeviceRow>(...toArgs(sqlSelectDeviceByDeviceId(deviceId)));
    if (!row || row.status === 'disabled') return;
    const at = nowDateTime();
    await db.execute(...toArgs(sqlUpdateDeviceStatusByDeviceId(deviceId, 'offline', at)));
    const seenFragment = sqlUpdateLastSeen(deviceId, at, null);
    await db.execute(seenFragment.sql, seenFragment.params);
  }

  async updateLastSeen(deviceId: string, ip: string | null = null): Promise<void> {
    const fragment = sqlUpdateLastSeen(deviceId, nowDateTime(), ip);
    await db.execute(fragment.sql, fragment.params);
  }

  async mergeReported(devicePk: number, reported: Record<string, unknown>): Promise<void> {
    const fragment = sqlMergeReported(devicePk, reported, nowDateTime());
    await db.execute(fragment.sql, fragment.params);
  }

  async countByProduct(productId: number): Promise<number> {
    const fragment = sqlCountDevicesByProduct(productId);
    const result = await db.first<{ total: number }>(fragment.sql, fragment.params);
    return result?.total ?? 0;
  }
}

export const deviceService = new DeviceService();

/** 供后台任务等场景复用设备行映射 */
export function toDeviceItem(row: DeviceRow): DeviceItem {
  return toDevice(row);
}
