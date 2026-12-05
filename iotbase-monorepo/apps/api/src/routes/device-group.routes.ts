import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  deviceGroupIdParamSchema,
  deviceGroupInputSchema,
} from '../schemas/device.schema.js';
import { deviceGroupSchema } from '../schemas/models.js';
import { deviceGroupService } from '../services/device-group.service.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listRoute = createRoute({
  method: 'get',
  path: '/api/device-groups',
  tags: ['设备分组'],
  summary: '设备分组列表（含设备数量）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_VIEW)] as const,
  responses: {
    200: {
      description: '分组列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(deviceGroupSchema)) } },
    },
    ...ErrorResponses,
  },
});

const createRouteDef = createRoute({
  method: 'post',
  path: '/api/device-groups',
  tags: ['设备分组'],
  summary: '创建设备分组',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_UPDATE)] as const,
  request: {
    body: {
      content: { 'application/json': { schema: deviceGroupInputSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '创建成功',
      content: { 'application/json': { schema: apiResponseSchema(deviceGroupSchema) } },
    },
    ...ErrorResponses,
  },
});

const updateRouteDef = createRoute({
  method: 'put',
  path: '/api/device-groups/{id}',
  tags: ['设备分组'],
  summary: '重命名 / 更新设备分组',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_UPDATE)] as const,
  request: {
    params: deviceGroupIdParamSchema,
    body: {
      content: { 'application/json': { schema: deviceGroupInputSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '更新成功',
      content: { 'application/json': { schema: apiResponseSchema(deviceGroupSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteRoute = createRoute({
  method: 'delete',
  path: '/api/device-groups/{id}',
  tags: ['设备分组'],
  summary: '删除设备分组（组内设备变为未分组）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_UPDATE)] as const,
  request: { params: deviceGroupIdParamSchema },
  responses: {
    200: {
      description: '已删除',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

export function registerDeviceGroupRoutes(app: App): void {
  app.openapi(listRoute, async (c) => {
    const groups = await deviceGroupService.list();
    return c.json(okBody(groups), 200);
  });

  app.openapi(createRouteDef, async (c) => {
    const operator = c.get('user');
    const input = c.req.valid('json');
    const group = await deviceGroupService.create(input, operator.id);
    return c.json(okBody(group, '分组已创建'), 200);
  });

  app.openapi(updateRouteDef, async (c) => {
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    const group = await deviceGroupService.update(Number(id), input);
    return c.json(okBody(group, '分组已更新'), 200);
  });

  app.openapi(deleteRoute, async (c) => {
    const { id } = c.req.valid('param');
    await deviceGroupService.remove(Number(id));
    return c.json(okBody(null, '分组已删除'), 200);
  });
}
