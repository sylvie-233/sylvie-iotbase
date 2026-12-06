import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  alarmBatchSchema,
  alarmIdParamSchema,
  alarmRecordQuerySchema,
  alarmRuleInputSchema,
  alarmRuleQuerySchema,
  ruleExecutionQuerySchema,
  ruleRollbackSchema,
  ruleTestSchema,
} from '../schemas/alarm.schema.js';
import {
  alarmRecordSchema,
  alarmRuleSchema,
  alarmStatsSchema,
  paginatedSchema,
  ruleExecutionSchema,
  ruleStatsSchema,
  ruleTemplateSchema,
  ruleTestResultSchema,
  ruleVersionSchema,
} from '../schemas/models.js';
import { RULE_TEMPLATES } from '../config/rule-templates.js';
import { alarmService } from '../services/alarm.service.js';
import { nowDateTime } from '@iotbase/utils';
import { toCsv } from '../utils/csv.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listRulesRoute = createRoute({
  method: 'get',
  path: '/api/alarm-rules',
  tags: ['告警'],
  summary: '告警规则列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_VIEW)] as const,
  request: { query: alarmRuleQuerySchema },
  responses: {
    200: {
      description: '规则分页列表',
      content: { 'application/json': { schema: paginatedSchema(alarmRuleSchema) } },
    },
    ...ErrorResponses,
  },
});

const createRuleRoute = createRoute({
  method: 'post',
  path: '/api/alarm-rules',
  tags: ['告警'],
  summary: '创建告警规则（阈值 / 事件 / 离线）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: alarmRuleInputSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建成功',
      content: { 'application/json': { schema: apiResponseSchema(alarmRuleSchema) } },
    },
    ...ErrorResponses,
  },
});

const ruleTemplatesRoute = createRoute({
  method: 'get',
  path: '/api/alarm-rules/templates',
  tags: ['告警'],
  summary: '规则模板列表（常见场景）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_VIEW)] as const,
  responses: {
    200: {
      description: '规则模板',
      content: {
        'application/json': { schema: apiResponseSchema(z.array(ruleTemplateSchema)) },
      },
    },
    ...ErrorResponses,
  },
});

const ruleDetailRoute = createRoute({
  method: 'get',
  path: '/api/alarm-rules/{id}',
  tags: ['告警'],
  summary: '告警规则详情',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_VIEW)] as const,
  request: { params: alarmIdParamSchema },
  responses: {
    200: {
      description: '规则详情',
      content: { 'application/json': { schema: apiResponseSchema(alarmRuleSchema) } },
    },
    ...ErrorResponses,
  },
});

const updateRuleRoute = createRoute({
  method: 'put',
  path: '/api/alarm-rules/{id}',
  tags: ['告警'],
  summary: '更新告警规则',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_MANAGE)] as const,
  request: {
    params: alarmIdParamSchema,
    body: { content: { 'application/json': { schema: alarmRuleInputSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新成功',
      content: { 'application/json': { schema: apiResponseSchema(alarmRuleSchema) } },
    },
    ...ErrorResponses,
  },
});

const ruleExecutionsRoute = createRoute({
  method: 'get',
  path: '/api/alarm-rules/{id}/executions',
  tags: ['告警'],
  summary: '规则执行记录（命中后）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_VIEW)] as const,
  request: { params: alarmIdParamSchema, query: ruleExecutionQuerySchema },
  responses: {
    200: {
      description: '执行记录分页列表',
      content: { 'application/json': { schema: paginatedSchema(ruleExecutionSchema) } },
    },
    ...ErrorResponses,
  },
});

const testRuleRoute = createRoute({
  method: 'post',
  path: '/api/alarm-rules/{id}/test',
  tags: ['告警'],
  summary: '规则调试（只评估条件，不执行动作）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_VIEW)] as const,
  request: {
    params: alarmIdParamSchema,
    body: { content: { 'application/json': { schema: ruleTestSchema } }, required: true },
  },
  responses: {
    200: {
      description: '调试结果',
      content: { 'application/json': { schema: apiResponseSchema(ruleTestResultSchema) } },
    },
    ...ErrorResponses,
  },
});

const ruleVersionsRoute = createRoute({
  method: 'get',
  path: '/api/alarm-rules/{id}/versions',
  tags: ['告警'],
  summary: '规则版本历史（最近 50 个）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_VIEW)] as const,
  request: { params: alarmIdParamSchema },
  responses: {
    200: {
      description: '版本列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(ruleVersionSchema)) } },
    },
    ...ErrorResponses,
  },
});

