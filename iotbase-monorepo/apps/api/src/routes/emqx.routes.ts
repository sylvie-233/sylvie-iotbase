import { createRoute, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import type { App } from '../app.js';
import { env } from '../config/env.js';
import { authenticateEmqxClient, authorizeEmqxTopic } from '../services/emqx.service.js';
import { moduleLogger } from '../utils/logger.js';

const log = moduleLogger('emqx');

const authBodySchema = z.object({
  // 字段允许缺省：EMQX 资源健康探测可能发送空报文，返回 200 才能让资源恢复；
  // 实际认证逻辑仍会因校验失败返回 deny。
  clientid: z.string().max(128).optional().default(''),
  username: z.string().max(128).optional().default(''),
  password: z.string().max(256).optional().default(''),
});

const aclBodySchema = z.object({
  clientid: z.string().max(128).optional().default(''),
  username: z.string().max(128).optional().default(''),
  topic: z.string().max(512).optional().default(''),
  action: z.enum(['publish', 'subscribe']).optional().default('publish'),
});

const authRoute = createRoute({
  method: 'post',
  path: '/internal/emqx/auth',
  tags: ['EMQX 回调'],
  summary: 'EMQX 连接认证回调（一机一密）',
  request: {
    body: { content: { 'application/json': { schema: authBodySchema } }, required: true },
  },
  responses: {
    200: { description: '认证结果（result=allow/deny）' },
  },
});

const aclRoute = createRoute({
  method: 'post',
  path: '/internal/emqx/acl',
  tags: ['EMQX 回调'],
  summary: 'EMQX 主题授权回调',
  request: {
    body: { content: { 'application/json': { schema: aclBodySchema } }, required: true },
  },
  responses: {
    200: { description: '授权结果（result=allow/deny）' },
  },
});

function callbackTokenValid(c: Context): boolean {
  if (!env.emqx.callbackToken) return true;
  return c.req.header('x-emqx-token') === env.emqx.callbackToken;
}

export function registerEmqxRoutes(app: App): void {
  app.openapi(authRoute, async (c) => {
    // EMQX HTTP 认证以响应体 result 为准，非 2xx 会被视为 ignore，因此统一返回 200
    if (!callbackTokenValid(c)) {
      return c.json({ result: 'deny', reason: '回调令牌错误' }, 200);
    }
    const input = c.req.valid('json');
    const result = await authenticateEmqxClient({
      clientid: input.clientid,
      username: input.username ?? '',
      password: input.password ?? '',
    });
    if (!result.allow) {
      log.warn(
        { clientid: input.clientid, username: input.username, reason: result.reason },
        'EMQX 设备认证失败',
      );
      return c.json({ result: 'deny', reason: result.reason ?? '认证失败' }, 200);
    }
    log.debug(
      { clientid: input.clientid, username: input.username, superuser: result.isSuperuser },
      'EMQX 认证通过',
    );
    return c.json({ result: 'allow', is_superuser: result.isSuperuser }, 200);
  });

  app.openapi(aclRoute, async (c) => {
    if (!callbackTokenValid(c)) {
      return c.json({ result: 'deny', reason: '回调令牌错误' }, 200);
    }
    const input = c.req.valid('json');
    const allowed = authorizeEmqxTopic({
      clientid: input.clientid,
      username: input.username ?? '',
      topic: input.topic,
      action: input.action,
    });
    return c.json({ result: allowed ? 'allow' : 'deny' }, 200);
  });
}
