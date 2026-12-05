import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  createProductSchema,
  idParamSchema,
  productListQuerySchema,
  thingModelSchema,
  updateProductSchema,
} from '../schemas/product.schema.js';
import { paginatedSchema, productDetailSchema, thingModelResponseSchema } from '../schemas/models.js';
import { productService } from '../services/product.service.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listRoute = createRoute({
  method: 'get',
  path: '/api/products',
  tags: ['产品与物模型'],
  summary: '产品列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.PRODUCT_VIEW)] as const,
  request: { query: productListQuerySchema },
  responses: {
    200: {
      description: '产品分页列表',
      content: { 'application/json': { schema: paginatedSchema(productDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

const detailRoute = createRoute({
  method: 'get',
  path: '/api/products/{id}',
  tags: ['产品与物模型'],
  summary: '产品详情',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.PRODUCT_VIEW)] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: '产品信息',
      content: { 'application/json': { schema: apiResponseSchema(productDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

const createRouteDef = createRoute({
  method: 'post',
  path: '/api/products',
  tags: ['产品与物模型'],
  summary: '创建产品（自动生成 ProductKey）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.PRODUCT_CREATE)] as const,
  request: {
    body: { content: { 'application/json': { schema: createProductSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建成功',
      content: { 'application/json': { schema: apiResponseSchema(productDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

const updateRoute = createRoute({
  method: 'put',
  path: '/api/products/{id}',
  tags: ['产品与物模型'],
  summary: '更新产品（名称 / 分类 / 状态）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.PRODUCT_UPDATE)] as const,
  request: {
    params: idParamSchema,
    body: { content: { 'application/json': { schema: updateProductSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新成功',
      content: { 'application/json': { schema: apiResponseSchema(productDetailSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteRoute = createRoute({
  method: 'delete',
  path: '/api/products/{id}',
  tags: ['产品与物模型'],
  summary: '删除产品（无设备时）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.PRODUCT_DELETE)] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: '已删除',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

const getModelRoute = createRoute({
  method: 'get',
  path: '/api/products/{id}/thing-model',
  tags: ['产品与物模型'],
  summary: '获取物模型',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.PRODUCT_VIEW)] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: '物模型定义',
      content: { 'application/json': { schema: thingModelResponseSchema } },
    },
    ...ErrorResponses,
  },
});

const saveModelRoute = createRoute({
  method: 'put',
  path: '/api/products/{id}/thing-model',
  tags: ['产品与物模型'],
  summary: '整体保存物模型（全量替换）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.PRODUCT_UPDATE)] as const,
  request: {
    params: idParamSchema,
    body: { content: { 'application/json': { schema: thingModelSchema } }, required: true },
  },
  responses: {
    200: {
      description: '保存后的物模型',
      content: { 'application/json': { schema: thingModelResponseSchema } },
    },
    ...ErrorResponses,
  },
});

export function registerProductRoutes(app: App): void {
  app.openapi(listRoute, async (c) => {
    const query = c.req.valid('query');
    const result = await productService.list(query);
    return c.json(okBody(result), 200);
  });

  app.openapi(detailRoute, async (c) => {
    const { id } = c.req.valid('param');
    const product = await productService.get(Number(id));
    return c.json(okBody(product), 200);
  });

  app.openapi(createRouteDef, async (c) => {
    const input = c.req.valid('json');
    const operator = c.get('user');
    const product = await productService.create(
      {
        name: input.name,
        productKey: input.productKey?.toUpperCase(),
        category: input.category ?? null,
        description: input.description ?? null,
        status: input.status,
      },
      operator.id,
    );
    return c.json(okBody(product, '产品已创建'), 200);
  });

  app.openapi(updateRoute, async (c) => {
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    const product = await productService.update(Number(id), {
      name: input.name,
      category: input.category,
      description: input.description,
      status: input.status,
    });
    return c.json(okBody(product, '产品已更新'), 200);
  });

  app.openapi(deleteRoute, async (c) => {
    const { id } = c.req.valid('param');
    await productService.remove(Number(id));
    return c.json(okBody(null, '产品已删除'), 200);
  });

  app.openapi(getModelRoute, async (c) => {
    const { id } = c.req.valid('param');
    const model = await productService.getThingModel(Number(id));
    return c.json(okBody(model), 200);
  });

  app.openapi(saveModelRoute, async (c) => {
    const { id } = c.req.valid('param');
    const model = c.req.valid('json');
    const saved = await productService.saveThingModel(Number(id), {
      properties: model.properties,
      services: model.services,
      events: model.events,
    });
    return c.json(okBody(saved, '物模型已保存'), 200);
  });
}
