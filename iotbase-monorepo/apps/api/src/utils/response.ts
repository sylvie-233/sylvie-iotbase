import { z } from '@hono/zod-openapi';

/** 统一响应体 schema，供 OpenAPI 使用 */
export function apiResponseSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    code: z.number().openapi({ example: 200 }),
    message: z.string().openapi({ example: 'ok' }),
    data: dataSchema,
  });
}

export const errorResponseSchema = z.object({
  code: z.number(),
  message: z.string(),
  data: z.unknown().nullable(),
});

export const ErrorResponses = {
  400: {
    description: '请求参数错误',
    content: { 'application/json': { schema: errorResponseSchema } },
  },
  401: {
    description: '未认证',
    content: { 'application/json': { schema: errorResponseSchema } },
  },
  403: {
    description: '无权限',
    content: { 'application/json': { schema: errorResponseSchema } },
  },
  404: {
    description: '资源不存在',
    content: { 'application/json': { schema: errorResponseSchema } },
  },
  409: {
    description: '状态冲突',
    content: { 'application/json': { schema: errorResponseSchema } },
  },
} as const;

export function okBody<T>(data: T, message = 'ok') {
  return { code: 200, message, data };
}
