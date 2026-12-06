import { z } from '@hono/zod-openapi';

const imageDataSchema = z
  .string()
  .max(8_000_000)
  .regex(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '必须是图片 Data URL');

const point = z.number().min(0).max(100);
const sceneWallSchema = z.object({
  id: z.string().max(64),
  x1: point,
  y1: point,
  x2: point,
  y2: point,
});
const sceneRoomSchema = z.object({
  id: z.string().max(64),
  x: point,
  y: point,
  width: z.number().min(0).max(100),
  height: z.number().min(0).max(100),
  label: z.string().max(64),
});
export const sceneDrawingSchema = z.object({
  walls: z.array(sceneWallSchema).max(500),
  rooms: z.array(sceneRoomSchema).max(200),
});

export const sceneCreateSchema = z.object({
  name: z.string().min(1, '请输入场景名称').max(64),
  description: z.string().max(255).nullish(),
  groupName: z.string().max(64).nullish(),
  floorNo: z.number().int().min(1).max(999).optional(),
  backgroundData: imageDataSchema.nullish(),
  thumbnailData: imageDataSchema.max(1_500_000).nullish(),
  backgroundName: z.string().max(128).nullish(),
  width: z.number().int().min(200).max(4000).optional(),
  height: z.number().int().min(200).max(4000).optional(),
  drawing: sceneDrawingSchema.nullish(),
});

export const sceneUpdateSchema = z.object({
  name: z.string().min(1).max(64).optional(),
  description: z.string().max(255).nullish(),
  groupName: z.string().max(64).nullish(),
  floorNo: z.number().int().min(1).max(999).optional(),
  backgroundData: imageDataSchema.nullish(),
  thumbnailData: imageDataSchema.max(1_500_000).nullish(),
  backgroundName: z.string().max(128).nullish(),
  width: z.number().int().min(200).max(4000).optional(),
  height: z.number().int().min(200).max(4000).optional(),
  drawing: sceneDrawingSchema.nullish(),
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

export const sceneShareIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
  shareId: z.string().regex(/^\d+$/, '分享 ID 必须为数字'),
});

export const sceneShareCreateSchema = z.object({
  name: z.string().max(64).nullish(),
  /** 0 / 缺省表示永久有效，最大 1 年 */
  expiresInHours: z.number().int().min(0).max(8760).nullish(),
});

export const publicSceneTokenParamSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{16,48}$/, '分享令牌不合法'),
});