const rollbackRuleRoute = createRoute({
  method: 'post',
  path: '/api/alarm-rules/{id}/rollback',
  tags: ['告警'],
  summary: '回滚规则到指定版本',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_MANAGE)] as const,
  request: {
    params: alarmIdParamSchema,
    body: { content: { 'application/json': { schema: ruleRollbackSchema } }, required: true },
  },
  responses: {
    200: {
      description: '回滚后的规则',
      content: { 'application/json': { schema: apiResponseSchema(alarmRuleSchema) } },
    },
    ...ErrorResponses,
  },
});

const ruleStatsRoute = createRoute({
  method: 'get',
  path: '/api/alarm-rules/{id}/stats',
  tags: ['告警'],
  summary: '规则执行指标',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_VIEW)] as const,
  request: { params: alarmIdParamSchema },
  responses: {
    200: {
      description: '规则执行指标',
      content: { 'application/json': { schema: apiResponseSchema(ruleStatsSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteRuleRoute = createRoute({
  method: 'delete',
  path: '/api/alarm-rules/{id}',
  tags: ['告警'],
  summary: '删除告警规则',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_MANAGE)] as const,
  request: { params: alarmIdParamSchema },
  responses: {
    200: {
      description: '已删除',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

const listRecordsRoute = createRoute({
  method: 'get',
  path: '/api/alarms',
  tags: ['告警'],
  summary: '告警台账',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_VIEW)] as const,
  request: { query: alarmRecordQuerySchema },
  responses: {
    200: {
      description: '告警分页列表',
      content: { 'application/json': { schema: paginatedSchema(alarmRecordSchema) } },
    },
    ...ErrorResponses,
  },
});

const statsRoute = createRoute({
  method: 'get',
  path: '/api/alarms/stats',
  tags: ['告警'],
  summary: '告警统计（状态与级别）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_VIEW)] as const,
  responses: {
    200: {
      description: '告警统计',
      content: { 'application/json': { schema: apiResponseSchema(alarmStatsSchema) } },
    },
    ...ErrorResponses,
  },
});

const exportRoute = createRoute({
  method: 'get',
  path: '/api/alarms/export',
  tags: ['告警'],
  summary: '导出告警台账（CSV，最多 5000 条）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_VIEW)] as const,
  request: { query: alarmRecordQuerySchema },
  responses: {
    200: {
      description: 'CSV 文件',
      content: { 'text/csv': { schema: z.string() } },
    },
    ...ErrorResponses,
  },
});

const levelLabel: Record<string, string> = {
  critical: '紧急',
  major: '重要',
  minor: '一般',
  info: '提示',
};
const statusLabel: Record<string, string> = {
  active: '待处理',
  acknowledged: '已确认',
  cleared: '已清除',
};
const typeLabel: Record<string, string> = {
  threshold: '阈值',
  event: '事件',
  offline: '离线',
};

const batchRoute = createRoute({
  method: 'post',
  path: '/api/alarms/batch',
  tags: ['告警'],
  summary: '批量确认 / 清除告警（最多 200 条）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: alarmBatchSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新数量',
      content: {
        'application/json': {
          schema: apiResponseSchema(z.object({ updated: z.number() })),
        },
      },
    },
    ...ErrorResponses,
  },
});

const acknowledgeRoute = createRoute({
  method: 'post',
  path: '/api/alarms/{id}/acknowledge',
  tags: ['告警'],
  summary: '确认告警',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_MANAGE)] as const,
  request: { params: alarmIdParamSchema },
  responses: {
    200: {
      description: '已确认',
      content: { 'application/json': { schema: apiResponseSchema(alarmRecordSchema) } },
    },
    ...ErrorResponses,
  },
});

const clearRoute = createRoute({
  method: 'post',
  path: '/api/alarms/{id}/clear',
  tags: ['告警'],
  summary: '清除告警',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_MANAGE)] as const,
  request: { params: alarmIdParamSchema },
  responses: {
    200: {
      description: '已清除',
      content: { 'application/json': { schema: apiResponseSchema(alarmRecordSchema) } },
    },
    ...ErrorResponses,
  },
});

