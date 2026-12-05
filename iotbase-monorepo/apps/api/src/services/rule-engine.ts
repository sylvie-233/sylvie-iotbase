import type {
  DeviceItem,
  RuleAction,
  RuleCondition,
  RuleConditionLogic,
  RuleConditionResult,
  RuleGraph,
  RuleGraphEdge,
} from '@iotbase/types';

/** 比较条件值；= / != 支持数字、字符串与布尔 */
export function compareValues(actual: unknown, operator: string, expected: unknown): boolean {
  if (operator === '=' || operator === '!=') {
    const actualNumeric =
      typeof actual === 'number' ||
      (typeof actual === 'string' && actual.trim() !== '' && Number.isFinite(Number(actual)));
    const expectedNumeric =
      typeof expected === 'number' ||
      (typeof expected === 'string' && expected.trim() !== '' && Number.isFinite(Number(expected)));
    const equal =
      actualNumeric && expectedNumeric
        ? Number(actual) === Number(expected)
        : String(actual) === String(expected);
    return operator === '=' ? equal : !equal;
  }

  const left = Number(actual);
  const right = Number(expected);
  if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
  switch (operator) {
    case '>':
      return left > right;
    case '>=':
      return left >= right;
    case '<':
      return left < right;
    case '<=':
      return left <= right;
    default:
      return false;
  }
}

export function evaluateConditions(
  conditions: RuleCondition[],
  logic: RuleConditionLogic,
  source: Record<string, unknown>,
): { matched: boolean; results: RuleConditionResult[] } {
  if (conditions.length === 0) return { matched: true, results: [] };
  const results = conditions.map((condition) => {
    const actual = source[condition.identifier] ?? null;
    return {
      identifier: condition.identifier,
      operator: condition.operator,
      expected: condition.value,
      actual,
      passed: compareValues(actual, condition.operator, condition.value),
    } satisfies RuleConditionResult;
  });
  const matched =
    logic === 'OR' ? results.some((item) => item.passed) : results.every((item) => item.passed);
  return { matched, results };
}

/** 作用域：产品 / 设备 / 分组 / 标签（任一标签命中） */
export function ruleScopeMatches(
  rule: {
    product_id: number | null;
    device_pk: number | null;
    scope_group_id: number | null;
    scope_tags: string[];
  },
  device: DeviceItem,
): boolean {
  if (rule.product_id !== null && rule.product_id !== device.productId) return false;
  if (rule.device_pk !== null && rule.device_pk !== device.id) return false;
  if (rule.scope_group_id !== null && rule.scope_group_id !== device.groupId) return false;
  if (
    rule.scope_tags.length > 0 &&
    !rule.scope_tags.some((tag) => device.tags.includes(tag))
  ) {
    return false;
  }
  return true;
}

export function hasAlarmAction(actions: RuleAction[]): boolean {
  return actions.length === 0 || actions.some((action) => action.type === 'alarm');
}

function getPath(source: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    if (current && typeof current === 'object' && key in (current as Record<string, unknown>)) {
      return (current as Record<string, unknown>)[key];
    }
    return undefined;
  }, source);
}

/** 模板渲染：{{device.name}} / {{params.temperature}} / {{value}} */
export function renderTemplate(template: string, context: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, path: string) => {
    const value = getPath(context, path);
    if (value === undefined || value === null) return '';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  });
}

/** 多条件告警内容 */
export function describeConditions(
  logic: RuleConditionLogic,
  results: RuleConditionResult[],
): string {
  if (results.length === 0) return '';
  const joiner = logic === 'OR' ? ' 或 ' : ' 且 ';
  return results
    .map((item) => `${item.identifier} ${item.operator} ${String(item.expected)}`)
    .join(joiner);
}

/** 安全变量转换：把模板映射渲染为字符串变量（不使用任何代码执行） */
export function renderTransform(
  mapping: Record<string, string>,
  context: Record<string, unknown>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, template] of Object.entries(mapping ?? {})) {
    result[key] = renderTemplate(String(template ?? ''), context);
  }
  return result;
}


export interface RuleDagNode {
  id: string;
  type: 'trigger' | 'condition' | 'action';
  conditionIndex?: number;
  actionIndex?: number;
}

export interface RuleDagFlowEdge {
  target: string;
  handle: 'true' | 'false' | null;
}

export interface RuleDag {
  nodes: Map<string, RuleDagNode>;
  outgoing: Map<string, RuleDagFlowEdge[]>;
  triggerId: string;
}

/**
 * 构建并校验 DAG。仅 graph.dag=true 时返回 dag。
 * 节点 ID 约定：trigger 任意、condition-{index}、action-{index}。
 */
