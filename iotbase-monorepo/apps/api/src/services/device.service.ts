import { createHash, timingSafeEqual } from 'node:crypto';
import type {
  BatchCreateDeviceInput,
  BatchDeviceResult,
  CreateDeviceInput,
  DeviceCredential,
  DeviceImportFailure,
  DeviceImportResult,
  DeviceImportRow,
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
import { sqlAssignDevicesGroup } from '../sql/device-group.sql.js';
import {
  sqlCountDevices,
  sqlCountDevicesByProduct,
  sqlDeleteDevice,
  sqlDeleteShadow,
  sqlExportDevices,
  sqlInsertDevice,
  sqlInsertShadow,
  sqlMergeDesired,
  sqlMergeReported,
  sqlSelectDeviceByDeviceId,
  sqlSelectDeviceById,
  sqlSelectDevices,
  sqlSelectShadow,
  sqlUpdateDevice,
  sqlUpdateDeviceFirmware,
  sqlUpdateDeviceSecret,
  sqlUpdateDeviceStatus,
  sqlUpdateDeviceStatusByDeviceId,
  sqlUpdateLastSeen,
  type DeviceRow,
  type DeviceShadowRow,
} from '../sql/device.sql.js';
import { conflict, notFound } from '../utils/errors.js';
import { deviceGroupService } from './device-group.service.js';
import { productService } from './product.service.js';

export interface DeviceListQuery {
  page?: number;
  pageSize?: number;
  keyword?: string;
  productId?: number;
  status?: string;
  /** -1 表示未分组 */
  groupId?: number;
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
    groupId: row.group_id,
    groupName: row.group_name,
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
      groupId: query.groupId,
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

  private async validateGroup(groupId: number | null | undefined): Promise<void> {
    if (groupId === undefined || groupId === null) return;
    await deviceGroupService.get(groupId);
  }

  async create(input: CreateDeviceInput, operatorId: number): Promise<DeviceCredential> {
    const product = await productService.get(input.productId);
    if (product.status === 'disabled') {
      throw conflict('产品已停用，无法注册设备');
    }
    await this.validateGroup(input.groupId);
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
      input.groupId ?? null,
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

  async batchCreate(input: BatchCreateDeviceInput, operatorId: number): Promise<BatchDeviceResult> {
    const count = Math.min(Math.max(Math.floor(input.count), 1), 50);
    const results: DeviceCredential[] = [];
    for (let index = 1; index <= count; index++) {
      const suffix = String(index).padStart(2, '0');
      const name = input.namePrefix ? `${input.namePrefix}-${suffix}` : `设备-${suffix}`;
      results.push(
        await this.create(
          {
            productId: input.productId,
            deviceName: name,
            tags: [],
            remark: null,
            groupId: input.groupId ?? null,
          },
          operatorId,
        ),
      );
    }
    return { devices: results, count: results.length };
  }

  async update(devicePk: number, input: UpdateDeviceInput): Promise<DeviceItem> {
    await this.get(devicePk);
    if (input.groupId !== undefined) await this.validateGroup(input.groupId);
    const fragment = sqlUpdateDevice(devicePk, input, nowDateTime());
    await db.execute(fragment.sql, fragment.params);
    return this.get(devicePk);
  }

  /** 批量设置设备分组；groupId 为 null 表示移出分组 */
  async assignGroup(deviceIds: number[], groupId: number | null): Promise<number> {
    const ids = [...new Set(deviceIds)].slice(0, 500);
    if (ids.length === 0) return 0;
    await this.validateGroup(groupId);
    const fragment = sqlAssignDevicesGroup(ids, groupId, nowDateTime());
    const result = await db.execute(fragment.sql, fragment.params);
    return result.affectedRows;
  }

  /** 导出设备清单（最多 5000 条） */
  async exportDevices(query: DeviceListQuery): Promise<DeviceItem[]> {
    const fragment = sqlExportDevices({
      keyword: query.keyword,
      productId: query.productId,
      status: query.status,
      groupId: query.groupId,
    });
    const rows = await db.rows<DeviceRow>(fragment.sql, fragment.params);
    return rows.map(toDevice);
  }

  /**
   * CSV 导入：逐行创建，单行失败不影响其他行。
   * 返回一次性密钥与失败明细，调用方必须提示用户立即保存凭据。
   */
  async importDevices(rows: DeviceImportRow[], operatorId: number): Promise<DeviceImportResult> {
    const groups = await deviceGroupService.list();
    const groupByName = new Map(groups.map((group) => [group.name.toLowerCase(), group.id]));
    const productCache = new Map<string, { id: number; name: string; status: string } | null>();
    const credentials: DeviceCredential[] = [];
    const failures: DeviceImportFailure[] = [];

    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index]!;
      const rowNo = index + 1;
      const deviceName = row.deviceName?.trim() ?? '';
      try {
        if (!deviceName) throw new Error('设备名称不能为空');
        const productKey = row.productKey?.trim().toUpperCase() ?? '';
        if (!productKey) throw new Error('ProductKey 不能为空');

        let product = productCache.get(productKey);
        if (product === undefined) {
          product = await productService.getBriefByKey(productKey);
          productCache.set(productKey, product);
        }
        if (!product) throw new Error(`ProductKey 不存在：${productKey}`);
        if (product.status === 'disabled') throw new Error(`产品已停用：${product.name}`);

        let groupId: number | null = null;
        const groupName = row.groupName?.trim();
        if (groupName) {
          const found = groupByName.get(groupName.toLowerCase());
          if (!found) throw new Error(`分组不存在：${groupName}`);
          groupId = found;
        }

        const tags = (row.tags ?? [])
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 20);

        credentials.push(
          await this.create(
            {
              productId: product.id,
              deviceName,
              tags,
              remark: null,
              groupId,
            },
            operatorId,
          ),
        );
      } catch (error) {
        failures.push({
          row: rowNo,
          deviceName,
          reason: error instanceof Error ? error.message : '创建失败',
        });
      }
    }

    return {
      created: credentials.length,
      failures,
      devices: credentials,
    };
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

  /** OTA 成功后更新设备固件版本 */
  async updateFirmwareVersion(deviceId: string, version: string): Promise<void> {
    const fragment = sqlUpdateDeviceFirmware(deviceId, version, nowDateTime());
    await db.execute(fragment.sql, fragment.params);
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