export function registerAlarmRoutes(app: App): void {
  app.openapi(listRulesRoute, async (c) => {
    const query = c.req.valid('query');
    const result = await alarmService.listRules(query);
    return c.json(okBody(result), 200);
  });

  app.openapi(createRuleRoute, async (c) => {
    const operator = c.get('user');
    const input = c.req.valid('json');
    const rule = await alarmService.createRule(input, operator.id);
    return c.json(okBody(rule, '规则已创建'), 200);
  });

  app.openapi(ruleTemplatesRoute, async (c) => {
    return c.json(okBody(RULE_TEMPLATES), 200);
  });

  app.openapi(ruleDetailRoute, async (c) => {
    const { id } = c.req.valid('param');
    const rule = await alarmService.getRule(Number(id));
    return c.json(okBody(rule), 200);
  });

  app.openapi(updateRuleRoute, async (c) => {
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    const operator = c.get('user');
    const rule = await alarmService.updateRule(Number(id), input, operator.id);
    return c.json(okBody(rule, '规则已更新'), 200);
  });

  app.openapi(ruleExecutionsRoute, async (c) => {
    const { id } = c.req.valid('param');
    const query = c.req.valid('query');
    const result = await alarmService.listExecutions(Number(id), query);
    return c.json(okBody(result), 200);
  });

  app.openapi(testRuleRoute, async (c) => {
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    const result = await alarmService.testRule(Number(id), input);
    return c.json(okBody(result), 200);
  });

  app.openapi(ruleVersionsRoute, async (c) => {
    const { id } = c.req.valid('param');
    const versions = await alarmService.listVersions(Number(id));
    return c.json(okBody(versions), 200);
  });

  app.openapi(rollbackRuleRoute, async (c) => {
    const operator = c.get('user');
    const { id } = c.req.valid('param');
    const { versionId } = c.req.valid('json');
    const rule = await alarmService.rollbackVersion(Number(id), versionId, operator.id);
    return c.json(okBody(rule, '规则已回滚'), 200);
  });

  app.openapi(ruleStatsRoute, async (c) => {
    const { id } = c.req.valid('param');
    const stats = await alarmService.ruleStats(Number(id));
    return c.json(okBody(stats), 200);
  });

  app.openapi(deleteRuleRoute, async (c) => {
    const { id } = c.req.valid('param');
    await alarmService.removeRule(Number(id));
    return c.json(okBody(null, '规则已删除'), 200);
  });

  app.openapi(listRecordsRoute, async (c) => {
    const query = c.req.valid('query');
    const result = await alarmService.listRecords(query);
    return c.json(okBody(result), 200);
  });

  app.openapi(statsRoute, async (c) => {
    const stats = await alarmService.stats();
    return c.json(okBody(stats), 200);
  });

  app.openapi(exportRoute, async (c) => {
    const query = c.req.valid('query');
    const records = await alarmService.exportRecords(query);
    const rows: Array<Array<string | number | null>> = [
      [
        '告警ID',
        '级别',
        '状态',
        '规则',
        '类型',
        '设备',
        'DeviceId',
        '告警内容',
        '数值',
        '次数',
        '首次触发',
        '最近触发',
        '确认时间',
        '清除时间',
        '自动恢复',
      ],
    ];
    for (const record of records) {
      rows.push([
        record.id,
        levelLabel[record.level] ?? record.level,
        statusLabel[record.status] ?? record.status,
        record.ruleName,
        typeLabel[record.ruleType] ?? record.ruleType,
        record.deviceName,
        record.deviceId,
        record.content,
        record.value,
        record.count,
        record.firstAt,
        record.lastAt,
        record.acknowledgedAt,
        record.clearedAt,
        record.autoCleared ? '是' : '否',
      ]);
    }
    const csv = toCsv(rows);
    const filename = `alarms-${nowDateTime().replace(/[: ]/g, '-')}.csv`;
    return c.body(csv, 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
  });

  app.openapi(batchRoute, async (c) => {
    const operator = c.get('user');
    const { ids, action } = c.req.valid('json');
    const updated = await alarmService.batchAction(ids, action, operator.id);
    return c.json(
      okBody(
        { updated },
        action === 'acknowledge' ? `已确认 ${updated} 条告警` : `已清除 ${updated} 条告警`,
      ),
      200,
    );
  });

  app.openapi(acknowledgeRoute, async (c) => {
    const operator = c.get('user');
    const { id } = c.req.valid('param');
    const record = await alarmService.acknowledge(Number(id), operator.id);
    return c.json(okBody(record, '告警已确认'), 200);
  });

  app.openapi(clearRoute, async (c) => {
    const operator = c.get('user');
    const { id } = c.req.valid('param');
    const record = await alarmService.clear(Number(id), operator.id);
    return c.json(okBody(record, '告警已清除'), 200);
  });
}
