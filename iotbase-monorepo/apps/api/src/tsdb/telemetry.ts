import { TsdbError, tsdbIdent, tsdbString } from '@iotbase/tsdb';
import type { TelemetryAggregate, TelemetryPoint, TelemetrySeries } from '@iotbase/types';
import { formatDateTime, formatDateTimeMs, safeIdentifier } from '@iotbase/utils';
import { env } from '../config/env.js';
import { tsdb } from '../clients.js';
import { moduleLogger } from '../utils/logger.js';

const log = moduleLogger('tsdb');

const DB = () => tsdbIdent(env.tsdb.database);

export function telemetryTableName(deviceId: string, identifier: string): string {
  return `t_${safeIdentifier(deviceId, 24)}_${safeIdentifier(identifier, 40)}`.toLowerCase();
}

export function eventTableName(deviceId: string, eventId: string): string {
  return `e_${safeIdentifier(deviceId, 24)}_${safeIdentifier(eventId, 40)}`.toLowerCase();
}

export interface CoercedValue {
  value: number | null;
  strValue: string | null;
  dataType: string;
}

/** 按物模型数据类型归一化数值，返回 (数值列, 字符串列) */
export function coerceTelemetryValue(dataType: string, raw: unknown): CoercedValue | null {
  switch (dataType) {
    case 'int': {
      const value = Number(raw);
      if (!Number.isFinite(value)) return null;
      return { value: Math.trunc(value), strValue: null, dataType: 'int' };
    }
    case 'float':
    case 'double': {
      const value = Number(raw);
      if (!Number.isFinite(value)) return null;
      return { value, strValue: null, dataType: 'double' };
    }
    case 'bool': {
      if (raw === true || raw === 1 || raw === '1' || raw === 'true') {
        return { value: 1, strValue: null, dataType: 'bool' };
      }
      if (raw === false || raw === 0 || raw === '0' || raw === 'false') {
        return { value: 0, strValue: null, dataType: 'bool' };
      }
      return null;
    }
    case 'date': {
      const value = typeof raw === 'number' ? raw : new Date(String(raw)).getTime();
      if (!Number.isFinite(value)) return null;
      return { value: null, strValue: formatDateTimeMs(value), dataType: 'date' };
    }
    case 'struct':
    case 'array': {
      // str_value 列为 NCHAR(256)，超长会导致整条批量 INSERT 失败（同上报的其他属性一起丢失）
      return {
        value: null,
        strValue: JSON.stringify(raw).slice(0, 256),
        dataType,
      };
    }
    default: {
      return {
        value: null,
        strValue: String(raw).slice(0, 256),
        dataType: 'text',
      };
    }
  }
}

export interface TelemetryWriteItem {
  deviceId: string;
  productKey: string;
  identifier: string;
  dataType: string;
  ts: number;
  rawValue: unknown;
}

function normalizeTs(ts: number): string {
  const now = Date.now();
  // 容忍设备时钟偏差：超过 ±7 天的时间戳以服务端时间为准
  const value = Math.abs(ts - now) > 7 * 24 * 3600 * 1000 ? now : ts;
  return formatDateTimeMs(value);
}

/**
 * 批量写入遥测（同一上报的多属性合并为一条 INSERT）。
 * `preserveTimestamp` 用于历史数据回填：不做 ±7 天时钟偏差修正，保留 CSV 原始时间。
 */
export function buildTelemetryInsertStatements(
  items: TelemetryWriteItem[],
  options: { preserveTimestamp?: boolean } = {},
): {
  statements: string[];
  written: number;
} {
  const clauses: string[] = [];
  let written = 0;
  for (const item of items) {
    const coerced = coerceTelemetryValue(item.dataType, item.rawValue);
    if (!coerced) continue;
    const table = telemetryTableName(item.deviceId, item.identifier);
    const value = coerced.value === null ? 'NULL' : String(coerced.value);
    const strValue = coerced.strValue === null ? 'NULL' : tsdbString(coerced.strValue);
    const ts = options.preserveTimestamp ? formatDateTimeMs(item.ts) : normalizeTs(item.ts);
    clauses.push(
      `${DB()}.${table} USING ${DB()}.telemetry TAGS (${tsdbString(item.deviceId)}, ${tsdbString(
        item.productKey,
      )}, ${tsdbString(item.identifier)}, ${tsdbString(coerced.dataType)}) VALUES (${tsdbString(
        ts,
      )}, ${value}, ${strValue})`,
    );
    written++;
  }

  const statements: string[] = [];
  for (let index = 0; index < clauses.length; index += 100) {
    statements.push(`INSERT INTO ${clauses.slice(index, index + 100).join(' ')}`);
  }
  return { statements, written };
}

