import { z } from '@hono/zod-openapi';

export const alarmLevelEnum = z.enum(['critical', 'major', 'minor', 'info']);
export const alarmRuleTypeEnum = z.enum(['threshold', 'event', 'offline']);
export const alarmStatusEnum = z.enum(['active', 'acknowledged', 'cleared']);
export const thresholdOperatorEnum = z.enum(['>', '>=', '<', '<=', '=', '!=']);
export const eventLevelFilterEnum = z.enum(['info', 'warn', 'error']);

export const alarmRuleInputSchema = z.object({
  name: z.string().min(1, '请输入规则名称').max(64),
  ruleType: alarmRuleTypeEnum,
  level: alarmLevelEnum,
  enabled: z.boolean().optional(),
  productId: z.number().int().positive().nullish(),
  devicePk: z.number().int().positive().nullish(),
  identifier: z.string().max(64).nullish(),
  operator: thresholdOperatorEnum.nullish(),
  threshold: z.number().nullish(),
  eventLevelFilter: eventLevelFilterEnum.nullish(),
  silenceMinutes: z.number().int().min(0).max(1440).optional(),
  description: z.string().max(255).nullish(),
});

export const alarmRuleQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  keyword: z.string().optional(),
  ruleType: alarmRuleTypeEnum.optional(),
  enabled: z.coerce.number().int().min(0).max(1).optional(),
});

export const alarmRecordQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  status: alarmStatusEnum.optional(),
  level: alarmLevelEnum.optional(),
  devicePk: z.coerce.number().int().positive().optional(),
  keyword: z.string().optional(),
});

export const alarmIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
});

export const alarmBatchSchema = z.object({
  ids: z.array(z.number().int().positive()).min(1, '请选择告警').max(200),
  action: z.enum(['acknowledge', 'clear']),
});
