import { z } from '@hono/zod-openapi';

export const thingIdentifierSchema = z
  .string()
  .min(1, '标识符不能为空')
  .max(64, '标识符最多 64 位')
  .regex(/^[a-zA-Z][a-zA-Z0-9_]*$/, '标识符需以字母开头，仅含字母、数字与下划线');

export const dataTypeEnum = z.enum([
  'int',
  'float',
  'double',
  'bool',
  'text',
  'date',
  'struct',
  'array',
]);

export const accessModeEnum = z.enum(['r', 'rw']);
export const eventLevelEnum = z.enum(['info', 'warn', 'error']);
export const callTypeEnum = z.enum(['sync', 'async']);
export const productStatusEnum = z.enum(['dev', 'published', 'disabled']);

export const specsSchema = z
  .object({
    unit: z.string().max(32).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    step: z.number().positive().optional(),
    length: z.number().int().positive().optional(),
  })
  .nullish();

export const thingParamSchema = z.object({
  identifier: thingIdentifierSchema,
  name: z.string().min(1).max(64),
  dataType: dataTypeEnum,
  required: z.boolean().optional(),
  specs: specsSchema,
});

export const thingPropertySchema = z.object({
  identifier: thingIdentifierSchema,
  name: z.string().min(1).max(64),
  dataType: dataTypeEnum,
  accessMode: accessModeEnum,
  specs: specsSchema,
  description: z.string().max(500).nullish(),
});

export const thingServiceSchema = z.object({
  identifier: thingIdentifierSchema,
  name: z.string().min(1).max(64),
  callType: callTypeEnum.default('sync'),
  inputParams: z.array(thingParamSchema).default([]),
  outputParams: z.array(thingParamSchema).default([]),
  description: z.string().max(500).nullish(),
});

export const thingEventSchema = z.object({
  identifier: thingIdentifierSchema,
  name: z.string().min(1).max(64),
  eventLevel: eventLevelEnum.default('info'),
  outputParams: z.array(thingParamSchema).default([]),
  description: z.string().max(500).nullish(),
});

export const thingModelSchema = z.object({
  properties: z.array(thingPropertySchema).default([]),
  services: z.array(thingServiceSchema).default([]),
  events: z.array(thingEventSchema).default([]),
});

export const productListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  keyword: z.string().optional(),
  status: productStatusEnum.optional(),
});

export const createProductSchema = z.object({
  name: z.string().min(1, '请输入产品名称').max(64),
  productKey: z
    .string()
    .regex(/^[A-Za-z0-9]{8,32}$/, 'ProductKey 为 8-32 位字母或数字')
    .optional(),
  category: z.string().max(64).nullish(),
  description: z.string().max(500).nullish(),
  status: productStatusEnum.default('dev'),
});

export const updateProductSchema = z.object({
  name: z.string().min(1).max(64).optional(),
  category: z.string().max(64).nullish(),
  description: z.string().max(500).nullish(),
  status: productStatusEnum.optional(),
});

export const idParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
});
