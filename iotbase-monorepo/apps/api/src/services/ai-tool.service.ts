import type { AiRiskLevel, AiToolInfo, AuthUser, RuleAction, RuleCondition } from '@iotbase/types';
import { alarmService } from './alarm.service.js';
import { commandService } from './command.service.js';
import { deviceService } from './device.service.js';
import { productService } from './product.service.js';
import { sceneService } from './scene.service.js';
import { queryTelemetrySeries } from '../tsdb/telemetry.js';

export interface BuiltinTool {
  key: string;
  name: string;
  description: string;
  risk: AiRiskLevel;
  permission: string | null;
  parameters: Record<string, unknown>;
  execute: (args: Record<string, unknown>, user: AuthUser) => Promise<unknown>;
}

function object(
  properties: Record<string, unknown>,
  required: string[] = [],
): Record<string, unknown> {
  return { type: 'object', properties, required, additionalProperties: false };
}

const RANGE_MS: Record<string, number> = {
  '1h': 3600_000,
  '6h': 6 * 3600_000,
  '24h': 24 * 3600_000,
  '7d': 7 * 24 * 3600_000,
};
const RANGE_INTERVAL: Record<string, string> = {
  '1h': '1m',
  '6h': '5m',
  '24h': '15m',
  '7d': '1h',
};

async function resolveDevice(args: Record<string, unknown>) {
  const devicePk = Number(args.devicePk);
  if (Number.isInteger(devicePk) && devicePk > 0) return deviceService.get(devicePk);
  const deviceId = typeof args.deviceId === 'string' ? args.deviceId.trim() : '';
  if (deviceId) {
    const device = await deviceService.getByDeviceId(deviceId);
    if (!device) throw new Error(`设备 ${deviceId} 不存在`);
    return device;
  }
  throw new Error('请提供 devicePk 或 deviceId');
}

