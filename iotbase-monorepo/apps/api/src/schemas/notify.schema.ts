import { z } from '@hono/zod-openapi';

export const notifyChannelTypeEnum = z.enum(['generic', 'wecom', 'dingtalk', 'feishu']);

export const notifyChannelInputSchema = z.object({
  name: z.string().min(1, '请输入渠道名称').max(64),
  channelType: notifyChannelTypeEnum,
  webhookUrl: z
    .string()
    .min(1, '请输入 Webhook 地址')
    .max(512)
    .regex(/^https?:\/\/\S+$/i, 'Webhook 地址必须是合法的 http(s) URL'),
  enabled: z.boolean().optional(),
});

export const notifyChannelIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
});
