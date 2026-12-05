import type {
  AlarmLevel,
  AlarmRecordItem,
  AlarmRuleInput,
  AlarmRuleItem,
  AlarmStats,
  Paginated,
  ThingModel,
} from '@iotbase/types';
import { buildPaginated, formatDateTime, normalizePage, nowDateTime } from '@iotbase/utils';
import { cache, db } from '../clients.js';
import {
  events,
  PlatformEvents,
  type DeviceEventPayload,
  type PropertyReportedPayload,
} from '../events/bus.js';
import type { DeviceItem } from '@iotbase/types';
import {
  sqlAcknowledgeAlarm,
  sqlAlarmTrend,
  sqlBatchAcknowledgeAlarms,
  sqlBatchClearAlarms,
  sqlClearAlarm,
  sqlClearAlarmsByRuleDevice,
  sqlClearOfflineAlarms,
  sqlCountActiveAlarmsByLevel,
  sqlCountAlarmRecords,
  sqlCountAlarmsByStatus,
  sqlCountAlarmRules,
  sqlDeleteAlarmRule,
  sqlInsertAlarm,
  sqlInsertAlarmRule,
  sqlReopenAlarm,
  sqlSelectActiveAlarm,
  sqlSelectAlarmRecordById,
  sqlSelectAlarmRecords,
  sqlSelectAlarmRecordsForExport,
  sqlSelectAlarmRuleById,
  sqlSelectAlarmRules,
  sqlSelectEnabledRulesForProduct,
  sqlSelectRecentClearedAlarm,
  sqlTriggerAlarm,
  sqlUpdateAlarmRule,
  type AlarmRecordRow,
  type AlarmRuleRow,
} from '../sql/alarm.sql.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { moduleLogger } from '../utils/logger.js';
import { notifyChannelService } from './notify-channel.service.js';
import { productService } from './product.service.js';

const log = moduleLogger('alarm');
const THRESHOLD_OPERATORS = new Set(['>', '>=', '<', '<=', '=', '!=']);

export interface AlarmRuleListQuery {
  page?: number;
  pageSize?: number;
  keyword?: string;
  ruleType?: string;
  enabled?: number;
}

