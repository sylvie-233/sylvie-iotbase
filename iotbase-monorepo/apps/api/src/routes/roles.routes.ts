import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  createRoleSchema,
  idParamSchema,
  updateRoleSchema,
} from '../schemas/auth.schema.js';
import { permissionSchema, roleSchema } from '../schemas/models.js';
import { roleService } from '../services/role.service.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listRoute = createRoute({
  method: 'get',
  path: '/api/roles',
  tags: ['用户与权限'],
  summary: '角色列表（含权限点）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.USER_VIEW, Permissions.ROLE_MANAGE)] as const,
  responses: {
    200: {
      description: '角色列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(roleSchema)) } },
    },
    ...ErrorResponses,
  },
});

const permissionListRoute = createRoute({
  method: 'get',
  path: '/api/permissions',
  tags: ['用户与权限'],
  summary: '全部权限点',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.USER_VIEW, Permissions.ROLE_MANAGE)] as const,
  responses: {
    200: {
      description: '权限点列表',
      content: {
        'application/json': { schema: apiResponseSchema(z.array(permissionSchema)) },
      },
    },
    ...ErrorResponses,
  },
});

const createRouteDef = createRoute({
  method: 'post',
  path: '/api/roles',
  tags: ['用户与权限'],
  summary: '创建角色',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ROLE_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: createRoleSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建成功',
      content: { 'application/json': { schema: apiResponseSchema(roleSchema) } },
    },
    ...ErrorResponses,
  },
});

const updateRoute = createRoute({
  method: 'put',
  path: '/api/roles/{id}',
  tags: ['用户与权限'],
  summary: '更新角色与权限点',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ROLE_MANAGE)] as const,
  request: {
    params: idParamSchema,
    body: { content: { 'application/json': { schema: updateRoleSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新成功',
      content: { 'application/json': { schema: apiResponseSchema(roleSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteRoute = createRoute({
  method: 'delete',
  path: '/api/roles/{id}',
  tags: ['用户与权限'],
  summary: '删除角色（内置角色与使用中角色不可删除）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.ROLE_MANAGE)] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: '已删除',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

export function registerRoleRoutes(app: App): void {
  app.openapi(listRoute, async (c) => {
    const roles = await roleService.list();
    return c.json(okBody(roles), 200);
  });

  app.openapi(permissionListRoute, async (c) => {
    const permissions = await roleService.permissions();
    return c.json(okBody(permissions), 200);
  });

  app.openapi(createRouteDef, async (c) => {
    const input = c.req.valid('json');
    const role = await roleService.create({
      code: input.code,
      name: input.name,
      description: input.description ?? null,
      permissions: input.permissions,
    });
    return c.json(okBody(role, '角色已创建'), 200);
  });

  app.openapi(updateRoute, async (c) => {
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    const role = await roleService.update(Number(id), {
      name: input.name,
      description: input.description ?? null,
      permissions: input.permissions,
    });
    return c.json(okBody(role, '角色已更新'), 200);
  });

  app.openapi(deleteRoute, async (c) => {
    const { id } = c.req.valid('param');
    await roleService.remove(Number(id));
    return c.json(okBody(null, '角色已删除'), 200);
  });
}
