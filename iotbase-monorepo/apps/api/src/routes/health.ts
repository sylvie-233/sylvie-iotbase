import { createRoute, z } from '@hono/zod-openapi';
import { cache, db, tsdb } from '../clients.js';
import { env } from '../config/env.js';
import { isMqttIngestConnected } from '../mqtt/ingest.js';
import type { App } from '../app.js';
import { apiResponseSchema, okBody } from '../utils/response.js';

const serviceSchema = z.object({
  ok: z.boolean(),
  latencyMs: z.number(),
  error: z.string().optional(),
});

const healthSchema = apiResponseSchema(
  z.object({
    status: z.enum(['ok', 'degraded']),
    version: z.string(),
    uptimeSeconds: z.number(),
    services: z.object({
      mysql: serviceSchema,
      redis: serviceSchema,
      tdengine: serviceSchema,
      mqtt: serviceSchema,
    }),
  }),
);

const route = createRoute({
  method: 'get',
  path: '/api/health',
  tags: ['系统'],
  summary: '平台健康检查',
  responses: {
    200: {
      description: '健康状态',
      content: { 'application/json': { schema: healthSchema } },
    },
  },
});

async function check(name: string, fn: () => Promise<boolean>) {
  const startedAt = Date.now();
  try {
    const ok = await fn();
    return { name, ok, latencyMs: Date.now() - startedAt, error: ok ? undefined : '不可用' };
  } catch (error) {
    return {
      name,
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export function registerHealthRoutes(app: App): void {
  app.openapi(route, async (c) => {
    const [mysql, redis, tdengine] = await Promise.all([
      check('mysql', () => db.ping()),
      check('redis', () => cache.ping()),
      check('tdengine', () => tsdb.ping()),
    ]);
    const mqttEnabled = env.mqtt.enabled;
    const mqttConnected = isMqttIngestConnected();
    const mqtt = {
      ok: mqttEnabled ? mqttConnected : true,
      latencyMs: 0,
      error: mqttEnabled ? (mqttConnected ? undefined : '未连接') : '未启用',
    };

    const status =
      mysql.ok && redis.ok && tdengine.ok && mqtt.ok ? 'ok' : 'degraded';
    return c.json(
      okBody({
        status,
        version: '0.1.0',
        uptimeSeconds: Math.round(process.uptime()),
        services: {
          mysql: { ok: mysql.ok, latencyMs: mysql.latencyMs, error: mysql.error },
          redis: { ok: redis.ok, latencyMs: redis.latencyMs, error: redis.error },
          tdengine: { ok: tdengine.ok, latencyMs: tdengine.latencyMs, error: tdengine.error },
          mqtt,
        },
      }),
      200,
    );
  });
}
