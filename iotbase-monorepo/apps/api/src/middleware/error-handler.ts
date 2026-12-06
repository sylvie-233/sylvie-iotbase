import type { ErrorHandler, NotFoundHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { recordError } from '@iotbase/observability';
import { TsdbError } from '@iotbase/tsdb';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import type { AppEnv } from '../types/context.js';

const errorLogger = logger.child({ module: 'error' });

export const errorHandler: ErrorHandler<AppEnv> = (error, c) => {
  const requestId = c.get('requestId');
  if (error instanceof AppError) {
    return c.json(
      { code: error.code, message: error.message, data: error.details ?? null },
      error.status as 400,
    );
  }
  if (error instanceof HTTPException) {
    // 非法 JSON、请求体过大等由 Hono 抛出的 HTTPException，应按其状态码返回而不是 500
    const status = error.status;
    return c.json(
      { code: status * 10, message: error.message || '请求错误', data: null },
      status as 400,
    );
  }
  if (error instanceof TsdbError) {
    recordError('tdengine', 502);
    errorLogger.warn({ requestId, err: error }, 'TDengine 查询失败');
    return c.json({ code: 5020, message: `时序数据库错误：${error.message}`, data: null }, 502);
  }
  recordError('unhandled', 500);
  errorLogger.error({ requestId, err: error }, '未处理的服务端异常');
  return c.json({ code: 5000, message: '服务器内部错误', data: null }, 500);
};

export const notFoundHandler: NotFoundHandler<AppEnv> = (c) =>
  c.json({ code: 4040, message: `接口不存在：${c.req.method} ${c.req.path}`, data: null }, 404);
