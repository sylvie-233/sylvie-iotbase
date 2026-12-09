import type {
  DeviceItem,
  TelemetryImportError,
  TelemetryImportResult,
  ThingProperty,
} from '@iotbase/types';
import { nowDateTime } from '@iotbase/utils';
import { env } from '../config/env.js';
import {
  coerceTelemetryValue,
  insertTelemetryBatch,
  type TelemetryWriteItem,
} from '../tsdb/telemetry.js';
import { parseCsv } from '../utils/csv.js';
import { badRequest } from '../utils/errors.js';
import { moduleLogger } from '../utils/logger.js';
import { deviceService } from './device.service.js';
import { productService } from './product.service.js';

const log = moduleLogger('telemetry-import');

const MAX_ROWS = 20_000;
const MAX_ERRORS = 100;

const HEADER_ALIASES = {
  deviceId: ['deviceid', '设备id', '设备编号'],
  identifier: ['identifier', 'property', '属性', '属性标识符'],
  ts: ['ts', 'timestamp', 'time', '时间', '时间戳'],
  value: ['value', '数值', '值'],
} as const;

type HeaderKey = keyof typeof HEADER_ALIASES;
type ColumnIndex = Record<HeaderKey, number>;

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, '');
}

function columnIndexFromHeader(header: string[]): ColumnIndex | null {
  const normalized = header.map(normalizeHeader);
  const found = {} as ColumnIndex;
  let matched = 0;
  for (const key of Object.keys(HEADER_ALIASES) as HeaderKey[]) {
    const aliases: readonly string[] = HEADER_ALIASES[key];
    const index = normalized.findIndex((column) => aliases.includes(column));
    if (index >= 0) {
      found[key] = index;
      matched += 1;
    }
  }
  return matched > 0 ? found : null;
}

function missingColumns(index: ColumnIndex | null): string[] {
  if (!index) return ['deviceId', 'identifier', 'ts', 'value'];
  return (Object.keys(HEADER_ALIASES) as HeaderKey[]).filter((key) => index[key] === undefined);
}

