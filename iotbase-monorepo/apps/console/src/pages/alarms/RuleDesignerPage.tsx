import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ArrowLeft, CirclePlus, Play, RotateCcw, Save, Trash2, Workflow } from 'lucide-react';
import type {
  AlarmLevel,
  AlarmRuleItem,
  AlarmRuleType,
  DeviceGroupItem,
  DeviceItem,
  Paginated,
  ProductDetail,
  RuleAction,
  RuleCondition,
  RuleDagNodeResult,
  RuleGraphEdge,
  RuleTestResult,
  ThingModel,
} from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

interface TriggerState {
  name: string;
  ruleType: AlarmRuleType;
  level: AlarmLevel;
  enabled: boolean;
  productId: string;
  devicePk: string;
  eventIdentifier: string;
  eventLevelFilter: string;
  silenceMinutes: string;
  conditionLogic: 'AND' | 'OR';
  scopeTags: string;
  scopeGroupId: string;
  forSeconds: string;
  /** DAG 动作并发上限，0 表示不限 */
  dagConcurrency: string;
  /** DAG 动作失败策略 */
  dagFailurePolicy: 'continue' | 'abort';
}

interface DesignerPositions {
  [nodeId: string]: { x: number; y: number };
}

const ruleTypeLabel: Record<AlarmRuleType, string> = {
  threshold: '属性触发',
  event: '事件触发',
  offline: '设备离线',
};

const actionTypeLabel: Record<string, string> = {
  alarm: '创建告警',
  notify: '通知渠道',
  http: 'HTTP 转发',
  mqtt: 'MQTT 发布',
  kafka: 'Kafka 桥接',
  rabbitmq: 'RabbitMQ 桥接',
  command: '设备指令',
  transform: '变量转换',
};

const operatorOptions = ['>', '>=', '<', '<=', '=', '!='];

/** 条件节点：右侧「满足 / 不满足」双出口 */
function ConditionNode({ data }: NodeProps) {
  const label = (data as { label?: ReactNode }).label;
  return (
    <div className="relative w-[220px] rounded-[6px] border border-mist-200 bg-white p-2.5 text-left shadow-sm">
      {label}
      <Handle
        type="target"
        position={Position.Left}
        style={{ width: 10, height: 10, background: '#fff', border: '2px solid #12918f' }}
      />
      <Handle
        id="true"
        type="source"
        position={Position.Right}
        style={{
          top: '38%',
          width: 10,
          height: 10,
          background: '#12918f',
          border: '2px solid #fff',
        }}
      />
      <Handle
        id="false"
        type="source"
        position={Position.Right}
        style={{
          top: '72%',
          width: 10,
          height: 10,
          background: '#e07a5f',
          border: '2px solid #fff',
        }}
      />
      <span className="pointer-events-none absolute right-2 top-[24%] rounded-sm bg-teal-50 px-1 text-[9px] text-teal-700">
        满足
      </span>
      <span className="pointer-events-none absolute right-2 top-[58%] rounded-sm bg-coral-100/50 px-1 text-[9px] text-coral-600">
        不满足
      </span>
    </div>
  );
}

const nodeTypes = { condition: ConditionNode, 'condition-group': ConditionNode };

/** 默认连线：AND 串行、OR 触发节点并行分发条件；条件出口固定为 true */
function defaultRuleDagEdges(
  conditionCount: number,
  actionCount: number,
  logic: 'AND' | 'OR',
): RuleGraphEdge[] {
  const result: RuleGraphEdge[] = [];
  const push = (source: string, target: string, sourceHandle: 'true' | null = null) => {
    const id = `edge-${source}-${target}-${sourceHandle ?? 'out'}`;
    if (result.some((edge) => edge.id === id)) return;
    result.push({ id, source, target, sourceHandle });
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
      push(previous, conditionId, previous.startsWith('condition-') ? 'true' : null);
      previous = conditionId;
    }
    for (const actionId of actionIds) {
      push(previous, actionId, previous.startsWith('condition-') ? 'true' : null);
      previous = actionId;
    }
  }
  return result;
}

/** 条件组模式：触发源 → 条件组 → 首个动作，动作之间串行 */
function defaultConditionGroupEdges(actionCount: number): RuleGraphEdge[] {
  const result: RuleGraphEdge[] = [
    { id: 'edge-trigger-group-0-out', source: 'trigger', target: 'group-0', sourceHandle: null },
  ];
  if (actionCount > 0) {
    result.push({
      id: 'edge-group-0-action-0-true',
      source: 'group-0',
      target: 'action-0',
      sourceHandle: 'true',
    });
  }
  for (let index = 0; index < actionCount - 1; index += 1) {
    result.push({
      id: `edge-action-${index}-action-${index + 1}-out`,
      source: `action-${index}`,
      target: `action-${index + 1}`,
      sourceHandle: null,
    });
  }
  return result;
}

function graphHasCycle(edges: RuleGraphEdge[], nodeIds: string[]): boolean {
  const adjacency = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const id of nodeIds) {
    adjacency.set(id, []);
    indegree.set(id, 0);
  }
  for (const edge of edges) {
    if (!adjacency.has(edge.source) || !adjacency.has(edge.target)) continue;
    adjacency.get(edge.source)!.push(edge.target);
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
  }
  const queue = [...indegree.entries()].filter(([, value]) => value === 0).map(([id]) => id);
  let visited = 0;
  while (queue.length > 0) {
    const id = queue.shift()!;
    visited += 1;
    for (const target of adjacency.get(id) ?? []) {
      const next = (indegree.get(target) ?? 0) - 1;
      indegree.set(target, next);
      if (next === 0) queue.push(target);
    }
  }
  return visited !== nodeIds.length;
}

function defaultPosition(kind: 'trigger' | 'condition' | 'action', index: number) {
  if (kind === 'trigger') return { x: 0, y: 170 };
  if (kind === 'condition') return { x: 300, y: 40 + index * 120 };
  return { x: 620, y: 40 + index * 120 };
}

function defaultTrigger(products: ProductDetail[]): TriggerState {
  return {
    name: '',
    ruleType: 'threshold',
    level: 'major',
    enabled: true,
    productId: products[0] ? String(products[0].id) : '',
    devicePk: '',
    eventIdentifier: '',
    eventLevelFilter: '',
    silenceMinutes: '5',
    conditionLogic: 'AND',
    scopeTags: '',
    scopeGroupId: '',
    forSeconds: '0',
    dagConcurrency: '0',
    dagFailurePolicy: 'continue',
  };
}

