import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  batchCreateDeviceSchema,
  createDeviceSchema,
  desiredShadowSchema,
  deviceIdParamSchema,
  deviceListQuerySchema,
  deviceStatusUpdateSchema,
  updateDeviceSchema,
} from '../schemas/device.schema.js';
import {
  batchDeviceResultSchema,
  deviceCredentialSchema,
  deviceSchema,
  deviceShadowSchema,
  paginatedSchema,
} from '../schemas/models.js';
import { deviceService } from '../services/device.service.js';
import { commandService } from '../services/command.service.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listRoute = createRoute({
  method: 'get',
  path: '/api/devices',
  tags: ['设备管理'],
  summary: '设备列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_VIEW)] as const,
  request: { query: deviceListQuerySchema },
  responses: {
    200: {
      description: '设备分页列表',
      content: { 'application/json': { schema: paginatedSchema(deviceSchema) } },
    },
    ...ErrorResponses,
  },
});

const detailRoute = createRoute({
  method: 'get',
  path: '/api/devices/{id}',
  tags: ['设备管理'],
  summary: '设备详情',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_VIEW)] as const,
  request: { params: deviceIdParamSchema },
  responses: {
    200: {
      description: '设备信息',
      content: { 'application/json': { schema: apiResponseSchema(deviceSchema) } },
    },
    ...ErrorResponses,
  },
});

const createRouteDef = createRoute({
  method: 'post',
  path: '/api/devices',
  tags: ['设备管理'],
  summary: '注册设备（返回一次性密钥）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_CREATE)] as const,
  request: {
    body: { content: { 'application/json': { schema: createDeviceSchema } }, required: true },
  },
  responses: {
    200: {
      description: '设备与一机一密凭证',
      content: { 'application/json': { schema: apiResponseSchema(deviceCredentialSchema) } },
    },
    ...ErrorResponses,
  },
});

const batchRoute = createRoute({
  method: 'post',
  path: '/api/devices/batch',
  tags: ['设备管理'],
  summary: '批量注册设备（最多 50 台）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_CREATE)] as const,
  request: {
    body: {
      content: { 'application/json': { schema: batchCreateDeviceSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '批量创建结果（含一次性密钥）',
      content: { 'application/json': { schema: apiResponseSchema(batchDeviceResultSchema) } },
    },
    ...ErrorResponses,
  },
});

const updateRoute = createRoute({
  method: 'put',
  path: '/api/devices/{id}',
  tags: ['设备管理'],
  summary: '更新设备信息',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_UPDATE)] as const,
  request: {
    params: deviceIdParamSchema,
    body: { content: { 'application/json': { schema: updateDeviceSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新成功',
      content: { 'application/json': { schema: apiResponseSchema(deviceSchema) } },
    },
    ...ErrorResponses,
  },
});

const statusRoute = createRoute({
  method: 'post',
  path: '/api/devices/{id}/status',
  tags: ['设备管理'],
  summary: '启用 / 停用设备',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_UPDATE)] as const,
  request: {
    params: deviceIdParamSchema,
    body: {
      content: { 'application/json': { schema: deviceStatusUpdateSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '状态已更新',
      content: { 'application/json': { schema: apiResponseSchema(deviceSchema) } },
    },
    ...ErrorResponses,
  },
});

const resetSecretRoute = createRoute({
  method: 'post',
  path: '/api/devices/{id}/reset-secret',
  tags: ['设备管理'],
  summary: '重置设备密钥（返回一次性新密钥）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_UPDATE)] as const,
  request: { params: deviceIdParamSchema },
  responses: {
    200: {
      description: '新凭证',
      content: { 'application/json': { schema: apiResponseSchema(deviceCredentialSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteRoute = createRoute({
  method: 'delete',
  path: '/api/devices/{id}',
  tags: ['设备管理'],
  summary: '删除设备（需离线）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_DELETE)] as const,
  request: { params: deviceIdParamSchema },
  responses: {
    200: {
      description: '已删除',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

const shadowRoute = createRoute({
  method: 'get',
  path: '/api/devices/{id}/shadow',
  tags: ['设备管理'],
  summary: '获取设备影子（期望值 / 上报值）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_VIEW)] as const,
  request: { params: deviceIdParamSchema },
  responses: {
    200: {
      description: '设备影子',
      content: { 'application/json': { schema: apiResponseSchema(deviceShadowSchema) } },
    },
    ...ErrorResponses,
  },
});

const desiredRoute = createRoute({
  method: 'put',
  path: '/api/devices/{id}/shadow/desired',
  tags: ['设备管理'],
  summary: '设置影子期望值（合并更新）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_UPDATE)] as const,
  request: {
    params: deviceIdParamSchema,
    body: { content: { 'application/json': { schema: desiredShadowSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新后的影子',
      content: { 'application/json': { schema: apiResponseSchema(deviceShadowSchema) } },
    },
    ...ErrorResponses,
  },
});

export function registerDeviceRoutes(app: App): void {
  app.openapi(listRoute, async (c) => {
    const query = c.req.valid('query');
    const result = await deviceService.list(query);
    return c.json(okBody(result), 200);
  });

  app.openapi(detailRoute, async (c) => {
    const { id } = c.req.valid('param');
    const device = await deviceService.get(Number(id));
    return c.json(okBody(device), 200);
  });

  app.openapi(createRouteDef, async (c) => {
    const operator = c.get('user');
    const input = c.req.valid('json');
    const credential = await deviceService.create(
      {
        productId: input.productId,
        deviceName: input.deviceName,
        tags: input.tags ?? [],
        remark: input.remark ?? null,
      },
      operator.id,
    );
    return c.json(okBody(credential, '设备已注册'), 200);
  });

  app.openapi(batchRoute, async (c) => {
    const operator = c.get('user');
    const input = c.req.valid('json');
    const result = await deviceService.batchCreate(input, operator.id);
    return c.json(okBody(result, `已创建 ${result.count} 台设备`), 200);
  });

  app.openapi(updateRoute, async (c) => {
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    const device = await deviceService.update(Number(id), {
      deviceName: input.deviceName,
      remark: input.remark,
      tags: input.tags,
    });
    return c.json(okBody(device, '设备已更新'), 200);
  });

  app.openapi(statusRoute, async (c) => {
    const { id } = c.req.valid('param');
    const { status } = c.req.valid('json');
    const device = await deviceService.setStatus(Number(id), status);
    return c.json(okBody(device, status === 'disabled' ? '设备已停用' : '设备已启用'), 200);
  });

  app.openapi(resetSecretRoute, async (c) => {
    const { id } = c.req.valid('param');
    const credential = await deviceService.resetSecret(Number(id));
    return c.json(okBody(credential, '密钥已重置'), 200);
  });

  app.openapi(deleteRoute, async (c) => {
    const { id } = c.req.valid('param');
    await deviceService.remove(Number(id));
    return c.json(okBody(null, '设备已删除'), 200);
  });

  app.openapi(shadowRoute, async (c) => {
    const { id } = c.req.valid('param');
    const shadow = await deviceService.getShadow(Number(id));
    return c.json(okBody(shadow), 200);
  });

  app.openapi(desiredRoute, async (c) => {
    const operator = c.get('user');
    const { id } = c.req.valid('param');
    const { desired } = c.req.valid('json');
    const result = await commandService.setPropertyDesired(
      Number(id),
      desired,
      operator.id,
    );
    return c.json(okBody(result.shadow, '期望值已更新'), 200);
  });
}
