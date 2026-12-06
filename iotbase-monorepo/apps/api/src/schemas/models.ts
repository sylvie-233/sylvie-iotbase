import { z } from '@hono/zod-openapi';
import { apiResponseSchema } from '../utils/response.js';
import { ruleActionSchema, ruleConditionSchema } from './alarm.schema.js';
import { thingEventSchema, thingPropertySchema, thingServiceSchema } from './product.schema.js';

export const authUserSchema = z.object({
  id: z.number(),
  username: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  roles: z.array(z.string()),
  permissions: z.array(z.string()),
  isSuperAdmin: z.boolean(),
});

export const loginResultSchema = apiResponseSchema(
  z.object({
    token: z.string(),
    user: authUserSchema,
  }),
);

export const userSchema = z.object({
  id: z.number(),
  username: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  status: z.number(),
  isSuperAdmin: z.boolean(),
  roles: z.array(z.object({ id: z.number(), code: z.string(), name: z.string() })),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
});

export const roleSchema = z.object({
  id: z.number(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  isBuiltin: z.boolean(),
  permissions: z.array(z.string()),
  userCount: z.number(),
});

export const permissionSchema = z.object({
  id: z.number(),
  code: z.string(),
  name: z.string(),
  groupName: z.string(),
  description: z.string().nullable(),
});

export const auditLogSchema = z.object({
  id: z.number(),
  userId: z.number().nullable(),
  username: z.string().nullable(),
  action: z.string(),
  resource: z.string(),
  resourceId: z.string().nullable(),
  method: z.string(),
  path: z.string(),
  status: z.number(),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
  detail: z.unknown().nullable(),
  createdAt: z.string(),
});

export const productDetailSchema = z.object({
  id: z.number(),
  productKey: z.string(),
  name: z.string(),
  category: z.string().nullable(),
  description: z.string().nullable(),
  status: z.enum(['dev', 'published', 'disabled']),
  createdAt: z.string(),
  updatedAt: z.string(),
  deviceCount: z.number(),
  thingCounts: z.object({
    property: z.number(),
    service: z.number(),
    event: z.number(),
  }),
});

const thingPropertyResponseSchema = thingPropertySchema.extend({
  id: z.number().optional(),
});

const thingServiceResponseSchema = thingServiceSchema.extend({
  id: z.number().optional(),
});

const thingEventResponseSchema = thingEventSchema.extend({
  id: z.number().optional(),
});

export const thingModelResponseSchema = apiResponseSchema(
  z.object({
    properties: z.array(thingPropertyResponseSchema),
    services: z.array(thingServiceResponseSchema),
    events: z.array(thingEventResponseSchema),
  }),
);

export const deviceTemplateSummarySchema = z.object({
  id: z.number(),
  name: z.string(),
  category: z.string().nullable(),
  icon: z.string().nullable(),
  description: z.string().nullable(),
  defaultTags: z.array(z.string()),
  counts: z.object({
    property: z.number(),
    service: z.number(),
    event: z.number(),
  }),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const deviceTemplateDetailSchema = deviceTemplateSummarySchema.extend({
  thingModel: z.object({
    properties: z.array(thingPropertyResponseSchema),
    services: z.array(thingServiceResponseSchema),
    events: z.array(thingEventResponseSchema),
  }),
});

const thingPartDefinitionSchema = z.union([
  thingPropertyResponseSchema,
  thingServiceResponseSchema,
  thingEventResponseSchema,
]);

export const thingPartSchema = z.object({
  id: z.number(),
  name: z.string(),
  category: z.string().nullable(),
  kind: z.enum(['property', 'service', 'event']),
  identifier: z.string(),
  definition: thingPartDefinitionSchema,
  description: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const thingPartBulkResultSchema = z.object({
  created: z.array(thingPartSchema),
  skipped: z.array(
    z.object({
      identifier: z.string(),
      kind: z.enum(['property', 'service', 'event']),
      reason: z.string(),
    }),
  ),
});

export const assetSchema = z.object({
  id: z.number(),
  name: z.string(),
  kind: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number(),
  dataUrl: z.string(),
  description: z.string().nullable(),
  createdAt: z.string(),
});

export const firmwareSchema = z.object({
  id: z.number(),
  productId: z.number(),
  productName: z.string(),
  productKey: z.string(),
  version: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  fileName: z.string(),
  sizeBytes: z.number(),
  checksum: z.string(),
  status: z.enum(['active', 'archived']),
  downloadUrl: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const otaTaskSchema = z.object({
  id: z.number(),
  name: z.string(),
  firmwareId: z.number(),
  firmwareVersion: z.string(),
  firmwareTitle: z.string(),
  productId: z.number(),
  productName: z.string(),
  productKey: z.string(),
  targetType: z.enum(['product', 'device']),
  targetDesc: z.string().nullable(),
  status: z.enum(['pending', 'running', 'success', 'failed', 'partial', 'canceled']),
  totalDevices: z.number(),
  successCount: z.number(),
  failedCount: z.number(),
  pendingCount: z.number(),
  rollbackTaskId: z.number().nullable(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
});

export const otaTaskDeviceSchema = z.object({
  id: z.number(),
  taskId: z.number(),
  devicePk: z.number(),
  deviceId: z.string(),
  deviceName: z.string(),
  status: z.enum([
    'pending',
    'dispatched',
    'downloading',
    'installing',
    'success',
    'failed',
    'timeout',
    'skipped',
  ]),
  progress: z.number(),
  attempts: z.number(),
  previousVersion: z.string().nullable(),
  error: z.string().nullable(),
  dispatchedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  updatedAt: z.string(),
});

export const otaTaskDetailSchema = otaTaskSchema.extend({
  devices: z.array(otaTaskDeviceSchema),
});

export const deviceSchema = z.object({
  id: z.number(),
  productId: z.number(),
  productKey: z.string(),
  productName: z.string(),
  deviceId: z.string(),
  deviceName: z.string(),
  status: z.enum(['inactive', 'online', 'offline', 'disabled']),
  tags: z.array(z.string()),
  remark: z.string().nullable(),
  firmwareVersion: z.string().nullable(),
  lastSeenAt: z.string().nullable(),
  groupId: z.number().nullable(),
  groupName: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const deviceGroupSchema = z.object({
  id: z.number(),
  name: z.string(),
  description: z.string().nullable(),
  deviceCount: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const deviceCredentialSchema = z.object({
  device: deviceSchema,
  secret: z.string(),
});

export const deviceImportResultSchema = z.object({
  created: z.number(),
  failures: z.array(
    z.object({
      row: z.number(),
      deviceName: z.string(),
      reason: z.string(),
    }),
  ),
  devices: z.array(deviceCredentialSchema),
});

export const batchDeviceResultSchema = z.object({
  devices: z.array(deviceCredentialSchema),
  count: z.number(),
});

export const deviceShadowSchema = z.object({
  desired: z.record(z.unknown()),
  reported: z.record(z.unknown()),
  version: z.number(),
  updatedAt: z.string().nullable(),
});

export const telemetryPointSchema = z.object({
  ts: z.string(),
  value: z.number().nullable(),
  strValue: z.string().nullable().optional(),
});

export const deviceEventSchema = z.object({
  ts: z.string(),
  eventId: z.string(),
  name: z.string(),
  level: z.string(),
  payload: z.record(z.unknown()).nullable(),
});

export const telemetrySeriesSchema = apiResponseSchema(
  z.object({
    deviceId: z.string(),
    identifier: z.string(),
    name: z.string(),
    dataType: z.string(),
    unit: z.string().nullable(),
    points: z.array(telemetryPointSchema),
  }),
);

export const telemetryRankingSchema = apiResponseSchema(
  z.object({
    identifier: z.string(),
    name: z.string(),
    dataType: z.string(),
    unit: z.string().nullable(),
    aggregate: z.enum(['avg', 'max', 'min', 'sum']),
    startTime: z.string(),
    endTime: z.string(),
    items: z.array(
      z.object({
        devicePk: z.number(),
        deviceId: z.string(),
        deviceName: z.string(),
        status: z.string(),
        value: z.number(),
      }),
    ),
  }),
);

export const latestTelemetrySchema = apiResponseSchema(
  z.object({
    items: z.array(
      z.object({
        identifier: z.string(),
        name: z.string(),
        dataType: z.string(),
        unit: z.string().nullable(),
        value: z.any(),
        ts: z.string().nullable(),
      }),
    ),
    updatedAt: z.string().nullable(),
  }),
);

export const commandLogSchema = z.object({
  id: z.number(),
  devicePk: z.number(),
  deviceId: z.string(),
  productKey: z.string(),
  commandType: z.enum(['service', 'property_set']),
  identifier: z.string(),
  requestId: z.string(),
  payload: z.record(z.unknown()).nullable(),
  status: z.enum(['pending', 'sent', 'success', 'failed', 'timeout']),
  result: z.any(),
  error: z.string().nullable(),
  sentAt: z.string().nullable(),
  repliedAt: z.string().nullable(),
  createdAt: z.string(),
});

export const alarmRuleSchema = z.object({
  id: z.number(),
  name: z.string(),
  ruleType: z.enum(['threshold', 'event', 'offline']),
  level: z.enum(['critical', 'major', 'minor', 'info']),
  enabled: z.boolean(),
  productId: z.number().nullable(),
  productName: z.string().nullable(),
  devicePk: z.number().nullable(),
  deviceName: z.string().nullable(),
  identifier: z.string().nullable(),
  operator: z.enum(['>', '>=', '<', '<=', '=', '!=']).nullable(),
  threshold: z.number().nullable(),
  eventLevelFilter: z.string().nullable(),
  silenceMinutes: z.number(),
  description: z.string().nullable(),
  conditions: z.array(ruleConditionSchema),
  conditionLogic: z.enum(['AND', 'OR']),
  actions: z.array(ruleActionSchema),
  scopeTags: z.array(z.string()),
  scopeGroupId: z.number().nullable(),
  forSeconds: z.number(),
  hitCount: z.number(),
  lastTriggeredAt: z.string().nullable(),
  graph: z.any().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const ruleTemplateSchema = z.object({
  key: z.string(),
  name: z.string(),
  description: z.string(),
  ruleType: z.enum(['threshold', 'event', 'offline']),
  level: z.enum(['critical', 'major', 'minor', 'info']),
  identifier: z.string().nullable(),
  operator: z.enum(['>', '>=', '<', '<=', '=', '!=']).nullable(),
  threshold: z.number().nullable(),
  conditions: z.array(ruleConditionSchema),
  conditionLogic: z.enum(['AND', 'OR']),
  actions: z.array(ruleActionSchema),
  forSeconds: z.number(),
  silenceMinutes: z.number(),
});

export const ruleExecutionSchema = z.object({
  id: z.number(),
  ruleId: z.number(),
  devicePk: z.number(),
  deviceId: z.string(),
  triggerType: z.string(),
  matched: z.boolean(),
  detail: z.any(),
  actions: z.array(ruleActionSchema),
  actionResult: z.any(),
  createdAt: z.string(),
});

export const ruleTestResultSchema = z.object({
  matched: z.boolean(),
  conditionLogic: z.enum(['AND', 'OR']),
  conditions: z.array(
    z.object({
      identifier: z.string(),
      operator: z.string(),
      expected: z.any(),
      actual: z.any(),
      passed: z.boolean(),
    }),
  ),
  actions: z.array(ruleActionSchema),
  detail: z.any(),
});

export const alarmRecordSchema = z.object({
  id: z.number(),
  ruleId: z.number(),
  ruleName: z.string(),
  ruleType: z.enum(['threshold', 'event', 'offline']),
  devicePk: z.number(),
  deviceId: z.string(),
  deviceName: z.string(),
  productKey: z.string(),
  level: z.enum(['critical', 'major', 'minor', 'info']),
  status: z.enum(['active', 'acknowledged', 'cleared']),
  content: z.string(),
  value: z.number().nullable(),
  detail: z.any(),
  firstAt: z.string(),
  lastAt: z.string(),
  count: z.number(),
  acknowledgedAt: z.string().nullable(),
  clearedAt: z.string().nullable(),
  autoCleared: z.boolean(),
  createdAt: z.string(),
});

export const alarmStatsSchema = z.object({
  active: z.number(),
  acknowledged: z.number(),
  cleared: z.number(),
  total: z.number(),
  byLevel: z.object({
    critical: z.number(),
    major: z.number(),
    minor: z.number(),
    info: z.number(),
  }),
  trend: z.array(
    z.object({
      date: z.string(),
      total: z.number(),
    }),
  ),
});

export const notifyChannelSchema = z.object({
  id: z.number(),
  name: z.string(),
  channelType: z.enum(['generic', 'wecom', 'dingtalk', 'feishu']),
  webhookUrl: z.string(),
  enabled: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const dashboardOverviewSchema = apiResponseSchema(
  z.object({
    devices: z.object({
      total: z.number(),
      online: z.number(),
      offline: z.number(),
      inactive: z.number(),
      disabled: z.number(),
    }),
    products: z.number(),
    productRanking: z.array(
      z.object({
        productId: z.number(),
        name: z.string(),
        deviceCount: z.number(),
      }),
    ),
    messages: z.object({
      today: z.number(),
      lastMinute: z.number(),
      tps: z.number(),
      hourly: z.array(z.object({ time: z.string(), count: z.number() })),
    }),
    alarms: alarmStatsSchema.extend({ recent: z.array(alarmRecordSchema) }),
    updatedAt: z.string(),
  }),
);

export const systemConfigSchema = z.object({
  key: z.string(),
  value: z.any(),
  description: z.string().nullable(),
  updatedAt: z.string(),
  label: z.string(),
  group: z.string(),
  type: z.enum(['string', 'number', 'boolean', 'select', 'json']),
  defaultValue: z.any(),
  options: z.array(z.object({ value: z.string(), label: z.string() })).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
});

export const brandingSchema = apiResponseSchema(
  z.object({
    platformName: z.string(),
    shortName: z.string(),
    tagline: z.string(),
    loginNotice: z.string(),
    broker: z.string(),
    telemetryDefaultRange: z.string(),
    features: z.object({ emulator: z.boolean() }),
  }),
);

export function paginatedSchema<T extends z.ZodTypeAny>(item: T) {
  return apiResponseSchema(
    z.object({
      list: z.array(item),
      total: z.number(),
      page: z.number(),
      pageSize: z.number(),
      totalPages: z.number(),
    }),
  );
}

export const ruleVersionSchema = z.object({
  id: z.number(),
  ruleId: z.number(),
  version: z.number(),
  snapshot: z.any(),
  createdAt: z.string(),
});

export const ruleStatsSchema = z.object({
  hitCount: z.number(),
  lastTriggeredAt: z.string().nullable(),
  totalExecutions: z.number(),
  executionsTrend: z.array(z.object({ date: z.string(), total: z.number() })),
  actionStats: z.array(
    z.object({
      type: z.string(),
      ok: z.number(),
      fail: z.number(),
    }),
  ),
});

export const sceneListItemSchema = z.object({
  id: z.number(),
  name: z.string(),
  description: z.string().nullable(),
  thumbnailData: z.string().nullable(),
  width: z.number(),
  height: z.number(),
  deviceCount: z.number(),
  drawing: z.any().nullable(),
  groupName: z.string().nullable(),
  floorNo: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const sceneDeviceSchema = z.object({
  devicePk: z.number(),
  deviceId: z.string(),
  deviceName: z.string(),
  productName: z.string(),
  productKey: z.string(),
  status: z.enum(['inactive', 'online', 'offline', 'disabled']),
  lastSeenAt: z.string().nullable(),
  x: z.number(),
  y: z.number(),
  label: z.string().nullable(),
  icon: z.string().nullable(),
});

export const sceneTelemetrySchema = z.object({
  devicePk: z.number(),
  updatedAt: z.string().nullable(),
  values: z.array(
    z.object({
      identifier: z.string(),
      name: z.string(),
      unit: z.string().nullable(),
      value: z.any(),
    }),
  ),
});

export const sceneAlarmSchema = z.object({
  id: z.number(),
  devicePk: z.number(),
  level: z.enum(['critical', 'major', 'minor', 'info']),
  status: z.enum(['active', 'acknowledged']),
  content: z.string(),
  lastAt: z.string(),
});

export const sceneFloorSchema = z.object({
  id: z.number(),
  name: z.string(),
  floorNo: z.number(),
  deviceCount: z.number(),
});

export const sceneDetailSchema = sceneListItemSchema.extend({
  backgroundData: z.string().nullable(),
  backgroundName: z.string().nullable(),
  devices: z.array(sceneDeviceSchema),
  floors: z.array(sceneFloorSchema),
});

export const sceneShareSchema = z.object({
  id: z.number(),
  sceneId: z.number(),
  token: z.string(),
  name: z.string().nullable(),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
});

export const publicScenePayloadSchema = apiResponseSchema(
  z.object({
    share: z.object({
      name: z.string().nullable(),
      expiresAt: z.string().nullable(),
      createdAt: z.string(),
    }),
    scene: sceneDetailSchema,
  }),
);

export const publicSceneLiveSchema = apiResponseSchema(
  z.object({
    alarms: z.array(sceneAlarmSchema),
    telemetry: z.array(sceneTelemetrySchema),
    devices: z.array(
      z.object({
        devicePk: z.number(),
        status: z.string(),
        lastSeenAt: z.string().nullable(),
      }),
    ),
  }),
);
