import { z } from '@hono/zod-openapi';
import { WEBHOOK_EVENTS } from '@iotbase/types';

export const webhookEventSchema = z.enum(WEBHOOK_EVENTS);

export const webhookItemSchema = z.object({
  id: z.number(),
  name: z.string(),
  url: z.string(),
  secretMasked: z.string().nullable(),
  events: z.array(webhookEventSchema),
  enabled: z.boolean(),
  description: z.string().nullable(),
  lastStatus: z.number().nullable(),
  lastError: z.string().nullable(),
  lastDeliveredAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const webhookInputSchema = z.object({
  name: z.string().min(1, '请输入 Webhook 名称').max(64),
  url: z.string().min(1, '请输入 Webhook 地址').max(512),
  secret: z.string().max(128).optional(),
  events: z.array(webhookEventSchema).min(1, '请至少订阅一个事件').max(8),
  enabled: z.boolean().optional(),
  description: z.string().max(255).nullish(),
});

export const webhookDeliverySchema = z.object({
  id: z.number(),
  webhookId: z.number(),
  deliveryId: z.string(),
  event: z.string(),
  status: z.enum(['success', 'failed']),
  httpStatus: z.number().nullable(),
  attempts: z.number(),
  durationMs: z.number(),
  request: z.record(z.unknown()).nullable(),
  response: z.string().nullable(),
  error: z.string().nullable(),
  createdAt: z.string(),
});

export const webhookTestResultSchema = z.object({
  ok: z.boolean(),
  status: z.number().nullable(),
  attempts: z.number(),
  durationMs: z.number(),
  message: z.string(),
});

export const webhookIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
});

export const webhookDeliveryQuerySchema = z.object({
  webhookId: z.coerce.number().int().positive().optional(),
  event: z.string().max(64).optional(),
  status: z.enum(['success', 'failed']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});
