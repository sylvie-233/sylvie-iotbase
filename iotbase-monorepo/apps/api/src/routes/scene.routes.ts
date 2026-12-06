import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  publicSceneTokenParamSchema,
  sceneCreateSchema,
  sceneIdParamSchema,
  sceneLayoutSchema,
  sceneShareCreateSchema,
  sceneShareIdParamSchema,
  sceneUpdateSchema,
} from '../schemas/scene.schema.js';
import {
  publicSceneLiveSchema,
  publicScenePayloadSchema,
  sceneAlarmSchema,
  sceneDetailSchema,
  sceneListItemSchema,
  sceneShareSchema,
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

const listSharesRoute = createRoute({
  method: 'get',
  path: '/api/scenes/{id}/shares',
  tags: ['数字孪生'],
  summary: '场景分享链接列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SCENE_VIEW)] as const,
  request: { params: sceneIdParamSchema },
  responses: {
    200: {
      description: '分享链接列表',
      content: {
        'application/json': { schema: apiResponseSchema(z.array(sceneShareSchema)) },
      },
    },
    ...ErrorResponses,
  },
});

const createShareRoute = createRoute({
  method: 'post',
  path: '/api/scenes/{id}/shares',
  tags: ['数字孪生'],
  summary: '创建场景只读分享链接',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SCENE_MANAGE)] as const,
  request: {
    params: sceneIdParamSchema,
    body: { content: { 'application/json': { schema: sceneShareCreateSchema } }, required: true },
  },
  responses: {
    200: {
      description: '分享链接',
      content: {
        'application/json': { schema: apiResponseSchema(sceneShareSchema) },
      },
    },
    ...ErrorResponses,
  },
});

const deleteShareRoute = createRoute({
  method: 'delete',
  path: '/api/scenes/{id}/shares/{shareId}',
  tags: ['数字孪生'],
  summary: '删除场景分享链接',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SCENE_MANAGE)] as const,
  request: { params: sceneShareIdParamSchema },
  responses: {
    200: {
      description: '删除成功',
      content: {
        'application/json': { schema: apiResponseSchema(z.object({ id: z.number() })) },
      },
    },
    ...ErrorResponses,
  },
});

const publicSceneRoute = createRoute({
  method: 'get',
  path: '/api/public/scenes/{token}',
  tags: ['数字孪生'],
  summary: '公开分享场景（只读大屏，无需登录）',
  request: { params: publicSceneTokenParamSchema },
  responses: {
    200: {
      description: '场景详情与分享信息',
      content: { 'application/json': { schema: publicScenePayloadSchema } },
    },
    ...ErrorResponses,
  },
});

const publicSceneLiveRoute = createRoute({
  method: 'get',
  path: '/api/public/scenes/{token}/live',
  tags: ['数字孪生'],
  summary: '公开分享场景实时数据（告警 / 遥测 / 设备状态）',
  request: { params: publicSceneTokenParamSchema },
  responses: {
    200: {
      description: '实时数据',
      content: { 'application/json': { schema: publicSceneLiveSchema } },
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

  app.openapi(listSharesRoute, async (c) => {
    const { id } = c.req.valid('param');
    const shares = await sceneService.listShares(Number(id));
    return c.json(okBody(shares), 200);
  });

  app.openapi(createShareRoute, async (c) => {
    const { id } = c.req.valid('param');
    const operator = c.get('user');
    const share = await sceneService.createShare(Number(id), c.req.valid('json'), operator.id);
    return c.json(okBody(share, '分享链接已创建'), 200);
  });

  app.openapi(deleteShareRoute, async (c) => {
    const { id, shareId } = c.req.valid('param');
    await sceneService.removeShare(Number(id), Number(shareId));
    return c.json(okBody({ id: Number(shareId) }, '分享链接已删除'), 200);
  });

  app.openapi(publicSceneRoute, async (c) => {
    const scene = await sceneService.getPublicScene(c.req.valid('param').token);
    return c.json(okBody(scene), 200);
  });

  app.openapi(publicSceneLiveRoute, async (c) => {
    const live = await sceneService.getPublicSceneLive(c.req.valid('param').token);
    return c.json(okBody(live), 200);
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
