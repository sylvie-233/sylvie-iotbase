import type {
  AlarmLevel,
  AlarmRecordItem,
  AlarmRuleInput,
  AlarmRuleItem,
  AlarmStats,
  Paginated,
  RuleAction,
  RuleCondition,
  RuleConditionLogic,
  RuleDagNodeResult,
  RuleExecutionItem,
  RuleGraph,
  RuleStats,
  RuleTestResult,
  RuleVersionItem,
  ThingModel,
} from '@iotbase/types';
import { buildPaginated, formatDateTime, normalizePage, nowDateTime } from '@iotbase/utils';
import {
  recordRateLimited,
  recordRuleAction,
  recordRuleEvaluation,
  withSpan,
} from '@iotbase/observability';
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
  sqlCountRuleExecutions,
  sqlCountRuleExecutionsTotal,
  sqlDeleteAlarmRule,
  sqlIncrementRuleHit,
  sqlInsertAlarm,
  sqlInsertAlarmRule,
  sqlInsertRuleExecution,
  sqlInsertRuleVersion,
  sqlReopenAlarm,
  sqlSelectActiveAlarm,
  sqlSelectAlarmRecordById,
  sqlSelectAlarmRecords,
  sqlSelectAlarmRecordsForExport,
  sqlSelectAlarmRuleById,
  sqlSelectAlarmRules,
  sqlSelectEnabledRulesForProduct,
  sqlSelectRecentClearedAlarm,
  sqlRuleExecutionTrend,
  sqlSelectRecentExecutionResults,
  sqlSelectRuleExecutions,
  sqlSelectRuleVersionById,
  sqlSelectRuleVersions,
  sqlTriggerAlarm,
  sqlUpdateAlarmRule,
  type AlarmRecordRow,
  type AlarmRuleRow,
  type RuleExecutionRow,
  type RuleVersionRow,
} from '../sql/alarm.sql.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { moduleLogger } from '../utils/logger.js';
import { publishDownlink } from '../mqtt/ingest.js';
import { commandService } from './command.service.js';
import { deviceService } from './device.service.js';
import { deviceGroupService } from './device-group.service.js';
import { mqBridgeService } from './mq-bridge.service.js';
import { notifyChannelService } from './notify-channel.service.js';
import { productService } from './product.service.js';
import { rateLimitService } from './rate-limit.service.js';
import { enqueueRuleAction, type QueuedRuleAction } from '../queues/rule.queue.js';
import {
  buildRuleDag,
  describeConditions,
  evaluateConditions,
  hasAlarmAction,
  renderTemplate,
  renderTransform,
  ruleScopeMatches,
  validateRuleDag,
  type RuleDag,
} from './rule-engine.js';

const log = moduleLogger('alarm');
const THRESHOLD_OPERATORS = new Set(['>', '>=', '<', '<=', '=', '!=']);
const NETWORK_ACTION_TYPES = new Set(['http', 'mqtt', 'kafka', 'rabbitmq']);

