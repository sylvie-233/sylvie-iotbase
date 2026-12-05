import type { MiddlewareHandler } from 'hono';
import { randomId } from '@iotbase/utils';
import { logger } from '../utils/logger.js';
import type { AppEnv } from '../types/context.js';

const requestLogger = logger.child({ module: 'http' });

/** 请求 ID + 访问日志 */
export const requestLoggerMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const requestId = c.req.header('x-request-id') || randomId(12);
  c.set('requestId', requestId);
  const startedAt = performance.now();
  await next();
  const duration = Math.round(performance.now() - startedAt);
  const level = c.res.status >= 500 ? 'error' : c.res.status >= 400 ? 'warn' : 'info';
  requestLogger[level](
    {
      requestId,
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      duration,
    },
    `${c.req.method} ${c.req.path} ${c.res.status} ${duration}ms`,
  );
  c.res.headers.set('x-request-id', requestId);
};
