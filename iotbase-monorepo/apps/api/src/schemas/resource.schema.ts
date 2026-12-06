import { z } from '@hono/zod-openapi';
import { thingEventSchema, thingPropertySchema, thingServiceSchema } from './product.schema.js';

export const resourceIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
});

export const templateListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  keyword: z.string().optional(),
});

const tagsSchema = z.array(z.string().min(1).max(32)).max(20).optional();

export const createTemplateSchema = z.object({
  name: z.string().min(1, '请输入模板名称').max(64),
  productId: z.number().int().positive(),
  category: z.string().max(64).nullish(),
  icon: z.string().max(32).nullish(),
  description: z.string().max(500).nullish(),
  defaultTags: tagsSchema,
});

export const updateTemplateSchema = z.object({
  name: z.string().min(1).max(64).optional(),
  category: z.string().max(64).nullish(),
  icon: z.string().max(32).nullish(),
  description: z.string().max(500).nullish(),
  defaultTags: tagsSchema,
  syncFromProductId: z.number().int().positive().optional(),
});

export const applyTemplateSchema = z.object({
  name: z.string().min(1, '请输入产品名称').max(64),
  category: z.string().max(64).nullish(),
  description: z.string().max(500).nullish(),
});

export const partListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  keyword: z.string().optional(),
  kind: z.enum(['property', 'service', 'event']).optional(),
});

const partBase = {
  name: z.string().min(1, '请输入部件名称').max(64),
  category: z.string().max(64).nullish(),
  description: z.string().max(500).nullish(),
};

export const createPartSchema = z.discriminatedUnion('kind', [
  z.object({ ...partBase, kind: z.literal('property'), definition: thingPropertySchema }),
  z.object({ ...partBase, kind: z.literal('service'), definition: thingServiceSchema }),
  z.object({ ...partBase, kind: z.literal('event'), definition: thingEventSchema }),
]);

export const bulkCreatePartsSchema = z.object({
  items: z.array(createPartSchema).min(1, '没有可导入的部件').max(100, '单次最多导入 100 个部件'),
});

export const assetListQuerySchema = z.object({
  kind: z.string().max(32).optional(),
});

export const createAssetSchema = z.object({
  name: z.string().min(1, '请输入素材名称').max(64),
  kind: z.string().max(32).default('image'),
  mimeType: z.string().regex(/^image\/[a-zA-Z0-9.+-]+$/, '仅支持图片类型'),
  dataUrl: z.string().min(32).max(1_500_000),
  description: z.string().max(500).nullish(),
});
