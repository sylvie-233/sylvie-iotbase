import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  apiKeyIdParamSchema,
  apiKeyInputSchema,
  apiKeyItemSchema,
} from '../schemas/api-key.schema.js';
import { apiKeyService } from '../services/api-key.service.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listRoute = createRoute({
  method: 'get',
  path: '/api/api-keys',
  tags: ['开放集成'],
  summary: '开放 API Key 列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.APIKEY_VIEW)] as const,
  responses: {
    200: {
      description: 'API Key 列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(apiKeyItemSchema)) } },
    },
    ...ErrorResponses,
  },
});

const createRoute_ = createRoute({
  method: 'post',
  path: '/api/api-keys',
  tags: ['开放集成'],
  summary: '创建开放 API Key',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.APIKEY_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: apiKeyInputSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建成功，明文 Key 只返回一次',
      content: {
        'application/json': {
          schema: apiResponseSchema(z.object({ item: apiKeyItemSchema, key: z.string() })),
        },
      },
    },
    ...ErrorResponses,
  },
});

const deleteRoute = createRoute({
  method: 'delete',
  path: '/api/api-keys/{id}',
  tags: ['开放集成'],
  summary: '撤销开放 API Key',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.APIKEY_MANAGE)] as const,
  request: { params: apiKeyIdParamSchema },
  responses: {
    200: {
      description: '撤销成功',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

export function registerApiKeyRoutes(app: App): void {
  app.openapi(listRoute, async (c) => c.json(okBody(await apiKeyService.list()), 200));

  app.openapi(createRoute_, async (c) => {
    const operator = c.get('user');
    const result = await apiKeyService.create(c.req.valid('json'), operator.id);
    return c.json(okBody(result), 200);
  });

  app.openapi(deleteRoute, async (c) => {
    const { id } = c.req.valid('param');
    await apiKeyService.remove(Number(id));
    return c.json(okBody(null, 'API Key 已撤销'), 200);
  });
}
