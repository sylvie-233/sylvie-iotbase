import { z } from '@hono/zod-openapi';

export const deviceStatusEnum = z.enum(['inactive', 'online', 'offline', 'disabled']);

const groupIdSchema = z.number().int().positive().nullish();

export const deviceListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  keyword: z.string().optional(),
  productId: z.coerce.number().int().positive().optional(),
  status: deviceStatusEnum.optional(),
  // -1 = 未分组；其余为分组 id
  groupId: z.coerce.number().int().min(-1).optional(),
});

export const deviceExportQuerySchema = z.object({
  keyword: z.string().optional(),
  productId: z.coerce.number().int().positive().optional(),
  status: deviceStatusEnum.optional(),
  groupId: z.coerce.number().int().min(-1).optional(),
});

const tagsSchema = z.array(z.string().min(1).max(32)).max(20).optional();

export const createDeviceSchema = z.object({
  productId: z.number().int().positive(),
  deviceName: z.string().min(1, '请输入设备名称').max(64),
  tags: tagsSchema,
  remark: z.string().max(255).nullish(),
  groupId: groupIdSchema,
});

export const batchCreateDeviceSchema = z.object({
  productId: z.number().int().positive(),
  count: z.number().int().min(1).max(50),
  namePrefix: z.string().max(48).optional(),
  groupId: groupIdSchema,
});

export const updateDeviceSchema = z.object({
  deviceName: z.string().min(1).max(64).optional(),
  remark: z.string().max(255).nullish(),
  tags: tagsSchema,
  groupId: groupIdSchema,
});

export const deviceGroupInputSchema = z.object({
  name: z.string().min(1, '请输入分组名称').max(64),
  description: z.string().max(255).nullish(),
});

export const deviceGroupIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
});

export const assignGroupSchema = z.object({
  deviceIds: z.array(z.number().int().positive()).min(1, '请选择设备').max(500),
  groupId: z.number().int().positive().nullable(),
});

export const deviceImportSchema = z.object({
  rows: z
    .array(
      z.object({
        productKey: z.string().min(1).max(32),
        deviceName: z.string().min(1, '设备名称不能为空').max(64),
        tags: z.array(z.string().min(1).max(32)).max(20).optional(),
        groupName: z.string().max(64).nullish(),
      }),
    )
    .min(1, '没有可导入的行')
    .max(200, '单次最多导入 200 台设备'),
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
