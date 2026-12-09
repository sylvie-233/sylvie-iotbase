import type { MiddlewareHandler } from 'hono';
import type { AuthUser } from '@iotbase/types';
import { auditService } from '../services/audit.service.js';
import type { AppEnv } from '../types/context.js';
import { clientIp } from './auth.js';

const REDACT_KEYS = new Set([
  'password',
  'oldPassword',
  'newPassword',
  'secret',
  'deviceSecret',
  'token',
]);

function redact(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => redact(item, depth + 1));
  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      result[key] = REDACT_KEYS.has(key) ? '***' : redact(item, depth + 1);
    }
    return result;
  }
  return value;
}

function resolveAction(method: string, path: string): string {
  if (path.endsWith('/reset-password')) return 'reset_password';
  if (path.endsWith('/command')) return 'command';
  // 指令下发端点（服务调用 / 属性设置）应记为 command，而不是笼统的 create
  if (path.endsWith('/commands/service') || path.endsWith('/commands/property-set')) {
    return 'command';
  }
  if (path.endsWith('/status')) return 'update_status';
  switch (method) {
    case 'POST':
      return 'create';
    case 'PUT':
    case 'PATCH':
      return 'update';
    case 'DELETE':
      return 'delete';
    default:
      return method.toLowerCase();
  }
}

/**
 * 操作审计：记录所有非 GET 请求（除登录外），附带脱敏后的请求体。
 * 认证请求由 AuthService 单独记录。
 */
export const auditMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (method === 'GET' || method === 'OPTIONS' || method === 'HEAD') {
    await next();
    return;
  }
  const path = c.req.path;
  if (path === '/api/auth/login') {
    await next();
    return;
  }

  let body: unknown = null;
  const contentType = c.req.header('content-type') ?? '';
  // 固件上传等 multipart 请求体积大且不是 JSON，跳过正文克隆避免整包读入内存
  if (
    (method === 'POST' || method === 'PUT' || method === 'PATCH') &&
    !contentType.includes('multipart/form-data')
  ) {
    try {
      const raw = await c.req.raw.clone().text();
      if (raw.length <= 4096) body = redact(JSON.parse(raw));
    } catch {
      body = null;
    }
  }

  await next();

  let user: AuthUser | undefined;
  try {
    user = c.get('user');
  } catch {
    user = undefined;
  }

  const segments = path.split('/').filter(Boolean);
  const resource = segments[1] ?? 'unknown';
  const resourceId = segments[2] ?? null;

  void auditService.record({
    userId: user && user.id > 0 ? user.id : null,
    username: user?.username ?? null,
    action: resolveAction(method, path),
    resource,
    resourceId,
    method,
    path,
    status: c.res.status,
    ip: clientIp(c),
    userAgent: c.req.header('user-agent')?.slice(0, 255) ?? null,
    detail: body,
  });
};
