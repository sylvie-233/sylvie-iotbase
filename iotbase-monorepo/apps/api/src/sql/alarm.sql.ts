import type { SqlFragment } from '@iotbase/db';
import { escapeLike } from '@iotbase/utils';

export interface AlarmRuleRow {
  id: number;
  name: string;
  rule_type: string;
  level: string;
  enabled: number;
  product_id: number | null;
  device_pk: number | null;
  identifier: string | null;
  operator: string | null;
  threshold: number | null;
  event_level_filter: string | null;
  silence_minutes: number;
  description: string | null;
  conditions: unknown;
  condition_logic: string;
  actions: unknown;
  scope_tags: unknown;
  scope_group_id: number | null;
  for_seconds: number;
  hit_count: number;
  last_triggered_at: string | null;
  graph: unknown;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  product_name: string | null;
  device_name: string | null;
}

export interface AlarmRecordRow {
  id: number;
  rule_id: number;
  rule_name: string;
  rule_type: string;
  device_pk: number;
  device_id: string;
  device_name: string;
  product_key: string;
  level: string;
  status: string;
  content: string;
  value: number | null;
  detail: unknown;
  first_at: string;
  last_at: string;
  event_count: number;
  acknowledged_at: string | null;
  acknowledged_by: number | null;
  cleared_at: string | null;
  cleared_by: number | null;
  auto_cleared: number;
  created_at: string;
  updated_at: string;
}

const RULE_SELECT = `
  SELECT r.*, p.name AS product_name, d.device_name AS device_name
  FROM iot_alarm_rule r
  LEFT JOIN iot_product p ON p.id = r.product_id
  LEFT JOIN iot_device d ON d.id = r.device_pk
`;