/** 写入遥测并返回成功解析的条数 */
export async function insertTelemetryBatch(
  items: TelemetryWriteItem[],
  options: { preserveTimestamp?: boolean } = {},
): Promise<number> {
  const { statements, written } = buildTelemetryInsertStatements(items, options);
  for (const statement of statements) {
    await tsdb.exec(statement);
  }
  return written;
}

export interface EventWriteItem {
  deviceId: string;
  productKey: string;
  eventId: string;
  level: string;
  ts: number;
  payload: unknown;
}

export function buildEventInsertStatement(item: EventWriteItem): string {
  const table = eventTableName(item.deviceId, item.eventId);
  const payload = JSON.stringify(item.payload).slice(0, 2048);
  return `INSERT INTO ${DB()}.${table} USING ${DB()}.device_event TAGS (${tsdbString(
    item.deviceId,
  )}, ${tsdbString(item.productKey)}, ${tsdbString(item.eventId)}, ${tsdbString(
    item.level,
  )}) VALUES (${tsdbString(normalizeTs(item.ts))}, ${tsdbString(payload)})`;
}

export async function insertEvent(item: EventWriteItem): Promise<void> {
  await tsdb.exec(buildEventInsertStatement(item));
}

export function buildSchemaStatements(): string[] {
  return [
    `CREATE DATABASE IF NOT EXISTS ${DB()} KEEP ${env.tsdb.keepDays} DURATION 10 BUFFER 16`,
    `CREATE STABLE IF NOT EXISTS ${DB()}.telemetry (ts TIMESTAMP, val DOUBLE, str_value NCHAR(256)) TAGS (device_id NCHAR(32), product_key NCHAR(32), identifier NCHAR(64), data_type NCHAR(16))`,
    `CREATE STABLE IF NOT EXISTS ${DB()}.device_event (ts TIMESTAMP, payload NCHAR(2048)) TAGS (device_id NCHAR(32), product_key NCHAR(32), event_id NCHAR(64), level NCHAR(16))`,
  ];
}

export async function ensureTsdbSchema(): Promise<boolean> {
  try {
    for (const statement of buildSchemaStatements()) {
      await tsdb.exec(statement);
    }
    log.info('TDengine 时序库结构已就绪');
    return true;
  } catch (error) {
    log.warn({ err: error }, 'TDengine 初始化失败，时序功能暂不可用');
    return false;
  }
}

const AGGREGATES = new Set<TelemetryAggregate>(['avg', 'max', 'min', 'first', 'last', 'sum']);
const INTERVAL_RE = /^\d{1,4}(s|m|h|d)$/;
const NUMERIC_TYPES = new Set(['int', 'float', 'double', 'bool']);

export interface SeriesQuery {
  deviceId: string;
  productKey: string;
  identifier: string;
  name: string;
  dataType: string;
  unit: string | null;
  startTime: number;
  endTime: number;
  interval?: string;
  aggregate?: TelemetryAggregate;
  /** 最多返回点数，默认 2000（导出时可提高到 5000） */
  limit?: number;
}

export function buildSeriesSql(query: SeriesQuery): string {
  const table = `${DB()}.${telemetryTableName(query.deviceId, query.identifier)}`;
  const start = tsdbString(formatDateTimeMs(query.startTime));
  const end = tsdbString(formatDateTimeMs(query.endTime));
  const numeric = NUMERIC_TYPES.has(query.dataType);
  const aggregate =
    query.aggregate && AGGREGATES.has(query.aggregate) && numeric ? query.aggregate : undefined;
  const interval = query.interval && INTERVAL_RE.test(query.interval) ? query.interval : undefined;
  const limit = Math.min(Math.max(query.limit ?? 2000, 1), 5000);

  // 先取“最近的 limit 个点”再在服务端反转，避免区间过大时只返回最早的点、
  // 最新数据被静默截断。
  if (interval && numeric) {
    const fn = (aggregate ?? 'avg').toUpperCase();
    return `SELECT _wstart AS ts, ${fn}(val) AS val FROM ${table} WHERE ts >= ${start} AND ts <= ${end} INTERVAL(${interval}) ORDER BY ts DESC LIMIT ${limit}`;
  }
  return `SELECT ts, val, str_value AS str_value FROM ${table} WHERE ts >= ${start} AND ts <= ${end} ORDER BY ts DESC LIMIT ${limit}`;
}