function parseTimestamp(raw: string): number | null {
  const value = raw.trim();
  if (!value) return null;
  // 秒 / 毫秒时间戳
  if (/^\d{10,13}$/.test(value)) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? (value.length === 10 ? numeric * 1000 : numeric) : null;
  }
  const normalized = value.replace(/\//g, '-').replace(' ', 'T');
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

interface RawRow {
  row: number;
  deviceId: string;
  identifier: string;
  tsText: string;
  value: string;
}

class TelemetryImportService {
  async importCsv(buffer: Buffer): Promise<TelemetryImportResult> {
    const startedAt = nowDateTime();
    const text = buffer.toString('utf8').replace(/^﻿/, '');
    if (!text.trim()) throw badRequest('CSV 文件为空');

    const parsed = parseCsv(text);
    if (parsed.length === 0) throw badRequest('CSV 文件中没有数据');

    const header = parsed[0] ?? [];
    const headerIndex = columnIndexFromHeader(header);
    const missing = missingColumns(headerIndex);
    if (missing.length > 0) {
      throw badRequest(
        `CSV 缺少列：${missing.join('、')}。表头应为 deviceId, identifier, ts, value`,
      );
    }

    const index: ColumnIndex = headerIndex ?? {
      deviceId: 0,
      identifier: 1,
      ts: 2,
      value: 3,
    };
    const dataRows = parsed.slice(headerIndex ? 1 : 0);
    if (dataRows.length === 0) throw badRequest('CSV 中没有数据行');
    if (dataRows.length > MAX_ROWS) {
      throw badRequest(`单次最多导入 ${MAX_ROWS} 行，请拆分文件后重试`);
    }

    const rawRows: RawRow[] = [];
    for (const [indexInData, columns] of dataRows.entries()) {
      const rowNo = indexInData + (headerIndex ? 2 : 1);
      const deviceId = (columns[index.deviceId] ?? '').trim().toLowerCase();
      const identifier = (columns[index.identifier] ?? '').trim();
      const tsText = (columns[index.ts] ?? '').trim();
      const value = (columns[index.value] ?? '').trim();
      if (!deviceId && !identifier && !tsText && !value) continue;
      rawRows.push({ row: rowNo, deviceId, identifier, tsText, value });
    }
    if (rawRows.length === 0) throw badRequest('CSV 中没有有效数据行');

    // 一次性解析涉及的设备与物模型，避免逐行查库
    const uniqueDeviceIds = [...new Set(rawRows.map((row) => row.deviceId).filter(Boolean))];
    const deviceMap = new Map<string, DeviceItem | null>();
    await Promise.all(
      uniqueDeviceIds.map(async (deviceId) => {
        deviceMap.set(deviceId, await deviceService.getByDeviceId(deviceId));
      }),
    );
    const productIds = [
      ...new Set(
        [...deviceMap.values()]
          .filter((device): device is DeviceItem => Boolean(device))
          .map((device) => device.productId),
      ),
    ];
    const propertyMap = new Map<number, Map<string, ThingProperty>>();
    await Promise.all(
      productIds.map(async (productId) => {
        const model = await productService.getThingModel(productId);
        propertyMap.set(
          productId,
          new Map(model.properties.map((property) => [property.identifier, property])),
        );
      }),
    );

    const errors: TelemetryImportError[] = [];
    const items = new Map<string, TelemetryWriteItem>();
    const importedDeviceIds = new Set<string>();
    let duplicates = 0;
    let failedCount = 0;
    const now = Date.now();

    const fail = (row: number, message: string) => {
      failedCount += 1;
      if (errors.length < MAX_ERRORS) errors.push({ row, message });
    };

    for (const row of rawRows) {
      if (!row.deviceId) {
        fail(row.row, 'deviceId 不能为空');
        continue;
      }
      if (!row.identifier) {
        fail(row.row, 'identifier 不能为空');
        continue;
      }
      if (!row.tsText) {
        fail(row.row, 'ts 不能为空');
        continue;
      }
      if (!row.value) {
        fail(row.row, 'value 不能为空');
        continue;
      }

      const device = deviceMap.get(row.deviceId);
      if (!device) {
        fail(row.row, `设备不存在：${row.deviceId}`);
        continue;
      }
      const property = propertyMap.get(device.productId)?.get(row.identifier);
      if (!property) {
        fail(row.row, `设备所属产品没有属性：${row.identifier}`);
        continue;
      }
      const ts = parseTimestamp(row.tsText);
      if (ts === null) {
        fail(row.row, `时间格式无法识别：${row.tsText}`);
        continue;
      }
      if (ts > now + 5 * 60_000) {
        fail(row.row, '时间不能晚于当前时间');
        continue;
      }
      if (ts < now - env.tsdb.keepDays * 24 * 3600_000) {
        fail(row.row, `时间早于时序保留期（${env.tsdb.keepDays} 天）`);
        continue;
      }
      if (!coerceTelemetryValue(property.dataType, row.value)) {
        fail(row.row, `数值与属性类型（${property.dataType}）不匹配`);
        continue;
      }

      const key = `${device.deviceId}\u0000${property.identifier}\u0000${ts}`;
      if (items.has(key)) duplicates += 1;
      items.set(key, {
        deviceId: device.deviceId,
        productKey: device.productKey,
        identifier: property.identifier,
        dataType: property.dataType,
        ts,
        rawValue: row.value,
      });
      importedDeviceIds.add(device.deviceId);
    }

    const list = [...items.values()];
    let imported = 0;
    for (let index = 0; index < list.length; index += 1000) {
      imported += await insertTelemetryBatch(list.slice(index, index + 1000), {
        preserveTimestamp: true,
      });
    }

    const finishedAt = nowDateTime();
    const result: TelemetryImportResult = {
      total: rawRows.length,
      imported,
      failed: failedCount + Math.max(0, items.size - imported),
      duplicates,
      devices: importedDeviceIds.size,
      errors,
      startedAt,
      finishedAt,
    };
    log.info(
      {
        total: result.total,
        imported: result.imported,
        failed: result.failed,
        duplicates,
        devices: result.devices,
      },
      '历史遥测导入完成',
    );
    return result;
  }
}

export const telemetryImportService = new TelemetryImportService();
