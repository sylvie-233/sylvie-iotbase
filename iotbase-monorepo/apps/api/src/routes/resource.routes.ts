import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  applyTemplateSchema,
  assetListQuerySchema,
  bulkCreatePartsSchema,
  createAssetSchema,
  createPartSchema,
  createTemplateSchema,
  partListQuerySchema,
  resourceIdParamSchema,
  templateListQuerySchema,
  updateTemplateSchema,
} from '../schemas/resource.schema.js';
import {
  assetSchema,
  deviceTemplateDetailSchema,
  deviceTemplateSummarySchema,
  paginatedSchema,
  productDetailSchema,
  thingPartBulkResultSchema,
  thingPartSchema,
} from '../schemas/models.js';
import { resourceService } from '../services/resource.service.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listTemplatesRoute = createRoute({
  method: 'get',
  path: '/api/device-templates',
  tags: ['资源库'],
  summary: '设备模板列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.RESOURCE_VIEW)] as const,
  request: { query: templateListQuerySchema },
  responses: {
    200: {
      description: '模板分页列表',
      content: {
        'application/json': { schema: paginatedSchema(deviceTemplateSummarySchema) },
      },
    },
    ...ErrorResponses,
  },
});

const getTemplateRoute = createRoute({
  method: 'get',
  path: '/api/device-templates/{id}',
  tags: ['资源库'],
  summary: '设备模板详情（含物模型）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.RESOURCE_VIEW)] as const,
  request: { params: resourceIdParamSchema },
  responses: {
    200: {
      description: '模板详情',
      content: {
        'application/json': { schema: apiResponseSchema(deviceTemplateDetailSchema) },
      },
    },
    ...ErrorResponses,
  },
});

const createTemplateRoute = createRoute({
  method: 'post',
  path: '/api/device-templates',
  tags: ['资源库'],
  summary: '从产品物模型创建设备模板',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.RESOURCE_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: createTemplateSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建后的模板',
      content: {
        'application/json': { schema: apiResponseSchema(deviceTemplateDetailSchema) },
      },
    },
    ...ErrorResponses,
  },
});