export async function queryTelemetrySeries(query: SeriesQuery): Promise<TelemetrySeries> {
  const sql = buildSeriesSql(query);

  let points: TelemetryPoint[] = [];
  try {
    const rows = await tsdb.query<{ ts: unknown; val: unknown; str_value?: unknown }>(sql);
    points = rows.map((row) => ({
      ts: typeof row.ts === 'string' ? row.ts : String(row.ts ?? ''),
      value:
        row.val === null || row.val === undefined || Number.isNaN(Number(row.val))
          ? null
          : Number(row.val),
      strValue:
        row.str_value === null || row.str_value === undefined ? null : String(row.str_value),
    }));
  } catch (error) {
    if (error instanceof TsdbError && /not exist|does not exist/i.test(error.message)) {
      points = [];
    } else {
      throw error;
    }
  }
  // SQL 按 DESC 取最近 N 个点，返回给前端前恢复为时间升序
  points.reverse();

  return {
    deviceId: query.deviceId,
    identifier: query.identifier,
    name: query.name,
    dataType: query.dataType,
    unit: query.unit,
    points,
  };
}

const RANKING_AGGREGATES = new Set(['avg', 'max', 'min', 'sum']);

export interface RankingQuery {
  productKey: string;
  identifier: string;
  startTime: number;
  endTime: number;
  /** 聚合方式，默认 avg；仅支持 avg / max / min / sum */
  aggregate?: string;
  /** 返回前 N 台设备，默认 10，最大 50 */
  limit?: number;
}

/** 同产品设备按属性聚合值排行（超级表按 product_key + identifier 标签过滤后按设备分组） */
export function buildRankingSql(query: RankingQuery): string {
  const fn = (
    query.aggregate && RANKING_AGGREGATES.has(query.aggregate) ? query.aggregate : 'avg'
  ).toUpperCase();
  const limit = Math.min(Math.max(query.limit ?? 10, 1), 50);
  const start = tsdbString(formatDateTimeMs(query.startTime));
  const end = tsdbString(formatDateTimeMs(query.endTime));
  return `SELECT device_id AS device_id, ${fn}(val) AS agg FROM ${DB()}.telemetry WHERE product_key = ${tsdbString(
    query.productKey,
  )} AND identifier = ${tsdbString(query.identifier)} AND ts >= ${start} AND ts <= ${end} GROUP BY device_id ORDER BY agg DESC LIMIT ${limit}`;
}

export interface RankingRow {
  deviceId: string;
  value: number;
}

export async function queryTelemetryRanking(query: RankingQuery): Promise<RankingRow[]> {
  try {
    const rows = await tsdb.query<{ device_id: unknown; agg: unknown }>(buildRankingSql(query));
    return rows
      .map((row) => ({
        deviceId: String(row.device_id ?? ''),
        value: Number(row.agg),
      }))
      .filter((row) => row.deviceId.length > 0 && Number.isFinite(row.value));
  } catch (error) {
    if (error instanceof TsdbError && /not exist|does not exist/i.test(error.message)) {
      return [];
    }
    throw error;
  }
}

export interface DailyCountRow {
  date: string;
  total: number;
}

function reportWhere(startTime: number, endTime: number, productKey: string | null): string {
  const clauses = [
    `ts >= ${tsdbString(formatDateTimeMs(startTime))}`,
    `ts <= ${tsdbString(formatDateTimeMs(endTime))}`,
  ];
  if (productKey) clauses.push(`product_key = ${tsdbString(productKey)}`);
  return clauses.join(' AND ');
}

export function buildDailyCountSql(
  table: 'telemetry' | 'device_event',
  startTime: number,
  endTime: number,
  productKey: string | null,
): string {
  return `SELECT _wstart AS ts, COUNT(*) AS total FROM ${DB()}.${table} WHERE ${reportWhere(
    startTime,
    endTime,
    productKey,
  )} INTERVAL(1d)`;
}