export function buildRuleDag(
  graph: RuleGraph | null | undefined,
): { dag: RuleDag | null; error: string | null } {
  if (!graph || graph.dag !== true) return { dag: null, error: null };
  const nodes = new Map<string, RuleDagNode>();
  for (const node of graph.nodes ?? []) {
    if (nodes.has(node.id)) return { dag: null, error: `节点 ID 重复：${node.id}` };
    if (node.type === 'condition') {
      const match = /^condition-(\d+)$/.exec(node.id);
      if (!match) return { dag: null, error: `条件节点 ID 不合法：${node.id}` };
      nodes.set(node.id, {
        id: node.id,
        type: 'condition',
        conditionIndex: Number(match[1]),
      });
    } else if (node.type === 'action') {
      const match = /^action-(\d+)$/.exec(node.id);
      if (!match) return { dag: null, error: `动作节点 ID 不合法：${node.id}` };
      nodes.set(node.id, {
        id: node.id,
        type: 'action',
        actionIndex: Number(match[1]),
      });
    } else {
      nodes.set(node.id, { id: node.id, type: 'trigger' });
    }
  }
  const triggers = [...nodes.values()].filter((node) => node.type === 'trigger');
  if (triggers.length !== 1) {
    return { dag: null, error: 'DAG 需要且仅需要一个触发节点' };
  }

  const outgoing = new Map<string, RuleDagFlowEdge[]>();
  const indegree = new Map<string, number>();
  for (const id of nodes.keys()) {
    outgoing.set(id, []);
    indegree.set(id, 0);
  }
  for (const edge of graph.edges ?? []) {
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    if (!source || !target) return { dag: null, error: `连线引用了不存在的节点：${edge.id}` };
    const handle =
      source.type === 'condition'
        ? edge.sourceHandle === 'false'
          ? 'false'
          : 'true'
        : null;
    outgoing.get(edge.source)!.push({ target: edge.target, handle });
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
  }

  // Kahn 拓扑排序检测环
  const degree = new Map(indegree);
  const queue = [...degree.entries()].filter(([, value]) => value === 0).map(([id]) => id);
  let visited = 0;
  while (queue.length > 0) {
    const id = queue.shift()!;
    visited += 1;
    for (const edge of outgoing.get(id) ?? []) {
      const next = (degree.get(edge.target) ?? 0) - 1;
      degree.set(edge.target, next);
      if (next === 0) queue.push(edge.target);
    }
  }
  if (visited !== nodes.size) return { dag: null, error: 'DAG 连线存在环' };

  return {
    dag: { nodes, outgoing, triggerId: triggers[0]!.id },
    error: null,
  };
}

/** 保存前校验节点引用是否与条件/动作数量一致 */
export function validateRuleDag(
  graph: RuleGraph | null | undefined,
  conditionCount: number,
  actionCount: number,
): string | null {
  if (!graph || graph.dag !== true) return null;
  const { dag, error } = buildRuleDag(graph);
  if (!dag) return error ?? 'DAG 数据不合法';
  for (const node of dag.nodes.values()) {
    if (node.type === 'condition' && (node.conditionIndex ?? 0) >= conditionCount) {
      return `条件节点 ${node.id} 超出条件数量`;
    }
    if (node.type === 'action' && (node.actionIndex ?? 0) >= actionCount) {
      return `动作节点 ${node.id} 超出动作数量`;
    }
  }
  return null;
}

/** 默认连线：AND 串行（条件命中才继续），OR 由触发源并行分发到各条件 */
export function defaultRuleDagEdges(
  conditionCount: number,
  actionCount: number,
  logic: RuleConditionLogic,
): RuleGraphEdge[] {
  const edges: RuleGraphEdge[] = [];
  const push = (source: string, target: string, sourceHandle?: 'true') => {
    const id = `edge-${source}-${target}-${sourceHandle ?? 'out'}`;
    if (edges.some((edge) => edge.id === id)) return;
    edges.push({ id, source, target, sourceHandle: sourceHandle ?? null });
  };
  const conditionIds = Array.from({ length: conditionCount }, (_, index) => `condition-${index}`);
  const actionIds = Array.from({ length: actionCount }, (_, index) => `action-${index}`);

  if (logic === 'OR' && conditionIds.length > 0) {
    for (const conditionId of conditionIds) {
      push('trigger', conditionId);
      if (actionIds[0]) push(conditionId, actionIds[0], 'true');
    }
    for (let index = 0; index < actionIds.length - 1; index += 1) {
      push(actionIds[index]!, actionIds[index + 1]!);
    }
  } else {
    let previous = 'trigger';
    for (const conditionId of conditionIds) {
      push(previous, conditionId, previous.startsWith('condition-') ? 'true' : undefined);
      previous = conditionId;
    }
    for (const actionId of actionIds) {
      push(previous, actionId, previous.startsWith('condition-') ? 'true' : undefined);
      previous = actionId;
    }
  }
  return edges;
}
