import { z } from '@hono/zod-openapi';

export const deviceStatusEnum = z.enum(['inactive', 'online', 'offline', 'disabled']);

export const deviceListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  keyword: z.string().optional(),
  productId: z.coerce.number().int().positive().optional(),
  status: deviceStatusEnum.optional(),
});

const tagsSchema = z.array(z.string().min(1).max(32)).max(20).optional();

export const createDeviceSchema = z.object({
  productId: z.number().int().positive(),
  deviceName: z.string().min(1, '请输入设备名称').max(64),
  tags: tagsSchema,
  remark: z.string().max(255).nullish(),
});

export const batchCreateDeviceSchema = z.object({
  productId: z.number().int().positive(),
  count: z.number().int().min(1).max(50),
  namePrefix: z.string().max(48).optional(),
});

export const updateDeviceSchema = z.object({
  deviceName: z.string().min(1).max(64).optional(),
  remark: z.string().max(255).nullish(),
  tags: tagsSchema,
});

export const deviceStatusUpdateSchema = z.object({
  status: z.enum(['inactive', 'disabled']),
});

export const desiredShadowSchema = z.object({
  desired: z.record(z.unknown()),
});

export const deviceIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
});
