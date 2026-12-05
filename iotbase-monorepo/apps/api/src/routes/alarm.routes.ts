import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  alarmIdParamSchema,
  alarmRecordQuerySchema,
  alarmRuleInputSchema,
  alarmRuleQuerySchema,
} from '../schemas/alarm.schema.js';
import {
  alarmRecordSchema,
  alarmRuleSchema,
  alarmStatsSchema,
  paginatedSchema,
} from '../schemas/models.js';
import { alarmService } from '../services/alarm.service.js';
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

  app.openapi(updateRuleRoute, async (c) => {
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    const rule = await alarmService.updateRule(Number(id), input);
    return c.json(okBody(rule, '规则已更新'), 200);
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
