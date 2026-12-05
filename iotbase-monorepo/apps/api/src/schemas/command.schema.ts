import { z } from '@hono/zod-openapi';

export const commandStatusEnum = z.enum(['pending', 'sent', 'success', 'failed', 'timeout']);

export const serviceCommandSchema = z.object({
  serviceId: z
    .string()
    .min(1, '请选择服务')
    .max(64)
    .regex(/^[a-zA-Z][a-zA-Z0-9_]*$/, '服务标识符不合法'),
  params: z.record(z.unknown()).default({}),
});

export const propertySetCommandSchema = z.object({
  params: z
    .record(z.unknown())
    .refine((value) => Object.keys(value).length > 0, '至少设置一个属性'),
});

export const commandListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  status: commandStatusEnum.optional(),
});