export function RuleDesignerPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const ruleId = Number(searchParams.get('ruleId')) || null;

  const {
    data: rulesData,
    error: rulesError,
    mutate: mutateRules,
  } = useSWR<Paginated<AlarmRuleItem>>('/alarm-rules?page=1&pageSize=200', fetcher);
  const {
    data: rule,
    isLoading: ruleLoading,
    error: ruleError,
    mutate: mutateRule,
  } = useSWR<AlarmRuleItem>(ruleId ? `/alarm-rules/${ruleId}` : null, fetcher, {
    revalidateOnFocus: false,
  });
  const { data: productsData } = useSWR<Paginated<ProductDetail>>(
    '/products?page=1&pageSize=200',
    fetcher,
  );
  const { data: groupsData } = useSWR<DeviceGroupItem[]>('/device-groups', fetcher);
  const products = productsData?.list ?? [];
  const groups = groupsData ?? [];

  const [trigger, setTrigger] = useState<TriggerState>(() => defaultTrigger([]));
  const [conditions, setConditions] = useState<RuleCondition[]>([
    { identifier: '', operator: '>', value: 0 },
  ]);
  const [actions, setActions] = useState<RuleAction[]>([{ type: 'alarm' }]);
  const [positions, setPositions] = useState<DesignerPositions>({});
  const [nodeJoinModes, setNodeJoinModes] = useState<Record<string, 'first' | 'all'>>({});
  const [useConditionGroup, setUseConditionGroup] = useState(false);
  const [customEdges, setCustomEdges] = useState<RuleGraphEdge[] | null>(null);
  const [selectedId, setSelectedId] = useState('trigger');
  const [saving, setSaving] = useState(false);
  const [paramsDraft, setParamsDraft] = useState('{}');
  const [transformDraft, setTransformDraft] = useState('{}');
  const [paramsError, setParamsError] = useState<string | null>(null);
  const [transformError, setTransformError] = useState<string | null>(null);
  const [testOpen, setTestOpen] = useState(false);
  const [testParams, setTestParams] = useState('{\n  \n}');
  const [testResult, setTestResult] = useState<RuleTestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const productId = trigger.productId ? Number(trigger.productId) : null;
  const { data: model } = useSWR<ThingModel>(
    productId ? `/products/${productId}/thing-model` : null,
    fetcher,
  );
  const { data: devicesData } = useSWR<Paginated<DeviceItem>>(
    productId ? `/devices?productId=${productId}&pageSize=200` : null,
    fetcher,
  );

  // 新建模式：产品列表加载后选中第一个产品
  useEffect(() => {
    if (ruleId) return;
    if (!trigger.productId && products[0]) {
      setTrigger((current) => ({ ...current, productId: String(products[0]!.id) }));
    }
  }, [products, ruleId, trigger.productId]);

  // 加载已有规则
  useEffect(() => {
    if (!rule) return;
    setTrigger({
      name: rule.name,
      ruleType: rule.ruleType,
      level: rule.level,
      enabled: rule.enabled,
      productId: rule.productId ? String(rule.productId) : '',
      devicePk: rule.devicePk ? String(rule.devicePk) : '',
      eventIdentifier: rule.ruleType === 'event' ? (rule.identifier ?? '') : '',
      eventLevelFilter: rule.eventLevelFilter ?? '',
      silenceMinutes: String(rule.silenceMinutes),
      conditionLogic: rule.conditionLogic,
      scopeTags: rule.scopeTags.join(', '),
      scopeGroupId: rule.scopeGroupId ? String(rule.scopeGroupId) : '',
      forSeconds: String(rule.forSeconds),
      dagConcurrency: String(rule.graph?.dagConcurrency ?? 0),
      dagFailurePolicy: rule.graph?.dagFailurePolicy === 'abort' ? 'abort' : 'continue',
    });
    setNodeJoinModes(
      Object.fromEntries(
        (rule.graph?.nodes ?? []).map((node) => [
          node.id,
          node.joinMode === 'all' ? 'all' : 'first',
        ]),
      ),
    );
    setUseConditionGroup((rule.graph?.nodes ?? []).some((node) => node.type === 'condition-group'));
    setConditions(
      rule.conditions.length > 0
        ? rule.conditions
        : rule.identifier && rule.operator && rule.threshold !== null
          ? [
              {
                identifier: rule.identifier,
                operator: rule.operator,
                value: rule.threshold,
              },
            ]
          : [],
    );
    setActions(rule.actions.length > 0 ? rule.actions : [{ type: 'alarm' }]);
    setPositions(
      rule.graph
        ? Object.fromEntries(rule.graph.nodes.map((node) => [node.id, node.position]))
        : {},
    );
    setCustomEdges(
      rule.graph?.dag === true
        ? rule.graph.edges.map((edge) => ({
            id: edge.id,
            source: edge.source,
            target: edge.target,
            sourceHandle:
              edge.sourceHandle === 'true' || edge.sourceHandle === 'false'
                ? edge.sourceHandle
                : null,
          }))
        : null,
    );
  }, [rule]);

  const selected = useMemo(() => {
    if (selectedId === 'trigger') return { kind: 'trigger' as const };
    if (selectedId.startsWith('group-')) {
      return { kind: 'condition-group' as const, index: 0 };
    }
    const [kind, index] = selectedId.split('-');
    return {
      kind: kind as 'condition' | 'action',
      index: Number(index),
    };
  }, [selectedId]);

  const selectedAction = selected.kind === 'action' ? actions[selected.index] : undefined;

  // 动作参数草稿：仅在切换选中动作或动作类型时同步，避免输入时被重置
  useEffect(() => {
    if (selected.kind !== 'action') return;
    const action = actions[selected.index];
    if (action?.type === 'command') {
      setParamsDraft(JSON.stringify(action.params ?? {}, null, 2));
      setParamsError(null);
    }
    if (action?.type === 'transform') {
      setTransformDraft(JSON.stringify(action.mapping ?? {}, null, 2));
      setTransformError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected.kind, selected.index, selectedAction?.type]);

  const nodes = useMemo<Node[]>(() => {
    const list: Node[] = [];
    const triggerPosition = positions.trigger ?? defaultPosition('trigger', 0);
    list.push({
      id: 'trigger',
      position: triggerPosition,
      data: {
        label: (
          <div className="w-[190px] text-left">
            <div className="text-[10px] uppercase tracking-wide text-slate-400">触发源</div>
            <div className="mt-0.5 text-[13px] font-medium text-ink-900">
              {trigger.name || '未命名规则'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {ruleTypeLabel[trigger.ruleType]}
              {trigger.ruleType === 'event' && trigger.eventIdentifier
                ? ` · ${trigger.eventIdentifier}`
                : ''}
            </div>
          </div>
        ),
      },
      style: {
        width: 220,
        borderRadius: 6,
        border: '1px solid #9fd9d6',
        background: '#f0fbfa',
        padding: 10,
      },
    });

    if (useConditionGroup && conditions.length > 0) {
      const id = 'group-0';
      list.push({
        id,
        type: 'condition-group',
        position: positions[id] ?? defaultPosition('condition', 0),
        data: {
          label: (
            <div className="w-[190px] text-left">
              <div className="text-[10px] uppercase tracking-wide text-slate-400">条件组</div>
              <div className="mt-0.5 text-[12px] font-medium text-ink-900">
                {conditions.length} 个条件 · {trigger.conditionLogic}
              </div>
              <div className="mt-0.5 font-mono text-[10.5px] text-slate-500">
                {conditions
                  .slice(0, 3)
                  .map((item) => item.identifier || '?')
                  .join(trigger.conditionLogic === 'OR' ? ' 或 ' : ' 且 ')}
                {conditions.length > 3 ? ' …' : ''}
              </div>
              {nodeJoinModes[id] === 'all' && (
                <div className="mt-0.5 text-[10px] text-amber-600">等待全部父分支</div>
              )}
            </div>
          ),
        },
      });
    } else {
      conditions.forEach((condition, index) => {
        const id = `condition-${index}`;
        list.push({
          id,
          type: 'condition',
          position: positions[id] ?? defaultPosition('condition', index),
          data: {
            label: (
              <div className="w-[190px] text-left">
                <div className="text-[10px] uppercase tracking-wide text-slate-400">
                  条件 {index + 1}
                </div>
                <div className="mt-0.5 text-[12px] font-medium text-ink-900">
                  {condition.identifier || '未选择标识符'}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                  {condition.operator} {String(condition.value)}
                </div>
                {nodeJoinModes[id] === 'all' && (
                  <div className="mt-0.5 text-[10px] text-amber-600">等待全部父分支</div>
                )}
              </div>
            ),
          },
        });
      });
    }

    actions.forEach((action, index) => {
      const id = `action-${index}`;
      list.push({
        id,
        position: positions[id] ?? defaultPosition('action', index),
        data: {
          label: (
            <div className="w-[190px] text-left">
              <div className="text-[10px] uppercase tracking-wide text-slate-400">
                动作 {index + 1}
              </div>
              <div className="mt-0.5 text-[12px] font-medium text-ink-900">
                {actionTypeLabel[action.type] ?? action.type}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {action.type === 'http'
                  ? (action.url ?? '')
                  : action.type === 'mqtt'
                    ? (action.topic ?? '')
                    : action.type === 'kafka'
                      ? (action.topic ?? '')
                      : action.type === 'rabbitmq'
                        ? action.queue || action.exchange || ''
                        : action.type === 'command'
                          ? action.kind === 'service'
                            ? `服务 ${action.identifier ?? ''}`
                            : '属性设置'
                          : action.type === 'notify'
                            ? (action.title ?? '发送通知')
                            : action.type === 'transform'
                              ? `变量 ${Object.keys(action.mapping ?? {}).join('、') || '—'}`
                              : action.type === 'alarm'
                                ? (action.level ?? trigger.level)
                                : ''}
                {action.when && (
                  <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                    仅当 {action.when.identifier} {action.when.operator} {String(action.when.value)}
                  </div>
                )}
                {nodeJoinModes[id] === 'all' && (
                  <div className="mt-0.5 text-[10px] text-amber-600">等待全部父分支</div>
                )}
              </div>
            </div>
          ),
        },
        style: {
          width: 220,
          borderRadius: 6,
          border: '1px solid #e8d5b7',
          background: '#fffaf2',
          padding: 10,
        },
      });
    });

    return list;
  }, [actions, conditions, nodeJoinModes, positions, trigger]);

  const flowEdges = useMemo(
    () =>
      customEdges ??
      (useConditionGroup && conditions.length > 0
        ? defaultConditionGroupEdges(actions.length)
        : defaultRuleDagEdges(conditions.length, actions.length, trigger.conditionLogic)),
    [customEdges, conditions.length, actions.length, trigger.conditionLogic, useConditionGroup],
  );

  const edges = useMemo<Edge[]>(
    () =>
      flowEdges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.sourceHandle ?? undefined,
        animated: true,
        style:
          edge.sourceHandle === 'false'
            ? { stroke: '#e07a5f', strokeWidth: 1.5, strokeDasharray: '4 3' }
            : { stroke: '#12918f', strokeWidth: 1.5 },
      })),
    [flowEdges],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      if (connection.source === connection.target) return;
      if (connection.target === 'trigger') return;
      const sourceHandle =
        connection.source.startsWith('condition-') || connection.source.startsWith('group-')
          ? connection.sourceHandle === 'false'
            ? 'false'
            : 'true'
          : null;
      const id = `edge-${connection.source}-${connection.target}-${sourceHandle ?? 'out'}`;
      setCustomEdges((current) => {
        const baseEdges = current ?? flowEdges;
        if (baseEdges.some((edge) => edge.id === id)) return baseEdges;
        return [
          ...baseEdges,
          {
            id,
            source: connection.source,
            target: connection.target,
            sourceHandle,
          },
        ];
      });
    },
    [flowEdges],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      const removed = new Set(
        changes.filter((change) => change.type === 'remove').map((change) => change.id),
      );
      if (removed.size === 0) return;
      setCustomEdges((current) => (current ?? flowEdges).filter((edge) => !removed.has(edge.id)));
    },
    [flowEdges],
  );

  const handleNodesChange = useCallback((changes: NodeChange[]) => {
    setPositions((current) => {
      let next = current;
      for (const change of changes) {
        if (change.type === 'position' && change.position) {
          if (next === current) next = { ...current };
          next[change.id] = change.position;
        }
      }
      return next;
    });
  }, []);

  function updateCondition(index: number, patch: Partial<RuleCondition>): void {
    setConditions((current) =>
      current.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  }

  function updateAction(index: number, action: RuleAction): void {
    setActions((current) => current.map((item, i) => (i === index ? action : item)));
  }

  function addCondition(): void {
    const identifier =
      trigger.ruleType === 'threshold' ? (model?.properties[0]?.identifier ?? '') : '';
    setConditions((current) => [...current, { identifier, operator: '>', value: 0 }]);
    setCustomEdges(null);
    setSelectedId(useConditionGroup ? 'group-0' : `condition-${conditions.length}`);
  }

  function addAction(): void {
    setActions((current) => [...current, { type: 'alarm' }]);
    setCustomEdges(null);
    setSelectedId(`action-${actions.length}`);
  }

  function removeSelected(): void {
    if (selected.kind === 'condition') {
      setConditions((current) => current.filter((_, i) => i !== selected.index));
      setCustomEdges(null);
      setSelectedId('trigger');
    } else if (selected.kind === 'action') {
      setActions((current) => current.filter((_, i) => i !== selected.index));
      setCustomEdges(null);
      setSelectedId('trigger');
    }
  }

  async function handleSave(): Promise<void> {
    if (!trigger.name.trim()) {
      toast('请填写规则名称', 'error');
      return;
    }
    if (actions.length === 0) {
      toast('请至少保留一个动作，否则规则命中后不会执行任何操作', 'error');
      return;
    }
    if (paramsError || transformError) {
      toast('动作参数 JSON 不合法，请修正后再保存', 'error');
      return;
    }
    if (trigger.ruleType !== 'offline' && !trigger.productId) {
      toast('请选择产品', 'error');
      return;
    }
    if (trigger.ruleType === 'threshold' && conditions.filter((c) => c.identifier).length === 0) {
      toast('请至少配置一个条件', 'error');
      return;
    }
    if (trigger.ruleType === 'event' && !trigger.eventIdentifier) {
      toast('请选择触发事件', 'error');
      return;
    }
    if (trigger.ruleType === 'offline' && !trigger.productId && !trigger.devicePk) {
      toast('离线规则需指定产品或设备', 'error');
      return;
    }
    for (const action of actions) {
      if (action.type === 'http' && !/^https?:\/\//i.test(action.url ?? '')) {
        toast('HTTP 动作缺少合法地址', 'error');
        return;
      }
      if (action.type === 'mqtt' && !action.topic) {
        toast('MQTT 动作缺少 Topic', 'error');
        return;
      }
      if (action.type === 'kafka' && !action.topic) {
        toast('Kafka 动作缺少 Topic', 'error');
        return;
      }
      if (action.type === 'rabbitmq' && !action.queue && !action.exchange) {
        toast('RabbitMQ 动作需要填写队列或交换器', 'error');
        return;
      }
      if (action.type === 'command' && action.kind === 'service' && !action.identifier) {
        toast('服务调用动作缺少 serviceId', 'error');
        return;
      }
    }

    const graphEdgesRaw = flowEdges;
    const conditionIndexMap = new Map<number, number>();
    let nextConditionIndex = 0;
    conditions.forEach((item, index) => {
      if (item.identifier) {
        conditionIndexMap.set(index, nextConditionIndex);
        nextConditionIndex += 1;
      }
    });
    const validConditions = conditions.filter((item) => item.identifier);
    const firstCondition = validConditions[0];
    const groupMode = useConditionGroup && validConditions.length > 0;
    const graphNodes = [
      {
        id: 'trigger',
        type: 'trigger' as const,
        position: positions.trigger ?? defaultPosition('trigger', 0),
      },
      ...(groupMode
        ? [
            {
              id: 'group-0',
              type: 'condition-group' as const,
              position: positions['group-0'] ?? defaultPosition('condition', 0),
              joinMode: nodeJoinModes['group-0'] === 'all' ? ('all' as const) : ('first' as const),
              conditionIndices: validConditions.map((_, index) => index),
              groupLogic: trigger.conditionLogic,
            },
          ]
        : validConditions.map((_, index) => ({
            id: `condition-${index}`,
            type: 'condition' as const,
            position: positions[`condition-${index}`] ?? defaultPosition('condition', index),
            joinMode:
              nodeJoinModes[`condition-${index}`] === 'all' ? ('all' as const) : ('first' as const),
          }))),
      ...actions.map((_, index) => ({
        id: `action-${index}`,
        type: 'action' as const,
        position: positions[`action-${index}`] ?? defaultPosition('action', index),
        joinMode:
          nodeJoinModes[`action-${index}`] === 'all' ? ('all' as const) : ('first' as const),
      })),
    ];
    const remapNodeId = (id: string): string | null => {
      const match = /^condition-(\d+)$/.exec(id);
      if (!match) return id;
      const mapped = conditionIndexMap.get(Number(match[1]));
      return mapped === undefined ? null : `condition-${mapped}`;
    };
    const graphEdges = graphEdgesRaw
      .filter(
        (edge) =>
          !groupMode ||
          (!edge.source.startsWith('condition-') && !edge.target.startsWith('condition-')),
      )
      .map((edge) => {
        const source = remapNodeId(edge.source);
        const target = remapNodeId(edge.target);
        if (!source || !target) return null;
        return {
          id: `edge-${source}-${target}-${edge.sourceHandle ?? 'out'}`,
          source,
          target,
          sourceHandle: edge.sourceHandle ?? null,
        };
      })
      .filter((edge): edge is NonNullable<typeof edge> => edge !== null);
    const nodeIds = [
      'trigger',
      ...(groupMode ? ['group-0'] : validConditions.map((_, index) => `condition-${index}`)),
      ...actions.map((_, index) => `action-${index}`),
    ];
    if (graphHasCycle(graphEdges, nodeIds)) {
      toast('连线存在环，请调整后再保存', 'error');
      return;
    }

    const body = {
      name: trigger.name.trim(),
      ruleType: trigger.ruleType,
      level: trigger.level,
      enabled: trigger.enabled,
      productId: trigger.productId ? Number(trigger.productId) : null,
      devicePk: trigger.devicePk ? Number(trigger.devicePk) : null,
      identifier:
        trigger.ruleType === 'event'
          ? trigger.eventIdentifier
          : trigger.ruleType === 'threshold'
            ? (firstCondition?.identifier ?? null)
            : null,
      operator: trigger.ruleType === 'threshold' ? (firstCondition?.operator ?? null) : null,
      threshold:
        trigger.ruleType === 'threshold' && typeof firstCondition?.value === 'number'
          ? firstCondition.value
          : null,
      eventLevelFilter:
        trigger.ruleType === 'event' && trigger.eventLevelFilter ? trigger.eventLevelFilter : null,
      silenceMinutes: Number(trigger.silenceMinutes) || 0,
      conditions: validConditions,
      conditionLogic: trigger.conditionLogic,
      actions,
      scopeTags: trigger.scopeTags
        .split(/[,，]/)
        .map((tag) => tag.trim())
        .filter(Boolean),
      scopeGroupId: trigger.scopeGroupId ? Number(trigger.scopeGroupId) : null,
      forSeconds: trigger.ruleType === 'threshold' ? Number(trigger.forSeconds) || 0 : 0,
      graph: {
        nodes: graphNodes,
        edges: graphEdges,
        dag: true,
        dagConcurrency: Math.min(32, Math.max(0, Number(trigger.dagConcurrency) || 0)),
        dagFailurePolicy: trigger.dagFailurePolicy,
      },
    };

    setSaving(true);
    try {
      if (ruleId) {
        await apiRequest(`/alarm-rules/${ruleId}`, { method: 'PUT', body });
        toast('规则已保存');
        void mutateRule();
      } else {
        const created = await apiRequest<AlarmRuleItem>('/alarm-rules', {
          method: 'POST',
          body,
        });
        toast('规则已创建');
        navigate(`/alarms/designer?ruleId=${created.id}`, { replace: true });
      }
      void mutateRules();
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleTest(): Promise<void> {
    if (!ruleId) {
      toast('请先保存规则再调试', 'error');
      return;
    }
    let params: Record<string, unknown>;
    try {
      const parsed = JSON.parse(testParams) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('必须为对象');
      }
      params = parsed as Record<string, unknown>;
    } catch (err) {
      setTestError(err instanceof Error ? `参数 JSON 不正确：${err.message}` : '参数 JSON 不正确');
      return;
    }
    setTesting(true);
    setTestError(null);
    try {
      const result = await apiRequest<RuleTestResult>(`/alarm-rules/${ruleId}/test`, {
        method: 'POST',
        body: { params },
      });
      setTestResult(result);
    } catch (err) {
      setTestError(err instanceof ApiError ? err.message : '调试失败');
    } finally {
      setTesting(false);
    }
  }

  const eventOptions = model?.events ?? [];
  const selectedEvent = eventOptions.find((item) => item.identifier === trigger.eventIdentifier);
  const identifierOptions =
    trigger.ruleType === 'event'
      ? (selectedEvent?.outputParams ?? []).map((param) => ({
          value: param.identifier,
          label: param.name,
        }))
      : (model?.properties ?? []).map((property) => ({
          value: property.identifier,
          label: property.name,
        }));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-[12px] text-slate-400">
            <Link to="/alarms/rules" className="hover:text-slate-600">
              告警规则
            </Link>
            <span>/</span>
            <span>可视化编排</span>
          </div>
          <h1 className="mt-1.5 flex items-center gap-2 text-[20px] font-semibold tracking-tight text-ink-900">
            <Workflow size={18} className="text-teal-700" />
            规则可视化编排
          </h1>
          <p className="mt-1 text-[13px] text-slate-600">
            拖拽节点调整布局，点击节点配置触发源、条件与动作；保存后由规则引擎执行。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="input h-8 w-[240px]"
            value={ruleId ?? ''}
            onChange={(event) =>
              navigate(
                event.target.value
                  ? `/alarms/designer?ruleId=${event.target.value}`
                  : '/alarms/designer',
              )
            }
          >
            <option value="">＋ 新建规则</option>
            {(rulesData?.list ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <Link to="/alarms/rules" className="btn btn-ghost">
            <ArrowLeft size={14} />
            返回表单
          </Link>
          <button
            className="btn btn-ghost"
            onClick={() => {
              setTestOpen(true);
              setTestResult(null);
              setTestError(null);
            }}
          >
            <Play size={14} />
            调试
          </button>
          <button
            className="btn btn-primary"
            onClick={() => void handleSave()}
            disabled={saving || Boolean(ruleId && ruleError)}
            title={ruleError ? '规则加载失败，无法保存' : undefined}
          >
            <Save size={14} />
            {saving ? '保存中…' : '保存规则'}
          </button>
        </div>
      </div>

      {rulesError && (
        <div className="panel flex items-center justify-between gap-3 px-4 py-2.5 text-[12px] text-amber-700">
          <span>规则列表加载失败：{rulesError.message}</span>
          <button className="btn btn-ghost h-7" onClick={() => void mutateRules()}>
            重试
          </button>
        </div>
      )}
      {ruleError && (
        <div className="panel flex items-center justify-between gap-3 px-4 py-2.5 text-[12px] text-coral-600">
          <span>规则加载失败：{ruleError.message}</span>
          <button className="btn btn-ghost h-7" onClick={() => void mutateRule()}>
            重试
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_380px]">
        <div className="panel flex h-[640px] flex-col overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mist-200 px-3 py-2">
            <div className="flex items-center gap-2">
              <button
                className="btn btn-ghost h-7"
                onClick={addCondition}
                disabled={trigger.ruleType === 'offline'}
                title={trigger.ruleType === 'offline' ? '离线规则不使用条件' : undefined}
              >
                <CirclePlus size={13} />
                条件
              </button>
              <button className="btn btn-ghost h-7" onClick={addAction}>
                <CirclePlus size={13} />
                动作
              </button>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span className="hidden max-w-[300px] truncate xl:inline">
                拖拽节点右侧圆点连线；条件节点提供满足 / 不满足出口，多出口并行、汇聚只执行一次
              </span>
              <button
                className="btn btn-ghost h-7"
                onClick={() => {
                  setCustomEdges(null);
                  toast('已重置为默认连线');
                }}
                title="按当前条件逻辑重新生成连线"
              >
                <RotateCcw size={12} />
                重置连线
              </button>
              <span>条件逻辑</span>
              <select
                className="input h-7 w-[92px] text-[11px]"
                value={trigger.conditionLogic}
                disabled={trigger.ruleType === 'offline'}
                onChange={(event) => {
                  setTrigger({
                    ...trigger,
                    conditionLogic: event.target.value as 'AND' | 'OR',
                  });
                  setCustomEdges(null);
                }}
              >
                <option value="AND">AND</option>
                <option value="OR">OR</option>
              </select>
              <label className="flex items-center gap-1 text-[11px] text-slate-500">
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={useConditionGroup}
                  disabled={trigger.ruleType === 'offline'}
                  onChange={(event) => {
                    setUseConditionGroup(event.target.checked);
                    setCustomEdges(null);
                  }}
                />
                条件组节点
              </label>
            </div>
          </div>
          <div className="min-h-0 flex-1">
            {ruleLoading ? (
              <div className="flex h-full items-center justify-center text-[12px] text-slate-400">
                正在加载规则…
              </div>
            ) : (
              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                onNodesChange={handleNodesChange}
                onEdgesChange={handleEdgesChange}
                onConnect={handleConnect}
                isValidConnection={(connection) =>
                  Boolean(
                    connection.source &&
                    connection.target &&
                    connection.source !== connection.target &&
                    connection.target !== 'trigger',
                  )
                }
                onNodeClick={(_, node) => setSelectedId(node.id)}
                connectionLineStyle={{ stroke: '#12918f', strokeWidth: 1.5 }}
                fitView
                minZoom={0.4}
                maxZoom={1.4}
                proOptions={{ hideAttribution: true }}
              >
                <Background gap={16} color="#e3ecec" />
                <Controls showInteractive={false} />
              </ReactFlow>
            )}
          </div>
        </div>

        <aside className="panel max-h-[640px] overflow-y-auto p-4">
          {selected.kind === 'trigger' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[14px] font-semibold text-ink-900">触发源</h2>
                <Badge tone="teal">{ruleTypeLabel[trigger.ruleType]}</Badge>
              </div>
              <div>
                <label className="label">规则名称</label>
                <input
                  className="input"
                  value={trigger.name}
                  onChange={(event) => setTrigger({ ...trigger, name: event.target.value })}
                  placeholder="如：高温联动"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">触发类型</label>
                  <select
                    className="input"
                    value={trigger.ruleType}
                    onChange={(event) => {
                      const nextType = event.target.value as AlarmRuleType;
                      setTrigger({
                        ...trigger,
                        ruleType: nextType,
                        eventIdentifier: '',
                      });
                      // 条件标识符依附于具体触发语义，切换类型时清空，避免残留失效条件
                      setConditions(
                        nextType === 'threshold'
                          ? [
                              {
                                identifier: model?.properties[0]?.identifier ?? '',
                                operator: '>',
                                value: 0,
                              },
                            ]
                          : [],
                      );
                      setUseConditionGroup(false);
                      setCustomEdges(null);
                      setSelectedId('trigger');
                    }}
                  >
                    <option value="threshold">属性触发</option>
                    <option value="event">事件触发</option>
                    <option value="offline">设备离线</option>
                  </select>
                </div>
                <div>
                  <label className="label">告警级别</label>
                  <select
                    className="input"
                    value={trigger.level}
                    onChange={(event) =>
                      setTrigger({ ...trigger, level: event.target.value as AlarmLevel })
                    }
                  >
                    <option value="critical">紧急</option>
                    <option value="major">重要</option>
                    <option value="minor">一般</option>
                    <option value="info">提示</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">产品</label>
                <select
                  className="input"
                  value={trigger.productId}
                  onChange={(event) => {
                    setTrigger({
                      ...trigger,
                      productId: event.target.value,
                      devicePk: '',
                      eventIdentifier: '',
                    });
                    // 条件标识符来自旧产品物模型，换产品后必须重新选择
                    setConditions(
                      trigger.ruleType === 'threshold'
                        ? [{ identifier: '', operator: '>', value: 0 }]
                        : [],
                    );
                    setCustomEdges(null);
                    setSelectedId('trigger');
                  }}
                >
                  <option value="">不限产品</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}（{product.productKey}）
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">限定设备（可选）</label>
                <select
                  className="input"
                  value={trigger.devicePk}
                  onChange={(event) => setTrigger({ ...trigger, devicePk: event.target.value })}
                >
                  <option value="">全部设备</option>
                  {(devicesData?.list ?? []).map((device) => (
                    <option key={device.id} value={device.id}>
                      {device.deviceName}
                    </option>
                  ))}
                </select>
              </div>
              {trigger.ruleType === 'event' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="label">触发事件</label>
                    <select
                      className="input"
                      value={trigger.eventIdentifier}
                      onChange={(event) =>
                        setTrigger({ ...trigger, eventIdentifier: event.target.value })
                      }
                    >
                      <option value="">请选择事件</option>
                      {eventOptions.map((event) => (
                        <option key={event.identifier} value={event.identifier}>
                          {event.name}（{event.identifier}）
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label">事件级别</label>
                    <select
                      className="input"
                      value={trigger.eventLevelFilter}
                      onChange={(event) =>
                        setTrigger({ ...trigger, eventLevelFilter: event.target.value })
                      }
                    >
                      <option value="">任意</option>
                      <option value="info">信息</option>
                      <option value="warn">警告</option>
                      <option value="error">错误</option>
                    </select>
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">收敛窗口（分钟）</label>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={1440}
                    value={trigger.silenceMinutes}
                    onChange={(event) =>
                      setTrigger({ ...trigger, silenceMinutes: event.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="label">持续触发（秒）</label>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={86400}
                    value={trigger.forSeconds}
                    onChange={(event) => setTrigger({ ...trigger, forSeconds: event.target.value })}
                    disabled={trigger.ruleType !== 'threshold'}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">设备分组</label>
                  <select
                    className="input"
                    value={trigger.scopeGroupId}
                    onChange={(event) =>
                      setTrigger({ ...trigger, scopeGroupId: event.target.value })
                    }
                  >
                    <option value="">不限分组</option>
                    {groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">启用</label>
                  <label className="flex h-8 items-center gap-2 text-[12px] text-slate-600">
                    <input
                      type="checkbox"
                      className="checkbox"
                      checked={trigger.enabled}
                      onChange={(event) =>
                        setTrigger({ ...trigger, enabled: event.target.checked })
                      }
                    />
                    {trigger.enabled ? '已启用' : '已停用'}
                  </label>
                </div>
              </div>
              <div>
                <label className="label">标签作用域</label>
                <input
                  className="input"
                  value={trigger.scopeTags}
                  onChange={(event) => setTrigger({ ...trigger, scopeTags: event.target.value })}
                  placeholder="车间A, 重点设备（任一命中）"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">动作并发上限（0=不限）</label>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    max={32}
                    value={trigger.dagConcurrency}
                    onChange={(event) =>
                      setTrigger({ ...trigger, dagConcurrency: event.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="label">动作失败策略</label>
                  <select
                    className="input"
                    value={trigger.dagFailurePolicy}
                    onChange={(event) =>
                      setTrigger({
                        ...trigger,
                        dagFailurePolicy: event.target.value === 'abort' ? 'abort' : 'continue',
                      })
                    }
                  >
                    <option value="continue">继续执行其他分支</option>
                    <option value="abort">中止后续动作</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {selected.kind === 'condition-group' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[14px] font-semibold text-ink-900">条件组</h2>
                <Badge tone="blue">{conditions.length} 个条件</Badge>
              </div>
              <div className="space-y-1 rounded-xs border border-mist-200 bg-mist-50/50 px-3 py-2">
                {conditions.map((condition, index) => (
                  <div key={index} className="font-mono text-[11px] text-slate-600">
                    {index + 1}. {condition.identifier || '未选择标识符'} {condition.operator}{' '}
                    {String(condition.value)}
                  </div>
                ))}
              </div>
              <div>
                <label className="label">组内逻辑</label>
                <select
                  className="input"
                  value={trigger.conditionLogic}
                  onChange={(event) => {
                    setTrigger({
                      ...trigger,
                      conditionLogic: event.target.value as 'AND' | 'OR',
                    });
                    setCustomEdges(null);
                  }}
                >
                  <option value="AND">AND（全部满足）</option>
                  <option value="OR">OR（任一满足）</option>
                </select>
              </div>
              <div>
                <label className="label">汇聚方式</label>
                <select
                  className="input"
                  value={nodeJoinModes['group-0'] ?? 'first'}
                  onChange={(event) =>
                    setNodeJoinModes((current) => ({
                      ...current,
                      'group-0': event.target.value === 'all' ? 'all' : 'first',
                    }))
                  }
                >
                  <option value="first">首个父分支到达即执行</option>
                  <option value="all">等待所有父分支结束</option>
                </select>
              </div>
              <button
                className="btn btn-ghost h-8 w-full"
                onClick={() => {
                  setUseConditionGroup(false);
                  setCustomEdges(null);
                }}
              >
                展开为独立条件节点
              </button>
              <p className="text-[11px] leading-relaxed text-slate-400">
                条件组把多个条件合并为一个节点，减少画布节点数量；条件内容仍由左侧「条件」按钮添加与删除。
              </p>
            </div>
          )}

          {selected.kind === 'condition' && conditions[selected.index] && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[14px] font-semibold text-ink-900">
                  条件 {selected.index + 1}
                </h2>
                <button
                  className="rounded-xs p-1.5 text-slate-400 hover:bg-mist-50 hover:text-coral-600"
                  onClick={removeSelected}
                  aria-label="删除条件"
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <div>
                <label className="label">标识符</label>
                {trigger.ruleType === 'threshold' ? (
                  <select
                    className="input"
                    value={conditions[selected.index]!.identifier}
                    onChange={(event) =>
                      updateCondition(selected.index, { identifier: event.target.value })
                    }
                  >
                    <option value="">请选择属性</option>
                    {identifierOptions.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}（{item.value}）
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="input"
                    list="rule-event-params"
                    value={conditions[selected.index]!.identifier}
                    onChange={(event) =>
                      updateCondition(selected.index, { identifier: event.target.value })
                    }
                    placeholder="事件参数标识符"
                  />
                )}
                <datalist id="rule-event-params">
                  {identifierOptions.map((item) => (
                    <option key={item.value} value={item.value} />
                  ))}
                </datalist>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">运算符</label>
                  <select
                    className="input"
                    value={conditions[selected.index]!.operator}
                    onChange={(event) =>
                      updateCondition(selected.index, {
                        operator: event.target.value as RuleCondition['operator'],
                      })
                    }
                  >
                    {operatorOptions.map((operator) => (
                      <option key={operator} value={operator}>
                        {operator}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">比较值</label>
                  <input
                    className="input"
                    value={String(conditions[selected.index]!.value)}
                    onChange={(event) => {
                      const raw = event.target.value;
                      const numeric = Number(raw);
                      updateCondition(selected.index, {
                        value: raw.trim() !== '' && Number.isFinite(numeric) ? numeric : raw,
                      });
                    }}
                  />
                </div>
              </div>
              <div>
                <label className="label">汇聚方式</label>
                <select
                  className="input"
                  value={nodeJoinModes[`condition-${selected.index}`] ?? 'first'}
                  onChange={(event) =>
                    setNodeJoinModes((current) => ({
                      ...current,
                      [`condition-${selected.index}`]:
                        event.target.value === 'all' ? 'all' : 'first',
                    }))
                  }
                >
                  <option value="first">首个父分支到达即执行</option>
                  <option value="all">等待所有父分支结束</option>
                </select>
              </div>
            </div>
          )}

          {selected.kind === 'action' && selectedAction && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[14px] font-semibold text-ink-900">
                  动作 {selected.index + 1}
                </h2>
                <button
                  className="rounded-xs p-1.5 text-slate-400 hover:bg-mist-50 hover:text-coral-600"
                  onClick={removeSelected}
                  aria-label="删除动作"
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <div>
                <label className="label">动作类型</label>
                <select
                  className="input"
                  value={selectedAction.type}
                  onChange={(event) => {
                    const type = event.target.value;
                    const next: RuleAction =
                      type === 'alarm'
                        ? { type: 'alarm' }
                        : type === 'notify'
                          ? { type: 'notify' }
                          : type === 'http'
                            ? { type: 'http', url: '' }
                            : type === 'mqtt'
                              ? { type: 'mqtt', topic: '' }
                              : type === 'kafka'
                                ? { type: 'kafka', topic: '' }
                                : type === 'rabbitmq'
                                  ? { type: 'rabbitmq', queue: '' }
                                  : type === 'transform'
                                    ? { type: 'transform', mapping: {} }
                                    : { type: 'command', kind: 'property-set', params: {} };
                    // 切换动作类型时保留动作级条件与执行时机
                    updateAction(selected.index, {
                      ...next,
                      when: selectedAction.when,
                      delaySeconds: selectedAction.delaySeconds,
                      windowStart: selectedAction.windowStart,
                      windowEnd: selectedAction.windowEnd,
                    } as RuleAction);
                  }}
                >
                  <option value="alarm">创建告警</option>
                  <option value="notify">通知渠道</option>
                  <option value="http">HTTP 转发</option>
                  <option value="mqtt">MQTT 发布</option>
                  <option value="kafka">Kafka 桥接</option>
                  <option value="rabbitmq">RabbitMQ 桥接</option>
                  <option value="command">设备指令</option>
                  <option value="transform">变量转换</option>
                </select>
              </div>

              <div>
                <label className="label">汇聚方式</label>
                <select
                  className="input"
                  value={nodeJoinModes[`action-${selected.index}`] ?? 'first'}
                  onChange={(event) =>
                    setNodeJoinModes((current) => ({
                      ...current,
                      [`action-${selected.index}`]: event.target.value === 'all' ? 'all' : 'first',
                    }))
                  }
                >
                  <option value="first">首个父分支到达即执行</option>
                  <option value="all">等待所有父分支结束</option>
                </select>
              </div>

              <div className="rounded-xs border border-mist-200 bg-mist-50/50 px-3 py-2.5">
                <label className="flex items-center gap-2 text-[12px] text-slate-700">
                  <input
                    type="checkbox"
                    className="checkbox"
                    checked={Boolean(selectedAction.when)}
                    onChange={(event) => {
                      if (event.target.checked) {
                        updateAction(selected.index, {
                          ...selectedAction,
                          when: {
                            identifier: identifierOptions[0]?.value ?? '',
                            operator: '>',
                            value: 0,
                          },
                        });
                      } else {
                        const copy = { ...selectedAction } as Record<string, unknown>;
                        delete copy.when;
                        updateAction(selected.index, copy as unknown as RuleAction);
                      }
                    }}
                  />
                  仅当条件满足时执行（动作级分支）
                </label>
                {selectedAction.when && (
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <div>
                      <label className="label">标识符</label>
                      <input
                        className="input h-8 font-mono text-[11px]"
                        list="rule-action-when-params"
                        value={selectedAction.when.identifier}
                        onChange={(event) =>
                          updateAction(selected.index, {
                            ...selectedAction,
                            when: { ...selectedAction.when!, identifier: event.target.value },
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="label">运算符</label>
                      <select
                        className="input h-8"
                        value={selectedAction.when.operator}
                        onChange={(event) =>
                          updateAction(selected.index, {
                            ...selectedAction,
                            when: {
                              ...selectedAction.when!,
                              operator: event.target.value as RuleCondition['operator'],
                            },
                          })
                        }
                      >
                        {operatorOptions.map((operator) => (
                          <option key={operator} value={operator}>
                            {operator}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="label">比较值</label>
                      <input
                        className="input h-8"
                        value={String(selectedAction.when.value)}
                        onChange={(event) => {
                          const raw = event.target.value;
                          const numeric = Number(raw);
                          updateAction(selected.index, {
                            ...selectedAction,
                            when: {
                              ...selectedAction.when!,
                              value: raw.trim() !== '' && Number.isFinite(numeric) ? numeric : raw,
                            },
                          });
                        }}
                      />
                    </div>
                  </div>
                )}
                <datalist id="rule-action-when-params">
                  {identifierOptions.map((item) => (
                    <option key={item.value} value={item.value} />
                  ))}
                </datalist>
              </div>

              {selectedAction.type === 'alarm' && (
                <>
                  <div>
                    <label className="label">告警级别（可选）</label>
                    <select
                      className="input"
                      value={selectedAction.level ?? ''}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          level: (event.target.value || undefined) as AlarmLevel | undefined,
                        })
                      }
                    >
                      <option value="">跟随规则</option>
                      <option value="critical">紧急</option>
                      <option value="major">重要</option>
                      <option value="minor">一般</option>
                      <option value="info">提示</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">告警内容模板（可选）</label>
                    <input
                      className="input"
                      value={selectedAction.content ?? ''}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          content: event.target.value,
                        })
                      }
                      placeholder="默认使用规则名与条件描述"
                    />
                  </div>
                </>
              )}

              {selectedAction.type === 'notify' && (
                <>
                  <div>
                    <label className="label">通知标题</label>
                    <input
                      className="input"
                      value={selectedAction.title ?? ''}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          title: event.target.value,
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className="label">通知内容模板</label>
                    <textarea
                      className="input h-[80px] resize-y py-2 text-[12px]"
                      value={selectedAction.content ?? ''}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          content: event.target.value,
                        })
                      }
                      placeholder="设备 {{device.name}} 触发 {{rule.name}}"
                    />
                  </div>
                </>
              )}

              {selectedAction.type === 'http' && (
                <>
                  <div>
                    <label className="label">Webhook 地址</label>
                    <input
                      className="input font-mono text-[12px]"
                      value={selectedAction.url}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          url: event.target.value,
                        })
                      }
                      placeholder="https://example.com/hook"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="label">方法</label>
                      <select
                        className="input"
                        value={selectedAction.method ?? 'POST'}
                        onChange={(event) =>
                          updateAction(selected.index, {
                            ...selectedAction,
                            method: event.target.value as 'POST' | 'PUT',
                          })
                        }
                      >
                        <option value="POST">POST</option>
                        <option value="PUT">PUT</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="label">Body 模板</label>
                    <textarea
                      className="input h-[80px] resize-y py-2 font-mono text-[11px]"
                      value={selectedAction.body ?? ''}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          body: event.target.value,
                        })
                      }
                      placeholder='{"temperature":{{params.temperature}}}'
                    />
                  </div>
                  <div>
                    <label className="label">失败重试次数（0-3）</label>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      max={3}
                      value={selectedAction.retry ?? 0}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          retry: Math.min(3, Math.max(0, Number(event.target.value) || 0)),
                        })
                      }
                    />
                  </div>
                </>
              )}

              {selectedAction.type === 'mqtt' && (
                <>
                  <div>
                    <label className="label">Topic</label>
                    <input
                      className="input font-mono text-[12px]"
                      value={selectedAction.topic}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          topic: event.target.value,
                        })
                      }
                      placeholder="iot/{{device.productKey}}/{{device.deviceId}}/thing/rule/notify"
                    />
                  </div>
                  <div>
                    <label className="label">Payload 模板</label>
                    <textarea
                      className="input h-[80px] resize-y py-2 font-mono text-[11px]"
                      value={selectedAction.payload ?? ''}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          payload: event.target.value,
                        })
                      }
                      placeholder='{"temperature":{{params.temperature}}}'
                    />
                  </div>
                  <div>
                    <label className="label">失败重试次数（0-3）</label>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      max={3}
                      value={selectedAction.retry ?? 0}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          retry: Math.min(3, Math.max(0, Number(event.target.value) || 0)),
                        })
                      }
                    />
                  </div>
                </>
              )}

              {selectedAction.type === 'kafka' && (
                <>
                  <div>
                    <label className="label">Topic</label>
                    <input
                      className="input font-mono text-[12px]"
                      value={selectedAction.topic}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          topic: event.target.value,
                        })
                      }
                      placeholder="iot.events"
                    />
                  </div>
                  <div>
                    <label className="label">消息 Key（可选，支持模板）</label>
                    <input
                      className="input font-mono text-[12px]"
                      value={selectedAction.key ?? ''}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          key: event.target.value,
                        })
                      }
                      placeholder="{{device.deviceId}}"
                    />
                  </div>
                  <div>
                    <label className="label">Payload 模板</label>
                    <textarea
                      className="input h-[80px] resize-y py-2 font-mono text-[11px]"
                      value={selectedAction.payload ?? ''}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          payload: event.target.value,
                        })
                      }
                      placeholder='{"device":"{{device.deviceId}}","value":{{value}}}'
                    />
                  </div>
                  <div>
                    <label className="label">失败重试次数（0-3）</label>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      max={3}
                      value={selectedAction.retry ?? 0}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          retry: Math.min(3, Math.max(0, Number(event.target.value) || 0)),
                        })
                      }
                    />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    需要配置 KAFKA_BROKERS；容器模式默认连接 kafka:9092。
                  </p>
                </>
              )}

              {selectedAction.type === 'rabbitmq' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="label">队列（可选）</label>
                      <input
                        className="input font-mono text-[12px]"
                        value={selectedAction.queue ?? ''}
                        onChange={(event) =>
                          updateAction(selected.index, {
                            ...selectedAction,
                            queue: event.target.value,
                          })
                        }
                        placeholder="iot.events"
                      />
                    </div>
                    <div>
                      <label className="label">交换器（可选）</label>
                      <input
                        className="input font-mono text-[12px]"
                        value={selectedAction.exchange ?? ''}
                        onChange={(event) =>
                          updateAction(selected.index, {
                            ...selectedAction,
                            exchange: event.target.value,
                          })
                        }
                        placeholder="iot.topic"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="label">Routing Key（交换器模式）</label>
                    <input
                      className="input font-mono text-[12px]"
                      value={selectedAction.routingKey ?? ''}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          routingKey: event.target.value,
                        })
                      }
                      placeholder="device.{{device.deviceId}}"
                    />
                  </div>
                  <div>
                    <label className="label">Payload 模板</label>
                    <textarea
                      className="input h-[80px] resize-y py-2 font-mono text-[11px]"
                      value={selectedAction.payload ?? ''}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          payload: event.target.value,
                        })
                      }
                      placeholder='{"device":"{{device.deviceId}}","value":{{value}}}'
                    />
                  </div>
                  <div>
                    <label className="label">失败重试次数（0-3）</label>
                    <input
                      className="input"
                      type="number"
                      min={0}
                      max={3}
                      value={selectedAction.retry ?? 0}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          retry: Math.min(3, Math.max(0, Number(event.target.value) || 0)),
                        })
                      }
                    />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    填写队列时直接投递（持久化队列）；仅填交换器时按 topic 交换器发布。需要配置
                    RABBITMQ_URL。
                  </p>
                </>
              )}

              {selectedAction.type === 'transform' && (
                <div>
                  <label className="label">变量映射（JSON）</label>
                  <textarea
                    className="input h-[110px] resize-y py-2 font-mono text-[11px]"
                    value={transformDraft}
                    onChange={(event) => {
                      setTransformDraft(event.target.value);
                      try {
                        const parsed = JSON.parse(event.target.value) as Record<string, string>;
                        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                          throw new Error('必须是 JSON 对象');
                        }
                        setTransformError(null);
                        updateAction(selected.index, {
                          ...selectedAction,
                          mapping: parsed,
                        });
                      } catch (error) {
                        setTransformError(
                          error instanceof Error ? `JSON 不合法：${error.message}` : 'JSON 不合法',
                        );
                      }
                    }}
                    aria-invalid={Boolean(transformError)}
                    placeholder='{"label":"{{device.name}}","temp":"{{params.temperature}}"}'
                  />
                  {transformError && (
                    <p className="mt-1 text-[11px] text-coral-600">{transformError}</p>
                  )}
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    键值将写入本次执行的 vars，后续动作可用 {'{{vars.key}}'} 引用；不执行任意代码。
                  </p>
                </div>
              )}

              {selectedAction.type === 'command' && (
                <>
                  <div>
                    <label className="label">指令类型</label>
                    <select
                      className="input"
                      value={selectedAction.kind}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          kind: event.target.value as 'service' | 'property-set',
                        })
                      }
                    >
                      <option value="property-set">属性设置</option>
                      <option value="service">服务调用</option>
                    </select>
                  </div>
                  {selectedAction.kind === 'service' && (
                    <div>
                      <label className="label">服务标识符</label>
                      <input
                        className="input"
                        value={selectedAction.identifier ?? ''}
                        onChange={(event) =>
                          updateAction(selected.index, {
                            ...selectedAction,
                            identifier: event.target.value,
                          })
                        }
                        placeholder="如：reboot"
                      />
                    </div>
                  )}
                  <div>
                    <label className="label">参数（JSON）</label>
                    <textarea
                      className="input h-[90px] resize-y py-2 font-mono text-[11px]"
                      value={paramsDraft}
                      onChange={(event) => {
                        setParamsDraft(event.target.value);
                        try {
                          const parsed = JSON.parse(event.target.value) as Record<string, unknown>;
                          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                            throw new Error('必须是 JSON 对象');
                          }
                          setParamsError(null);
                          updateAction(selected.index, {
                            ...selectedAction,
                            params: parsed,
                          });
                        } catch (error) {
                          setParamsError(
                            error instanceof Error
                              ? `JSON 不合法：${error.message}`
                              : 'JSON 不合法',
                          );
                        }
                      }}
                      aria-invalid={Boolean(paramsError)}
                    />
                    {paramsError && (
                      <p className="mt-1 text-[11px] text-coral-600">{paramsError}</p>
                    )}
                  </div>
                </>
              )}

              <div className="rounded-xs border border-mist-200 bg-mist-50/50 px-3 py-2.5">
                <div className="text-[12px] font-medium text-ink-900">执行时机</div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <div>
                    <label className="label">延迟（秒，0-300）</label>
                    <input
                      className="input h-8"
                      type="number"
                      min={0}
                      max={300}
                      value={selectedAction.delaySeconds ?? 0}
                      onChange={(event) =>
                        updateAction(selected.index, {
                          ...selectedAction,
                          delaySeconds: Math.min(300, Math.max(0, Number(event.target.value) || 0)),
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className="label">每日生效开始</label>
                    <input
                      className="input h-8"
                      type="time"
                      value={selectedAction.windowStart ?? ''}
                      onChange={(event) => {
                        const next = { ...selectedAction } as Record<string, unknown>;
                        if (event.target.value) next.windowStart = event.target.value;
                        else delete next.windowStart;
                        updateAction(selected.index, next as unknown as RuleAction);
                      }}
                    />
                  </div>
                  <div>
                    <label className="label">每日生效结束</label>
                    <input
                      className="input h-8"
                      type="time"
                      value={selectedAction.windowEnd ?? ''}
                      onChange={(event) => {
                        const next = { ...selectedAction } as Record<string, unknown>;
                        if (event.target.value) next.windowEnd = event.target.value;
                        else delete next.windowEnd;
                        updateAction(selected.index, next as unknown as RuleAction);
                      }}
                    />
                  </div>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  延迟由规则 Worker
                  等待；每日窗口按北京时间判断，开始晚于结束表示跨午夜；留空表示全天。
                </p>
              </div>
            </div>
          )}

          {!selectedId && <p className="text-[12px] text-slate-400">点击画布中的节点开始配置。</p>}
        </aside>
      </div>

      <Modal
        open={testOpen}
        title="规则调试"
        description="只评估条件并预览动作，不会创建告警或执行动作。"
        width="max-w-[640px]"
        onClose={() => setTestOpen(false)}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setTestOpen(false)}>
              关闭
            </button>
            <button
              className="btn btn-primary"
              onClick={() => void handleTest()}
              disabled={testing || !ruleId}
            >
              {testing ? '评估中…' : '运行调试'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {!ruleId && <p className="text-[12px] text-coral-600">请先保存规则，再运行调试。</p>}
          <div>
            <label className="label">模拟上报参数（JSON）</label>
            <textarea
              className="input h-[130px] resize-y py-2 font-mono text-[11px]"
              value={testParams}
              onChange={(event) => setTestParams(event.target.value)}
              spellCheck={false}
            />
          </div>
          {testError && <p className="text-[12px] text-coral-600">{testError}</p>}
          {testResult && (
            <div className="space-y-2">
              <Badge tone={testResult.matched ? 'teal' : 'slate'}>
                {testResult.matched ? '条件命中' : '条件未命中'}
              </Badge>
              {testResult.conditions.map((condition, index) => (
                <div
                  key={`${condition.identifier}-${index}`}
                  className="flex items-center justify-between rounded-xs bg-mist-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-600"
                >
                  <span>
                    {condition.identifier} {condition.operator} {String(condition.expected)}
                  </span>
                  <span>实际 {JSON.stringify(condition.actual)}</span>
                  <Badge tone={condition.passed ? 'teal' : 'coral'}>
                    {condition.passed ? '通过' : '未通过'}
                  </Badge>
                </div>
              ))}
              {testResult.dag && testResult.dag.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[11px] text-slate-400">DAG 执行路径</div>
                  {testResult.dag.map((node: RuleDagNodeResult, index: number) => (
                    <div
                      key={`${node.id}-${index}`}
                      className="flex items-center justify-between gap-2 rounded-xs bg-mist-50 px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="font-mono text-slate-600">{node.id}</span>
                      <span className="flex items-center gap-2">
                        {node.type === 'condition' && node.matched !== undefined && (
                          <span className={node.matched ? 'text-teal-700' : 'text-coral-600'}>
                            {node.matched ? '满足' : '不满足'}
                          </span>
                        )}
                        {node.actionType && (
                          <span className="text-slate-500">
                            {actionTypeLabel[node.actionType] ?? node.actionType}
                          </span>
                        )}
                        <Badge
                          tone={
                            node.status === 'executed'
                              ? 'teal'
                              : node.status === 'failed'
                                ? 'coral'
                                : 'slate'
                          }
                        >
                          {node.status === 'executed'
                            ? '执行'
                            : node.status === 'failed'
                              ? '失败'
                              : '跳过'}
                        </Badge>
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <pre className="max-h-[150px] overflow-auto rounded-xs bg-mist-50 px-3 py-2 font-mono text-[11px] text-slate-600">
                {JSON.stringify(testResult.actions, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
