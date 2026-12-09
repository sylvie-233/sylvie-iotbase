import { serve } from '@hono/node-server';
import { cors } from 'hono/cors';
import { initTracing, shutdownTracing } from '@iotbase/observability';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { cache, db } from './clients.js';
import { startBackgroundJobs, stopBackgroundJobs } from './jobs/background.js';
import { auditMiddleware } from './middleware/audit.js';
import { authenticate } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requestObservability } from './middleware/observability.js';
import { requestLoggerMiddleware } from './middleware/request-logger.js';
import { startMqttIngest, stopMqttIngest } from './mqtt/ingest.js';
import { registerAuthRoutes } from './routes/auth.routes.js';
import { registerAiRoutes } from './routes/ai.routes.js';
import { registerAlarmRoutes } from './routes/alarm.routes.js';
import { registerApiKeyRoutes } from './routes/api-key.routes.js';
import { registerAuditRoutes } from './routes/audit.routes.js';
import { registerCommandRoutes } from './routes/command.routes.js';
import { registerDashboardRoutes } from './routes/dashboard.routes.js';
import { registerDeviceGroupRoutes } from './routes/device-group.routes.js';
import { registerDeviceRoutes } from './routes/device.routes.js';
import { registerEmqxRoutes } from './routes/emqx.routes.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerNotifyChannelRoutes } from './routes/notify-channel.routes.js';
import { registerObservabilityRoutes } from './routes/observability.routes.js';
import { registerOtaRoutes } from './routes/ota.routes.js';
import { registerProductRoutes } from './routes/product.routes.js';
import { registerReportRoutes } from './routes/report.routes.js';
import { registerResourceRoutes } from './routes/resource.routes.js';
import { registerRoleRoutes } from './routes/roles.routes.js';
import { registerTelemetryRoutes } from './routes/telemetry.routes.js';
import { registerWebhookRoutes } from './routes/webhook.routes.js';
import { registerUserRoutes } from './routes/users.routes.js';
import { registerStreamRoutes } from './routes/stream.routes.js';
import { registerSceneRoutes } from './routes/scene.routes.js';
import { registerSystemRoutes } from './routes/system.routes.js';
import { alarmService } from './services/alarm.service.js';
import { aiMcpServerService } from './services/ai-mcp-server.service.js';
import { aiMcpService } from './services/ai-mcp.service.js';
import { mqBridgeService } from './services/mq-bridge.service.js';
import { otaService } from './services/ota.service.js';
import { streamService } from './services/stream.service.js';
import { webhookService } from './services/webhook.service.js';
import { startRuleQueue, stopRuleQueue } from './queues/rule.queue.js';
import { ensureTsdbSchema } from './tsdb/telemetry.js';
import { logger } from './utils/logger.js';

async function main(): Promise<void> {
  initTracing({
    serviceName: env.observability.serviceName,
    endpoint: env.observability.otelEndpoint,
    enabled: env.observability.otelEnabled,
  });

  const app = createApp();

  app.use('*', cors({ origin: env.corsOrigin }));
  app.use('*', requestObservability);
  app.use('*', requestLoggerMiddleware);
  app.use('/api/*', auditMiddleware);
  app.use('/api/*', authenticate);

  registerEmqxRoutes(app);
  registerHealthRoutes(app);
  registerObservabilityRoutes(app);
  registerAuthRoutes(app);
  registerApiKeyRoutes(app);
  registerUserRoutes(app);
  registerRoleRoutes(app);
  registerAuditRoutes(app);
  registerProductRoutes(app);
  registerResourceRoutes(app);
  registerDeviceRoutes(app);
  registerDeviceGroupRoutes(app);
  registerCommandRoutes(app);
  registerTelemetryRoutes(app);
  registerWebhookRoutes(app);
  registerOtaRoutes(app);
  registerAlarmRoutes(app);
  registerNotifyChannelRoutes(app);
  registerDashboardRoutes(app);
  registerReportRoutes(app);
  registerSystemRoutes(app);
  registerSceneRoutes(app);
  registerAiRoutes(app);
  registerStreamRoutes(app);

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  const server = serve({ fetch: app.fetch, port: env.port }, (info) => {
    logger.info(`API 已启动：http://localhost:${info.port}`);
    logger.info(`接口文档：http://localhost:${info.port}/api/docs`);
  });

  void (async () => {
    // TDengine 尚未就绪时启动会失败一次，退避重试避免时序写入永久不可用
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      if (await ensureTsdbSchema()) break;
      if (attempt < 5) await new Promise((resolve) => setTimeout(resolve, 3_000));
    }
    await startMqttIngest();
  })();

  otaService.start();
  startRuleQueue((data) => alarmService.executeQueued(data));
  startBackgroundJobs();
  streamService.init();
  webhookService.init();

  const shutdown = async (signal: string) => {
    logger.info(`收到 ${signal}，正在关闭服务...`);
    stopBackgroundJobs();
    server.close();
    await Promise.allSettled([stopRuleQueue(), stopMqttIngest()]);
    await shutdownTracing();
    await Promise.allSettled([
      cache.close(),
      db.close(),
      mqBridgeService.close(),
      aiMcpService.closeAll(),
    ]);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void main();