/** 动作熔断期间抛出，调用方按「跳过」而不是失败处理 */
export class ActionCircuitOpenError extends Error {
  constructor() {
    super('动作处于熔断冷却期，本次跳过');
    this.name = 'ActionCircuitOpenError';
  }
}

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
    conditions: parseJson<RuleCondition[]>(row.conditions, []),
    conditionLogic: row.condition_logic === 'OR' ? 'OR' : 'AND',
    actions: parseJson<RuleAction[]>(row.actions, []),
    scopeTags: parseJson<string[]>(row.scope_tags, []),
    scopeGroupId: row.scope_group_id,
    forSeconds: Number(row.for_seconds) || 0,
    hitCount: Number(row.hit_count) || 0,
    lastTriggeredAt: row.last_triggered_at,
    graph: parseJson<RuleGraph | null>(row.graph, null),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toExecution(row: RuleExecutionRow): RuleExecutionItem {
  return {
    id: row.id,
    ruleId: row.rule_id,
    devicePk: row.device_pk,
    deviceId: row.device_id,
    triggerType: row.trigger_type,
    matched: row.matched === 1,
    detail: parseJson(row.detail, null),
    actions: parseJson<RuleAction[]>(row.actions, []),
    actionResult: parseJson(row.action_result, null),
    createdAt: row.created_at,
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
  const conditions = sanitizeConditions(ruleType, input);
  const first = conditions[0];

  if (ruleType === 'threshold') {
    if (!productId) throw badRequest('阈值规则必须指定产品');
    if (conditions.length === 0) throw badRequest('阈值规则至少需要一个条件');
    if (input.operator && !THRESHOLD_OPERATORS.has(input.operator)) {
      throw badRequest('请选择合法的比较运算符');
    }
    return {
      productId,
      devicePk,
      identifier: input.identifier ?? first?.identifier ?? null,
      operator:
        (input.operator as NormalizedRule['operator']) ??
        (first?.operator as NormalizedRule['operator']) ??
        null,
      threshold:
        typeof input.threshold === 'number'
          ? input.threshold
          : typeof first?.value === 'number'
            ? first.value
            : null,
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

function sanitizeConditions(ruleType: string, input: AlarmRuleInput): RuleCondition[] {
  if (ruleType === 'offline') return [];
  const conditions: RuleCondition[] = [];
  for (const item of (input.conditions ?? []).slice(0, 10)) {
    if (!item?.identifier) continue;
    if (!THRESHOLD_OPERATORS.has(item.operator)) continue;
    if (item.value === undefined || item.value === null) continue;
    conditions.push({
      identifier: String(item.identifier).slice(0, 64),
      operator: item.operator,
      value: item.value,
    });
  }
  // 兼容旧客户端：阈值规则只传 identifier/operator/threshold 时自动合成单条件
  if (
    ruleType === 'threshold' &&
    conditions.length === 0 &&
    input.identifier &&
    input.operator &&
    typeof input.threshold === 'number'
  ) {
    conditions.push({
      identifier: input.identifier,
      operator: input.operator,
      value: input.threshold,
    });
  }
  return conditions;
}

function sanitizeActionWhen(raw: RuleCondition | undefined): RuleCondition | undefined {
  if (!raw || !raw.identifier || !THRESHOLD_OPERATORS.has(raw.operator)) return undefined;
  if (raw.value === undefined || raw.value === null) return undefined;
  return {
    identifier: String(raw.identifier).slice(0, 64),
    operator: raw.operator,
    value: raw.value,
  };
}

function sanitizeActions(raw: RuleAction[] | undefined): RuleAction[] {
  const actions: RuleAction[] = [];
  for (const action of (raw ?? []).slice(0, 10)) {
    if (!action || typeof action !== 'object') continue;
    switch (action.type) {
      case 'alarm':
        actions.push({
          type: 'alarm',
          level: action.level,
          content: action.content?.slice(0, 255),
          when: sanitizeActionWhen(action.when),
        });
        break;
      case 'notify':
        actions.push({
          type: 'notify',
          title: action.title?.slice(0, 128),
          content: action.content?.slice(0, 1000),
          when: sanitizeActionWhen(action.when),
        });
        break;
      case 'http':
        if (!/^https?:\/\/\S+$/i.test(action.url ?? '')) break;
        actions.push({
          type: 'http',
          url: action.url.slice(0, 512),
          method: action.method === 'PUT' ? 'PUT' : 'POST',
          body: action.body?.slice(0, 4000),
          headers: action.headers,
          retry: Math.min(3, Math.max(0, Number(action.retry) || 0)),
          when: sanitizeActionWhen(action.when),
        });
        break;
      case 'mqtt':
        if (!action.topic) break;
        actions.push({
          type: 'mqtt',
          topic: action.topic.slice(0, 256),
          payload: action.payload?.slice(0, 4000),
          retry: Math.min(3, Math.max(0, Number(action.retry) || 0)),
          when: sanitizeActionWhen(action.when),
        });
        break;
      case 'kafka':
        if (!action.topic) break;
        actions.push({
          type: 'kafka',
          topic: action.topic.slice(0, 200),
          key: action.key?.slice(0, 200),
          payload: action.payload?.slice(0, 4000),
          retry: Math.min(3, Math.max(0, Number(action.retry) || 0)),
          when: sanitizeActionWhen(action.when),
        });
        break;
      case 'rabbitmq':
        if (!action.queue && !action.exchange) break;
        actions.push({
          type: 'rabbitmq',
          exchange: action.exchange?.slice(0, 128),
          routingKey: action.routingKey?.slice(0, 200),
          queue: action.queue?.slice(0, 200),
          payload: action.payload?.slice(0, 4000),
          retry: Math.min(3, Math.max(0, Number(action.retry) || 0)),
          when: sanitizeActionWhen(action.when),
        });
        break;
      case 'transform':
        actions.push({
          type: 'transform',
          mapping: Object.fromEntries(
            Object.entries(action.mapping ?? {}).map(([key, value]) => [
              key,
              String(value).slice(0, 500),
            ]),
          ),
          when: sanitizeActionWhen(action.when),
        });
        break;
      case 'command':
        if (action.kind === 'service' && !action.identifier) break;
        actions.push({
          type: 'command',
          kind: action.kind === 'service' ? 'service' : 'property-set',
          identifier: action.identifier?.slice(0, 64),
          params: action.params ?? {},
          when: sanitizeActionWhen(action.when),
        });
        break;
      default:
        break;
    }
  }
  return actions;
}

function sanitizeTags(raw: string[] | undefined): string[] {
  return [...new Set((raw ?? []).map((tag) => tag.trim()).filter(Boolean))].slice(0, 20);
}

function normalizeGraph(
  graph: RuleGraph | null | undefined,
  conditionCount: number,
  actionCount: number,
): string | null {
  if (graph === null || graph === undefined) return null;
  const serialized = JSON.stringify(graph);
  if (serialized.length > 100_000) throw badRequest('可视化布局数据过大');
  const dagError = validateRuleDag(graph, conditionCount, actionCount);
  if (dagError) throw badRequest(dagError);
  return serialized;
}

function clampForSeconds(value: number | undefined, fallback: number): number {
  const seconds = value === undefined ? fallback : Number(value);
  if (!Number.isFinite(seconds)) return 0;
  return Math.min(Math.max(Math.floor(seconds), 0), 86_400);
}

function ruleRuntimeConditions(row: AlarmRuleRow): RuleCondition[] {
  const stored = parseJson<RuleCondition[]>(row.conditions, []);
  if (stored.length > 0) return stored;
  if (row.rule_type === 'threshold' && row.identifier && row.operator && row.threshold !== null) {
    return [
      {
        identifier: row.identifier,
        operator: row.operator as RuleCondition['operator'],
        value: row.threshold,
      },
    ];
  }
  return [];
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
    const conditions = sanitizeConditions(input.ruleType, input);
    const actions = sanitizeActions(input.actions);
    const scopeTags = sanitizeTags(input.scopeTags);
    const scopeGroupId = input.scopeGroupId ?? null;
    if (scopeGroupId !== null) await deviceGroupService.get(scopeGroupId);

    const at = nowDateTime();
    const fragment = sqlInsertAlarmRule({
      name: input.name,
      ruleType: input.ruleType,
      level: input.level,
      enabled: input.enabled === false ? 0 : 1,
      ...normalized,
      silenceMinutes: input.silenceMinutes ?? 5,
      description: input.description ?? null,
      conditions: conditions.length > 0 ? JSON.stringify(conditions) : null,
      conditionLogic: input.conditionLogic === 'OR' ? 'OR' : 'AND',
      actions: actions.length > 0 ? JSON.stringify(actions) : null,
      scopeTags: scopeTags.length > 0 ? JSON.stringify(scopeTags) : null,
      scopeGroupId,
      forSeconds: input.ruleType === 'threshold' ? clampForSeconds(input.forSeconds, 0) : 0,
      graph: normalizeGraph(input.graph, conditions.length, actions.length),
      createdBy: operatorId,
      at,
    });
    const result = await db.execute(fragment.sql, fragment.params);
    await invalidateRuleCache();
    const created = await this.getRule(result.insertId);
    await this.saveVersion(created, operatorId);
    return created;
  }

  async updateRule(id: number, input: AlarmRuleInput, operatorId?: number): Promise<AlarmRuleItem> {
    const existing = await db.first<AlarmRuleRow>(...toArgs(sqlSelectAlarmRuleById(id)));
    if (!existing) throw notFound('告警规则不存在');

    const existingConditions = parseJson<RuleCondition[]>(existing.conditions, []);
    const conditions =
      input.conditions !== undefined
        ? sanitizeConditions(existing.rule_type, input)
        : existingConditions;
    const actions =
      input.actions !== undefined
        ? sanitizeActions(input.actions)
        : parseJson<RuleAction[]>(existing.actions, []);
    const scopeTags =
      input.scopeTags !== undefined
        ? sanitizeTags(input.scopeTags)
        : parseJson<string[]>(existing.scope_tags, []);
    const scopeGroupId =
      input.scopeGroupId !== undefined ? input.scopeGroupId : existing.scope_group_id;
    if (scopeGroupId !== null) await deviceGroupService.get(scopeGroupId);

    const normalized = normalizeRuleInput(existing.rule_type, {
      ...input,
      identifier: input.identifier ?? existing.identifier,
      operator: input.operator ?? (existing.operator as AlarmRuleInput['operator']),
      threshold: input.threshold ?? existing.threshold ?? undefined,
      conditions: conditions.length > 0 ? conditions : undefined,
    });
    const conditionLogic =
      input.conditionLogic ?? (existing.condition_logic === 'OR' ? 'OR' : 'AND');
    const forSeconds =
      existing.rule_type === 'threshold'
        ? clampForSeconds(input.forSeconds, Number(existing.for_seconds) || 0)
        : 0;

    const fragment = sqlUpdateAlarmRule(
      id,
      {
        name: input.name,
        level: input.level,
        enabled: input.enabled === false ? 0 : 1,
        ...normalized,
        silenceMinutes: input.silenceMinutes ?? existing.silence_minutes,
        description: input.description ?? null,
        conditions: conditions.length > 0 ? JSON.stringify(conditions) : null,
        conditionLogic,
        actions: actions.length > 0 ? JSON.stringify(actions) : null,
        scopeTags: scopeTags.length > 0 ? JSON.stringify(scopeTags) : null,
        scopeGroupId,
        forSeconds,
        graph:
          input.graph !== undefined
            ? normalizeGraph(input.graph, conditions.length, actions.length)
            : (() => {
                const existingGraph = parseJson<RuleGraph | null>(existing.graph, null);
                return existingGraph ? JSON.stringify(existingGraph) : null;
              })(),
      },
      nowDateTime(),
    );
    await db.execute(fragment.sql, fragment.params);
    await invalidateRuleCache();
    const updated = await this.getRule(id);
    await this.saveVersion(updated, operatorId ?? null);
    return updated;
  }

  async removeRule(id: number): Promise<void> {
    await this.getRule(id);
    const fragment = sqlDeleteAlarmRule(id);
    await db.execute(fragment.sql, fragment.params);
    await invalidateRuleCache();
  }

  private toSnapshot(rule: AlarmRuleItem): AlarmRuleInput {
    return {
      name: rule.name,
      ruleType: rule.ruleType,
      level: rule.level,
      enabled: rule.enabled,
      productId: rule.productId,
      devicePk: rule.devicePk,
      identifier: rule.identifier,
      operator: rule.operator,
      threshold: rule.threshold,
      eventLevelFilter: rule.eventLevelFilter,
      silenceMinutes: rule.silenceMinutes,
      description: rule.description,
      conditions: rule.conditions,
      conditionLogic: rule.conditionLogic,
      actions: rule.actions,
      scopeTags: rule.scopeTags,
      scopeGroupId: rule.scopeGroupId,
      forSeconds: rule.forSeconds,
      graph: rule.graph,
    };
  }

  private async saveVersion(rule: AlarmRuleItem, operatorId: number | null): Promise<void> {
    const snapshot = this.toSnapshot(rule);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const fragment = sqlInsertRuleVersion({
          ruleId: rule.id,
          snapshot,
          createdBy: operatorId,
          at: nowDateTime(),
        });
        await db.execute(fragment.sql, fragment.params);
        return;
      } catch (error) {
        if ((error as { errno?: number }).errno === 1062 && attempt === 0) continue;
        log.warn({ err: error, ruleId: rule.id }, '规则版本快照写入失败');
        return;
      }
    }
  }

  /** 规则版本历史（最多 50 条，按版本倒序） */
  async listVersions(ruleId: number): Promise<RuleVersionItem[]> {
    await this.getRule(ruleId);
    const fragment = sqlSelectRuleVersions(ruleId, 50);
    const rows = await db.rows<RuleVersionRow>(fragment.sql, fragment.params);
    return rows.map((row) => ({
      id: row.id,
      ruleId: row.rule_id,
      version: row.version,
      snapshot: parseJson<AlarmRuleInput>(row.snapshot, {
        name: '',
        ruleType: 'threshold',
        level: 'major',
      }),
      createdAt: row.created_at,
    }));
  }

  /** 回滚到指定版本：以该快照更新规则并生成一个新版本 */
  async rollbackVersion(
    ruleId: number,
    versionId: number,
    operatorId: number,
  ): Promise<AlarmRuleItem> {
    const row = await db.first<RuleVersionRow>(...toArgs(sqlSelectRuleVersionById(versionId)));
    if (!row || row.rule_id !== ruleId) throw notFound('规则版本不存在');
    const snapshot = parseJson<AlarmRuleInput | null>(row.snapshot, null);
    if (!snapshot) throw badRequest('规则版本快照损坏');
    return this.updateRule(ruleId, snapshot, operatorId);
  }

  /** 规则执行指标：命中次数、近 7 天执行趋势与动作成功/失败统计 */
  async ruleStats(ruleId: number): Promise<RuleStats> {
    const rule = await this.getRule(ruleId);
    const days: string[] = [];
    const now = Date.now();
    for (let offset = 6; offset >= 0; offset -= 1) {
      days.push(formatDateTime(new Date(now - offset * 86_400_000)).slice(0, 10));
    }
    const trendFragment = sqlRuleExecutionTrend(ruleId, days[0]!);
    const totalFragment = sqlCountRuleExecutionsTotal(ruleId);
    const recentFragment = sqlSelectRecentExecutionResults(ruleId, 500);
    const [totalRow, trendRows, recentRows] = await Promise.all([
      db.first<{ total: number }>(totalFragment.sql, totalFragment.params),
      db.rows<{ day: string; total: number }>(trendFragment.sql, trendFragment.params),
      db.rows<{ action_result: unknown }>(recentFragment.sql, recentFragment.params),
    ]);

    const trendMap = new Map(trendRows.map((row) => [String(row.day), Number(row.total) || 0]));
    const actionMap = new Map<string, { ok: number; fail: number; skipped: number }>();
    for (const row of recentRows) {
      const results = parseJson<Array<{ type?: string; ok?: boolean; skipped?: boolean }>>(
        row.action_result,
        [],
      );
      for (const item of results) {
        if (!item?.type) continue;
        const stat = actionMap.get(item.type) ?? { ok: 0, fail: 0, skipped: 0 };
        if (item.skipped) stat.skipped += 1;
        else if (item.ok) stat.ok += 1;
        else stat.fail += 1;
        actionMap.set(item.type, stat);
      }
    }

    return {
      hitCount: rule.hitCount,
      lastTriggeredAt: rule.lastTriggeredAt,
      totalExecutions: Number(totalRow?.total) || 0,
      executionsTrend: days.map((date) => ({ date, total: trendMap.get(date) ?? 0 })),
      actionStats: [...actionMap.entries()].map(([type, stat]) => ({ type, ...stat })),
    };
  }

  /** 规则执行记录（命中后） */
  async listExecutions(
    ruleId: number,
    query: { page?: number; pageSize?: number },
  ): Promise<Paginated<RuleExecutionItem>> {
    await this.getRule(ruleId);
    const { page, pageSize, offset } = normalizePage(query);
    const listFragment = sqlSelectRuleExecutions(ruleId, pageSize, offset);
    const countFragment = sqlCountRuleExecutions(ruleId);
    const [rows, countRow] = await Promise.all([
      db.rows<RuleExecutionRow>(listFragment.sql, listFragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    return buildPaginated(rows.map(toExecution), countRow?.total ?? 0, page, pageSize);
  }

  /** 规则调试：只评估条件与动作预览，不产生副作用 */
  async testRule(
    ruleId: number,
    input: { params: Record<string, unknown>; devicePk?: number | null },
  ): Promise<RuleTestResult> {
    const rule = await this.getRule(ruleId);
    let device: DeviceItem;
    if (input.devicePk) {
      device = await deviceService.get(input.devicePk);
    } else {
      const product = rule.productId
        ? await productService.get(rule.productId).catch(() => null)
        : null;
      const at = nowDateTime();
      device = {
        id: 0,
        productId: rule.productId ?? 0,
        productKey: product?.productKey ?? 'TEST',
        productName: product?.name ?? '测试产品',
        deviceId: 'test-device',
        deviceName: '测试设备',
        status: 'inactive',
        tags: rule.scopeTags,
        remark: null,
        firmwareVersion: null,
        lastSeenAt: null,
        groupId: rule.scopeGroupId,
        groupName: null,
        createdAt: at,
        updatedAt: at,
      };
    }

    const conditions =
      rule.ruleType === 'offline'
        ? []
        : rule.conditions.length > 0
          ? rule.conditions
          : rule.identifier && rule.operator && rule.threshold !== null
            ? [
                {
                  identifier: rule.identifier,
                  operator: rule.operator,
                  value: rule.threshold,
                },
              ]
            : [];
    const { matched, results } = evaluateConditions(conditions, rule.conditionLogic, input.params);
    const previewActions = rule.actions.length > 0 ? rule.actions : [{ type: 'alarm' as const }];
    const graph = parseJson<RuleGraph | null>(rule.graph, null);
    const { dag } = buildRuleDag(graph);
    if (dag) {
      const plan = this.planDag(dag, conditions, previewActions, input.params);
      return {
        matched,
        conditionLogic: rule.conditionLogic,
        conditions: results,
        actions: plan.actions,
        detail: {
          triggerType: rule.ruleType,
          params: input.params,
          device: { id: device.id, deviceId: device.deviceId, name: device.deviceName },
          dag: plan.nodes,
        },
        dag: plan.nodes,
      };
    }

    return {
      matched,
      conditionLogic: rule.conditionLogic,
      conditions: results,
      actions: previewActions,
      detail: {
        triggerType: rule.ruleType,
        params: input.params,
        device: { id: device.id, deviceId: device.deviceId, name: device.deviceName },
      },
    };
  }

  /** 调试用 DAG 预览：不执行动作，只返回节点路径与将被执行的动作 */
  private planDag(
    dag: RuleDag,
    conditions: RuleCondition[],
    actions: RuleAction[],
    source: Record<string, unknown>,
  ): { nodes: RuleDagNodeResult[]; actions: RuleAction[] } {
    const nodes: RuleDagNodeResult[] = [];
    const selected: RuleAction[] = [];
    const visited = new Set<string>();

    function runOutgoing(nodeId: string, handle: 'true' | 'false' | null): void {
      const edges = (dag.outgoing.get(nodeId) ?? []).filter(
        (edge) => handle === null || edge.handle === handle,
      );
      for (const edge of edges) runNode(edge.target);
    }

    function runNode(nodeId: string): void {
      if (visited.has(nodeId)) return;
      visited.add(nodeId);
      const node = dag.nodes.get(nodeId);
      if (!node) return;
      if (node.type === 'trigger') {
        nodes.push({ id: nodeId, type: 'trigger', status: 'executed' });
        runOutgoing(nodeId, null);
        return;
      }
      if (node.type === 'condition') {
        const condition = conditions[node.conditionIndex ?? -1];
        if (!condition) {
          nodes.push({ id: nodeId, type: 'condition', status: 'skipped' });
          return;
        }
        const { matched } = evaluateConditions([condition], 'AND', source);
        nodes.push({ id: nodeId, type: 'condition', status: 'executed', matched });
        runOutgoing(nodeId, matched ? 'true' : 'false');
        return;
      }
      const action = actions[node.actionIndex ?? -1];
      if (!action) {
        nodes.push({ id: nodeId, type: 'action', status: 'skipped' });
        return;
      }
      if (action.when) {
        const gate = evaluateConditions([action.when], 'AND', source);
        if (!gate.matched) {
          nodes.push({
            id: nodeId,
            type: 'action',
            status: 'skipped',
            actionType: action.type,
          });
          runOutgoing(nodeId, null);
          return;
        }
      }
      selected.push(action);
      nodes.push({
        id: nodeId,
        type: 'action',
        status: 'executed',
        actionType: action.type,
      });
      runOutgoing(nodeId, null);
    }

    runNode(dag.triggerId);
    return { nodes, actions: selected };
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

  private latestValues = new Map<number, Record<string, unknown>>();
  private lastExecutionLogAt = new Map<string, number>();

  private runtimeActions(rule: AlarmRuleRow): RuleAction[] {
    const stored = parseJson<RuleAction[]>(rule.actions, []);
    return stored.length > 0 ? stored : [{ type: 'alarm' }];
  }

  private runtimeScopeTags(rule: AlarmRuleRow): string[] {
    return parseJson<string[]>(rule.scope_tags, []);
  }

  private sustainKey(ruleId: number, devicePk: number): string {
    return `rule:sustain:${ruleId}:${devicePk}`;
  }

  /** 条件持续满足 for_seconds 秒后才返回 true（每次连续命中周期只触发一次动作） */
  private async passesSustain(rule: AlarmRuleRow, device: DeviceItem): Promise<boolean> {
    if (rule.rule_type !== 'threshold') return true;
    const seconds = Math.max(0, Number(rule.for_seconds) || 0);
    if (seconds === 0) return true;

    const key = this.sustainKey(rule.id, device.id);
    const now = Date.now();
    const state = await cache.getJson<{ since: number; fired: boolean }>(key);
    if (!state) {
      await cache.setJson(key, { since: now, fired: false }, seconds * 2 + 60);
      return false;
    }
    if (state.fired) return false;
    if (now - state.since >= seconds * 1000) {
      await cache.setJson(key, { since: state.since, fired: true }, seconds * 2 + 60);
      return true;
    }
    return false;
  }

  private async clearSustain(rule: AlarmRuleRow, device: DeviceItem): Promise<void> {
    if (rule.rule_type === 'threshold') {
      await cache.del(this.sustainKey(rule.id, device.id));
    }
  }

  private async thresholdSource(
    device: DeviceItem,
    params: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    let state = this.latestValues.get(device.id);
    if (!state) {
      try {
        const shadow = await deviceService.getShadow(device.id);
        state = { ...shadow.reported };
      } catch {
        state = {};
      }
    }
    const merged = { ...state, ...params };
    if (this.latestValues.size > 10_000) this.latestValues.clear();
    this.latestValues.set(device.id, merged);
    return merged;
  }

  private async evaluateRule(
    rule: AlarmRuleRow,
    device: DeviceItem,
    triggerType: 'threshold' | 'event' | 'offline',
    source: Record<string, unknown>,
  ): Promise<void> {
    if (
      !ruleScopeMatches(
        {
          product_id: rule.product_id,
          device_pk: rule.device_pk,
          scope_group_id: rule.scope_group_id,
          scope_tags: this.runtimeScopeTags(rule),
        },
        device,
      )
    ) {
      return;
    }

    const conditions = triggerType === 'offline' ? [] : ruleRuntimeConditions(rule);
    const logic: RuleConditionLogic = rule.condition_logic === 'OR' ? 'OR' : 'AND';
    const { matched, results } = evaluateConditions(conditions, logic, source);
    recordRuleEvaluation(triggerType, matched);
    const graph = parseJson<RuleGraph | null>(rule.graph, null);
    const dagMode = buildRuleDag(graph).dag !== null;
    const stateKey = `rule:dag:state:${rule.id}:${device.id}`;
    const wasMatched = dagMode ? await cache.getJson<boolean>(stateKey) : null;

    if (!matched) {
      if (triggerType === 'threshold') {
        await this.clearSustain(rule, device);
        if (hasAlarmAction(this.runtimeActions(rule))) {
          await this.clearThresholdAlarm(rule, device);
        }
      }
      if (dagMode) {
        await cache.setJson(stateKey, false, 86_400);
        // 仅在「匹配 → 不匹配」的边沿执行一次不满足分支，避免恢复后每次上报都触发
        if (wasMatched === true) {
          await this.dispatchActions(rule, device, triggerType, source, results, logic, false);
        }
      }
      return;
    }

    if (dagMode) await cache.setJson(stateKey, true, 86_400);
    if (triggerType === 'threshold' && !(await this.passesSustain(rule, device))) {
      return;
    }

    await this.dispatchActions(rule, device, triggerType, source, results, logic, true);
  }

  /**
   * 动作调度：先做规则频率限制，再尝试入队；队列不可用时回退到同步执行。
   * 事件评估本身保留在进程内（低延迟），慢动作交给 Worker。
   */
  private async dispatchActions(
    rule: AlarmRuleRow,
    device: DeviceItem,
    triggerType: 'threshold' | 'event' | 'offline',
    source: Record<string, unknown>,
    results: ReturnType<typeof evaluateConditions>['results'],
    logic: RuleConditionLogic,
    matched = true,
  ): Promise<void> {
    if (!(await rateLimitService.allowRuleAction(rule.id))) {
      log.warn({ rule: rule.name, deviceId: device.deviceId }, '规则动作触发频率超过限制');
      await this.recordExecution(
        rule,
        device,
        triggerType,
        source,
        results,
        logic,
        [
          {
            type: 'rate_limit',
            ok: false,
            skipped: true,
            error: '规则动作触发频率超过限制',
          },
        ],
        undefined,
        matched,
      );
      return;
    }

    const payload: QueuedRuleAction = {
      ruleId: rule.id,
      devicePk: device.id,
      triggerType,
      source,
      results,
      logic,
      matched,
    };
    const enqueueResult = await enqueueRuleAction(payload);
    if (enqueueResult === 'queued') return;
    if (enqueueResult === 'full') {
      await this.recordExecution(
        rule,
        device,
        triggerType,
        source,
        results,
        logic,
        [{ type: 'queue', ok: false, skipped: true, error: '规则动作队列已满' }],
        undefined,
        matched,
      );
      return;
    }
    await this.executeActions(rule, device, triggerType, source, results, logic, matched);
  }

  /** 队列 Worker 调用：重新加载规则与设备后执行动作 */
  async executeQueued(data: QueuedRuleAction): Promise<void> {
    const row = await db.first<AlarmRuleRow>(...toArgs(sqlSelectAlarmRuleById(data.ruleId)));
    if (!row) {
      log.warn({ ruleId: data.ruleId }, '规则已删除，跳过队列中的动作');
      return;
    }
    let device: DeviceItem;
    try {
      device = await deviceService.get(data.devicePk);
    } catch {
      log.warn({ devicePk: data.devicePk }, '设备已删除，跳过队列中的动作');
      return;
    }
    await this.executeActions(
      row,
      device,
      data.triggerType,
      data.source,
      data.results,
      data.logic,
      data.matched,
    );
  }

  private async executeActions(
    rule: AlarmRuleRow,
    device: DeviceItem,
    triggerType: 'threshold' | 'event' | 'offline',
    source: Record<string, unknown>,
    results: ReturnType<typeof evaluateConditions>['results'],
    logic: RuleConditionLogic,
    matched = true,
  ): Promise<void> {
    const graph = parseJson<RuleGraph | null>(rule.graph, null);
    const { dag, error } = buildRuleDag(graph);
    if (dag) {
      const outcome = await this.executeDag(rule, device, triggerType, source, results, logic, dag);
      await this.recordExecution(
        rule,
        device,
        triggerType,
        source,
        results,
        logic,
        outcome.actionResults,
        outcome.nodeResults,
        matched,
      );
      return;
    }
    if (error) {
      log.warn({ rule: rule.name, error }, '规则 DAG 数据无效，回退到线性执行');
    }

    const actions = this.runtimeActions(rule);
    const actionResults: Array<{ type: string; ok: boolean; error?: string; skipped?: boolean }> =
      [];
    const vars: Record<string, unknown> = {};

    for (const [actionIndex, action] of actions.entries()) {
      if (action.when) {
        const gate = evaluateConditions([action.when], 'AND', source);
        if (!gate.matched) {
          actionResults.push({ type: action.type, ok: true, skipped: true });
          recordRuleAction(action.type, 'skipped');
          continue;
        }
      }
      try {
        await withSpan(
          `rule.action.${action.type}`,
          () =>
            this.executeAction(
              rule,
              device,
              action,
              triggerType,
              source,
              results,
              logic,
              vars,
              actionIndex,
            ),
          { 'rule.id': rule.id, 'action.type': action.type, 'device.id': device.id },
        );
        actionResults.push({ type: action.type, ok: true });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const circuitOpen = error instanceof ActionCircuitOpenError;
        actionResults.push({
          type: action.type,
          ok: circuitOpen,
          skipped: circuitOpen || undefined,
          error: message,
        });
        if (!circuitOpen) {
          log.warn({ err: error, rule: rule.name, action: action.type }, '规则动作执行失败');
        }
      }
    }

    await this.recordExecution(
      rule,
      device,
      triggerType,
      source,
      results,
      logic,
      actionResults,
      undefined,
      matched,
    );
  }

  /** 按 DAG 连线执行：条件节点走满足/不满足出口，多出口并行，汇聚节点只执行一次 */
  private async executeDag(
    rule: AlarmRuleRow,
    device: DeviceItem,
    triggerType: 'threshold' | 'event' | 'offline',
    source: Record<string, unknown>,
    results: ReturnType<typeof evaluateConditions>['results'],
    logic: RuleConditionLogic,
    dag: RuleDag,
  ): Promise<{
    actionResults: Array<{ type: string; ok: boolean; error?: string; skipped?: boolean }>;
    nodeResults: RuleDagNodeResult[];
  }> {
    const actions = this.runtimeActions(rule);
    const conditions = ruleRuntimeConditions(rule);
    const actionResults: Array<{ type: string; ok: boolean; error?: string; skipped?: boolean }> =
      [];
    const nodeResults: RuleDagNodeResult[] = [];
    const vars: Record<string, unknown> = {};
    const executed = new Set<string>();
    const service = this;

    async function runOutgoing(nodeId: string, handle: 'true' | 'false' | null): Promise<void> {
      const edges = (dag.outgoing.get(nodeId) ?? []).filter(
        (edge) => handle === null || edge.handle === handle,
      );
      await Promise.allSettled(edges.map((edge) => runNode(edge.target)));
    }

    async function runNode(nodeId: string): Promise<void> {
      if (executed.has(nodeId)) return;
      executed.add(nodeId);
      const node = dag.nodes.get(nodeId);
      if (!node) return;
      if (node.type === 'trigger') {
        nodeResults.push({ id: nodeId, type: 'trigger', status: 'executed' });
        await runOutgoing(nodeId, null);
        return;
      }
      if (node.type === 'condition') {
        const condition = conditions[node.conditionIndex ?? -1];
        if (!condition) {
          nodeResults.push({ id: nodeId, type: 'condition', status: 'skipped' });
          return;
        }
        const { matched: conditionMatched } = evaluateConditions([condition], 'AND', source);
        nodeResults.push({
          id: nodeId,
          type: 'condition',
          status: 'executed',
          matched: conditionMatched,
        });
        await runOutgoing(nodeId, conditionMatched ? 'true' : 'false');
        return;
      }
      const action = actions[node.actionIndex ?? -1];
      if (!action) {
        nodeResults.push({ id: nodeId, type: 'action', status: 'skipped' });
        return;
      }
      if (action.when) {
        const gate = evaluateConditions([action.when], 'AND', source);
        if (!gate.matched) {
          actionResults.push({ type: action.type, ok: true, skipped: true });
          recordRuleAction(action.type, 'skipped');
          nodeResults.push({
            id: nodeId,
            type: 'action',
            status: 'skipped',
            actionType: action.type,
          });
          await runOutgoing(nodeId, null);
          return;
        }
      }
      try {
        await withSpan(
          `rule.action.${action.type}`,
          () =>
            service.executeAction(
              rule,
              device,
              action,
              triggerType,
              source,
              results,
              logic,
              vars,
              node.actionIndex ?? -1,
            ),
          { 'rule.id': rule.id, 'action.type': action.type, 'device.id': device.id },
        );
        actionResults.push({ type: action.type, ok: true });
        nodeResults.push({
          id: nodeId,
          type: 'action',
          status: 'executed',
          actionType: action.type,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const circuitOpen = error instanceof ActionCircuitOpenError;
        actionResults.push({
          type: action.type,
          ok: circuitOpen,
          skipped: circuitOpen || undefined,
          error: message,
        });
        nodeResults.push({
          id: nodeId,
          type: 'action',
          status: circuitOpen ? 'skipped' : 'failed',
          actionType: action.type,
          error: message,
        });
        if (!circuitOpen) {
          log.warn({ err: error, rule: rule.name, action: action.type }, '规则动作执行失败');
        }
      }
      await runOutgoing(nodeId, null);
    }

    await runNode(dag.triggerId);
    return { actionResults, nodeResults };
  }

  /** 写出执行记录（按规则+设备 5 秒节流） */
  private async recordExecution(
    rule: AlarmRuleRow,
    device: DeviceItem,
    triggerType: 'threshold' | 'event' | 'offline',
    source: Record<string, unknown>,
    results: ReturnType<typeof evaluateConditions>['results'],
    logic: RuleConditionLogic,
    actionResults: Array<{ type: string; ok: boolean; error?: string; skipped?: boolean }>,
    dagNodes: RuleDagNodeResult[] | undefined,
    matched: boolean,
  ): Promise<void> {
    const at = nowDateTime();
    try {
      // 不满足分支仅用于恢复动作，不计入规则命中次数
      if (matched) {
        const hitFragment = sqlIncrementRuleHit(rule.id, at);
        await db.execute(hitFragment.sql, hitFragment.params);
      }

      // 执行记录按规则+设备 5 秒节流，避免持续命中时记录表膨胀
      const logKey = `${rule.id}:${device.id}`;
      const now = Date.now();
      if (now - (this.lastExecutionLogAt.get(logKey) ?? 0) >= 5_000) {
        this.lastExecutionLogAt.set(logKey, now);
        if (this.lastExecutionLogAt.size > 10_000) this.lastExecutionLogAt.clear();
        const executionFragment = sqlInsertRuleExecution({
          ruleId: rule.id,
          devicePk: device.id,
          deviceId: device.deviceId,
          triggerType,
          matched: matched ? 1 : 0,
          detail: {
            triggerType,
            source,
            conditions: results,
            logic,
            ...(dagNodes ? { dag: dagNodes } : {}),
          },
          actions: this.runtimeActions(rule),
          actionResult: actionResults,
          at,
        });
        await db.execute(executionFragment.sql, executionFragment.params);
      }
    } catch (error) {
      log.warn({ err: error, rule: rule.name }, '规则执行记录写入失败');
    }
  }

  private async retrySend(
    action: { retry?: number },
    label: string,
    send: () => Promise<void>,
  ): Promise<void> {
    const attempts = 1 + Math.min(3, Math.max(0, Number(action.retry) || 0));
    let lastError: unknown;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        await send();
        return;
      } catch (error) {
        lastError = error;
        if (attempt < attempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
        }
      }
    }
    const message = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(`${label} 发送失败：${message}`);
  }

  /**
   * 动作执行入口：网络类动作带熔断保护；执行结果统一写入指标。
   * 实际动作逻辑在 performAction 中。
   */
  private async executeAction(
    rule: AlarmRuleRow,
    device: DeviceItem,
    action: RuleAction,
    triggerType: 'threshold' | 'event' | 'offline',
    source: Record<string, unknown>,
    results: ReturnType<typeof evaluateConditions>['results'],
    logic: RuleConditionLogic,
    vars: Record<string, unknown>,
    actionIndex: number,
  ): Promise<void> {
    const network = NETWORK_ACTION_TYPES.has(action.type);
    const breakerKey = `rule:breaker:${rule.id}:${actionIndex}`;
    let breakerState: { failures: number; openUntil: number } | null = null;

    if (network) {
      breakerState = await cache.getJson<{ failures: number; openUntil: number }>(breakerKey);
      if (breakerState && breakerState.openUntil > Date.now()) {
        recordRuleAction(action.type, 'circuit_open');
        throw new ActionCircuitOpenError();
      }
    }

    try {
      await this.performAction(rule, device, action, triggerType, source, results, logic, vars);
      recordRuleAction(action.type, 'success');
      if (network) await cache.del(breakerKey);
    } catch (error) {
      if (error instanceof ActionCircuitOpenError) throw error;
      recordRuleAction(action.type, 'failure');
      if (network) {
        const limits = await rateLimitService.getLimits();
        const failures = (breakerState?.failures ?? 0) + 1;
        const openUntil =
          failures >= limits.breakerFailures
            ? Date.now() + limits.breakerCooldownSeconds * 1000
            : 0;
        await cache.setJson(
          breakerKey,
          { failures, openUntil },
          limits.breakerCooldownSeconds + 60,
        );
        if (openUntil > 0) {
          recordRateLimited('rule_breaker');
          log.warn(
            { rule: rule.name, action: action.type, failures },
            '规则动作连续失败，进入熔断冷却',
          );
        }
      }
      throw error;
    }
  }

  private async performAction(
    rule: AlarmRuleRow,
    device: DeviceItem,
    action: RuleAction,
    triggerType: 'threshold' | 'event' | 'offline',
    source: Record<string, unknown>,
    results: ReturnType<typeof evaluateConditions>['results'],
    logic: RuleConditionLogic,
    vars: Record<string, unknown>,
  ): Promise<void> {
    const at = nowDateTime();
    const context: Record<string, unknown> = {
      rule: { id: rule.id, name: rule.name, type: rule.rule_type },
      device: {
        id: device.id,
        deviceId: device.deviceId,
        name: device.deviceName,
        productKey: device.productKey,
        status: device.status,
        tags: device.tags,
      },
      params: source,
      value: results[0]?.actual ?? null,
      conditions: results,
      vars,
      ts: at,
    };

    switch (action.type) {
      case 'alarm': {
        const content = action.content
          ? renderTemplate(action.content, context)
          : await this.buildAlarmContent(rule, device, results, logic);
        const level = action.level ?? rule.level;
        const numeric = results.find((item) => typeof item.actual === 'number');
        await this.raise({ ...rule, level }, device, {
          content,
          value: numeric ? Number(numeric.actual) : null,
          detail: { triggerType, source, conditions: results, logic },
        });
        break;
      }
      case 'notify': {
        const content = action.content
          ? renderTemplate(action.content, context)
          : `${rule.name} 命中触发条件：${describeConditions(logic, results) || '规则触发'}`;
        await notifyChannelService.sendCustom({
          ruleName: rule.name,
          title: action.title ? renderTemplate(action.title, context) : rule.name,
          content,
          level: rule.level,
          device: {
            id: device.id,
            deviceId: device.deviceId,
            name: device.deviceName,
            productKey: device.productKey,
          },
          detail: context,
        });
        break;
      }
      case 'http': {
        const url = renderTemplate(action.url, context);
        if (!/^https?:\/\//i.test(url)) throw new Error('HTTP 动作地址不合法');
        const body = action.body
          ? renderTemplate(action.body, context)
          : JSON.stringify({
              rule: context.rule,
              device: context.device,
              params: source,
              conditions: results,
              occurredAt: at,
            });
        const attempts = 1 + Math.min(3, Math.max(0, Number(action.retry) || 0));
        let lastError: unknown;
        for (let attempt = 0; attempt < attempts; attempt += 1) {
          try {
            const response = await fetch(url, {
              method: action.method === 'PUT' ? 'PUT' : 'POST',
              headers: { 'Content-Type': 'application/json', ...(action.headers ?? {}) },
              body,
              signal: AbortSignal.timeout(5_000),
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            lastError = null;
            break;
          } catch (error) {
            lastError = error;
            if (attempt < attempts - 1) {
              await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
            }
          }
        }
        if (lastError) throw lastError;
        break;
      }
      case 'mqtt': {
        const topic = renderTemplate(action.topic, context);
        const payload = action.payload
          ? renderTemplate(action.payload, context)
          : JSON.stringify({
              rule: rule.name,
              deviceId: device.deviceId,
              params: source,
              ts: Date.now(),
            });
        {
          const attempts = 1 + Math.min(3, Math.max(0, Number(action.retry) || 0));
          let lastError: unknown;
          for (let attempt = 0; attempt < attempts; attempt += 1) {
            try {
              await publishDownlink(topic, payload);
              lastError = null;
              break;
            } catch (error) {
              lastError = error;
              if (attempt < attempts - 1) {
                await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
              }
            }
          }
          if (lastError) throw lastError;
        }
        break;
      }
      case 'kafka': {
        const topic = renderTemplate(action.topic, context);
        const key = action.key ? renderTemplate(action.key, context) : undefined;
        const payload = action.payload
          ? renderTemplate(action.payload, context)
          : JSON.stringify({
              rule: context.rule,
              device: context.device,
              params: source,
              conditions: results,
              occurredAt: at,
            });
        await this.retrySend(action, 'Kafka', () =>
          mqBridgeService.publishKafka({ topic, key, payload }),
        );
        break;
      }
      case 'rabbitmq': {
        const exchange = action.exchange ? renderTemplate(action.exchange, context) : undefined;
        const routingKey = action.routingKey
          ? renderTemplate(action.routingKey, context)
          : undefined;
        const queue = action.queue ? renderTemplate(action.queue, context) : undefined;
        const payload = action.payload
          ? renderTemplate(action.payload, context)
          : JSON.stringify({
              rule: context.rule,
              device: context.device,
              params: source,
              conditions: results,
              occurredAt: at,
            });
        await this.retrySend(action, 'RabbitMQ', () =>
          mqBridgeService.publishRabbit({ exchange, routingKey, queue, payload }),
        );
        break;
      }
      case 'transform': {
        Object.assign(vars, renderTransform(action.mapping ?? {}, context));
        break;
      }
      case 'command': {
        if (action.kind === 'service') {
          if (!action.identifier) throw new Error('服务调用缺少 serviceId');
          await commandService.sendService(device.id, action.identifier, action.params ?? {}, 0);
        } else {
          await commandService.setPropertyDesired(device.id, action.params ?? {}, null);
        }
        break;
      }
      default:
        break;
    }
  }

  private async buildAlarmContent(
    rule: AlarmRuleRow,
    device: DeviceItem,
    results: ReturnType<typeof evaluateConditions>['results'],
    logic: RuleConditionLogic,
  ): Promise<string> {
    if (results.length === 0) return `${rule.name}：规则触发`;
    if (results.length === 1 && rule.identifier && rule.operator) {
      const meta = await this.getPropertyMeta(rule.product_id ?? device.productId, rule.identifier);
      const unit = meta.unit ? ` ${meta.unit}` : '';
      return `${rule.name}：${meta.name} ${String(results[0]!.actual)}${unit} ${
        rule.operator
      } ${String(results[0]!.expected)}${unit}`;
    }
    return `${rule.name}：${describeConditions(logic, results)}`;
  }

  private async clearThresholdAlarm(rule: AlarmRuleRow, device: DeviceItem): Promise<void> {
    const fragment = sqlClearAlarmsByRuleDevice(rule.id, device.id, true, nowDateTime());
    const result = await db.execute(fragment.sql, fragment.params);
    if (result.affectedRows > 0) {
      events.emit(PlatformEvents.ALARM_CLEARED, {
        ruleId: rule.id,
        devicePk: device.id,
        auto: true,
      });
    }
  }

  private async onPropertyReported(payload: PropertyReportedPayload): Promise<void> {
    const { device, params } = payload;
    const rules = (await this.getEnabledRules(device.productId)).filter(
      (rule) => rule.rule_type === 'threshold',
    );
    if (rules.length === 0) return;
    const source = await this.thresholdSource(device, params);
    for (const rule of rules) {
      await this.evaluateRule(rule, device, 'threshold', source);
    }
  }

  private async onDeviceEvent(payload: DeviceEventPayload): Promise<void> {
    const { device, eventId, params, level } = payload;
    const rules = (await this.getEnabledRules(device.productId)).filter(
      (rule) =>
        rule.rule_type === 'event' &&
        rule.identifier === eventId &&
        (!rule.event_level_filter || rule.event_level_filter === level),
    );
    for (const rule of rules) {
      await this.evaluateRule(rule, device, 'event', {
        ...params,
        eventId,
        eventLevel: level,
      });
    }
  }

  private async onDeviceOffline(device: DeviceItem): Promise<void> {
    const rules = (await this.getEnabledRules(device.productId)).filter(
      (rule) => rule.rule_type === 'offline',
    );
    for (const rule of rules) {
      await this.evaluateRule(rule, device, 'offline', {
        lastSeenAt: device.lastSeenAt,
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
