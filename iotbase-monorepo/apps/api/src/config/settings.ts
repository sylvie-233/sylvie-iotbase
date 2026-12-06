/** 系统配置定义：类型化元数据 + 默认值，供设置页与公开品牌接口使用 */

export type SettingType = 'string' | 'number' | 'boolean' | 'select' | 'json';

export interface SettingOption {
  value: string;
  label: string;
}

export interface SettingDefinition {
  key: string;
  label: string;
  group: string;
  type: SettingType;
  defaultValue: unknown;
  description: string;
  options?: SettingOption[];
  min?: number;
  max?: number;
}

export const SETTING_GROUPS: Array<{ key: string; label: string }> = [
  { key: 'brand', label: '品牌与登录页' },
  { key: 'telemetry', label: '时序与保留' },
  { key: 'device', label: '设备与消息' },
  { key: 'rate', label: '限流与熔断' },
  { key: 'feature', label: '功能开关' },
  { key: 'integration', label: '集成与通知' },
  { key: 'advanced', label: '自定义配置' },
];

export const SETTING_DEFINITIONS: SettingDefinition[] = [
  {
    key: 'platform.name',
    label: '平台名称',
    group: 'brand',
    type: 'string',
    defaultValue: 'Sylvie IoTBase',
    description: '控制台标题、登录页与文档中展示的完整平台名称',
  },
  {
    key: 'platform.short_name',
    label: '平台简称',
    group: 'brand',
    type: 'string',
    defaultValue: 'iotbase',
    description: '侧栏与登录页 Logo 旁展示的简称',
  },
  {
    key: 'platform.tagline',
    label: '平台标语',
    group: 'brand',
    type: 'string',
    defaultValue: '物联网基础平台',
    description: 'Logo 下方的一句话说明',
  },
  {
    key: 'platform.login_notice',
    label: '登录页公告',
    group: 'brand',
    type: 'string',
    defaultValue: '',
    description: '显示在登录表单上方，留空则隐藏',
  },
  {
    key: 'platform.timezone',
    label: '平台时区',
    group: 'brand',
    type: 'string',
    defaultValue: 'Asia/Shanghai',
    description: '平台统一时区（展示与约定）',
  },
  {
    key: 'telemetry.default_range',
    label: '遥测默认区间',
    group: 'telemetry',
    type: 'select',
    defaultValue: '1h',
    description: '全局时序页未指定范围时使用的时间窗口',
    options: [
      { value: '1h', label: '1 小时' },
      { value: '6h', label: '6 小时' },
      { value: '24h', label: '24 小时' },
      { value: '7d', label: '7 天' },
    ],
  },
  {
    key: 'message.retention_days',
    label: '消息保留天数',
    group: 'telemetry',
    type: 'number',
    defaultValue: 30,
    description: '消息日志保留策略说明（TDengine 实际保留由 TDENGINE_KEEP_DAYS 控制）',
    min: 1,
    max: 3650,
  },
  {
    key: 'device.offline_threshold_minutes',
    label: '离线判定阈值（分钟）',
    group: 'device',
    type: 'number',
    defaultValue: 5,
    description: '在线设备超过该时长无心跳会被后台巡检标记为离线',
    min: 1,
    max: 1440,
  },
  {
    key: 'rate.enabled',
    label: '启用消息与规则限流',
    group: 'rate',
    type: 'boolean',
    defaultValue: true,
    description: '关闭后跳过 MQTT 消息 TPS 与规则动作频率限制（熔断仍生效）',
  },
  {
    key: 'rate.device_tps',
    label: '设备级 TPS 配额',
    group: 'rate',
    type: 'number',
    defaultValue: 100,
    description: '单台设备每秒最多处理的上行消息数',
    min: 1,
    max: 100000,
  },
  {
    key: 'rate.product_tps',
    label: '产品级 TPS 配额',
    group: 'rate',
    type: 'number',
    defaultValue: 1000,
    description: '同一产品下所有设备每秒最多处理的上行消息数',
    min: 1,
    max: 1000000,
  },
  {
    key: 'rate.rule_actions_per_minute',
    label: '规则动作频率上限（次/分钟）',
    group: 'rate',
    type: 'number',
    defaultValue: 120,
    description: '同一规则每分钟最多触发的动作执行次数，超出后记录并跳过',
    min: 1,
    max: 100000,
  },
  {
    key: 'rate.rule_breaker_failures',
    label: '动作熔断失败阈值',
    group: 'rate',
    type: 'number',
    defaultValue: 5,
    description: '同一规则动作连续失败达到该次数后进入熔断',
    min: 1,
    max: 100,
  },
  {
    key: 'rate.rule_breaker_cooldown_seconds',
    label: '动作熔断冷却时间（秒）',
    group: 'rate',
    type: 'number',
    defaultValue: 60,
    description: '熔断后暂停执行该动作的时长，到期后放行一次探测',
    min: 1,
    max: 86400,
  },
  {
    key: 'feature.emulator_enabled',
    label: '启用设备模拟器',
    group: 'feature',
    type: 'boolean',
    defaultValue: true,
    description: '关闭后隐藏侧栏 / 命令面板与设备页中的模拟器入口',
  },
  {
    key: 'mqtt.broker',
    label: 'Broker 地址',
    group: 'integration',
    type: 'string',
    defaultValue: 'mqtt://localhost:1883',
    description: '展示在登录页与接入说明中的 MQTT 地址',
  },
  {
    key: 'alarm.webhook_url',
    label: '通用告警 Webhook',
    group: 'integration',
    type: 'string',
    defaultValue: '',
    description: '旧版通用告警 Webhook 地址，留空关闭；与「通知渠道」并行生效',
  },
];

const DEFINITION_MAP = new Map(SETTING_DEFINITIONS.map((item) => [item.key, item]));

export function getSettingDefinition(key: string): SettingDefinition | undefined {
  return DEFINITION_MAP.get(key);
}

export function settingGroupLabel(group: string): string {
  return SETTING_GROUPS.find((item) => item.key === group)?.label ?? '自定义配置';
}

/** 配置分组排序：已知分组按注册表顺序，未知分组排最后 */
export function settingGroupOrder(group: string): number {
  const index = SETTING_GROUPS.findIndex((item) => item.key === group);
  return index < 0 ? SETTING_GROUPS.length : index;
}
