import type { AlarmLevel, AlarmRuleType, AlarmStatus } from './enums.js';

export const ThresholdOperator = {
  GT: '>',
  GTE: '>=',
  LT: '<',
  LTE: '<=',
  EQ: '=',
  NE: '!=',
} as const;
export type ThresholdOperator = (typeof ThresholdOperator)[keyof typeof ThresholdOperator];

/** 规则条件：属性 / 事件参数比较 */
export interface RuleCondition {
  identifier: string;
  operator: ThresholdOperator;
  value: number | string | boolean;
}

export type RuleConditionLogic = 'AND' | 'OR';

/** 所有动作共享的触发时机配置 */
export interface RuleActionTiming {
  /** 动作级分支条件 */
  when?: RuleCondition;
  /** 执行前延迟秒数（0-300），由规则 Worker 等待 */
  delaySeconds?: number;
  /** 每日生效窗口（北京时间 HH:mm），需同时填写；跨午夜表示次日结束 */
  windowStart?: string;
  windowEnd?: string;
}

/** 规则动作 */
export type RuleAction =
  | ({ type: 'alarm'; level?: AlarmLevel; content?: string } & RuleActionTiming)
  | ({ type: 'notify'; title?: string; content?: string } & RuleActionTiming)
  | ({
      type: 'http';
      url: string;
      method?: 'POST' | 'PUT';
      body?: string;
      headers?: Record<string, string>;
      retry?: number;
    } & RuleActionTiming)
  | ({ type: 'mqtt'; topic: string; payload?: string; retry?: number } & RuleActionTiming)
  | ({
      type: 'kafka';
      topic: string;
      key?: string;
      payload?: string;
      retry?: number;
    } & RuleActionTiming)
  | ({
      type: 'rabbitmq';
      exchange?: string;
      routingKey?: string;
      queue?: string;
      payload?: string;
      retry?: number;
    } & RuleActionTiming)
  | ({
      type: 'command';
      kind: 'service' | 'property-set';
      identifier?: string;
      params?: Record<string, unknown>;
    } & RuleActionTiming)
  | ({
      /** 变量转换动作：将模板渲染结果写入本次执行的 vars，供后续动作模板使用（不执行任意代码） */
      type: 'transform';
      mapping: Record<string, string>;
    } & RuleActionTiming);

export interface AlarmRuleItem {
  id: number;
  name: string;
  ruleType: AlarmRuleType;
  level: AlarmLevel;
  enabled: boolean;
  productId: number | null;
  productName: string | null;
  devicePk: number | null;
  deviceName: string | null;
  identifier: string | null;
  operator: ThresholdOperator | null;
  threshold: number | null;
  eventLevelFilter: string | null;
  silenceMinutes: number;
  description: string | null;
  /** 多条件（为空时回退到 identifier/operator/threshold） */
  conditions: RuleCondition[];
  conditionLogic: RuleConditionLogic;
  /** 动作列表（为空时默认触发告警） */
  actions: RuleAction[];
  scopeTags: string[];
  scopeGroupId: number | null;
  /** 条件持续满足 N 秒后才触发（仅阈值规则） */
  forSeconds: number;
  hitCount: number;
  lastTriggeredAt: string | null;
  graph: RuleGraph | null;
  createdAt: string;
  updatedAt: string;
}

export interface AlarmRuleInput {
  name: string;
  ruleType: AlarmRuleType;
  level: AlarmLevel;
  enabled?: boolean;
  productId?: number | null;
  devicePk?: number | null;
  identifier?: string | null;
  operator?: ThresholdOperator | null;
  threshold?: number | null;
  eventLevelFilter?: string | null;
  silenceMinutes?: number;
  description?: string | null;
  conditions?: RuleCondition[];
  conditionLogic?: RuleConditionLogic;
  actions?: RuleAction[];
  scopeTags?: string[];
  scopeGroupId?: number | null;
  forSeconds?: number;
  graph?: RuleGraph | null;
}

/** 可视化编排：dag=true 时按连线执行（条件节点可走满足/不满足出口） */
export interface RuleGraphNode {
  id: string;
  type: 'trigger' | 'condition' | 'condition-group' | 'action';
  position: { x: number; y: number };
  /** 汇聚方式：first=首个父分支到达即执行（默认），all=等待所有父分支结束后执行一次 */
  joinMode?: 'first' | 'all';
  /** condition-group 节点组合的条件索引（对应 rule.conditions） */
  conditionIndices?: number[];
  /** condition-group 节点内部的 AND / OR */
  groupLogic?: 'AND' | 'OR';
}

