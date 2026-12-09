import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { OperationReport } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import { operationReportSchema, reportQuerySchema } from '../schemas/report.schema.js';
import { reportService } from '../services/report.service.js';
import { toCsv } from '../utils/csv.js';
import { badRequest } from '../utils/errors.js';
import { ErrorResponses, okBody } from '../utils/response.js';

const DAY_MS = 24 * 3600_000;

function parseRange(input: { startTime?: string; endTime?: string }): {
  startTime: number;
  endTime: number;
} {
  const endTime = input.endTime ? Date.parse(input.endTime) : Date.now();
  if (!Number.isFinite(endTime)) throw badRequest('结束时间格式不正确');
  const startTime = input.startTime ? Date.parse(input.startTime) : endTime - 7 * DAY_MS;
  if (!Number.isFinite(startTime)) throw badRequest('开始时间格式不正确');
  if (endTime <= startTime) throw badRequest('结束时间必须晚于开始时间');
  if (endTime - startTime > 366 * DAY_MS) throw badRequest('单次报表范围不能超过 366 天');
  return { startTime, endTime };
}

const operationRoute = createRoute({
  method: 'get',
  path: '/api/reports/operation',
  tags: ['运营报表'],
  summary: '设备、消息与告警运营报表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.REPORT_VIEW)] as const,
  request: { query: reportQuerySchema },
  responses: {
    200: {
      description: '运营报表',
      content: { 'application/json': { schema: operationReportSchema } },
    },
    ...ErrorResponses,
  },
});

const exportRoute = createRoute({
  method: 'get',
  path: '/api/reports/export',
  tags: ['运营报表'],
  summary: '导出运营报表 CSV',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.REPORT_VIEW)] as const,
  request: { query: reportQuerySchema },
  responses: {
    200: {
      description: '运营报表 CSV',
      content: { 'text/csv': { schema: z.string() } },
    },
    ...ErrorResponses,
  },
});

function percent(value: number): string {
  return `${Math.round(value * 1000) / 10}%`;
}

function buildCsv(report: OperationReport): string {
  const rows: Array<Array<string | number | null>> = [
    ['Sylvie IoTBase 运营报表'],
    ['开始时间', report.range.startTime],
    ['结束时间', report.range.endTime],
    ['统计天数', report.range.days],
    ['产品', report.product?.name ?? '全部产品'],
    [],
    ['设备指标', '数值'],
    ['设备总数', report.devices.total],
    ['当前在线', report.devices.online],
    [
      '当前在线率',
      percent(report.devices.total ? report.devices.online / report.devices.total : 0),
    ],
    ['区间活跃设备', report.activeDevices],
    ['区间活跃率', percent(report.devices.total ? report.activeDevices / report.devices.total : 0)],
    [],
    ['消息指标', '数值'],
    ['消息总量', report.messages.total],
    ['遥测消息', report.messages.telemetry],
    ['事件消息', report.messages.events],
    [],
    ['告警指标', '数值'],
    ['新增告警', report.alarms.total],
    ['已确认', report.alarms.acknowledged],
    ['已清除', report.alarms.cleared],
    ['自动清除', report.alarms.autoCleared],
    ['30 分钟内确认率', percent(report.alarms.ackRate30m)],
    ['平均确认耗时（分钟）', report.alarms.avgAckMinutes ?? '—'],
    ['平均清除耗时（分钟）', report.alarms.avgClearMinutes ?? '—'],
    [],
    ['日期', '遥测消息', '事件消息', '消息合计', '新增告警'],
    ...report.daily.map((item) => [
      item.date,
      item.telemetry,
      item.events,
      item.messages,
      item.alarms,
    ]),
    [],
    ['告警设备', '告警数'],
    ...report.alarms.topDevices.map((item) => [item.deviceName, item.total]),
  ];
  return toCsv(rows);
}

export function registerReportRoutes(app: App): void {
  app.openapi(operationRoute, async (c) => {
    const query = c.req.valid('query');
    const range = parseRange(query);
    const report = await reportService.operation({
      ...range,
      productId: query.productId ?? null,
    });
    return c.json(okBody(report), 200);
  });

  app.openapi(exportRoute, async (c) => {
    const query = c.req.valid('query');
    const range = parseRange(query);
    const report = await reportService.operation({
      ...range,
      productId: query.productId ?? null,
    });
    const filename = `operation-report-${report.range.startTime.slice(0, 10)}-${report.range.endTime
      .slice(0, 10)
      .replace(/[: ]/g, '-')}.csv`;
    return c.body(buildCsv(report), 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
  });
}