/** 报表用：按天统计遥测 / 事件条数 */
export async function queryDailyCounts(
  table: 'telemetry' | 'device_event',
  startTime: number,
  endTime: number,
  productKey: string | null,
): Promise<DailyCountRow[]> {
  try {
    const rows = await tsdb.query<{ ts: unknown; total: unknown }>(
      buildDailyCountSql(table, startTime, endTime, productKey),
    );
    return rows
      .map((row) => ({
        date: formatDateTime(String(row.ts ?? '')).slice(0, 10),
        total: Number(row.total) || 0,
      }))
      .filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date));
  } catch (error) {
    if (error instanceof TsdbError && /not exist|does not exist/i.test(error.message)) return [];
    throw error;
  }
}

/** 报表用：区间内至少上报过一条遥测的设备 deviceId 列表 */
export async function queryActiveDeviceIds(
  startTime: number,
  endTime: number,
  productKey: string | null,
): Promise<string[]> {
  const sql = `SELECT device_id, COUNT(*) AS total FROM ${DB()}.telemetry WHERE ${reportWhere(
    startTime,
    endTime,
    productKey,
  )} GROUP BY device_id`;
  try {
    const rows = await tsdb.query<{ device_id: unknown }>(sql);
    return rows.map((row) => String(row.device_id ?? '')).filter((deviceId) => deviceId.length > 0);
  } catch (error) {
    if (error instanceof TsdbError && /not exist|does not exist/i.test(error.message)) return [];
    throw error;
  }
}

export interface EventQuery {
  deviceId: string;
  eventId?: string;
  startTime: number;
  endTime: number;
  offset: number;
  limit: number;
}

export interface DeviceEventRecord {
  ts: string;
  eventId: string;
  level: string;
  payload: Record<string, unknown> | null;
}

function buildEventWhere(
  query: Pick<EventQuery, 'deviceId' | 'eventId' | 'startTime' | 'endTime'>,
): string {
  const conditions = [
    `device_id = ${tsdbString(query.deviceId)}`,
    `ts >= ${tsdbString(formatDateTimeMs(query.startTime))}`,
    `ts <= ${tsdbString(formatDateTimeMs(query.endTime))}`,
  ];
  if (query.eventId) conditions.push(`event_id = ${tsdbString(query.eventId)}`);
  return conditions.join(' AND ');
}

/** 设备事件历史：从 device_event 超级表按 device_id 标签过滤，按时间倒序分页 */
export function buildEventQuerySql(query: EventQuery): string {
  const limit = Math.min(Math.max(query.limit, 1), 5000);
  const offset = Math.max(query.offset, 0);
  return `SELECT ts, event_id, level, payload FROM ${DB()}.device_event WHERE ${buildEventWhere(
    query,
  )} ORDER BY ts DESC LIMIT ${offset}, ${limit}`;
}

export function buildEventCountSql(
  query: Pick<EventQuery, 'deviceId' | 'eventId' | 'startTime' | 'endTime'>,
): string {
  return `SELECT COUNT(*) AS total FROM ${DB()}.device_event WHERE ${buildEventWhere(query)}`;
}

function parseEventPayload(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function queryDeviceEvents(
  query: EventQuery,
): Promise<{ records: DeviceEventRecord[]; total: number }> {
  try {
    const [rows, countRow] = await Promise.all([
      tsdb.query<{ ts: unknown; event_id: unknown; level: unknown; payload: unknown }>(
        buildEventQuerySql(query),
      ),
      tsdb.queryOne<{ total: unknown }>(buildEventCountSql(query)),
    ]);
    return {
      records: rows.map((row) => ({
        ts: typeof row.ts === 'string' ? row.ts : String(row.ts ?? ''),
        eventId: String(row.event_id ?? ''),
        level: String(row.level ?? 'info'),
        payload: parseEventPayload(row.payload),
      })),
      total: Number(countRow?.total ?? 0) || 0,
    };
  } catch (error) {
    // 尚无任何事件子表时视为空结果，而不是 500
    if (error instanceof TsdbError && /not exist|does not exist/i.test(error.message)) {
      return { records: [], total: 0 };
    }
    throw error;
  }
}
