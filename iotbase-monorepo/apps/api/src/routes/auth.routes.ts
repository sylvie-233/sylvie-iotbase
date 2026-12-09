import { createRoute, z } from '@hono/zod-openapi';
import type { App } from '../app.js';
import { cache } from '../clients.js';
import { clientIp } from '../middleware/auth.js';
import {
  changePasswordSchema,
  loginSchema,
  revokeSessionsResultSchema,
  sessionIdParamSchema,
  userSessionSchema,
} from '../schemas/auth.schema.js';
import { authUserSchema, loginResultSchema } from '../schemas/models.js';
import { authService } from '../services/auth.service.js';
import { AppError } from '../utils/errors.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const loginRoute = createRoute({
  method: 'post',
  path: '/api/auth/login',
  tags: ['认证'],
  summary: '账号密码登录',
  request: {
    body: {
      content: { 'application/json': { schema: loginSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '登录成功',
      content: { 'application/json': { schema: loginResultSchema } },
    },
    ...ErrorResponses,
  },
});

const meRoute = createRoute({
  method: 'get',
  path: '/api/auth/me',
  tags: ['认证'],
  summary: '获取当前登录用户',
  security: [{ Bearer: [] }],
  responses: {
    200: {
      description: '当前用户信息',
      content: { 'application/json': { schema: apiResponseSchema(authUserSchema) } },
    },
    ...ErrorResponses,
  },
});

const logoutRoute = createRoute({
  method: 'post',
  path: '/api/auth/logout',
  tags: ['认证'],
  summary: '退出登录并撤销当前会话',
  security: [{ Bearer: [] }],
  responses: {
    200: {
      description: '退出成功',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

const sessionsRoute = createRoute({
  method: 'get',
  path: '/api/auth/sessions',
  tags: ['认证'],
  summary: '当前账号的登录会话',
  security: [{ Bearer: [] }],
  responses: {
    200: {
      description: '会话列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(userSessionSchema)) } },
    },
    ...ErrorResponses,
  },
});

const revokeSessionRoute = createRoute({
  method: 'delete',
  path: '/api/auth/sessions/{id}',
  tags: ['认证'],
  summary: '撤销指定登录会话',
  security: [{ Bearer: [] }],
  request: { params: sessionIdParamSchema },
  responses: {
    200: {
      description: '撤销成功',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

const revokeOtherSessionsRoute = createRoute({
  method: 'post',
  path: '/api/auth/sessions/revoke-others',
  tags: ['认证'],
  summary: '退出其他登录设备',
  security: [{ Bearer: [] }],
  responses: {
    200: {
      description: '撤销数量',
      content: {
        'application/json': { schema: apiResponseSchema(revokeSessionsResultSchema) },
      },
    },
    ...ErrorResponses,
  },
});

const changePasswordRoute = createRoute({
  method: 'put',
  path: '/api/auth/password',
  tags: ['认证'],
  summary: '修改当前账号密码',
  security: [{ Bearer: [] }],
  request: {
    body: {
      content: { 'application/json': { schema: changePasswordSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '修改成功',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
    },
    ...ErrorResponses,
  },
});

export function registerAuthRoutes(app: App): void {
  app.openapi(loginRoute, async (c) => {
    const { username, password } = c.req.valid('json');
    const ip = clientIp(c);
    const ipLimited = await cache.rateLimit(`auth:login:ip:${ip}`, 60, 300);
    if (!ipLimited.allowed) {
      throw new AppError(`登录尝试过于频繁，请 ${ipLimited.resetSeconds} 秒后再试`, 429, 4290);
    }
    // 限流键用规范化用户名，避免 Admin/admin 或首尾空格绕过；登录本体仍按数据库规则校验
    const usernameKey = username.trim().toLowerCase();
    const limited = await cache.rateLimit(`auth:login:${ip}:${usernameKey}`, 10, 300);
    if (!limited.allowed) {
      throw new AppError(`登录尝试过于频繁，请 ${limited.resetSeconds} 秒后再试`, 429, 4290);
    }
    const result = await authService.login(
      username,
      password,
      ip,
      c.req.header('user-agent') ?? null,
    );
    return c.json(okBody(result), 200);
  });

  app.openapi(meRoute, (c) => {
    const user = c.get('user');
    return c.json(okBody(user), 200);
  });

  app.openapi(sessionsRoute, async (c) => {
    const user = c.get('user');
    const sessions = await authService.listSessions(user.id, c.get('sessionId') ?? null);
    return c.json(okBody(sessions), 200);
  });

  app.openapi(revokeSessionRoute, async (c) => {
    const user = c.get('user');
    const { id } = c.req.valid('param');
    await authService.revokeSession(user.id, id);
    return c.json(okBody(null, '会话已撤销'), 200);
  });

  app.openapi(revokeOtherSessionsRoute, async (c) => {
    const user = c.get('user');
    const revoked = await authService.revokeOtherSessions(user.id, c.get('sessionId') ?? null);
    return c.json(okBody({ revoked }, '已退出其他设备'), 200);
  });

  app.openapi(logoutRoute, async (c) => {
    const user = c.get('user');
    const sessionId = c.get('sessionId');
    if (sessionId) await authService.revokeSession(user.id, sessionId);
    return c.json(okBody(null, '已退出登录'), 200);
  });

  app.openapi(changePasswordRoute, async (c) => {
    const user = c.get('user');
    const { oldPassword, newPassword } = c.req.valid('json');
    await authService.changePassword(user.id, oldPassword, newPassword);
    // 修改密码后撤销其他设备，降低旧密码泄露风险
    await authService.revokeOtherSessions(user.id, c.get('sessionId') ?? null);
    return c.json(okBody(null, '密码已更新'), 200);
  });
}
