import { createRoute, z } from '@hono/zod-openapi';
import type { App } from '../app.js';
import { cache } from '../clients.js';
import { clientIp } from '../middleware/auth.js';
import { changePasswordSchema, loginSchema } from '../schemas/auth.schema.js';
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
  summary: '退出登录（客户端清除 Token）',
  security: [{ Bearer: [] }],
  responses: {
    200: {
      description: '退出成功',
      content: { 'application/json': { schema: apiResponseSchema(z.null()) } },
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
      throw new AppError(
        `登录尝试过于频繁，请 ${ipLimited.resetSeconds} 秒后再试`,
        429,
        4290,
      );
    }
    // 限流键用规范化用户名，避免 Admin/admin 或首尾空格绕过；登录本体仍按数据库规则校验
    const usernameKey = username.trim().toLowerCase();
    const limited = await cache.rateLimit(`auth:login:${ip}:${usernameKey}`, 10, 300);
    if (!limited.allowed) {
      throw new AppError(
        `登录尝试过于频繁，请 ${limited.resetSeconds} 秒后再试`,
        429,
        4290,
      );
    }
    const result = await authService.login(username, password, ip);
    return c.json(okBody(result), 200);
  });

  app.openapi(meRoute, (c) => {
    const user = c.get('user');
    return c.json(okBody(user), 200);
  });

  app.openapi(logoutRoute, (c) => c.json(okBody(null, '已退出登录'), 200));

  app.openapi(changePasswordRoute, async (c) => {
    const user = c.get('user');
    const { oldPassword, newPassword } = c.req.valid('json');
    await authService.changePassword(user.id, oldPassword, newPassword);
    return c.json(okBody(null, '密码已更新'), 200);
  });
}
