import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  commandListQuerySchema,
  propertySetCommandSchema,
  serviceCommandSchema,
} from '../schemas/command.schema.js';
import { commandLogSchema, deviceShadowSchema, paginatedSchema } from '../schemas/models.js';
import { deviceIdParamSchema } from '../schemas/device.schema.js';
import { commandService } from '../services/command.service.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listRoute = createRoute({
  method: 'get',
  path: '/api/devices/{id}/commands',
  tags: ['指令下发'],
  summary: '设备指令下发记录',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_VIEW)] as const,
  request: { params: deviceIdParamSchema, query: commandListQuerySchema },
  responses: {
    200: {
      description: '指令分页列表',
      content: { 'application/json': { schema: paginatedSchema(commandLogSchema) } },
    },
    ...ErrorResponses,
  },
});

const serviceRoute = createRoute({
  method: 'post',
  path: '/api/devices/{id}/commands/service',
  tags: ['指令下发'],
  summary: '调用设备服务（同步等待应答）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_COMMAND)] as const,
  request: {
    params: deviceIdParamSchema,
    body: { content: { 'application/json': { schema: serviceCommandSchema } }, required: true },
  },
  responses: {
    200: {
      description: '指令已下发',
      content: { 'application/json': { schema: apiResponseSchema(commandLogSchema) } },
    },
    ...ErrorResponses,
  },
});

const propertySetRoute = createRoute({
  method: 'post',
  path: '/api/devices/{id}/commands/property-set',
  tags: ['指令下发'],
  summary: '设置设备属性（合并影子期望值并下发）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.DEVICE_COMMAND)] as const,
  request: {
    params: deviceIdParamSchema,
    body: { content: { 'application/json': { schema: propertySetCommandSchema } }, required: true },
  },
  responses: {
    200: {
      description: '期望值与指令状态',
      content: {
        'application/json': {
          schema: apiResponseSchema(
            z.object({ shadow: deviceShadowSchema, command: commandLogSchema.nullable() }),
          ),
        },
      },
    },
    ...ErrorResponses,
  },
});

export function registerCommandRoutes(app: App): void {
  app.openapi(listRoute, async (c) => {
    const { id } = c.req.valid('param');
    const query = c.req.valid('query');
    const result = await commandService.list(Number(id), query);
    return c.json(okBody(result), 200);
  });

  app.openapi(serviceRoute, async (c) => {
    const operator = c.get('user');
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    const command = await commandService.sendService(
      Number(id),
      input.serviceId,
      input.params ?? {},
      operator.id,
    );
    return c.json(okBody(command, '指令已下发'), 200);
  });

  app.openapi(propertySetRoute, async (c) => {
    const operator = c.get('user');
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    const result = await commandService.setPropertyDesired(
      Number(id),
      input.params as Record<string, unknown>,
      operator.id,
    );
    return c.json(
      okBody(result, result.command ? '期望值已更新并下发' : '期望值已保存（设备离线）'),
      200,
    );
  });
}
