import type { MiddlewareHandler } from 'hono';
import type { PermissionCode } from '@iotbase/types';
import { apiKeyService } from '../services/api-key.service.js';
import { authService } from '../services/auth.service.js';
import { forbidden, tooManyRequests, unauthorized } from '../utils/errors.js';
import { moduleLogger } from '../utils/logger.js';
import type { AppEnv } from '../types/context.js';

const log = moduleLogger('auth');

const PUBLIC_PATHS = new Set([
  '/api/auth/login',
  '/api/health',
  '/api/openapi.json',
  '/api/docs',
  '/api/system/branding',
  '/api/metrics',
  '/api/observability/alerts',
  '/api/mcp',
]);

/** 固件下载使用签名 URL（设备无法携带 JWT），仅允许 GET */
const PUBLIC_PATH_RE = /^\/api\/ota\/firmwares\/\d+\/download$/;
/** 场景只读分享页：公开访问，令牌由分享接口签发 */
const PUBLIC_SCENE_RE = /^\/api\/public\/scenes\/[A-Za-z0-9_-]{16,48}(?:\/live)?$/;

/** JWT 认证：解析 Bearer Token，加载用户与权限到上下文 */
export const authenticate: MiddlewareHandler<AppEnv> = async (c, next) => {
  const path = c.req.path;
  if (
    PUBLIC_PATHS.has(path) ||
    (c.req.method === 'GET' && (PUBLIC_PATH_RE.test(path) || PUBLIC_SCENE_RE.test(path)))
  ) {
    await next();
    return;
  }
  const header = c.req.header('authorization') ?? '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const apiKeyHeader = c.req.header('x-api-key')?.trim() ?? '';
  const apiKey = apiKeyHeader || (bearer.startsWith('iotb_ak_') ? bearer : '');
  if (apiKey) {
    const result = await apiKeyService.authenticate(apiKey);
    if (!result.ok) {
      if (result.reason === 'quota') {
        throw tooManyRequests('API Key 调用额度已用完，请稍后重试或调整配额');
      }
      throw unauthorized('API Key 无效或已过期');
    }
    c.set('user', result.user);
    await next();
    return;
  }

  const token = bearer;
  if (!token) throw unauthorized();

  const tokenInfo = await authService.verifyToken(token);
  if (!tokenInfo) throw unauthorized();
  if (tokenInfo.sessionId && (await authService.isSessionRevoked(tokenInfo.sessionId))) {
    throw unauthorized('登录会话已失效，请重新登录');
  }

  const user = await authService.getAuthUser(tokenInfo.userId);
  if (!user) throw unauthorized('账号不存在或已停用');

  if (tokenInfo.sessionId) {
    c.set('sessionId', tokenInfo.sessionId);
    void authService.touchSession(tokenInfo.sessionId);
  }
  c.set('user', user);
  await next();
};

/** 权限点校验（多个编码时为“任一满足”） */
export function requirePermission(...codes: PermissionCode[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user) throw unauthorized();
    if (user.isSuperAdmin) {
      await next();
      return;
    }
    const allowed = codes.some((code) => user.permissions.includes(code));
    if (!allowed) {
      log.warn({ userId: user.id, codes, path: c.req.path }, '权限校验未通过');
      throw forbidden();
    }
    await next();
  };
}

export function clientIp(c: { req: { header: (name: string) => string | undefined } }): string {
  const forwarded = c.req.header('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]!.trim();
  return c.req.header('x-real-ip') ?? '127.0.0.1';
}
