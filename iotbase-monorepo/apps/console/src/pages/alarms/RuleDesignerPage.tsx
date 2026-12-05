import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  type Edge,
  type Node,
  type NodeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  ArrowLeft,
  CirclePlus,
  Play,
  Save,
  Trash2,
  Workflow,
} from 'lucide-react';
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
  command: '设备指令',
  transform: '变量转换',
};

const operatorOptions = ['>', '>=', '<', '<=', '=', '!='];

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
  };
}

export function RuleDesignerPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const ruleId = Number(searchParams.get('ruleId')) || null;

  const { data: rulesData, mutate: mutateRules } = useSWR<Paginated<AlarmRuleItem>>(
    '/alarm-rules?page=1&pageSize=200',
    fetcher,
  );
  const { data: rule, isLoading: ruleLoading, mutate: mutateRule } = useSWR<AlarmRuleItem>(
    ruleId ? `/alarm-rules/${ruleId}` : null,
    fetcher,
    { revalidateOnFocus: false },
  );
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
  const [selectedId, setSelectedId] = useState('trigger');
  const [saving, setSaving] = useState(false);
  const [paramsDraft, setParamsDraft] = useState('{}');
  const [transformDraft, setTransformDraft] = useState('{}');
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
    });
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
  }, [rule]);

  const selected = useMemo(() => {
    if (selectedId === 'trigger') return { kind: 'trigger' as const };
    const [kind, index] = selectedId.split('-');
    return {
      kind: kind as 'condition' | 'action',
      index: Number(index),
    };
  }, [selectedId]);

  const selectedAction =
    selected.kind === 'action' ? actions[selected.index] : undefined;

  // 动作参数草稿：仅在切换选中动作或动作类型时同步，避免输入时被重置
  useEffect(() => {
    if (selected.kind !== 'action') return;
    const action = actions[selected.index];
    if (action?.type === 'command') {
      setParamsDraft(JSON.stringify(action.params ?? {}, null, 2));
    }
    if (action?.type === 'transform') {
      setTransformDraft(JSON.stringify(action.mapping ?? {}, null, 2));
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

    conditions.forEach((condition, index) => {
      const id = `condition-${index}`;
      list.push({
        id,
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
            </div>
          ),
        },
        style: {
          width: 220,
          borderRadius: 6,
          border: '1px solid #d8e3e3',
          background: '#ffffff',
          padding: 10,
        },
      });
    });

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
                  ? action.url ?? ''
                  : action.type === 'mqtt'
                    ? action.topic ?? ''
                    : action.type === 'command'
                      ? action.kind === 'service'
                        ? `服务 ${action.identifier ?? ''}`
                        : '属性设置'
                      : action.type === 'notify'
                        ? action.title ?? '发送通知'
                        : action.type === 'transform'
                          ? `变量 ${Object.keys(action.mapping ?? {}).join('、') || '—'}`
                          : action.type === 'alarm'
                            ? action.level ?? trigger.level
                            : ''}
                {action.when && (
                  <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                    仅当 {action.when.identifier} {action.when.operator} {String(action.when.value)}
                  </div>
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
  }, [actions, conditions, positions, trigger]);

  const edges = useMemo<Edge[]>(() => {
    const chain = ['trigger', ...conditions.map((_, i) => `condition-${i}`), ...actions.map((_, i) => `action-${i}`)];
    const result: Edge[] = [];
    for (let index = 0; index < chain.length - 1; index += 1) {
      result.push({
        id: `edge-${chain[index]}-${chain[index + 1]}`,
        source: chain[index]!,
        target: chain[index + 1]!,
        animated: true,
        style: { stroke: '#12918f', strokeWidth: 1.5 },
      });
    }
    return result;
  }, [actions, conditions]);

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
      trigger.ruleType === 'threshold'
        ? (model?.properties[0]?.identifier ?? '')
        : '';
    setConditions((current) => [
      ...current,
      { identifier, operator: '>', value: 0 },
    ]);
    setSelectedId(`condition-${conditions.length}`);
  }

  function addAction(): void {
    setActions((current) => [...current, { type: 'alarm' }]);
    setSelectedId(`action-${actions.length}`);
  }

  function removeSelected(): void {
    if (selected.kind === 'condition') {
      setConditions((current) => current.filter((_, i) => i !== selected.index));
      setSelectedId('trigger');
    } else if (selected.kind === 'action') {
      setActions((current) => current.filter((_, i) => i !== selected.index));
      setSelectedId('trigger');
    }
  }

  async function handleSave(): Promise<void> {
    if (!trigger.name.trim()) {
      toast('请填写规则名称', 'error');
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
      if (action.type === 'command' && action.kind === 'service' && !action.identifier) {
        toast('服务调用动作缺少 serviceId', 'error');
        return;
      }
    }

    const validConditions = conditions.filter((item) => item.identifier);
    const firstCondition = validConditions[0];
    const graphNodes = [
      { id: 'trigger', type: 'trigger' as const, position: positions.trigger ?? defaultPosition('trigger', 0) },
      ...validConditions.map((_, index) => ({
        id: `condition-${index}`,
        type: 'condition' as const,
        position: positions[`condition-${index}`] ?? defaultPosition('condition', index),
      })),
      ...actions.map((_, index) => ({
        id: `action-${index}`,
        type: 'action' as const,
        position: positions[`action-${index}`] ?? defaultPosition('action', index),
      })),
    ];
    const graphEdges = edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
    }));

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
      operator:
        trigger.ruleType === 'threshold' ? (firstCondition?.operator ?? null) : null,
      threshold:
        trigger.ruleType === 'threshold' && typeof firstCondition?.value === 'number'
          ? firstCondition.value
          : null,
      eventLevelFilter:
        trigger.ruleType === 'event' && trigger.eventLevelFilter
          ? trigger.eventLevelFilter
          : null,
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
      graph: { nodes: graphNodes, edges: graphEdges },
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
          <button className="btn btn-primary" onClick={() => void handleSave()} disabled={saving}>
            <Save size={14} />
            {saving ? '保存中…' : '保存规则'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[1fr_380px]">
        <div className="panel flex h-[640px] flex-col overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-mist-200 px-3 py-2">
            <div className="flex items-center gap-2">
              <button className="btn btn-ghost h-7" onClick={addCondition}>
                <CirclePlus size={13} />
                条件
              </button>
              <button className="btn btn-ghost h-7" onClick={addAction}>
                <CirclePlus size={13} />
                动作
              </button>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span>条件逻辑</span>
              <select
                className="input h-7 w-[92px] text-[11px]"
                value={trigger.conditionLogic}
                onChange={(event) =>
                  setTrigger({
                    ...trigger,
                    conditionLogic: event.target.value as 'AND' | 'OR',
                  })
                }
              >
                <option value="AND">AND</option>
                <option value="OR">OR</option>
              </select>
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
                onNodesChange={handleNodesChange}
                onNodeClick={(_, node) => setSelectedId(node.id)}
                fitView
                minZoom={0.4}
                maxZoom={1.4}
                proOptions={{ hideAttribution: true }}
              >
                <Background gap={16} color="#e3ecec" />
                <Controls showInteractive={false} />
                <MiniMap pannable zoomable nodeColor="#9fd9d6" />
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
                      if (nextType === 'offline') setConditions([]);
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
                  onChange={(event) =>
                    setTrigger({ ...trigger, productId: event.target.value, devicePk: '' })
                  }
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
                    onChange={(event) =>
                      setTrigger({ ...trigger, forSeconds: event.target.value })
                    }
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
                        value:
                          raw.trim() !== '' && Number.isFinite(numeric)
                            ? numeric
                            : raw,
                      });
                    }}
                  />
                </div>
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
                              : type === 'transform'
                                ? { type: 'transform', mapping: {} }
                                : { type: 'command', kind: 'property-set', params: {} };
                    updateAction(selected.index, next);
                  }}
                >
                  <option value="alarm">创建告警</option>
                  <option value="notify">通知渠道</option>
                  <option value="http">HTTP 转发</option>
                  <option value="mqtt">MQTT 发布</option>
                  <option value="command">设备指令</option>
                  <option value="transform">变量转换</option>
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
                              value:
                                raw.trim() !== '' && Number.isFinite(numeric) ? numeric : raw,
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
                          type: 'alarm',
                          level: (event.target.value || undefined) as AlarmLevel | undefined,
                          content: selectedAction.content,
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
                        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                          updateAction(selected.index, {
                            type: 'transform',
                            mapping: parsed,
                          });
                        }
                      } catch {
                        // 输入中的 JSON 暂不更新
                      }
                    }}
                    placeholder='{"label":"{{device.name}}","temp":"{{params.temperature}}"}'
                  />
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
                          type: 'command',
                          kind: event.target.value as 'service' | 'property-set',
                          identifier: selectedAction.identifier,
                          params: selectedAction.params,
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
                          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                            updateAction(selected.index, {
                              ...selectedAction,
                              params: parsed,
                            });
                          }
                        } catch {
                          // 输入中的 JSON 暂不更新
                        }
                      }}
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {!selectedId && (
            <p className="text-[12px] text-slate-400">点击画布中的节点开始配置。</p>
          )}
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
          {!ruleId && (
            <p className="text-[12px] text-coral-600">请先保存规则，再运行调试。</p>
          )}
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
