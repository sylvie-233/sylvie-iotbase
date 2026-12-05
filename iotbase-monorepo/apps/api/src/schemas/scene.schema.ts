import { z } from '@hono/zod-openapi';

const imageDataSchema = z
  .string()
  .max(8_000_000)
  .regex(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '必须是图片 Data URL');

export const sceneCreateSchema = z.object({
  name: z.string().min(1, '请输入场景名称').max(64),
  description: z.string().max(255).nullish(),
  backgroundData: imageDataSchema.nullish(),
  thumbnailData: imageDataSchema.max(1_500_000).nullish(),
  backgroundName: z.string().max(128).nullish(),
  width: z.number().int().min(200).max(4000).optional(),
  height: z.number().int().min(200).max(4000).optional(),
});

export const sceneUpdateSchema = z.object({
  name: z.string().min(1).max(64).optional(),
  description: z.string().max(255).nullish(),
  backgroundData: imageDataSchema.nullish(),
  thumbnailData: imageDataSchema.max(1_500_000).nullish(),
  backgroundName: z.string().max(128).nullish(),
  width: z.number().int().min(200).max(4000).optional(),
  height: z.number().int().min(200).max(4000).optional(),
});

export const sceneLayoutSchema = z.object({
  devices: z
    .array(
      z.object({
        devicePk: z.number().int().positive(),
        x: z.number().min(0).max(100),
        y: z.number().min(0).max(100),
        label: z.string().max(64).nullish(),
        icon: z.string().max(32).nullish(),
      }),
    )
    .max(200),
});

export const sceneIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
});
