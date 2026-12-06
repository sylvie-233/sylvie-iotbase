import { z } from '@hono/zod-openapi';

export const alarmLevelEnum = z.enum(['critical', 'major', 'minor', 'info']);
export const alarmRuleTypeEnum = z.enum(['threshold', 'event', 'offline']);
export const alarmStatusEnum = z.enum(['active', 'acknowledged', 'cleared']);
export const thresholdOperatorEnum = z.enum(['>', '>=', '<', '<=', '=', '!=']);
export const eventLevelFilterEnum = z.enum(['info', 'warn', 'error']);

export const ruleConditionSchema = z.object({
  identifier: z.string().min(1, '条件标识符不能为空').max(64),
  operator: thresholdOperatorEnum,
  value: z.union([z.number(), z.string().max(128), z.boolean()]),
});

const hhmmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, '时间格式应为 HH:mm');

const actionTimingFields = {
  when: ruleConditionSchema.optional(),
  delaySeconds: z.number().int().min(0).max(300).optional(),
  windowStart: hhmmSchema.optional(),
  windowEnd: hhmmSchema.optional(),
};

export const ruleActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('alarm'),
    level: alarmLevelEnum.optional(),
    content: z.string().max(255).optional(),
    ...actionTimingFields,
  }),
  z.object({
    type: z.literal('notify'),
    title: z.string().max(128).optional(),
    content: z.string().max(1000).optional(),
    ...actionTimingFields,
  }),
  z.object({
    type: z.literal('http'),
    url: z
      .string()
      .min(1)
      .max(512)
      .regex(/^https?:\/\/\S+$/i, 'Webhook 地址必须是合法的 http(s) URL'),
    method: z.enum(['POST', 'PUT']).optional(),
    body: z.string().max(4000).optional(),
    headers: z.record(z.string()).optional(),
    retry: z.number().int().min(0).max(3).optional(),
    ...actionTimingFields,
  }),
  z.object({
    type: z.literal('mqtt'),
    topic: z.string().min(1).max(256),
    payload: z.string().max(4000).optional(),
    retry: z.number().int().min(0).max(3).optional(),
    ...actionTimingFields,
  }),
  z.object({
    type: z.literal('kafka'),
    topic: z.string().min(1).max(200),
    key: z.string().max(200).optional(),
    payload: z.string().max(4000).optional(),
    retry: z.number().int().min(0).max(3).optional(),
    ...actionTimingFields,
  }),
  z.object({
    type: z.literal('rabbitmq'),
    exchange: z.string().max(128).optional(),
    routingKey: z.string().max(200).optional(),
    queue: z.string().max(200).optional(),
    payload: z.string().max(4000).optional(),
    retry: z.number().int().min(0).max(3).optional(),
    ...actionTimingFields,
  }),
  z.object({
    type: z.literal('command'),
    kind: z.enum(['service', 'property-set']),
    identifier: z.string().max(64).optional(),
    params: z.record(z.unknown()).optional(),
    ...actionTimingFields,
  }),
  z.object({
    type: z.literal('transform'),
    mapping: z.record(z.string().max(500)),
    ...actionTimingFields,
  }),
]);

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
  conditions: z.array(ruleConditionSchema).max(10).optional(),
  conditionLogic: z.enum(['AND', 'OR']).optional(),
  actions: z.array(ruleActionSchema).max(10).optional(),
  scopeTags: z.array(z.string().min(1).max(32)).max(20).optional(),
  scopeGroupId: z.number().int().positive().nullish(),
  forSeconds: z.number().int().min(0).max(86_400).optional(),
  graph: z
    .object({
      nodes: z.array(
        z.object({
          id: z.string().max(64),
          type: z.enum(['trigger', 'condition', 'condition-group', 'action']),
          position: z.object({ x: z.number(), y: z.number() }),
          joinMode: z.enum(['first', 'all']).optional(),
          conditionIndices: z.array(z.number().int().min(0)).max(10).optional(),
          groupLogic: z.enum(['AND', 'OR']).optional(),
        }),
      ),
      edges: z.array(
        z.object({
          id: z.string().max(64),
          source: z.string().max(64),
          target: z.string().max(64),
          sourceHandle: z.string().max(16).nullish(),
        }),
      ),
      dag: z.boolean().optional(),
      dagConcurrency: z.number().int().min(0).max(32).optional(),
      dagFailurePolicy: z.enum(['continue', 'abort']).optional(),
    })
    .nullish(),
});

export const ruleExecutionQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

export const ruleTestSchema = z.object({
  params: z.record(z.unknown()).default({}),
  devicePk: z.number().int().positive().nullish(),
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

export const ruleRollbackSchema = z.object({
  versionId: z.number().int().positive(),
});