const TOOLS: BuiltinTool[] = [
  {
    key: 'list_products',
    name: '查询产品列表',
    description: '列出平台产品（名称、ProductKey、状态），可按关键字搜索。',
    risk: 'read',
    permission: 'product:view',
    parameters: object({ keyword: { type: 'string', description: '名称或 ProductKey 关键字' } }),
    execute: async (args) => {
      const result = await productService.list({
        keyword: typeof args.keyword === 'string' ? args.keyword : undefined,
        pageSize: 50,
      });
      return result.list.map((item) => ({
        id: item.id,
        name: item.name,
        productKey: item.productKey,
        status: item.status,
        deviceCount: item.deviceCount,
      }));
    },
  },
  {
    key: 'list_devices',
    name: '查询设备列表',
    description: '列出设备（ID、DeviceId、名称、状态、所属产品），可按产品/关键字/状态筛选。',
    risk: 'read',
    permission: 'device:view',
    parameters: object({
      keyword: { type: 'string', description: '设备名称或 DeviceId 关键字' },
      productId: { type: 'number', description: '产品 ID' },
      status: { type: 'string', enum: ['online', 'offline', 'inactive', 'disabled'] },
    }),
    execute: async (args) => {
      const result = await deviceService.list({
        keyword: typeof args.keyword === 'string' ? args.keyword : undefined,
        productId: Number.isFinite(Number(args.productId)) ? Number(args.productId) : undefined,
        status: typeof args.status === 'string' ? args.status : undefined,
        pageSize: 50,
      });
      return result.list.map((item) => ({
        id: item.id,
        deviceId: item.deviceId,
        deviceName: item.deviceName,
        productId: item.productId,
        productName: item.productName,
        status: item.status,
        lastSeenAt: item.lastSeenAt,
        firmwareVersion: item.firmwareVersion,
      }));
    },
  },
  {
    key: 'get_device',
    name: '查询设备详情',
    description: '按 devicePk 或 DeviceId 查询单台设备的详情、状态与影子。',
    risk: 'read',
    permission: 'device:view',
    parameters: object({
      devicePk: { type: 'number', description: '设备主键 ID（列表返回的 id）' },
      deviceId: { type: 'string', description: '设备 DeviceId' },
    }),
    execute: async (args) => {
      const device = await resolveDevice(args);
      const shadow = await deviceService.getShadow(device.id);
      return {
        id: device.id,
        deviceId: device.deviceId,
        deviceName: device.deviceName,
        productId: device.productId,
        productName: device.productName,
        status: device.status,
        lastSeenAt: device.lastSeenAt,
        firmwareVersion: device.firmwareVersion,
        tags: device.tags,
        shadow: { desired: shadow.desired, reported: shadow.reported, version: shadow.version },
      };
    },
  },
  {
    key: 'get_device_latest',
    name: '查询设备最新遥测',
    description: '返回设备影子中最新上报的属性值（含物模型名称与单位）。',
    risk: 'read',
    permission: 'telemetry:view',
    parameters: object({
      devicePk: { type: 'number' },
      deviceId: { type: 'string' },
    }),
    execute: async (args) => {
      const device = await resolveDevice(args);
      const [shadow, model] = await Promise.all([
        deviceService.getShadow(device.id),
        productService.getThingModel(device.productId),
      ]);
      const meta = new Map(model.properties.map((item) => [item.identifier, item]));
      return {
        deviceId: device.deviceId,
        updatedAt: shadow.updatedAt,
        values: Object.entries(shadow.reported)
          .slice(0, 30)
          .map(([identifier, value]) => ({
            identifier,
            name: meta.get(identifier)?.name ?? identifier,
            unit: meta.get(identifier)?.specs?.unit ?? null,
            value,
          })),
      };
    },
  },
  {
    key: 'query_device_telemetry',
    name: '查询设备历史遥测',
    description: '按属性与相对时间范围查询 TDengine 聚合曲线（最多 200 个点）。',
    risk: 'read',
    permission: 'telemetry:view',
    parameters: object(
      {
        devicePk: { type: 'number' },
        deviceId: { type: 'string' },
        identifier: { type: 'string', description: '物模型属性标识符' },
        range: { type: 'string', enum: ['1h', '6h', '24h', '7d'] },
      },
      ['identifier'],
    ),
    execute: async (args) => {
      const device = await resolveDevice(args);
      const identifier = String(args.identifier ?? '').trim();
      if (!identifier) throw new Error('请提供属性标识符');
      const model = await productService.getThingModel(device.productId);
      const property = model.properties.find((item) => item.identifier === identifier);
      if (!property) throw new Error(`物模型中没有属性 ${identifier}`);
      const range = typeof args.range === 'string' && RANGE_MS[args.range] ? args.range : '24h';
      const end = Date.now();
      const start = end - RANGE_MS[range]!;
      const series = await queryTelemetrySeries({
        deviceId: device.deviceId,
        productKey: device.productKey,
        identifier: property.identifier,
        name: property.name,
        dataType: property.dataType,
        unit: property.specs?.unit ?? null,
        startTime: start,
        endTime: end,
        interval: RANGE_INTERVAL[range],
        aggregate: 'avg',
        limit: 200,
      });
      return {
        deviceId: device.deviceId,
        identifier,
        name: property.name,
        unit: property.specs?.unit ?? null,
        range,
        points: series.points.slice(-200),
      };
    },
  },
  {
    key: 'list_alarm_rules',
    name: '查询告警规则',
    description: '列出告警规则及启用状态、条件摘要与命中次数。',
    risk: 'read',
    permission: 'alarm:view',
    parameters: object({ keyword: { type: 'string' } }),
    execute: async (args) => {
      const result = await alarmService.listRules({
        keyword: typeof args.keyword === 'string' ? args.keyword : undefined,
        pageSize: 50,
      });
      return result.list.map((rule) => ({
        id: rule.id,
        name: rule.name,
        ruleType: rule.ruleType,
        level: rule.level,
        enabled: rule.enabled,
        productName: rule.productName,
        conditions: rule.conditions,
        hitCount: rule.hitCount,
      }));
    },
  },
  {
    key: 'list_active_alarms',
    name: '查询告警台账',
    description: '查询告警记录，默认返回未处理（active/acknowledged）的最近 30 条。',
    risk: 'read',
    permission: 'alarm:view',
    parameters: object({
      status: { type: 'string', enum: ['active', 'acknowledged', 'cleared'] },
      level: { type: 'string', enum: ['critical', 'major', 'minor', 'info'] },
      keyword: { type: 'string' },
    }),
    execute: async (args) => {
      const result = await alarmService.listRecords({
        status: typeof args.status === 'string' ? args.status : undefined,
        level: typeof args.level === 'string' ? args.level : undefined,
        keyword: typeof args.keyword === 'string' ? args.keyword : undefined,
        pageSize: 30,
      });
      return result.list.map((item) => ({
        id: item.id,
        ruleName: item.ruleName,
        deviceName: item.deviceName,
        deviceId: item.deviceId,
        level: item.level,
        status: item.status,
        content: item.content,
        lastAt: item.lastAt,
      }));
    },
  },
  {
    key: 'list_scenes',
    name: '查询数字孪生场景',
    description: '列出场景名称、楼层、设备数量与更新时间。',
    risk: 'read',
    permission: 'scene:view',
    parameters: object({}),
    execute: async () => {
      const scenes = await sceneService.list();
      return scenes.map((item) => ({
        id: item.id,
        name: item.name,
        groupName: item.groupName,
        floorNo: item.floorNo,
        deviceCount: item.deviceCount,
        updatedAt: item.updatedAt,
      }));
    },
  },
  {
    key: 'get_scene',
    name: '查询场景内设备',
    description: '返回场景内设备节点与状态（不返回平面图内容）。',
    risk: 'read',
    permission: 'scene:view',
    parameters: object({ scenePk: { type: 'number' } }, ['scenePk']),
    execute: async (args) => {
      const scene = await sceneService.get(Number(args.scenePk));
      return {
        id: scene.id,
        name: scene.name,
        groupName: scene.groupName,
        floorNo: scene.floorNo,
        devices: scene.devices.map((item) => ({
          devicePk: item.devicePk,
          deviceName: item.deviceName,
          status: item.status,
          x: item.x,
          y: item.y,
        })),
      };
    },
  },
  {
    key: 'send_device_service',
    name: '下发设备服务调用',
    description: '向在线设备调用物模型服务（高风险，需要人工确认）。',
    risk: 'danger',
    permission: 'device:command',
    parameters: object(
      {
        devicePk: { type: 'number' },
        deviceId: { type: 'string' },
        serviceId: { type: 'string', description: '物模型服务标识符' },
        params: { type: 'object', description: '服务入参', additionalProperties: true },
      },
      ['serviceId'],
    ),
    execute: async (args, user) => {
      const device = await resolveDevice(args);
      const serviceId = String(args.serviceId ?? '').trim();
      if (!serviceId) throw new Error('请提供服务标识符');
      const command = await commandService.sendService(
        device.id,
        serviceId,
        (args.params as Record<string, unknown>) ?? {},
        user.id,
      );
      return {
        commandId: command.id,
        requestId: command.requestId,
        status: command.status,
        deviceId: device.deviceId,
      };
    },
  },
  {
    key: 'set_device_property',
    name: '设置设备属性',
    description: '写入设备影子期望值；设备在线时立即下发（高风险，需要人工确认）。',
    risk: 'danger',
    permission: 'device:command',
    parameters: object(
      {
        devicePk: { type: 'number' },
        deviceId: { type: 'string' },
        params: { type: 'object', description: '属性键值', additionalProperties: true },
      },
      ['params'],
    ),
    execute: async (args, user) => {
      const device = await resolveDevice(args);
      const params = (args.params as Record<string, unknown>) ?? {};
      if (Object.keys(params).length === 0) throw new Error('参数不能为空');
      const result = await commandService.setPropertyDesired(device.id, params, user.id);
      return {
        deviceId: device.deviceId,
        shadowVersion: result.shadow.version,
        commandId: result.command?.id ?? null,
        status: result.command?.status ?? 'saved',
      };
    },
  },
  {
    key: 'create_alarm_rule',
    name: '创建告警规则',
    description: '创建阈值/事件/离线告警规则（高风险，需要人工确认）。',
    risk: 'danger',
    permission: 'alarm:manage',
    parameters: object(
      {
        name: { type: 'string', description: '规则名称' },
        ruleType: { type: 'string', enum: ['threshold', 'event', 'offline'] },
        level: { type: 'string', enum: ['critical', 'major', 'minor', 'info'] },
        productId: { type: 'number' },
        identifier: { type: 'string', description: '属性或事件标识符' },
        operator: { type: 'string', enum: ['>', '>=', '<', '<=', '=', '!='] },
        threshold: { type: 'number' },
        conditions: { type: 'array', items: { type: 'object' } },
        actions: { type: 'array', items: { type: 'object' } },
      },
      ['name', 'ruleType', 'level'],
    ),
    execute: async (args, user) => {
      const rule = await alarmService.createRule(
        {
          name: String(args.name ?? ''),
          ruleType: args.ruleType as 'threshold' | 'event' | 'offline',
          level: args.level as 'critical' | 'major' | 'minor' | 'info',
          productId: Number.isFinite(Number(args.productId)) ? Number(args.productId) : null,
          identifier: typeof args.identifier === 'string' ? args.identifier : null,
          operator:
            typeof args.operator === 'string'
              ? (args.operator as '>' | '>=' | '<' | '<=' | '=' | '!=')
              : null,
          threshold: Number.isFinite(Number(args.threshold)) ? Number(args.threshold) : null,
          conditions: Array.isArray(args.conditions) ? (args.conditions as RuleCondition[]) : [],
          actions: Array.isArray(args.actions) ? (args.actions as RuleAction[]) : [],
        },
        user.id,
      );
      return { id: rule.id, name: rule.name, ruleType: rule.ruleType, enabled: rule.enabled };
    },
  },
];

const TOOL_MAP = new Map(TOOLS.map((tool) => [tool.key, tool]));

export function listBuiltinTools(): AiToolInfo[] {
  return TOOLS.map((tool) => ({
    key: tool.key,
    name: tool.name,
    description: tool.description,
    risk: tool.risk,
    permission: tool.permission,
  }));
}

export function getBuiltinTool(key: string): BuiltinTool | undefined {
  return TOOL_MAP.get(key);
}

export function canUseTool(tool: BuiltinTool, user: AuthUser): boolean {
  if (user.isSuperAdmin || !tool.permission) return true;
  return user.permissions.includes(tool.permission);
}

export async function executeBuiltinTool(
  key: string,
  args: Record<string, unknown>,
  user: AuthUser,
): Promise<{ ok: boolean; result?: unknown; error?: string }> {
  const tool = TOOL_MAP.get(key);
  if (!tool) return { ok: false, error: `未知工具：${key}` };
  if (!canUseTool(tool, user)) {
    return { ok: false, error: `当前账号缺少权限：${tool.permission}` };
  }
  try {
    return { ok: true, result: await tool.execute(args, user) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