export const sqlSelectAlarmRules = (
  query: { keyword?: string; ruleType?: string; enabled?: number },
  limit: number,
  offset: number,
): SqlFragment => {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (query.keyword) {
    clauses.push("r.name LIKE ? ESCAPE '\\\\'");
    params.push(`%${escapeLike(query.keyword)}%`);
  }
  if (query.ruleType) {
    clauses.push('r.rule_type = ?');
    params.push(query.ruleType);
  }
  if (query.enabled === 0 || query.enabled === 1) {
    clauses.push('r.enabled = ?');
    params.push(query.enabled);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  return {
    sql: `${RULE_SELECT} ${where} ORDER BY r.id DESC LIMIT ? OFFSET ?`,
    params: [...params, limit, offset],
  };
};

export const sqlCountAlarmRules = (query: {
  keyword?: string;
  ruleType?: string;
  enabled?: number;
}): SqlFragment => {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (query.keyword) {
    clauses.push("r.name LIKE ? ESCAPE '\\\\'");
    params.push(`%${escapeLike(query.keyword)}%`);
  }
  if (query.ruleType) {
    clauses.push('r.rule_type = ?');
    params.push(query.ruleType);
  }
  if (query.enabled === 0 || query.enabled === 1) {
    clauses.push('r.enabled = ?');
    params.push(query.enabled);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  return { sql: `SELECT COUNT(*) AS total FROM iot_alarm_rule r ${where}`, params };
};

export const sqlSelectAlarmRuleById = (id: number): SqlFragment => ({
  sql: `${RULE_SELECT} WHERE r.id = ? LIMIT 1`,
  params: [id],
});

/** 某产品可命中的启用规则（含全局规则） */
export const sqlSelectEnabledRulesForProduct = (productId: number): SqlFragment => ({
  sql: `SELECT * FROM iot_alarm_rule WHERE enabled = 1 AND (product_id = ? OR product_id IS NULL)`,
  params: [productId],
});

export const sqlInsertAlarmRule = (input: {
  name: string;
  ruleType: string;
  level: string;
  enabled: number;
  productId: number | null;
  devicePk: number | null;
  identifier: string | null;
  operator: string | null;
  threshold: number | null;
  eventLevelFilter: string | null;
  silenceMinutes: number;
  description: string | null;
  conditions: string | null;
  conditionLogic: string;
  actions: string | null;
  scopeTags: string | null;
  scopeGroupId: number | null;
  forSeconds: number;
  graph: string | null;
  createdBy: number | null;
  at: string;
}): SqlFragment => ({
  sql: `INSERT INTO iot_alarm_rule
        (name, rule_type, level, enabled, product_id, device_pk, identifier, operator, threshold,
         event_level_filter, silence_minutes, description, conditions, condition_logic, actions,
         scope_tags, scope_group_id, for_seconds, graph, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  params: [
    input.name,
    input.ruleType,
    input.level,
    input.enabled,
    input.productId,
    input.devicePk,
    input.identifier,
    input.operator,
    input.threshold,
    input.eventLevelFilter,
    input.silenceMinutes,
    input.description,
    input.conditions,
    input.conditionLogic,
    input.actions,
    input.scopeTags,
    input.scopeGroupId,
    input.forSeconds,
    input.graph,
    input.createdBy,
    input.at,
    input.at,
  ],
});

export const sqlUpdateAlarmRule = (
  id: number,
  input: {
    name: string;
    level: string;
    enabled: number;
    productId: number | null;
    devicePk: number | null;
    identifier: string | null;
    operator: string | null;
    threshold: number | null;
    eventLevelFilter: string | null;
    silenceMinutes: number;
    description: string | null;
    conditions: string | null;
    conditionLogic: string;
    actions: string | null;
    scopeTags: string | null;
    scopeGroupId: number | null;
    forSeconds: number;
    graph: string | null;
  },
  at: string,
): SqlFragment => ({
  sql: `UPDATE iot_alarm_rule SET
          name = ?, level = ?, enabled = ?, product_id = ?, device_pk = ?, identifier = ?,
          operator = ?, threshold = ?, event_level_filter = ?, silence_minutes = ?, description = ?,
          conditions = ?, condition_logic = ?, actions = ?, scope_tags = ?, scope_group_id = ?,
          for_seconds = ?, graph = ?, updated_at = ?
        WHERE id = ?`,
  params: [
    input.name,
    input.level,
    input.enabled,
    input.productId,
    input.devicePk,
    input.identifier,
    input.operator,
    input.threshold,
    input.eventLevelFilter,
    input.silenceMinutes,
    input.description,
    input.conditions,
    input.conditionLogic,
    input.actions,
    input.scopeTags,
    input.scopeGroupId,
    input.forSeconds,
    input.graph,
    at,
    id,
  ],
});

export const sqlDeleteAlarmRule = (id: number): SqlFragment => ({
  sql: 'DELETE FROM iot_alarm_rule WHERE id = ?',
  params: [id],
});

function recordFilters(filters: {
  status?: string;
  level?: string;
  devicePk?: number;
  keyword?: string;
}): { where: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.status) {
    clauses.push('status = ?');
    params.push(filters.status);
  }
  if (filters.level) {
    clauses.push('level = ?');
    params.push(filters.level);
  }
  if (filters.devicePk) {
    clauses.push('device_pk = ?');
    params.push(filters.devicePk);
  }
  if (filters.keyword) {
    clauses.push(
      "(content LIKE ? ESCAPE '\\\\' OR device_name LIKE ? ESCAPE '\\\\' OR device_id LIKE ? ESCAPE '\\\\')",
    );
    const like = `%${escapeLike(filters.keyword)}%`;
    params.push(like, like, like);
  }
  return { where: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

export const sqlSelectAlarmRecords = (
  filters: { status?: string; level?: string; devicePk?: number; keyword?: string },
  limit: number,
  offset: number,
): SqlFragment => {
  const { where, params } = recordFilters(filters);
  return {
    sql: `SELECT * FROM iot_alarm_record ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
    params: [...params, limit, offset],
  };
};

/** 导出场景：不翻页，限制最大行数 */
export const sqlSelectAlarmRecordsForExport = (
  filters: { status?: string; level?: string; devicePk?: number; keyword?: string },
  limit: number,
): SqlFragment => {
  const { where, params } = recordFilters(filters);
  return {
    sql: `SELECT * FROM iot_alarm_record ${where} ORDER BY id DESC LIMIT ?`,
    params: [...params, limit],
  };
};

export const sqlCountAlarmRecords = (filters: {
  status?: string;
  level?: string;
  devicePk?: number;
  keyword?: string;
}): SqlFragment => {
  const { where, params } = recordFilters(filters);
  return { sql: `SELECT COUNT(*) AS total FROM iot_alarm_record ${where}`, params };
};

export const sqlSelectAlarmRecordById = (id: number): SqlFragment => ({
  sql: 'SELECT * FROM iot_alarm_record WHERE id = ? LIMIT 1',
  params: [id],
});

/** 同规则同设备的未清除告警（用于收敛） */
export const sqlSelectActiveAlarm = (ruleId: number, devicePk: number): SqlFragment => ({
  sql: `SELECT * FROM iot_alarm_record
        WHERE rule_id = ? AND device_pk = ? AND status IN ('active', 'acknowledged')
        ORDER BY id DESC LIMIT 1`,
  params: [ruleId, devicePk],
});

/** 静默窗口内最近一条已清除告警（用于重新打开而非新建） */
export const sqlSelectRecentClearedAlarm = (
  ruleId: number,
  devicePk: number,
  clearedAfter: string,
): SqlFragment => ({
  sql: `SELECT * FROM iot_alarm_record
        WHERE rule_id = ? AND device_pk = ? AND status = 'cleared'
          AND cleared_at IS NOT NULL AND cleared_at >= ?
        ORDER BY cleared_at DESC, id DESC LIMIT 1`,
  params: [ruleId, devicePk, clearedAfter],
});

/** 静默窗口内重新打开已清除告警 */
export const sqlReopenAlarm = (
  id: number,
  input: { content: string; value: number | null; detail: unknown },
  at: string,
): SqlFragment => ({
  sql: `UPDATE iot_alarm_record SET
          status = 'active', content = ?, value = ?, detail = ?, last_at = ?,
          event_count = event_count + 1, acknowledged_at = NULL, acknowledged_by = NULL,
          cleared_at = NULL, cleared_by = NULL, auto_cleared = 0, updated_at = ?
        WHERE id = ? AND status = 'cleared'`,
  params: [
    input.content.slice(0, 255),
    input.value,
    input.detail === null || input.detail === undefined ? null : JSON.stringify(input.detail),
    at,
    at,
    id,
  ],
});

export const sqlInsertAlarm = (input: {
  ruleId: number;
  ruleName: string;
  ruleType: string;
  devicePk: number;
  deviceId: string;
  deviceName: string;
  productKey: string;
  level: string;
  content: string;
  value: number | null;
  detail: unknown;
  at: string;
}): SqlFragment => ({
  sql: `INSERT INTO iot_alarm_record
        (rule_id, rule_name, rule_type, device_pk, device_id, device_name, product_key, level,
         status, content, value, detail, first_at, last_at, event_count, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, 1, ?, ?)`,
  params: [
    input.ruleId,
    input.ruleName,
    input.ruleType,
    input.devicePk,
    input.deviceId,
    input.deviceName,
    input.productKey,
    input.level,
    input.content.slice(0, 255),
    input.value,
    input.detail === null || input.detail === undefined ? null : JSON.stringify(input.detail),
    input.at,
    input.at,
    input.at,
    input.at,
  ],
});

export const sqlTriggerAlarm = (
  id: number,
  input: { content: string; value: number | null; detail: unknown },
  at: string,
): SqlFragment => ({
  sql: `UPDATE iot_alarm_record SET
          content = ?, value = ?, detail = ?, last_at = ?, event_count = event_count + 1, updated_at = ?
        WHERE id = ?`,
  params: [
    input.content.slice(0, 255),
    input.value,
    input.detail === null || input.detail === undefined ? null : JSON.stringify(input.detail),
    at,
    at,
    id,
  ],
});

export const sqlAcknowledgeAlarm = (id: number, userId: number, at: string): SqlFragment => ({
  sql: `UPDATE iot_alarm_record
        SET status = 'acknowledged', acknowledged_at = ?, acknowledged_by = ?, updated_at = ?
        WHERE id = ? AND status = 'active'`,
  params: [at, userId, at, id],
});

export const sqlClearAlarm = (
  id: number,
  userId: number | null,
  auto: boolean,
  at: string,
): SqlFragment => ({
  sql: `UPDATE iot_alarm_record
        SET status = 'cleared', cleared_at = ?, cleared_by = ?, auto_cleared = ?, updated_at = ?
        WHERE id = ? AND status IN ('active', 'acknowledged')`,
  params: [at, userId, auto ? 1 : 0, at, id],
});

export const sqlClearAlarmsByRuleDevice = (
  ruleId: number,
  devicePk: number,
  auto: boolean,
  at: string,
): SqlFragment => ({
  sql: `UPDATE iot_alarm_record
        SET status = 'cleared', cleared_at = ?, auto_cleared = ?, updated_at = ?
        WHERE rule_id = ? AND device_pk = ? AND status IN ('active', 'acknowledged')`,
  params: [at, auto ? 1 : 0, at, ruleId, devicePk],
});

export const sqlClearOfflineAlarms = (devicePk: number, at: string): SqlFragment => ({
  sql: `UPDATE iot_alarm_record
        SET status = 'cleared', cleared_at = ?, auto_cleared = 1, updated_at = ?
        WHERE device_pk = ? AND rule_type = 'offline' AND status IN ('active', 'acknowledged')`,
  params: [at, at, devicePk],
});

export const sqlCountAlarmsByStatus = (): SqlFragment => ({
  sql: 'SELECT status, COUNT(*) AS total FROM iot_alarm_record GROUP BY status',
  params: [],
});

export const sqlCountActiveAlarmsByLevel = (): SqlFragment => ({
  sql: `SELECT level, COUNT(*) AS total FROM iot_alarm_record
        WHERE status IN ('active', 'acknowledged') GROUP BY level`,
  params: [],
});

/** 近 N 天新增告警趋势（按首次触发日期分组） */
export const sqlAlarmTrend = (fromDate: string): SqlFragment => ({
  sql: `SELECT DATE_FORMAT(first_at, '%Y-%m-%d') AS day, COUNT(*) AS total
        FROM iot_alarm_record
        WHERE first_at >= ?
        GROUP BY day ORDER BY day ASC`,
  params: [`${fromDate} 00:00:00`],
});

const idPlaceholders = (ids: number[]): string => ids.map(() => '?').join(',');

export const sqlBatchAcknowledgeAlarms = (
  ids: number[],
  userId: number,
  at: string,
): SqlFragment => {
  if (ids.length === 0) return { sql: 'SELECT 1 WHERE 1 = 0', params: [] };
  return {
    sql: `UPDATE iot_alarm_record
          SET status = 'acknowledged', acknowledged_at = ?, acknowledged_by = ?, updated_at = ?
          WHERE id IN (${idPlaceholders(ids)}) AND status = 'active'`,
    params: [at, userId, at, ...ids],
  };
};

export const sqlBatchClearAlarms = (
  ids: number[],
  userId: number,
  at: string,
): SqlFragment => {
  if (ids.length === 0) return { sql: 'SELECT 1 WHERE 1 = 0', params: [] };
  return {
    sql: `UPDATE iot_alarm_record
          SET status = 'cleared', cleared_at = ?, cleared_by = ?, auto_cleared = 0, updated_at = ?
          WHERE id IN (${idPlaceholders(ids)}) AND status IN ('active', 'acknowledged')`,
    params: [at, userId, at, ...ids],
  };
};

export interface RuleExecutionRow {
  id: number;
  rule_id: number;
  device_pk: number;
  device_id: string;
  trigger_type: string;
  matched: number;
  detail: unknown;
  actions: unknown;
  action_result: unknown;
  created_at: string;
}

export const sqlInsertRuleExecution = (input: {
  ruleId: number;
  devicePk: number;
  deviceId: string;
  triggerType: string;
  matched: number;
  detail: unknown;
  actions: unknown;
  actionResult: unknown;
  at: string;
}): SqlFragment => ({
  sql: `INSERT INTO iot_rule_execution
        (rule_id, device_pk, device_id, trigger_type, matched, detail, actions, action_result, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  params: [
    input.ruleId,
    input.devicePk,
    input.deviceId,
    input.triggerType,
    input.matched,
    input.detail === null || input.detail === undefined ? null : JSON.stringify(input.detail),
    input.actions === null || input.actions === undefined ? null : JSON.stringify(input.actions),
    input.actionResult === null || input.actionResult === undefined
      ? null
      : JSON.stringify(input.actionResult),
    input.at,
  ],
});

export const sqlSelectRuleExecutions = (
  ruleId: number,
  limit: number,
  offset: number,
): SqlFragment => ({
  sql: 'SELECT * FROM iot_rule_execution WHERE rule_id = ? ORDER BY id DESC LIMIT ? OFFSET ?',
  params: [ruleId, limit, offset],
});

export const sqlCountRuleExecutions = (ruleId: number): SqlFragment => ({
  sql: 'SELECT COUNT(*) AS total FROM iot_rule_execution WHERE rule_id = ?',
  params: [ruleId],
});

export const sqlIncrementRuleHit = (ruleId: number, at: string): SqlFragment => ({
  sql: 'UPDATE iot_alarm_rule SET hit_count = hit_count + 1, last_triggered_at = ? WHERE id = ?',
  params: [at, ruleId],
});

export interface RuleVersionRow {
  id: number;
  rule_id: number;
  version: number;
  snapshot: unknown;
  created_by: number | null;
  created_at: string;
}

export const sqlInsertRuleVersion = (input: {
  ruleId: number;
  snapshot: unknown;
  createdBy: number | null;
  at: string;
}): SqlFragment => ({
  sql: `INSERT INTO iot_rule_version (rule_id, version, snapshot, created_by, created_at)
        SELECT ?, COALESCE(MAX(version), 0) + 1, ?, ?, ?
        FROM iot_rule_version WHERE rule_id = ?`,
  params: [
    input.ruleId,
    input.snapshot === null || input.snapshot === undefined
      ? null
      : JSON.stringify(input.snapshot),
    input.createdBy,
    input.at,
    input.ruleId,
  ],
});

export const sqlSelectRuleVersions = (ruleId: number, limit = 50): SqlFragment => ({
  sql: 'SELECT * FROM iot_rule_version WHERE rule_id = ? ORDER BY version DESC LIMIT ?',
  params: [ruleId, limit],
});

export const sqlSelectRuleVersionById = (id: number): SqlFragment => ({
  sql: 'SELECT * FROM iot_rule_version WHERE id = ? LIMIT 1',
  params: [id],
});

export const sqlCountRuleExecutionsTotal = (ruleId: number): SqlFragment => ({
  sql: 'SELECT COUNT(*) AS total FROM iot_rule_execution WHERE rule_id = ?',
  params: [ruleId],
});

export const sqlRuleExecutionTrend = (ruleId: number, fromDate: string): SqlFragment => ({
  sql: `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(*) AS total
        FROM iot_rule_execution
        WHERE rule_id = ? AND created_at >= ?
        GROUP BY day ORDER BY day ASC`,
  params: [ruleId, `${fromDate} 00:00:00`],
});

export const sqlSelectRecentExecutionResults = (ruleId: number, limit = 500): SqlFragment => ({
  sql: 'SELECT action_result FROM iot_rule_execution WHERE rule_id = ? ORDER BY id DESC LIMIT ?',
  params: [ruleId, limit],
});
