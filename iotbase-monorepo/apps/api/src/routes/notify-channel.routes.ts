import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  notifyChannelIdParamSchema,
  notifyChannelInputSchema,
} from '../schemas/notify.schema.js';
import { notifyChannelSchema } from '../schemas/models.js';
import { notifyChannelService } from '../services/notify-channel.service.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listRoute = createRoute({
  method: 'get',
  path: '/api/notify-channels',
  tags: ['告警通知'],
  summary: '告警通知渠道列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_MANAGE)] as const,
  responses: {
    200: {
      description: '通知渠道列表',
      content: {
        'application/json': { schema: apiResponseSchema(z.array(notifyChannelSchema)) },
      },
    },
    ...ErrorResponses,
  },
});

const createRouteDef = createRoute({
  method: 'post',
  path: '/api/notify-channels',
  tags: ['告警通知'],
  summary: '创建通知渠道（通用 / 企业微信 / 钉钉 / 飞书）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_MANAGE)] as const,
  request: {
    body: {
      content: { 'application/json': { schema: notifyChannelInputSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '创建成功',
      content: { 'application/json': { schema: apiResponseSchema(notifyChannelSchema) } },
    },
    ...ErrorResponses,
  },
});

const updateRouteDef = createRoute({
  method: 'put',
  path: '/api/notify-channels/{id}',
  tags: ['告警通知'],
  summary: '更新通知渠道',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_MANAGE)] as const,
  request: {
    params: notifyChannelIdParamSchema,
    body: {
      content: { 'application/json': { schema: notifyChannelInputSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '更新成功',
      content: { 'application/json': { schema: apiResponseSchema(notifyChannelSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteRoute = createRoute({
  method: 'delete',
  path: '/api/notify-channels/{id}',
  tags: ['告警通知'],
  summary: '删除通知渠道',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_MANAGE)] as const,
  request: { params: notifyChannelIdParamSchema },
  responses: {
    200: {
      description: '已删除',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

const testRoute = createRoute({
  method: 'post',
  path: '/api/notify-channels/{id}/test',
  tags: ['告警通知'],
  summary: '发送测试消息',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ALARM_MANAGE)] as const,
  request: { params: notifyChannelIdParamSchema },
  responses: {
    200: {
      description: '发送结果',
      content: {
        'application/json': {
          schema: apiResponseSchema(
            z.object({ ok: z.boolean(), status: z.number(), message: z.string() }),
          ),
        },
      },
    },
    ...ErrorResponses,
  },
});

export function registerNotifyChannelRoutes(app: App): void {
  app.openapi(listRoute, async (c) => {
    const channels = await notifyChannelService.list();
    return c.json(okBody(channels), 200);
  });

  app.openapi(createRouteDef, async (c) => {
    const operator = c.get('user');
    const channel = await notifyChannelService.create(c.req.valid('json'), operator.id);
    return c.json(okBody(channel, '通知渠道已创建'), 200);
  });

  app.openapi(updateRouteDef, async (c) => {
    const { id } = c.req.valid('param');
    const channel = await notifyChannelService.update(Number(id), c.req.valid('json'));
    return c.json(okBody(channel, '通知渠道已更新'), 200);
  });

  app.openapi(deleteRoute, async (c) => {
    const { id } = c.req.valid('param');
    await notifyChannelService.remove(Number(id));
    return c.json(okBody(null, '通知渠道已删除'), 200);
  });

  app.openapi(testRoute, async (c) => {
    const { id } = c.req.valid('param');
    const result = await notifyChannelService.test(Number(id));
    return c.json(okBody(result, result.ok ? '测试消息已发送' : result.message), 200);
  });
}
