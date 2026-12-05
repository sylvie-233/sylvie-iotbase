import { z } from '@hono/zod-openapi';

export const configKeyParamSchema = z.object({
  key: z
    .string()
    .regex(/^[a-z][a-z0-9_.]{1,63}$/, '配置键不合法'),
});

export const configUpdateSchema = z.object({
  value: z.any(),
  description: z.string().max(255).nullish(),
});
