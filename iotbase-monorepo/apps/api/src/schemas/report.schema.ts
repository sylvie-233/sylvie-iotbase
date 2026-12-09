import { z } from '@hono/zod-openapi';
import { apiResponseSchema } from '../utils/response.js';

const alarmLevelSchema = z.enum(['critical', 'major', 'minor', 'info']);

const reportDailySchema = z.object({
  date: z.string(),
  telemetry: z.number(),
  events: z.number(),
  messages: z.number(),
  alarms: z.number(),
});

const reportTopAlarmDeviceSchema = z.object({
  devicePk: z.number(),
  deviceName: z.string(),
  total: z.number(),
});

export const operationReportSchema = apiResponseSchema(
  z.object({
    range: z.object({
      startTime: z.string(),
      endTime: z.string(),
      days: z.number(),
    }),
    product: z
      .object({
        id: z.number(),
        name: z.string(),
        productKey: z.string(),
      })
      .nullable(),
    devices: z.object({
      total: z.number(),
      online: z.number(),
      offline: z.number(),
      inactive: z.number(),
      disabled: z.number(),
    }),
    activeDevices: z.number(),
    messages: z.object({
      total: z.number(),
      telemetry: z.number(),
      events: z.number(),
    }),
    alarms: z.object({
      total: z.number(),
      acknowledged: z.number(),
      cleared: z.number(),
      autoCleared: z.number(),
      ackRate30m: z.number(),
      avgAckMinutes: z.number().nullable(),
      avgClearMinutes: z.number().nullable(),
      byLevel: z.record(alarmLevelSchema, z.number()),
      topDevices: z.array(reportTopAlarmDeviceSchema),
    }),
    daily: z.array(reportDailySchema),
    generatedAt: z.string(),
  }),
);

export const reportQuerySchema = z.object({
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  productId: z.coerce.number().int().positive().optional(),
});
