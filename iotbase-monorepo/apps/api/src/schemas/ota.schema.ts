import { z } from '@hono/zod-openapi';

export const otaIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
});

export const firmwareListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  keyword: z.string().optional(),
  productId: z.coerce.number().int().positive().optional(),
  status: z.enum(['active', 'archived']).optional(),
});

export const taskListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  keyword: z.string().optional(),
  status: z.enum(['pending', 'running', 'success', 'failed', 'partial', 'canceled']).optional(),
  firmwareId: z.coerce.number().int().positive().optional(),
});

export const createOtaTaskSchema = z.object({
  name: z.string().max(128).optional(),
  firmwareId: z.number().int().positive(),
  targetType: z.enum(['product', 'device']),
  deviceIds: z.array(z.number().int().positive()).max(500).optional(),
});

export const rollbackOtaTaskSchema = z.object({
  firmwareId: z.number().int().positive().optional(),
});

export const downloadQuerySchema = z.object({
  expires: z.coerce.number().int().positive(),
  signature: z.string().min(1),
});