export interface AlarmRecordListQuery {
  page?: number;
  pageSize?: number;
  status?: string;
  level?: string;
  devicePk?: number;
  keyword?: string;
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

function toRule(row: AlarmRuleRow): AlarmRuleItem {
  return {
    id: row.id,
    name: row.name,
    ruleType: row.rule_type as AlarmRuleItem['ruleType'],
    level: row.level as AlarmLevel,
    enabled: row.enabled === 1,
    productId: row.product_id,
    productName: row.product_name,
    devicePk: row.device_pk,
    deviceName: row.device_name,
    identifier: row.identifier,
    operator: row.operator as AlarmRuleItem['operator'],
    threshold: row.threshold,
    eventLevelFilter: row.event_level_filter,
    silenceMinutes: row.silence_minutes,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toRecord(row: AlarmRecordRow): AlarmRecordItem {
  return {
    id: row.id,
    ruleId: row.rule_id,
    ruleName: row.rule_name,
    ruleType: row.rule_type as AlarmRecordItem['ruleType'],
    devicePk: row.device_pk,
    deviceId: row.device_id,
    deviceName: row.device_name,
    productKey: row.product_key,
    level: row.level as AlarmLevel,
    status: row.status as AlarmRecordItem['status'],
    content: row.content,
    value: row.value,
    detail: parseJson(row.detail, null),
    firstAt: row.first_at,
    lastAt: row.last_at,
    count: row.event_count,
    acknowledgedAt: row.acknowledged_at,
    clearedAt: row.cleared_at,
    autoCleared: row.auto_cleared === 1,
    createdAt: row.created_at,
  };
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

async function invalidateRuleCache(): Promise<void> {
  await cache.delByPrefix('alarm:rules:');
}

interface NormalizedRule {
  productId: number | null;
  devicePk: number | null;
  identifier: string | null;
  operator: string | null;
  threshold: number | null;
  eventLevelFilter: string | null;
}

function normalizeRuleInput(ruleType: string, input: AlarmRuleInput): NormalizedRule {
  const productId = input.productId ?? null;
  const devicePk = input.devicePk ?? null;

  if (ruleType === 'threshold') {
    if (!productId) throw badRequest('阈值规则必须指定产品');
    if (!input.identifier) throw badRequest('阈值规则必须指定属性');
    if (!input.operator || !THRESHOLD_OPERATORS.has(input.operator)) {
      throw badRequest('请选择合法的比较运算符');
    }
    if (typeof input.threshold !== 'number' || !Number.isFinite(input.threshold)) {
      throw badRequest('请填写合法阈值');
    }
    return {
      productId,
      devicePk,
      identifier: input.identifier,
      operator: input.operator,
      threshold: input.threshold,
      eventLevelFilter: null,
    };
  }

  if (ruleType === 'event') {
    if (!productId) throw badRequest('事件规则必须指定产品');
    if (!input.identifier) throw badRequest('事件规则必须指定事件');
    return {
      productId,
      devicePk,
      identifier: input.identifier,
      operator: null,
      threshold: null,
      eventLevelFilter: input.eventLevelFilter ?? null,
    };
  }

  if (ruleType === 'offline') {
    if (!productId && !devicePk) throw badRequest('离线规则必须指定产品或设备');
    return {
      productId,
      devicePk,
      identifier: null,
      operator: null,
      threshold: null,
      eventLevelFilter: null,
    };
  }

  throw badRequest('未知的规则类型');
}

function matchesOperator(value: number, operator: string | null, threshold: number | null): boolean {
  if (operator === null || threshold === null) return false;
  switch (operator) {
    case '>':
      return value > threshold;
    case '>=':
      return value >= threshold;
    case '<':
      return value < threshold;
    case '<=':
      return value <= threshold;
    case '=':
      return value === threshold;
    case '!=':
      return value !== threshold;
    default:
      return false;
  }
}

function scopeMatches(rule: AlarmRuleRow, device: DeviceItem): boolean {
  if (rule.product_id !== null && rule.product_id !== device.productId) return false;
  if (rule.device_pk !== null && rule.device_pk !== device.id) return false;
  return true;
}

class AlarmService {
  async listRules(query: AlarmRuleListQuery): Promise<Paginated<AlarmRuleItem>> {
    const { page, pageSize, offset } = normalizePage(query);
    const listFragment = sqlSelectAlarmRules(query, pageSize, offset);
    const countFragment = sqlCountAlarmRules(query);
    const [rows, countRow] = await Promise.all([
      db.rows<AlarmRuleRow>(listFragment.sql, listFragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    return buildPaginated(rows.map(toRule), countRow?.total ?? 0, page, pageSize);
  }

  async getRule(id: number): Promise<AlarmRuleItem> {
    const row = await db.first<AlarmRuleRow>(...toArgs(sqlSelectAlarmRuleById(id)));
    if (!row) throw notFound('告警规则不存在');
    return toRule(row);
  }

  async createRule(input: AlarmRuleInput, operatorId: number): Promise<AlarmRuleItem> {
    const normalized = normalizeRuleInput(input.ruleType, input);
    const at = nowDateTime();
    const fragment = sqlInsertAlarmRule({
      name: input.name,
      ruleType: input.ruleType,
      level: input.level,
      enabled: input.enabled === false ? 0 : 1,
      ...normalized,
      silenceMinutes: input.silenceMinutes ?? 5,
      description: input.description ?? null,
      createdBy: operatorId,
      at,
    });
    const result = await db.execute(fragment.sql, fragment.params);
    await invalidateRuleCache();
    return this.getRule(result.insertId);
  }

  async updateRule(id: number, input: AlarmRuleInput): Promise<AlarmRuleItem> {
    const existing = await db.first<AlarmRuleRow>(...toArgs(sqlSelectAlarmRuleById(id)));
    if (!existing) throw notFound('告警规则不存在');
    const normalized = normalizeRuleInput(existing.rule_type, input);
    const fragment = sqlUpdateAlarmRule(
      id,
      {
        name: input.name,
        level: input.level,
        enabled: input.enabled === false ? 0 : 1,
        ...normalized,
        silenceMinutes: input.silenceMinutes ?? existing.silence_minutes,
        description: input.description ?? null,
      },
      nowDateTime(),
    );
    await db.execute(fragment.sql, fragment.params);
    await invalidateRuleCache();
    return this.getRule(id);
  }

  async removeRule(id: number): Promise<void> {
    await this.getRule(id);
    const fragment = sqlDeleteAlarmRule(id);
    await db.execute(fragment.sql, fragment.params);
    await invalidateRuleCache();
  }

  async listRecords(query: AlarmRecordListQuery): Promise<Paginated<AlarmRecordItem>> {
    const { page, pageSize, offset } = normalizePage(query);
    const filters = {
      status: query.status,
      level: query.level,
      devicePk: query.devicePk,
      keyword: query.keyword,
    };
    const listFragment = sqlSelectAlarmRecords(filters, pageSize, offset);
    const countFragment = sqlCountAlarmRecords(filters);
    const [rows, countRow] = await Promise.all([
      db.rows<AlarmRecordRow>(listFragment.sql, listFragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    return buildPaginated(rows.map(toRecord), countRow?.total ?? 0, page, pageSize);
  }

  async getRecord(id: number): Promise<AlarmRecordItem> {
    const row = await db.first<AlarmRecordRow>(...toArgs(sqlSelectAlarmRecordById(id)));
    if (!row) throw notFound('告警记录不存在');
    return toRecord(row);
  }

  /** 最近告警（监控大盘） */
  async recent(limit = 5): Promise<AlarmRecordItem[]> {
    const fragment = sqlSelectAlarmRecords({}, limit, 0);
    const rows = await db.rows<AlarmRecordRow>(fragment.sql, fragment.params);
    return rows.map(toRecord);
  }

  /** 导出用：按筛选条件返回最多 5000 条告警 */
  async exportRecords(query: AlarmRecordListQuery): Promise<AlarmRecordItem[]> {
    const filters = {
      status: query.status,
      level: query.level,
      devicePk: query.devicePk,
      keyword: query.keyword,
    };
    const fragment = sqlSelectAlarmRecordsForExport(filters, 5000);
    const rows = await db.rows<AlarmRecordRow>(fragment.sql, fragment.params);
    return rows.map(toRecord);
  }

  async acknowledge(id: number, userId: number): Promise<AlarmRecordItem> {
    const record = await this.getRecord(id);
    if (record.status !== 'active') throw conflict('仅未确认的告警可以确认');
    const fragment = sqlAcknowledgeAlarm(id, userId, nowDateTime());
    await db.execute(fragment.sql, fragment.params);
    return this.getRecord(id);
  }

  async clear(id: number, userId: number | null, auto = false): Promise<AlarmRecordItem> {
    const record = await this.getRecord(id);
    if (record.status === 'cleared') return record;
    const fragment = sqlClearAlarm(id, userId, auto, nowDateTime());
    await db.execute(fragment.sql, fragment.params);
    events.emit(PlatformEvents.ALARM_CLEARED, { alarmId: id, auto });
    return this.getRecord(id);
  }

  async stats(): Promise<AlarmStats> {
    const days: string[] = [];
    const now = Date.now();
    for (let offset = 6; offset >= 0; offset -= 1) {
      days.push(formatDateTime(new Date(now - offset * 86_400_000)).slice(0, 10));
    }
    const trendFragment = sqlAlarmTrend(days[0]!);
    const [statusRows, levelRows, trendRows] = await Promise.all([
      db.rows<{ status: string; total: number }>(sqlCountAlarmsByStatus().sql),
      db.rows<{ level: string; total: number }>(sqlCountActiveAlarmsByLevel().sql),
      db.rows<{ day: string; total: number }>(trendFragment.sql, trendFragment.params),
    ]);
    const byStatus = new Map(statusRows.map((row) => [row.status, row.total]));
    const byLevel: Record<AlarmLevel, number> = {
      critical: 0,
      major: 0,
      minor: 0,
      info: 0,
    };
    for (const row of levelRows) {
      if (row.level in byLevel) byLevel[row.level as AlarmLevel] = row.total;
    }
    const active = byStatus.get('active') ?? 0;
    const acknowledged = byStatus.get('acknowledged') ?? 0;
    const cleared = byStatus.get('cleared') ?? 0;
    const trendMap = new Map(trendRows.map((row) => [String(row.day), Number(row.total) || 0]));
    return {
      active,
      acknowledged,
      cleared,
      total: active + acknowledged + cleared,
      byLevel,
      trend: days.map((date) => ({ date, total: trendMap.get(date) ?? 0 })),
    };
  }

  /** 批量确认 / 清除（最多 200 条） */
  async batchAction(
    ids: number[],
    action: 'acknowledge' | 'clear',
    userId: number,
  ): Promise<number> {
    const unique = [...new Set(ids)].slice(0, 200);
    if (unique.length === 0) return 0;
    const at = nowDateTime();
    const fragment =
      action === 'acknowledge'
        ? sqlBatchAcknowledgeAlarms(unique, userId, at)
        : sqlBatchClearAlarms(unique, userId, at);
    const result = await db.execute(fragment.sql, fragment.params);
    if (action === 'clear') {
      for (const id of unique) {
        events.emit(PlatformEvents.ALARM_CLEARED, { alarmId: id, auto: false });
      }
    }
    return result.affectedRows;
  }

  // ---- 规则引擎 ----

  private async getEnabledRules(productId: number): Promise<AlarmRuleRow[]> {
    return cache.remember(`alarm:rules:${productId}`, 30, async () => {
      const fragment = sqlSelectEnabledRulesForProduct(productId);
      return db.rows<AlarmRuleRow>(fragment.sql, fragment.params);
    });
  }

  private async getPropertyMeta(
    productId: number,
    identifier: string,
  ): Promise<{ name: string; unit: string | null }> {
    try {
      const model = await cache.remember<ThingModel>(`product:model:${productId}`, 60, () =>
        productService.getThingModel(productId),
      );
      const property = model.properties.find((item) => item.identifier === identifier);
      return { name: property?.name ?? identifier, unit: property?.specs?.unit ?? null };
    } catch {
      return { name: identifier, unit: null };
    }
  }

  private async raise(
    rule: AlarmRuleRow,
    device: DeviceItem,
    data: { content: string; value: number | null; detail: unknown },
  ): Promise<void> {
    const at = nowDateTime();
    const existing = await db.first<AlarmRecordRow>(
      ...toArgs(sqlSelectActiveAlarm(rule.id, device.id)),
    );
    if (existing) {
      const fragment = sqlTriggerAlarm(
        existing.id,
        { content: data.content, value: data.value, detail: data.detail },
        at,
      );
      await db.execute(fragment.sql, fragment.params);
      return;
    }

    // 静默窗口：告警清除后 N 分钟内再次触发时重新打开原告警，避免重复建单与重复通知
    const silence = Math.max(0, Number(rule.silence_minutes) || 0);
    if (silence > 0) {
      const cutoff = formatDateTime(new Date(Date.now() - silence * 60_000));
      const recent = await db.first<AlarmRecordRow>(
        ...toArgs(sqlSelectRecentClearedAlarm(rule.id, device.id, cutoff)),
      );
      if (recent) {
        const reopen = sqlReopenAlarm(
          recent.id,
          { content: data.content, value: data.value, detail: data.detail },
          at,
        );
        await db.execute(reopen.sql, reopen.params);
        events.emit(PlatformEvents.ALARM_RAISED, {
          alarmId: recent.id,
          ruleId: rule.id,
          devicePk: device.id,
          level: rule.level,
        });
        log.info(
          { rule: rule.name, deviceId: device.deviceId, silenceMinutes: silence },
          '静默窗口内重新打开告警',
        );
        return;
      }
    }

    const fragment = sqlInsertAlarm({
      ruleId: rule.id,
      ruleName: rule.name,
      ruleType: rule.rule_type,
      devicePk: device.id,
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      productKey: device.productKey,
      level: rule.level,
      content: data.content,
      value: data.value,
      detail: data.detail,
      at,
    });
    const result = await db.execute(fragment.sql, fragment.params);
    events.emit(PlatformEvents.ALARM_RAISED, {
      alarmId: result.insertId,
      ruleId: rule.id,
      devicePk: device.id,
      level: rule.level,
    });
    log.info({ rule: rule.name, deviceId: device.deviceId }, '触发告警');

    // 新告警才推送通知；收敛更新与静默窗口内的重新打开不重复推送
    void notifyChannelService.notifyAlarm({
      alarmId: result.insertId,
      ruleId: rule.id,
      ruleName: rule.name,
      ruleType: rule.rule_type,
      level: rule.level,
      content: data.content,
      value: data.value,
      detail: data.detail,
      occurredAt: at,
      device: {
        id: device.id,
        deviceId: device.deviceId,
        name: device.deviceName,
        productKey: device.productKey,
      },
    });
  }

  private async onPropertyReported(payload: PropertyReportedPayload): Promise<void> {
    const { device, params } = payload;
    const rules = (await this.getEnabledRules(device.productId)).filter(
      (rule) =>
        rule.rule_type === 'threshold' &&
        rule.identifier &&
        Object.prototype.hasOwnProperty.call(params, rule.identifier) &&
        scopeMatches(rule, device),
    );
    const at = nowDateTime();
    for (const rule of rules) {
      const value = Number(params[rule.identifier!]);
      if (!Number.isFinite(value)) continue;
      const matched = matchesOperator(value, rule.operator, rule.threshold);
      const meta = await this.getPropertyMeta(device.productId, rule.identifier!);
      if (matched) {
        const unit = meta.unit ? ` ${meta.unit}` : '';
        await this.raise(rule, device, {
          content: `${rule.name}：${meta.name} ${value}${unit} ${rule.operator} ${rule.threshold}${unit}`,
          value,
          detail: { identifier: rule.identifier, value, operator: rule.operator, threshold: rule.threshold },
        });
      } else {
        const fragment = sqlClearAlarmsByRuleDevice(rule.id, device.id, true, at);
        const result = await db.execute(fragment.sql, fragment.params);
        if (result.affectedRows > 0) {
          events.emit(PlatformEvents.ALARM_CLEARED, {
            ruleId: rule.id,
            devicePk: device.id,
            auto: true,
          });
        }
      }
    }
  }

  private async onDeviceEvent(payload: DeviceEventPayload): Promise<void> {
    const { device, eventId, params, level } = payload;
    const rules = (await this.getEnabledRules(device.productId)).filter(
      (rule) =>
        rule.rule_type === 'event' &&
        rule.identifier === eventId &&
        (!rule.event_level_filter || rule.event_level_filter === level) &&
        scopeMatches(rule, device),
    );
    for (const rule of rules) {
      await this.raise(rule, device, {
        content: `${rule.name}：设备上报事件「${eventId}」`,
        value: null,
        detail: { eventId, params, level },
      });
    }
  }

  private async onDeviceOffline(device: DeviceItem): Promise<void> {
    const rules = (await this.getEnabledRules(device.productId)).filter(
      (rule) => rule.rule_type === 'offline' && scopeMatches(rule, device),
    );
    for (const rule of rules) {
      await this.raise(rule, device, {
        content: `${rule.name}：设备离线（最后活跃 ${device.lastSeenAt ?? '未知'}）`,
        value: null,
        detail: { lastSeenAt: device.lastSeenAt },
      });
    }
  }

  private async onDeviceOnline(device: DeviceItem): Promise<void> {
    const at = nowDateTime();
    const fragment = sqlClearOfflineAlarms(device.id, at);
    const result = await db.execute(fragment.sql, fragment.params);
    if (result.affectedRows > 0) {
      events.emit(PlatformEvents.ALARM_CLEARED, { devicePk: device.id, auto: true });
    }
  }

  initEngine(): void {
    events.on(PlatformEvents.PROPERTY_REPORTED, (payload: PropertyReportedPayload) => {
      void this.onPropertyReported(payload).catch((error) => {
        log.warn({ err: error }, '阈值规则评估失败');
      });
    });
    events.on(PlatformEvents.DEVICE_EVENT, (payload: DeviceEventPayload) => {
      void this.onDeviceEvent(payload).catch((error) => {
        log.warn({ err: error }, '事件规则评估失败');
      });
    });
    events.on(PlatformEvents.DEVICE_OFFLINE, (device: DeviceItem) => {
      void this.onDeviceOffline(device).catch((error) => {
        log.warn({ err: error }, '离线规则评估失败');
      });
    });
    events.on(PlatformEvents.DEVICE_ONLINE, (device: DeviceItem) => {
      void this.onDeviceOnline(device).catch((error) => {
        log.warn({ err: error }, '恢复离线告警失败');
      });
    });
  }
}

export const alarmService = new AlarmService();
alarmService.initEngine();
