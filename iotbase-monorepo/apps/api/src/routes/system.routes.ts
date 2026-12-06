import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import { configKeyParamSchema, configUpdateSchema } from '../schemas/system.schema.js';
import { brandingSchema, systemConfigSchema } from '../schemas/models.js';
import { configService } from '../services/config.service.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const brandingRoute = createRoute({
  method: 'get',
  path: '/api/system/branding',
  tags: ['系统'],
  summary: '公开品牌与展示参数（登录页使用，无需鉴权）',
  responses: {
    200: {
      description: '品牌信息',
      content: { 'application/json': { schema: brandingSchema } },
    },
    ...ErrorResponses,
  },
});

const listRoute = createRoute({
  method: 'get',
  path: '/api/system/configs',
  tags: ['系统'],
  summary: '系统参数列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SYSTEM_MANAGE)] as const,
  responses: {
    200: {
      description: '配置项列表',
      content: {
        'application/json': { schema: apiResponseSchema(z.array(systemConfigSchema)) },
      },
    },
    ...ErrorResponses,
  },
});

const updateRoute = createRoute({
  method: 'put',
  path: '/api/system/configs/{key}',
  tags: ['系统'],
  summary: '更新系统参数（JSON 值）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.SYSTEM_MANAGE)] as const,
  request: {
    params: configKeyParamSchema,
    body: { content: { 'application/json': { schema: configUpdateSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新后的配置项',
      content: { 'application/json': { schema: apiResponseSchema(systemConfigSchema) } },
    },
    ...ErrorResponses,
  },
});

export function registerSystemRoutes(app: App): void {
  app.openapi(brandingRoute, async (c) => {
    const branding = await configService.getBranding();
    return c.json(okBody(branding), 200);
  });

  app.openapi(listRoute, async (c) => {
    const configs = await configService.list();
    return c.json(okBody(configs), 200);
  });

  app.openapi(updateRoute, async (c) => {
    const { key } = c.req.valid('param');
    const input = c.req.valid('json');
    const config = await configService.update(key, input.value, input.description);
    return c.json(okBody(config, '配置已更新'), 200);
  });
}
