import type { RuleDagNodeResult } from '@iotbase/types';
import type { RuleDag, RuleDagFlowEdge, RuleDagNode } from './dag.js';

export interface RuleDagActionContext {
  /** 本次规则执行共享的变量（transform 动作写入，后续动作可读取） */
  vars: Record<string, unknown>;
  actionIndex: number;
  nodeId: string;
}

export interface RuleDagActionExecution {
  index: number;
  type: string;
  status: 'executed' | 'skipped' | 'failed';
  error?: string;
}

export interface RuleActionResult {
  type: string;
  ok: boolean;
  skipped?: boolean;
  error?: string;
}

export interface RuleDagExecutionOptions {
  /** 评估单个条件索引；必须同步或返回已解析的 Promise 结果 */
  evaluateCondition: (index: number) => boolean;
  /** 评估条件组；缺省时按 AND 逐个评估 */
  evaluateConditionGroup?: (indices: number[], logic: 'AND' | 'OR') => boolean;
  /** 动作级 when 条件；返回 false 时动作记为 skipped */
  actionEnabled?: (index: number) => boolean;
  /**
   * 执行动作。返回 skipped 表示动作主动跳过（例如不在生效窗口）。
   * 抛出异常表示失败。
   */
  executeAction: (index: number, context: RuleDagActionContext) => Promise<'executed' | 'skipped'>;
  getActionType?: (index: number) => string;
  onActionSkipped?: (index: number, reason: 'when' | 'abort' | 'join') => void;
  /** 覆盖 graph 中的并发上限；0 表示不限 */
  concurrency?: number;
  /** 覆盖 graph 中的失败策略 */
  failurePolicy?: 'continue' | 'abort';
  now?: () => number;
}

export interface RuleDagExecutionResult {
  nodeResults: RuleDagNodeResult[];
  actionResults: RuleActionResult[];
  actions: RuleDagActionExecution[];
  aborted: boolean;
  vars: Record<string, unknown>;
}

/**
 * 执行规则 DAG：
 * - 条件节点 / 条件组节点按 true/false 出口驱动下游；
 * - joinMode=first 的节点在首个「被选中」的入边到达时执行；
 * - joinMode=all 的节点等待所有入边结算（选中或未选中）后执行一次；
 * - 所有入边都未选中时节点标记 skipped，并向下游传播；
 * - 动作并发受 concurrency 限制，失败策略 abort 时停止后续动作。
 */