const updateTemplateRoute = createRoute({
  method: 'put',
  path: '/api/device-templates/{id}',
  tags: ['资源库'],
  summary: '更新设备模板（可同步产品物模型）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.RESOURCE_MANAGE)] as const,
  request: {
    params: resourceIdParamSchema,
    body: { content: { 'application/json': { schema: updateTemplateSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新后的模板',
      content: {
        'application/json': { schema: apiResponseSchema(deviceTemplateDetailSchema) },
      },
    },
    ...ErrorResponses,
  },
});

const deleteTemplateRoute = createRoute({
  method: 'delete',
  path: '/api/device-templates/{id}',
  tags: ['资源库'],
  summary: '删除设备模板',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.RESOURCE_MANAGE)] as const,
  request: { params: resourceIdParamSchema },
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

const applyTemplateRoute = createRoute({
  method: 'post',
  path: '/api/device-templates/{id}/apply',
  tags: ['资源库'],
  summary: '应用模板创建产品（含物模型）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.RESOURCE_MANAGE)] as const,
  request: {
    params: resourceIdParamSchema,
    body: { content: { 'application/json': { schema: applyTemplateSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建的产品',
      content: { 'application/json': { schema: apiResponseSchema(productDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

const listPartsRoute = createRoute({
  method: 'get',
  path: '/api/thing-parts',
  tags: ['资源库'],
  summary: '部件库列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.RESOURCE_VIEW)] as const,
  request: { query: partListQuerySchema },
  responses: {
    200: {
      description: '部件分页列表',
      content: { 'application/json': { schema: paginatedSchema(thingPartSchema) } },
    },
    ...ErrorResponses,
  },
});

const createPartRoute = createRoute({
  method: 'post',
  path: '/api/thing-parts',
  tags: ['资源库'],
  summary: '新增部件',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.RESOURCE_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: createPartSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建后的部件',
      content: { 'application/json': { schema: apiResponseSchema(thingPartSchema) } },
    },
    ...ErrorResponses,
  },
});

const bulkCreatePartsRoute = createRoute({
  method: 'post',
  path: '/api/thing-parts/bulk',
  tags: ['资源库'],
  summary: '批量导入部件（冲突项跳过）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.RESOURCE_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: bulkCreatePartsSchema } }, required: true },
  },
  responses: {
    200: {
      description: '导入结果',
      content: {
        'application/json': { schema: apiResponseSchema(thingPartBulkResultSchema) },
      },
    },
    ...ErrorResponses,
  },
});

const deletePartRoute = createRoute({
  method: 'delete',
  path: '/api/thing-parts/{id}',
  tags: ['资源库'],
  summary: '删除部件',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.RESOURCE_MANAGE)] as const,
  request: { params: resourceIdParamSchema },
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

const listAssetsRoute = createRoute({
  method: 'get',
  path: '/api/assets',
  tags: ['资源库'],
  summary: '素材列表（最多 200 条）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.RESOURCE_VIEW)] as const,
  request: { query: assetListQuerySchema },
  responses: {
    200: {
      description: '素材列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(assetSchema)) } },
    },
    ...ErrorResponses,
  },
});

const createAssetRoute = createRoute({
  method: 'post',
  path: '/api/assets',
  tags: ['资源库'],
  summary: '上传素材（图片 data URL，最大 512KB）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.RESOURCE_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: createAssetSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建后的素材',
      content: { 'application/json': { schema: apiResponseSchema(assetSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteAssetRoute = createRoute({
  method: 'delete',
  path: '/api/assets/{id}',
  tags: ['资源库'],
  summary: '删除素材',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.RESOURCE_MANAGE)] as const,
  request: { params: resourceIdParamSchema },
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

export function registerResourceRoutes(app: App): void {
  app.openapi(listTemplatesRoute, async (c) => {
    const result = await resourceService.listTemplates(c.req.valid('query'));
    return c.json(okBody(result), 200);
  });

  app.openapi(getTemplateRoute, async (c) => {
    const template = await resourceService.getTemplate(Number(c.req.valid('param').id));
    return c.json(okBody(template), 200);
  });

  app.openapi(createTemplateRoute, async (c) => {
    const operator = c.get('user');
    const template = await resourceService.createTemplateFromProduct(
      c.req.valid('json'),
      operator.id,
    );
    return c.json(okBody(template, '模板已创建'), 200);
  });

  app.openapi(updateTemplateRoute, async (c) => {
    const template = await resourceService.updateTemplate(
      Number(c.req.valid('param').id),
      c.req.valid('json'),
    );
    return c.json(okBody(template, '模板已更新'), 200);
  });

  app.openapi(deleteTemplateRoute, async (c) => {
    const id = Number(c.req.valid('param').id);
    await resourceService.removeTemplate(id);
    return c.json(okBody({ id }, '模板已删除'), 200);
  });

  app.openapi(applyTemplateRoute, async (c) => {
    const operator = c.get('user');
    const product = await resourceService.applyTemplate(
      Number(c.req.valid('param').id),
      c.req.valid('json'),
      operator.id,
    );
    return c.json(okBody(product, '产品已创建'), 200);
  });

  app.openapi(listPartsRoute, async (c) => {
    const result = await resourceService.listParts(c.req.valid('query'));
    return c.json(okBody(result), 200);
  });

  app.openapi(createPartRoute, async (c) => {
    const operator = c.get('user');
    const part = await resourceService.createPart(c.req.valid('json'), operator.id);
    return c.json(okBody(part, '部件已创建'), 200);
  });

  app.openapi(bulkCreatePartsRoute, async (c) => {
    const operator = c.get('user');
    const result = await resourceService.bulkCreateParts(c.req.valid('json').items, operator.id);
    return c.json(okBody(result), 200);
  });

  app.openapi(deletePartRoute, async (c) => {
    const id = Number(c.req.valid('param').id);
    await resourceService.removePart(id);
    return c.json(okBody({ id }, '部件已删除'), 200);
  });

  app.openapi(listAssetsRoute, async (c) => {
    const assets = await resourceService.listAssets(c.req.valid('query').kind);
    return c.json(okBody(assets), 200);
  });

  app.openapi(createAssetRoute, async (c) => {
    const operator = c.get('user');
    const asset = await resourceService.createAsset(c.req.valid('json'), operator.id);
    return c.json(okBody(asset, '素材已上传'), 200);
  });

  app.openapi(deleteAssetRoute, async (c) => {
    const id = Number(c.req.valid('param').id);
    await resourceService.removeAsset(id);
    return c.json(okBody({ id }, '素材已删除'), 200);
  });
}
