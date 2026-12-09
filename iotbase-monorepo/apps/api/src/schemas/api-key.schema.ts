import { z } from '@hono/zod-openapi';
import { API_KEY_SCOPES } from '@iotbase/types';

export const apiKeyScopeSchema = z.enum(API_KEY_SCOPES);

export const apiKeyItemSchema = z.object({
  id: z.number(),
  name: z.string(),
  keyPrefix: z.string(),
  scopes: z.array(apiKeyScopeSchema),
  ratePerMinute: z.number(),
  ratePerDay: z.number(),
  enabled: z.boolean(),
  expiresAt: z.string().nullable(),
  lastUsedAt: z.string().nullable(),
  createdAt: z.string(),
});

export const apiKeyInputSchema = z.object({
  name: z.string().min(1, '请输入 API Key 名称').max(64),
  scopes: z.array(apiKeyScopeSchema).min(1, '请至少选择一个权限范围').max(20),
  ratePerMinute: z.number().int().min(0).max(10_000).optional(),
  ratePerDay: z.number().int().min(0).max(1_000_000).optional(),
  expiresInDays: z.number().int().min(0).max(365).optional(),
});

export const apiKeyIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
});
