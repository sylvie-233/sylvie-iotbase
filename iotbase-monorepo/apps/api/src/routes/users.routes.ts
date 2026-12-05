import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  createUserSchema,
  idParamSchema,
  resetPasswordSchema,
  updateUserSchema,
  userListQuerySchema,
} from '../schemas/auth.schema.js';
import { paginatedSchema, userSchema } from '../schemas/models.js';
import { userService } from '../services/user.service.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listRoute = createRoute({
  method: 'get',
  path: '/api/users',
  tags: ['用户与权限'],
  summary: '用户列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.USER_VIEW)] as const,
  request: { query: userListQuerySchema },
  responses: {
    200: {
      description: '用户分页列表',
      content: { 'application/json': { schema: paginatedSchema(userSchema) } },
    },
    ...ErrorResponses,
  },
});

const detailRoute = createRoute({
  method: 'get',
  path: '/api/users/{id}',
  tags: ['用户与权限'],
  summary: '用户详情',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.USER_VIEW)] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: '用户信息',
      content: { 'application/json': { schema: apiResponseSchema(userSchema) } },
    },
    ...ErrorResponses,
  },
});

const createRouteDef = createRoute({
  method: 'post',
  path: '/api/users',
  tags: ['用户与权限'],
  summary: '创建用户',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.USER_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: createUserSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建成功',
      content: { 'application/json': { schema: apiResponseSchema(userSchema) } },
    },
    ...ErrorResponses,
  },
});

const updateRoute = createRoute({
  method: 'put',
  path: '/api/users/{id}',
  tags: ['用户与权限'],
  summary: '更新用户（资料 / 状态 / 角色）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.USER_MANAGE)] as const,
  request: {
    params: idParamSchema,
    body: { content: { 'application/json': { schema: updateUserSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新成功',
      content: { 'application/json': { schema: apiResponseSchema(userSchema) } },
    },
    ...ErrorResponses,
  },
});

const resetPasswordRoute = createRoute({
  method: 'post',
  path: '/api/users/{id}/reset-password',
  tags: ['用户与权限'],
  summary: '重置用户密码',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.USER_MANAGE)] as const,
  request: {
    params: idParamSchema,
    body: { content: { 'application/json': { schema: resetPasswordSchema } }, required: true },
  },
  responses: {
    200: {
      description: '密码已重置',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

const deleteRoute = createRoute({
  method: 'delete',
  path: '/api/users/{id}',
  tags: ['用户与权限'],
  summary: '停用用户（软删除）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.USER_MANAGE)] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: '已停用',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

function emptyToNull(value: string | null | undefined): string | null | undefined {
  if (value === '') return null;
  return value;
}

export function registerUserRoutes(app: App): void {
  app.openapi(listRoute, async (c) => {
    const query = c.req.valid('query');
    const result = await userService.list(query);
    return c.json(okBody(result), 200);
  });

  app.openapi(detailRoute, async (c) => {
    const { id } = c.req.valid('param');
    const user = await userService.get(Number(id));
    return c.json(okBody(user), 200);
  });

  app.openapi(createRouteDef, async (c) => {
    const operator = c.get('user');
    const input = c.req.valid('json');
    const user = await userService.create(
      {
        ...input,
        email: emptyToNull(input.email) ?? undefined,
      },
      operator,
    );
    return c.json(okBody(user, '用户已创建'), 200);
  });

  app.openapi(updateRoute, async (c) => {
    const operator = c.get('user');
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    const user = await userService.update(
      Number(id),
      {
        ...input,
        email: emptyToNull(input.email),
        phone: emptyToNull(input.phone),
      },
      operator,
    );
    return c.json(okBody(user, '用户已更新'), 200);
  });

  app.openapi(resetPasswordRoute, async (c) => {
    const operator = c.get('user');
    const { id } = c.req.valid('param');
    const { password } = c.req.valid('json');
    await userService.resetPassword(Number(id), password, operator);
    return c.json(okBody(null, '密码已重置'), 200);
  });

  app.openapi(deleteRoute, async (c) => {
    const operator = c.get('user');
    const { id } = c.req.valid('param');
    await userService.disable(Number(id), operator);
    return c.json(okBody(null, '用户已停用'), 200);
  });
}
