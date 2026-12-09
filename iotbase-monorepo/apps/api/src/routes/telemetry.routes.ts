import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import { buildPaginated, formatDateTime, normalizePage, nowDateTime } from '@iotbase/utils';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import { deviceIdParamSchema } from '../schemas/device.schema.js';
import {
  deviceEventSchema,
  latestTelemetrySchema,
  paginatedSchema,
  telemetryRankingSchema,
  telemetrySeriesSchema,
} from '../schemas/models.js';
import { deviceService } from '../services/device.service.js';
import { productService } from '../services/product.service.js';
import { telemetryImportService } from '../services/telemetry-import.service.js';
import {
  queryDeviceEvents,
  queryTelemetryRanking,
  queryTelemetrySeries,
} from '../tsdb/telemetry.js';
import { toCsv } from '../utils/csv.js';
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

const eventQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  eventId: z.string().max(64).optional(),
  // 相对时间窗口由服务端按“当前时间”计算，前端轮询时窗口自动滑动
  range: z.enum(['1h', '24h', '7d', '30d']).optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
});

const exportQuerySchema = z.object({
  identifier: z.string().min(1),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
});

const rankingQuerySchema = z.object({
  productId: z.coerce.number().int().positive(),
  identifier: z.string().min(1),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  aggregate: z.enum(['avg', 'max', 'min', 'sum']).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

const NUMERIC_TYPES = new Set(['int', 'float', 'double', 'bool']);

const EVENT_RANGE_MS: Record<'1h' | '24h' | '7d' | '30d', number> = {
  '1h': 3600_000,
  '24h': 24 * 3600_000,
  '7d': 7 * 24 * 3600_000,
  '30d': 30 * 24 * 3600_000,
};

const eventsRoute = createRoute({
  method: 'get',
  path: '/api/devices/{id}/events',
  tags: ['时序数据'],
  summary: '设备事件历史（物模型 event 上报）',
  security: [{ Bearer: [] }],
  // 事件属于设备运行数据，沿用设备查看权限，避免只读运维账号看不到事件
  middleware: [requirePermission(Permissions.DEVICE_VIEW)] as const,
  request: { params: deviceIdParamSchema, query: eventQuerySchema },
  responses: {
    200: {
      description: '事件分页列表',
      content: { 'application/json': { schema: paginatedSchema(deviceEventSchema) } },
    },
    ...ErrorResponses,
  },
});

const exportRoute = createRoute({
  method: 'get',
  path: '/api/devices/{id}/telemetry/export',
  tags: ['时序数据'],
  summary: '导出设备遥测 CSV（最多 5000 条）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.TELEMETRY_VIEW)] as const,
  request: { params: deviceIdParamSchema, query: exportQuerySchema },
  responses: {
    200: {
      description: 'CSV 文件',
      content: { 'text/csv': { schema: z.string() } },
    },
    ...ErrorResponses,
  },
});

const rankingRoute = createRoute({
  method: 'get',
  path: '/api/telemetry/ranking',
  tags: ['时序数据'],
  summary: '同产品设备按属性聚合值排行（Top N）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.TELEMETRY_VIEW)] as const,
  request: { query: rankingQuerySchema },
  responses: {
    200: {
      description: '设备排行',
      content: { 'application/json': { schema: telemetryRankingSchema } },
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

  app.openapi(eventsRoute, async (c) => {
    const { id } = c.req.valid('param');
    const query = c.req.valid('query');
    const device = await deviceService.get(Number(id));
    const { page, pageSize, offset } = normalizePage(query);
    const end = parseTime(query.endTime, Date.now());
    const start = parseTime(query.startTime, end - EVENT_RANGE_MS[query.range ?? '7d']);
    if (end <= start) throw badRequest('结束时间必须晚于开始时间');

    const model = await productService.getThingModel(device.productId);
    const nameMap = new Map(model.events.map((item) => [item.identifier, item.name]));
    const { records, total } = await queryDeviceEvents({
      deviceId: device.deviceId,
      eventId: query.eventId,
      startTime: start,
      endTime: end,
      offset,
      limit: pageSize,
    });
    const list = records.map((record) => ({
      ...record,
      name: nameMap.get(record.eventId) ?? record.eventId,
    }));
    return c.json(okBody(buildPaginated(list, total, page, pageSize)), 200);
  });

  app.openapi(exportRoute, async (c) => {
    const { id } = c.req.valid('param');
    const query = c.req.valid('query');
    const device = await deviceService.get(Number(id));
    const model = await productService.getThingModel(device.productId);
    const property = model.properties.find((item) => item.identifier === query.identifier);
    if (!property) throw notFound('物模型中不存在该属性');

    const end = parseTime(query.endTime, Date.now());
    const start = parseTime(query.startTime, end - 24 * 3600_000);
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
      limit: 5000,
    });
    const rows: Array<Array<string | number | null | undefined>> = [
      ['时间', '标识符', '属性名称', '数值', '字符串值', '单位'],
    ];
    for (const point of series.points) {
      const date = new Date(point.ts);
      rows.push([
        Number.isFinite(date.getTime()) ? formatDateTime(date) : point.ts,
        property.identifier,
        property.name,
        point.value,
        point.strValue ?? null,
        property.specs?.unit ?? null,
      ]);
    }
    const filename = `telemetry-${device.deviceId}-${property.identifier}-${nowDateTime().replace(
      /[: ]/g,
      '-',
    )}.csv`;
    return c.body(toCsv(rows), 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
  });

  app.openapi(rankingRoute, async (c) => {
    const query = c.req.valid('query');
    const product = await productService.get(query.productId);
    const model = await productService.getThingModel(product.id);
    const property = model.properties.find((item) => item.identifier === query.identifier);
    if (!property) throw notFound('物模型中不存在该属性');
    if (!NUMERIC_TYPES.has(property.dataType)) {
      throw badRequest('仅支持数值属性排行');
    }

    const end = parseTime(query.endTime, Date.now());
    const start = parseTime(query.startTime, end - 24 * 3600_000);
    if (end <= start) throw badRequest('结束时间必须晚于开始时间');

    const aggregate = query.aggregate ?? 'avg';
    const rows = await queryTelemetryRanking({
      productKey: product.productKey,
      identifier: property.identifier,
      startTime: start,
      endTime: end,
      aggregate,
      limit: query.limit ?? 10,
    });

    // TDengine 只返回 device_id，设备名称与状态从 MySQL 补齐
    const devices = await deviceService.exportDevices({ productId: product.id });
    const byDeviceId = new Map(devices.map((device) => [device.deviceId, device]));
    const items = rows.map((row) => {
      const device = byDeviceId.get(row.deviceId);
      return {
        devicePk: device?.id ?? 0,
        deviceId: row.deviceId,
        deviceName: device?.deviceName ?? row.deviceId,
        status: device?.status ?? 'offline',
        value: row.value,
      };
    });

    return c.json(
      okBody({
        identifier: property.identifier,
        name: property.name,
        dataType: property.dataType,
        unit: property.specs?.unit ?? null,
        aggregate,
        startTime: new Date(start).toISOString(),
        endTime: new Date(end).toISOString(),
        items,
      }),
      200,
    );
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

  // 历史数据回填使用 multipart/form-data，独立于 OpenAPI JSON 声明
  app.post('/api/telemetry/import', requirePermission(Permissions.TELEMETRY_IMPORT), async (c) => {
    const body = (await c.req.parseBody()) as Record<string, unknown>;
    const file = body.file as
      { arrayBuffer: () => Promise<ArrayBuffer>; size?: number; name?: string } | undefined;
    if (!file || typeof file.arrayBuffer !== 'function') throw badRequest('请上传 CSV 文件');
    if (typeof file.size === 'number' && file.size > 10 * 1024 * 1024) {
      throw badRequest('CSV 文件不能超过 10MB');
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length > 10 * 1024 * 1024) throw badRequest('CSV 文件不能超过 10MB');
    const result = await telemetryImportService.importCsv(buffer);
    return c.json(okBody(result, '导入完成'), 200);
  });
}
