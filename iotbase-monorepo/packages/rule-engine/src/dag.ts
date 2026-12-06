import type { RuleGraph, RuleGraphEdge } from '@iotbase/types';

export interface RuleDagNode {
  id: string;
  type: 'trigger' | 'condition' | 'condition-group' | 'action';
  conditionIndex?: number;
  actionIndex?: number;
  conditionIndices?: number[];
  groupLogic?: 'AND' | 'OR';
  joinMode: 'first' | 'all';
}

export interface RuleDagFlowEdge {
  id: string;
  source: string;
  target: string;
  handle: 'true' | 'false' | null;
}

export interface RuleDag {
  nodes: Map<string, RuleDagNode>;
  incoming: Map<string, RuleDagFlowEdge[]>;
  outgoing: Map<string, RuleDagFlowEdge[]>;
  triggerId: string;
  concurrency: number;
  failurePolicy: 'continue' | 'abort';
}

const CONDITION_RE = /^condition-(\d+)$/;
const ACTION_RE = /^action-(\d+)$/;
const GROUP_RE = /^group-(\d+)$/;

/**
 * 构建并校验 DAG。仅 graph.dag=true 时返回 dag。
 * 节点 ID 约定：trigger 任意、condition-{index}、group-{index}、action-{index}。
 */
export function buildRuleDag(graph: RuleGraph | null | undefined): {
  dag: RuleDag | null;
  error: string | null;
} {
  if (!graph || graph.dag !== true) return { dag: null, error: null };
  const nodes = new Map<string, RuleDagNode>();
  for (const node of graph.nodes ?? []) {
    if (nodes.has(node.id)) return { dag: null, error: `节点 ID 重复：${node.id}` };
    if (node.type === 'condition') {
      const match = CONDITION_RE.exec(node.id);
      if (!match) return { dag: null, error: `条件节点 ID 不合法：${node.id}` };
      nodes.set(node.id, {
        id: node.id,
        type: 'condition',
        conditionIndex: Number(match[1]),
        joinMode: node.joinMode === 'all' ? 'all' : 'first',
      });
    } else if (node.type === 'condition-group') {
      const match = GROUP_RE.exec(node.id);
      if (!match) return { dag: null, error: `条件组节点 ID 不合法：${node.id}` };
      const conditionIndices = node.conditionIndices ?? [];
      if (conditionIndices.length === 0) {
        return { dag: null, error: `条件组 ${node.id} 未选择条件` };
      }
      nodes.set(node.id, {
        id: node.id,
        type: 'condition-group',
        conditionIndices,
        groupLogic: node.groupLogic === 'OR' ? 'OR' : 'AND',
        joinMode: node.joinMode === 'all' ? 'all' : 'first',
      });
    } else if (node.type === 'action') {
      const match = ACTION_RE.exec(node.id);
      if (!match) return { dag: null, error: `动作节点 ID 不合法：${node.id}` };
      nodes.set(node.id, {
        id: node.id,
        type: 'action',
        actionIndex: Number(match[1]),
        joinMode: node.joinMode === 'all' ? 'all' : 'first',
      });
    } else {
      nodes.set(node.id, { id: node.id, type: 'trigger', joinMode: 'first' });
    }
  }
  const triggers = [...nodes.values()].filter((node) => node.type === 'trigger');
  if (triggers.length !== 1) {
    return { dag: null, error: 'DAG 需要且仅需要一个触发节点' };
  }

  const incoming = new Map<string, RuleDagFlowEdge[]>();
  const outgoing = new Map<string, RuleDagFlowEdge[]>();
  const indegree = new Map<string, number>();
  for (const id of nodes.keys()) {
    incoming.set(id, []);
    outgoing.set(id, []);
    indegree.set(id, 0);
  }
  for (const edge of graph.edges ?? []) {
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    if (!source || !target) return { dag: null, error: `连线引用了不存在的节点：${edge.id}` };
    const dualOutput = source.type === 'condition' || source.type === 'condition-group';
    const handle = dualOutput ? (edge.sourceHandle === 'false' ? 'false' : 'true') : null;
    const flowEdge: RuleDagFlowEdge = {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      handle,
    };
    outgoing.get(edge.source)!.push(flowEdge);
    incoming.get(edge.target)!.push(flowEdge);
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

  const concurrency =
    typeof graph.dagConcurrency === 'number' && graph.dagConcurrency > 0
      ? Math.min(32, Math.round(graph.dagConcurrency))
      : 0;

  return {
    dag: {
      nodes,
      incoming,
      outgoing,
      triggerId: triggers[0]!.id,
      concurrency,
      failurePolicy: graph.dagFailurePolicy === 'abort' ? 'abort' : 'continue',
    },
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
    if (node.type === 'condition-group') {
      for (const index of node.conditionIndices ?? []) {
        if (!Number.isInteger(index) || index < 0 || index >= conditionCount) {
          return `条件组节点 ${node.id} 引用了不存在的条件 ${index}`;
        }
      }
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
  logic: 'AND' | 'OR',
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