export interface RuleGraphEdge {
  id: string;
  source: string;
  target: string;
  /** 条件节点出口：true=满足，false=不满足；其他节点忽略 */
  sourceHandle?: string | null;
}

export interface RuleGraph {
  nodes: RuleGraphNode[];
  edges: RuleGraphEdge[];
  /** 新版编排保存为 true；旧数据缺省时仍按 conditions + actions 线性执行 */
  dag?: boolean;
  /** DAG 动作并发上限，0 / 缺省表示不限 */
  dagConcurrency?: number;
  /** DAG 动作失败策略：continue=继续执行其他分支（默认），abort=中止后续动作 */
  dagFailurePolicy?: 'continue' | 'abort';
}

/** DAG 单节点执行结果（调试与执行记录） */
export interface RuleDagNodeResult {
  id: string;
  type: 'trigger' | 'condition' | 'condition-group' | 'action';
  status: 'executed' | 'skipped' | 'failed';
  matched?: boolean;
  actionType?: string;
  error?: string;
  /** 节点开始时间（ISO8601） */
  startedAt?: string;
  /** 节点耗时（毫秒） */
  durationMs?: number;
}

/** 规则执行记录（命中后） */
export interface RuleExecutionItem {
  id: number;
  ruleId: number;
  devicePk: number;
  deviceId: string;
  triggerType: string;
  matched: boolean;
  detail: unknown;
  actions: RuleAction[];
  actionResult: unknown;
  createdAt: string;
}

export interface RuleConditionResult {
  identifier: string;
  operator: string;
  expected: unknown;
  actual: unknown;
  passed: boolean;
}

export interface RuleTestResult {
  matched: boolean;
  conditionLogic: RuleConditionLogic;
  conditions: RuleConditionResult[];
  actions: RuleAction[];
  detail: unknown;
  /** DAG 模式的节点执行预览 */
  dag?: RuleDagNodeResult[];
}

/** 规则模板（常见场景一键套用） */
export interface RuleTemplateItem {
  key: string;
  name: string;
  description: string;
  ruleType: AlarmRuleType;
  level: AlarmLevel;
  identifier: string | null;
  operator: ThresholdOperator | null;
  threshold: number | null;
  conditions: RuleCondition[];
  conditionLogic: RuleConditionLogic;
  actions: RuleAction[];
  forSeconds: number;
  silenceMinutes: number;
}

/** 规则版本快照 */
export interface RuleVersionItem {
  id: number;
  ruleId: number;
  version: number;
  snapshot: AlarmRuleInput;
  createdAt: string;
}

/** 规则执行指标 */
export interface RuleActionStat {
  type: string;
  ok: number;
  fail: number;
  /** 动作级分支条件未命中而跳过的次数 */
  skipped: number;
}

export interface RuleStats {
  hitCount: number;
  lastTriggeredAt: string | null;
  totalExecutions: number;
  executionsTrend: Array<{ date: string; total: number }>;
  actionStats: RuleActionStat[];
}

export interface AlarmRecordItem {
  id: number;
  ruleId: number;
  ruleName: string;
  ruleType: AlarmRuleType;
  devicePk: number;
  deviceId: string;
  deviceName: string;
  productKey: string;
  level: AlarmLevel;
  status: AlarmStatus;
  content: string;
  value: number | null;
  detail: unknown;
  firstAt: string;
  lastAt: string;
  count: number;
  acknowledgedAt: string | null;
  clearedAt: string | null;
  autoCleared: boolean;
  createdAt: string;
}

export interface AlarmTrendPoint {
  /** YYYY-MM-DD（北京时间） */
  date: string;
  total: number;
}

export interface AlarmStats {
  active: number;
  acknowledged: number;
  cleared: number;
  total: number;
  byLevel: Record<AlarmLevel, number>;
  /** 近 7 天新增告警数（含今天） */
  trend: AlarmTrendPoint[];
}

/** 告警通知渠道类型 */
export const NotifyChannelType = {
  GENERIC: 'generic',
  WECOM: 'wecom',
  DINGTALK: 'dingtalk',
  FEISHU: 'feishu',
} as const;
export type NotifyChannelType = (typeof NotifyChannelType)[keyof typeof NotifyChannelType];

export interface NotifyChannelItem {
  id: number;
  name: string;
  channelType: NotifyChannelType;
  webhookUrl: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotifyChannelInput {
  name: string;
  channelType: NotifyChannelType;
  webhookUrl: string;
  enabled?: boolean;
}