export async function executeRuleDag(
  dag: RuleDag,
  options: RuleDagExecutionOptions,
): Promise<RuleDagExecutionResult> {
  const now = options.now ?? (() => Date.now());
  const concurrency = Math.max(0, options.concurrency ?? dag.concurrency);
  const failurePolicy = options.failurePolicy ?? dag.failurePolicy;

  const nodeResults: RuleDagNodeResult[] = [];
  const actionResults: RuleActionResult[] = [];
  const actions: RuleDagActionExecution[] = [];
  const vars: Record<string, unknown> = {};

  const executed = new Set<string>();
  const scheduled = new Set<string>();
  const settled = new Map<string, Set<string>>();
  const taken = new Map<string, Set<string>>();
  const pending = new Set<Promise<void>>();

  let aborted = false;
  let activeActions = 0;
  const waiters: Array<() => void> = [];

  function actionType(index: number): string {
    return options.getActionType?.(index) ?? 'unknown';
  }

  function pushResult(result: RuleDagNodeResult): void {
    nodeResults.push(result);
  }

  function markActionSkipped(index: number, reason: 'when' | 'abort' | 'join'): void {
    const type = actionType(index);
    actionResults.push({ type, ok: true, skipped: true });
    actions.push({ index, type, status: 'skipped' });
    options.onActionSkipped?.(index, reason);
  }

  async function acquireSlot(): Promise<void> {
    if (concurrency === 0 || activeActions < concurrency) {
      activeActions += 1;
      return;
    }
    await new Promise<void>((resolve) => waiters.push(resolve));
    activeActions += 1;
  }

  function releaseSlot(): void {
    activeActions = Math.max(0, activeActions - 1);
    const next = waiters.shift();
    if (next) next();
  }

  function settleEdge(edge: RuleDagFlowEdge, isTaken: boolean): void {
    const target = dag.nodes.get(edge.target);
    if (!target) return;
    if (!settled.has(edge.target)) settled.set(edge.target, new Set());
    if (!taken.has(edge.target)) taken.set(edge.target, new Set());
    settled.get(edge.target)!.add(edge.id);
    if (isTaken) taken.get(edge.target)!.add(edge.id);

    const incomingCount = (dag.incoming.get(edge.target) ?? []).length;
    const settledCount = settled.get(edge.target)!.size;
    const takenCount = taken.get(edge.target)!.size;

    if (settledCount >= incomingCount && takenCount === 0) {
      markSkipped(target, 'join');
      return;
    }
    if (target.joinMode === 'all') {
      if (isTaken && settledCount >= incomingCount) schedule(target.id);
      return;
    }
    if (isTaken) schedule(target.id);
  }

  function markSkipped(node: RuleDagNode, reason: 'join' | 'abort'): void {
    if (executed.has(node.id)) return;
    executed.add(node.id);
    const at = now();
    pushResult({
      id: node.id,
      type: node.type,
      status: 'skipped',
      startedAt: new Date(at).toISOString(),
      durationMs: 0,
    });
    if (node.type === 'action') {
      markActionSkipped(node.actionIndex ?? -1, reason);
    }
    for (const edge of dag.outgoing.get(node.id) ?? []) settleEdge(edge, false);
  }

  function propagate(node: RuleDagNode, matched: boolean | null, isTaken = true): void {
    for (const edge of dag.outgoing.get(node.id) ?? []) {
      if (node.type === 'condition' || node.type === 'condition-group') {
        const edgeTaken =
          edge.handle === null ? isTaken : edge.handle === (matched ? 'true' : 'false');
        settleEdge(edge, isTaken && edgeTaken);
      } else {
        settleEdge(edge, isTaken);
      }
    }
  }

  async function runNode(nodeId: string): Promise<void> {
    if (executed.has(nodeId)) return;
    const node = dag.nodes.get(nodeId);
    if (!node) return;
    executed.add(nodeId);

    const startedAt = now();
    const finish = (
      status: RuleDagNodeResult['status'],
      patch: Partial<RuleDagNodeResult> = {},
    ): void => {
      pushResult({
        id: node.id,
        type: node.type,
        status,
        startedAt: new Date(startedAt).toISOString(),
        durationMs: Math.max(0, now() - startedAt),
        ...patch,
      });
    };

    if (node.type === 'trigger') {
      finish('executed');
      propagate(node, null);
      return;
    }

    if (node.type === 'condition') {
      const matched = options.evaluateCondition(node.conditionIndex ?? -1);
      finish(matched ? 'executed' : 'skipped', { matched });
      propagate(node, matched);
      return;
    }

    if (node.type === 'condition-group') {
      const indices = node.conditionIndices ?? [];
      const logic = node.groupLogic ?? 'AND';
      const matched = options.evaluateConditionGroup
        ? options.evaluateConditionGroup(indices, logic)
        : indices.every((index) => options.evaluateCondition(index));
      finish(matched ? 'executed' : 'skipped', { matched });
      propagate(node, matched);
      return;
    }

    // action
    const actionIndex = node.actionIndex ?? -1;
    const type = actionType(actionIndex);

    if (aborted && failurePolicy === 'abort') {
      finish('skipped');
      markActionSkipped(actionIndex, 'abort');
      propagate(node, null, false);
      return;
    }
    if (options.actionEnabled && !options.actionEnabled(actionIndex)) {
      finish('skipped');
      markActionSkipped(actionIndex, 'when');
      propagate(node, null, true);
      return;
    }

    await acquireSlot();
    try {
      if (aborted && failurePolicy === 'abort') {
        finish('skipped');
        markActionSkipped(actionIndex, 'abort');
        propagate(node, null, false);
        return;
      }
      const status = await options.executeAction(actionIndex, {
        vars,
        actionIndex,
        nodeId: node.id,
      });
      if (status === 'skipped') {
        finish('skipped');
        markActionSkipped(actionIndex, 'when');
      } else {
        finish('executed');
        actionResults.push({ type, ok: true });
        actions.push({ index: actionIndex, type, status: 'executed' });
      }
      propagate(node, null, true);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      finish('failed', { error: message });
      actionResults.push({ type, ok: false, error: message });
      actions.push({ index: actionIndex, type, status: 'failed', error: message });
      if (failurePolicy === 'abort') {
        aborted = true;
        propagate(node, null, false);
      } else {
        propagate(node, null, true);
      }
    } finally {
      releaseSlot();
    }
  }

  function schedule(nodeId: string): void {
    if (executed.has(nodeId) || scheduled.has(nodeId)) return;
    scheduled.add(nodeId);
    const promise = runNode(nodeId)
      .catch((error) => {
        // 节点内部异常兜底：记录失败结果，避免整个 DAG 静默中断
        const node = dag.nodes.get(nodeId);
        if (node && !nodeResults.some((item) => item.id === nodeId)) {
          pushResult({
            id: nodeId,
            type: node.type,
            status: 'failed',
            error: error instanceof Error ? error.message : String(error),
          });
        }
      })
      .finally(() => pending.delete(promise));
    pending.add(promise);
  }

  schedule(dag.triggerId);
  while (pending.size > 0) {
    await Promise.allSettled([...pending]);
  }

  return { nodeResults, actionResults, actions, aborted, vars };
}
