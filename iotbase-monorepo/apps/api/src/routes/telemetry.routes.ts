import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import { deviceIdParamSchema } from '../schemas/device.schema.js';
import { telemetrySeriesSchema, latestTelemetrySchema } from '../schemas/models.js';
import { deviceService } from '../services/device.service.js';
import { productService } from '../services/product.service.js';
import { queryTelemetrySeries } from '../tsdb/telemetry.js';
import { notFound, badRequest } from '../utils/errors.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const telemetryQuerySchema = z.object({
  identifier: z.string().min(1),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  interval: z.string().optional(),
  aggregate: z.enum(['avg', 'max', 'min', 'first', 'last', 'sum']).optional(),
});

const seriesRoute = createRoute({
  method: 'get',
  path: '/api/devices/{id}/telemetry',
  tags: ['时序数据'],
  summary: '查询设备历史遥测（可按区间聚合）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.TELEMETRY_VIEW)] as const,
  request: { params: deviceIdParamSchema, query: telemetryQuerySchema },
  responses: {
    200: {
      description: '遥测序列',
      content: { 'application/json': { schema: telemetrySeriesSchema } },
    },
    ...ErrorResponses,
  },
});

const latestRoute = createRoute({
  method: 'get',
  path: '/api/devices/{id}/telemetry/latest',
  tags: ['时序数据'],
  summary: '设备最新属性值（来自设备影子 reported）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.TELEMETRY_VIEW)] as const,
  request: { params: deviceIdParamSchema },
  responses: {
    200: {
      description: '最新属性值',
      content: { 'application/json': { schema: latestTelemetrySchema } },
    },
    ...ErrorResponses,
  },
});

function parseTime(input: string | undefined, fallback: number): number {
  if (!input) return fallback;
  const ms = new Date(input).getTime();
  return Number.isFinite(ms) ? ms : fallback;
}

export function registerTelemetryRoutes(app: App): void {
  app.openapi(seriesRoute, async (c) => {
    const { id } = c.req.valid('param');
    const query = c.req.valid('query');
    const device = await deviceService.get(Number(id));
    const model = await productService.getThingModel(device.productId);
    const property = model.properties.find((item) => item.identifier === query.identifier);
    if (!property) throw notFound('物模型中不存在该属性');

    const end = parseTime(query.endTime, Date.now());
    const start = parseTime(query.startTime, end - 3600_000);
    if (end <= start) throw badRequest('结束时间必须晚于开始时间');

    const series = await queryTelemetrySeries({
      deviceId: device.deviceId,
      productKey: device.productKey,
      identifier: property.identifier,
      name: property.name,
      dataType: property.dataType,
      unit: property.specs?.unit ?? null,
      startTime: start,
      endTime: end,
      interval: query.interval,
      aggregate: query.aggregate,
    });
    return c.json(okBody(series), 200);
  });

  app.openapi(latestRoute, async (c) => {
    const { id } = c.req.valid('param');
    const device = await deviceService.get(Number(id));
    const [model, shadow] = await Promise.all([
      productService.getThingModel(device.productId),
      deviceService.getShadow(device.id),
    ]);

    const items: Array<{
      identifier: string;
      name: string;
      dataType: string;
      unit: string | null;
      value: unknown;
      ts: string | null;
    }> = model.properties.map((property) => ({
      identifier: property.identifier,
      name: property.name,
      dataType: property.dataType,
      unit: property.specs?.unit ?? null,
      value: shadow.reported[property.identifier] ?? null,
      ts: Object.prototype.hasOwnProperty.call(shadow.reported, property.identifier)
        ? shadow.updatedAt
        : null,
    }));

    for (const [identifier, value] of Object.entries(shadow.reported)) {
      if (!items.some((item) => item.identifier === identifier)) {
        items.push({
          identifier,
          name: identifier,
          dataType: 'text',
          unit: null,
          value,
          ts: shadow.updatedAt,
        });
      }
    }

    return c.json(okBody({ items, updatedAt: shadow.updatedAt }), 200);
  });
}
