import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import { paginatedSchema } from '../schemas/models.js';
import {
  webhookDeliveryQuerySchema,
  webhookDeliverySchema,
  webhookIdParamSchema,
  webhookInputSchema,
  webhookItemSchema,
  webhookTestResultSchema,
} from '../schemas/webhook.schema.js';
import { webhookService } from '../services/webhook.service.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listRoute = createRoute({
  method: 'get',
  path: '/api/webhooks',
  tags: ['开放集成'],
  summary: 'Webhook 列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.WEBHOOK_VIEW)] as const,
  responses: {
    200: {
      description: 'Webhook 列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(webhookItemSchema)) } },
    },
    ...ErrorResponses,
  },
});

const deliveriesRoute = createRoute({
  method: 'get',
  path: '/api/webhooks/deliveries',
  tags: ['开放集成'],
  summary: 'Webhook 投递记录',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.WEBHOOK_VIEW)] as const,
  request: { query: webhookDeliveryQuerySchema },
  responses: {
    200: {
      description: '投递记录分页',
      content: { 'application/json': { schema: paginatedSchema(webhookDeliverySchema) } },
    },
    ...ErrorResponses,
  },
});

const createRoute_ = createRoute({
  method: 'post',
  path: '/api/webhooks',
  tags: ['开放集成'],
  summary: '创建 Webhook',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.WEBHOOK_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: webhookInputSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建成功',
      content: { 'application/json': { schema: apiResponseSchema(webhookItemSchema) } },
    },
    ...ErrorResponses,
  },
});

const updateRoute = createRoute({
  method: 'put',
  path: '/api/webhooks/{id}',
  tags: ['开放集成'],
  summary: '更新 Webhook',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.WEBHOOK_MANAGE)] as const,
  request: {
    params: webhookIdParamSchema,
    body: { content: { 'application/json': { schema: webhookInputSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新成功',
      content: { 'application/json': { schema: apiResponseSchema(webhookItemSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteRoute = createRoute({
  method: 'delete',
  path: '/api/webhooks/{id}',
  tags: ['开放集成'],
  summary: '删除 Webhook',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.WEBHOOK_MANAGE)] as const,
  request: { params: webhookIdParamSchema },
  responses: {
    200: {
      description: '删除成功',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

const testRoute = createRoute({
  method: 'post',
  path: '/api/webhooks/{id}/test',
  tags: ['开放集成'],
  summary: '发送 Webhook 测试消息',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.WEBHOOK_MANAGE)] as const,
  request: { params: webhookIdParamSchema },
  responses: {
    200: {
      description: '测试结果',
      content: { 'application/json': { schema: apiResponseSchema(webhookTestResultSchema) } },
    },
    ...ErrorResponses,
  },
});

export function registerWebhookRoutes(app: App): void {
  app.openapi(listRoute, async (c) => c.json(okBody(await webhookService.list()), 200));

  app.openapi(deliveriesRoute, async (c) => {
    const query = c.req.valid('query');
    const result = await webhookService.deliveries(query);
    return c.json(okBody(result), 200);
  });

  app.openapi(createRoute_, async (c) => {
    const operator = c.get('user');
    const webhook = await webhookService.create(c.req.valid('json'), operator.id);
    return c.json(okBody(webhook), 200);
  });

  app.openapi(updateRoute, async (c) => {
    const { id } = c.req.valid('param');
    const webhook = await webhookService.update(Number(id), c.req.valid('json'));
    return c.json(okBody(webhook), 200);
  });

  app.openapi(deleteRoute, async (c) => {
    const { id } = c.req.valid('param');
    await webhookService.remove(Number(id));
    return c.json(okBody(null, 'Webhook 已删除'), 200);
  });

  app.openapi(testRoute, async (c) => {
    const { id } = c.req.valid('param');
    const result = await webhookService.test(Number(id));
    return c.json(okBody(result), 200);
  });
}
