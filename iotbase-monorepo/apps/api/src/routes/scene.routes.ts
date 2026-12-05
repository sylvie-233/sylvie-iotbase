import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  sceneCreateSchema,
  sceneIdParamSchema,
  sceneLayoutSchema,
  sceneUpdateSchema,
} from '../schemas/scene.schema.js';
import {
  sceneAlarmSchema,
  sceneDetailSchema,
  sceneListItemSchema,
  sceneTelemetrySchema,
} from '../schemas/models.js';
import { sceneService } from '../services/scene.service.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listRoute = createRoute({
  method: 'get',
  path: '/api/scenes',
  tags: ['数字孪生'],
  summary: '场景列表（含缩略图与设备数）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SCENE_VIEW)] as const,
  responses: {
    200: {
      description: '场景列表',
      content: {
        'application/json': { schema: apiResponseSchema(z.array(sceneListItemSchema)) },
      },
    },
    ...ErrorResponses,
  },
});

const detailRoute = createRoute({
  method: 'get',
  path: '/api/scenes/{id}',
  tags: ['数字孪生'],
  summary: '场景详情（含平面图与设备节点）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SCENE_VIEW)] as const,
  request: { params: sceneIdParamSchema },
  responses: {
    200: {
      description: '场景详情',
      content: { 'application/json': { schema: apiResponseSchema(sceneDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

const createRouteDef = createRoute({
  method: 'post',
  path: '/api/scenes',
  tags: ['数字孪生'],
  summary: '创建场景',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SCENE_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: sceneCreateSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建成功',
      content: { 'application/json': { schema: apiResponseSchema(sceneDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

const updateRouteDef = createRoute({
  method: 'put',
  path: '/api/scenes/{id}',
  tags: ['数字孪生'],
  summary: '更新场景（名称 / 描述 / 平面图）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SCENE_MANAGE)] as const,
  request: {
    params: sceneIdParamSchema,
    body: { content: { 'application/json': { schema: sceneUpdateSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新成功',
      content: { 'application/json': { schema: apiResponseSchema(sceneDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteRoute = createRoute({
  method: 'delete',
  path: '/api/scenes/{id}',
  tags: ['数字孪生'],
  summary: '删除场景',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SCENE_MANAGE)] as const,
  request: { params: sceneIdParamSchema },
  responses: {
    200: {
      description: '已删除',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

const telemetryRoute = createRoute({
  method: 'get',
  path: '/api/scenes/{id}/telemetry',
  tags: ['数字孪生'],
  summary: '场景内设备最新属性值（平面图遥测标签）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SCENE_VIEW)] as const,
  request: { params: sceneIdParamSchema },
  responses: {
    200: {
      description: '设备最新属性值',
      content: {
        'application/json': { schema: apiResponseSchema(z.array(sceneTelemetrySchema)) },
      },
    },
    ...ErrorResponses,
  },
});

const alarmsRoute = createRoute({
  method: 'get',
  path: '/api/scenes/{id}/alarms',
  tags: ['数字孪生'],
  summary: '场景内设备的未清除告警（平面图告警叠加）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SCENE_VIEW)] as const,
  request: { params: sceneIdParamSchema },
  responses: {
    200: {
      description: '未清除告警列表',
      content: {
        'application/json': { schema: apiResponseSchema(z.array(sceneAlarmSchema)) },
      },
    },
    ...ErrorResponses,
  },
});

const duplicateRoute = createRoute({
  method: 'post',
  path: '/api/scenes/{id}/duplicate',
  tags: ['数字孪生'],
  summary: '复制场景（含平面图/绘制数据/设备位置）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SCENE_MANAGE)] as const,
  request: { params: sceneIdParamSchema },
  responses: {
    200: {
      description: '复制后的场景',
      content: { 'application/json': { schema: apiResponseSchema(sceneDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

const layoutRoute = createRoute({
  method: 'put',
  path: '/api/scenes/{id}/layout',
  tags: ['数字孪生'],
  summary: '保存场景设备布局（全量替换）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SCENE_MANAGE)] as const,
  request: {
    params: sceneIdParamSchema,
    body: { content: { 'application/json': { schema: sceneLayoutSchema } }, required: true },
  },
  responses: {
    200: {
      description: '保存后的场景',
      content: { 'application/json': { schema: apiResponseSchema(sceneDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

export function registerSceneRoutes(app: App): void {
  app.openapi(listRoute, async (c) => {
    const scenes = await sceneService.list();
    return c.json(okBody(scenes), 200);
  });

  app.openapi(detailRoute, async (c) => {
    const { id } = c.req.valid('param');
    const scene = await sceneService.get(Number(id));
    return c.json(okBody(scene), 200);
  });

  app.openapi(createRouteDef, async (c) => {
    const operator = c.get('user');
    const input = c.req.valid('json');
    const scene = await sceneService.create(input, operator.id);
    return c.json(okBody(scene, '场景已创建'), 200);
  });

  app.openapi(updateRouteDef, async (c) => {
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    const scene = await sceneService.update(Number(id), input);
    return c.json(okBody(scene, '场景已更新'), 200);
  });

  app.openapi(deleteRoute, async (c) => {
    const { id } = c.req.valid('param');
    await sceneService.remove(Number(id));
    return c.json(okBody(null, '场景已删除'), 200);
  });

  app.openapi(telemetryRoute, async (c) => {
    const { id } = c.req.valid('param');
    const telemetry = await sceneService.listTelemetry(Number(id));
    return c.json(okBody(telemetry), 200);
  });

  app.openapi(alarmsRoute, async (c) => {
    const { id } = c.req.valid('param');
    const alarms = await sceneService.listActiveAlarms(Number(id));
    return c.json(okBody(alarms), 200);
  });

  app.openapi(duplicateRoute, async (c) => {
    const { id } = c.req.valid('param');
    const operator = c.get('user');
    const scene = await sceneService.duplicate(Number(id), operator.id);
    return c.json(okBody(scene, '场景已复制'), 200);
  });

  app.openapi(layoutRoute, async (c) => {
    const { id } = c.req.valid('param');
    const { devices } = c.req.valid('json');
    const scene = await sceneService.saveLayout(Number(id), devices);
    return c.json(okBody(scene, '布局已保存'), 200);
  });
}
