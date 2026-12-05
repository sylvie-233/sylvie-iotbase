import { serve } from '@hono/node-server';
import { cors } from 'hono/cors';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { cache, db } from './clients.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requestLoggerMiddleware } from './middleware/request-logger.js';
import { registerHealthRoutes } from './routes/health.js';
import { logger } from './utils/logger.js';

async function main(): Promise<void> {
  const app = createApp();

  app.use('*', cors({ origin: env.corsOrigin }));
  app.use('*', requestLoggerMiddleware);

  registerHealthRoutes(app);

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  const server = serve({ fetch: app.fetch, port: env.port }, (info) => {
    logger.info(`API 已启动：http://localhost:${info.port}`);
    logger.info(`接口文档：http://localhost:${info.port}/api/docs`);
  });

  const shutdown = async (signal: string) => {
    logger.info(`收到 ${signal}，正在关闭服务...`);
    server.close();
    await Promise.allSettled([cache.close(), db.close()]);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void main();
