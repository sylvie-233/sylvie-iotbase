import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import useSWR from 'swr';
import { ArrowLeft, BellRing, Plus, Search } from 'lucide-react';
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
  RuleExecutionItem,
  RuleStats,
  RuleTemplateItem,
  RuleTestResult,
  RuleVersionItem,
  ThingModel,
} from '@iotbase/types';
import { clsx } from 'clsx';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';

const PAGE_SIZE = 20;

const levelMeta: Record<AlarmLevel, { label: string; tone: 'coral' | 'amber' | 'blue' | 'slate' }> =
  {
    critical: { label: '紧急', tone: 'coral' },
    major: { label: '重要', tone: 'amber' },
    minor: { label: '一般', tone: 'blue' },
    info: { label: '提示', tone: 'slate' },
  };

const typeMeta: Record<AlarmRuleType, { label: string; tone: 'teal' | 'blue' | 'amber' }> = {
  threshold: { label: '阈值', tone: 'teal' },
  event: { label: '事件', tone: 'blue' },
  offline: { label: '离线', tone: 'amber' },
};

interface RuleFormState {
  name: string;
  ruleType: AlarmRuleType;
  level: AlarmLevel;
  enabled: boolean;
  productId: string;
  devicePk: string;
  identifier: string;
  operator: string;
  threshold: string;
  eventLevelFilter: string;
  silenceMinutes: string;
  description: string;
  conditionsJson: string;
  conditionLogic: 'AND' | 'OR';
  actionsJson: string;
  scopeTags: string;
  scopeGroupId: string;
  forSeconds: string;
}

const emptyForm: RuleFormState = {
  name: '',
  ruleType: 'threshold',
  level: 'major',
  enabled: true,
  productId: '',
  devicePk: '',
  identifier: '',
  operator: '>',
  threshold: '',
  eventLevelFilter: '',
  silenceMinutes: '5',
  description: '',
  conditionsJson: '[]',
  conditionLogic: 'AND',
  actionsJson: '[]',
  scopeTags: '',
  scopeGroupId: '',
  forSeconds: '0',
};

const actionLabel: Record<string, string> = {
  alarm: '告警',
  notify: '通知',
  http: 'HTTP',
  mqtt: 'MQTT',
  kafka: 'Kafka',
  rabbitmq: 'RabbitMQ',
  command: '指令',
  transform: '转换',
};

function conditionText(rule: AlarmRuleItem): string {
  if (rule.conditions.length > 1) {
    return `${rule.conditions.length} 个条件（${rule.conditionLogic}）`;
  }
  if (rule.conditions.length === 1) {
    const condition = rule.conditions[0]!;
    return `${condition.identifier} ${condition.operator} ${condition.value}`;
  }
  if (rule.ruleType === 'threshold') {
    return `${rule.identifier} ${rule.operator} ${rule.threshold}`;
  }
  if (rule.ruleType === 'event') {
    return `事件 ${rule.identifier}${rule.eventLevelFilter ? `（${rule.eventLevelFilter}）` : ''}`;
  }
  return '设备离线即触发';
}

function actionText(rule: AlarmRuleItem): string {
  if (rule.actions.length === 0) return '告警';
  return rule.actions.map((action) => actionLabel[action.type] ?? action.type).join(' / ');
}

function RuleFormModal({
  open,
  rule,
  products,
  onClose,
  onSaved,
}: {
  open: boolean;
  rule: AlarmRuleItem | null;
  products: ProductDetail[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<RuleFormState>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initializedKey = useRef<string | null>(null);

  const productId = Number(form.productId) || null;
  const needsModel = form.ruleType !== 'offline' && productId !== null;

  const { data: devicesData } = useSWR<Paginated<DeviceItem>>(
    // 离线规则允许不选产品，此时加载全部设备，保证「仅指定设备」仍可选
    open && productId
      ? `/devices?productId=${productId}&pageSize=200`
      : open && form.ruleType === 'offline'
        ? '/devices?pageSize=200'
        : null,
    fetcher,
  );
  const { data: model } = useSWR<ThingModel>(
    open && needsModel ? `/products/${productId}/thing-model` : null,
    fetcher,
  );
  const { data: groupsData } = useSWR<DeviceGroupItem[]>(open ? '/device-groups' : null, fetcher);
  const { data: templates } = useSWR<RuleTemplateItem[]>(
    open && !rule ? '/alarm-rules/templates' : null,
    fetcher,
  );

  function applyTemplate(key: string): void {
    const template = (templates ?? []).find((item) => item.key === key);
    if (!template) return;
    setForm((current) => ({
      ...current,
      name: current.name || template.name,
      ruleType: template.ruleType,
      level: template.level,
      identifier: template.identifier ?? '',
      operator: template.operator ?? '>',
      threshold: template.threshold !== null ? String(template.threshold) : '',
      conditionsJson: JSON.stringify(template.conditions, null, 2),
      conditionLogic: template.conditionLogic,
      actionsJson: JSON.stringify(template.actions, null, 2),
      forSeconds: String(template.forSeconds),
      silenceMinutes: String(template.silenceMinutes),
    }));
  }

  const identifierOptions = useMemo(() => {
    if (!model) return [];
    if (form.ruleType === 'threshold') {
      return model.properties.map((item) => ({ value: item.identifier, label: item.name }));
    }
    if (form.ruleType === 'event') {
      return model.events.map((item) => ({ value: item.identifier, label: item.name }));
    }
    return [];
  }, [model, form.ruleType]);

  useEffect(() => {
    if (!open) {
      initializedKey.current = null;
      return;
    }
    // 只在本弹窗打开或切换规则时初始化，避免产品列表后台刷新重置正在填写的内容
    const key = rule ? `rule:${rule.id}` : 'create';
    if (initializedKey.current === key) return;
    initializedKey.current = key;
    setError(null);
    setForm(
      rule
        ? {
            name: rule.name,
            ruleType: rule.ruleType,
            level: rule.level,
            enabled: rule.enabled,
            productId: rule.productId ? String(rule.productId) : '',
            devicePk: rule.devicePk ? String(rule.devicePk) : '',
            identifier: rule.identifier ?? '',
            operator: rule.operator ?? '>',
            threshold: rule.threshold !== null ? String(rule.threshold) : '',
            eventLevelFilter: rule.eventLevelFilter ?? '',
            silenceMinutes: String(rule.silenceMinutes),
            description: rule.description ?? '',
            conditionsJson: JSON.stringify(rule.conditions ?? [], null, 2),
            conditionLogic: rule.conditionLogic ?? 'AND',
            actionsJson: JSON.stringify(rule.actions ?? [], null, 2),
            scopeTags: (rule.scopeTags ?? []).join(', '),
            scopeGroupId: rule.scopeGroupId ? String(rule.scopeGroupId) : '',
            forSeconds: String(rule.forSeconds ?? 0),
          }
        : {
            ...emptyForm,
            productId: products[0] ? String(products[0].id) : '',
          },
    );
  }, [open, rule, products]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!form.productId && form.ruleType !== 'offline') {
      setError('请选择产品');
      return;
    }
    if (form.ruleType === 'threshold' && !form.identifier) {
      setError('请选择要监控的属性');
      return;
    }
    if (form.ruleType === 'event' && !form.identifier) {
      setError('请选择触发事件');
      return;
    }
    if (form.ruleType === 'threshold' && form.threshold === '') {
      setError('请填写阈值');
      return;
    }
    if (form.ruleType === 'offline' && !form.productId && !form.devicePk) {
      setError('离线规则需指定产品或设备');
      return;
    }

    let conditions: unknown;
    let actions: unknown;
    try {
      conditions = JSON.parse(form.conditionsJson || '[]');
      actions = JSON.parse(form.actionsJson || '[]');
      if (!Array.isArray(conditions) || !Array.isArray(actions)) {
        throw new Error('必须为数组');
      }
    } catch (err) {
      setError(
        err instanceof Error ? `高级配置 JSON 不正确：${err.message}` : '高级配置 JSON 不正确',
      );
      return;
    }

    // 表单页不支持编辑 DAG 连线：条件 / 动作变化时显式清除旧 graph，
    // 否则旧节点索引会指向新数组，导致动作错位或永不执行。
    const conditionList = conditions as RuleCondition[];
    const actionList = actions as RuleAction[];
    const structureChanged =
      Boolean(rule) &&
      (JSON.stringify(conditionList) !== JSON.stringify(rule!.conditions) ||
        JSON.stringify(actionList) !== JSON.stringify(rule!.actions));
    const clearDag = Boolean(rule?.graph?.dag && structureChanged);

    const body = {
      ...(clearDag ? { graph: null } : {}),
      name: form.name,
      ruleType: form.ruleType,
      level: form.level,
      enabled: form.enabled,
      productId: form.productId ? Number(form.productId) : null,
      devicePk: form.devicePk ? Number(form.devicePk) : null,
      identifier: form.ruleType === 'offline' ? null : form.identifier,
      operator: form.ruleType === 'threshold' ? form.operator : null,
      threshold: form.ruleType === 'threshold' ? Number(form.threshold) : null,
      eventLevelFilter:
        form.ruleType === 'event' && form.eventLevelFilter ? form.eventLevelFilter : null,
      // 0 是合法值（关闭收敛窗口），不能用 || 回退为 5
      silenceMinutes: form.silenceMinutes === '' ? 5 : Number(form.silenceMinutes),
      description: form.description || null,
      conditions,
      conditionLogic: form.conditionLogic,
      actions,
      scopeTags: form.scopeTags
        .split(/[,，]/)
        .map((tag) => tag.trim())
        .filter(Boolean),
      scopeGroupId: form.scopeGroupId ? Number(form.scopeGroupId) : null,
      forSeconds: Number(form.forSeconds) || 0,
    };

    setSubmitting(true);
    try {
      if (rule) {
        await apiRequest(`/alarm-rules/${rule.id}`, { method: 'PUT', body });
        toast(clearDag ? '规则已更新，旧的连线编排已清除' : '规则已更新');
      } else {
        await apiRequest('/alarm-rules', { method: 'POST', body });
        toast('规则已创建');
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title={rule ? `编辑规则 · ${rule.name}` : '新建告警规则'}
      description="阈值规则随属性上报实时评估，事件规则在设备上报事件时触发，离线规则在设备断开时触发。"
      width="max-w-[760px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button className="btn btn-primary" form="rule-form" type="submit" disabled={submitting}>
            {submitting ? '保存中…' : '保存规则'}
          </button>
        </>
      }
    >
      <form id="rule-form" className="space-y-3.5" onSubmit={handleSubmit}>
        {!rule && (templates?.length ?? 0) > 0 && (
          <div className="rounded-xs border border-teal-100 bg-teal-50/40 px-3 py-2">
            <label className="label">从模板快速创建</label>
            <select
              className="input h-8"
              value=""
              onChange={(event) => {
                if (event.target.value) applyTemplate(event.target.value);
              }}
            >
              <option value="">选择常见场景模板…</option>
              {templates!.map((template) => (
                <option key={template.key} value={template.key}>
                  {template.name} · {template.description}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-400">
              应用模板后会填充类型、条件与动作，可继续调整产品与作用范围。
            </p>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">规则名称</label>
            <input
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="如：高温告警"
              required
            />
          </div>
          <div>
            <label className="label">规则类型</label>
            <select
              className="input disabled:bg-mist-50 disabled:text-slate-400"
              value={form.ruleType}
              onChange={(event) =>
                setForm({
                  ...form,
                  ruleType: event.target.value as AlarmRuleType,
                  identifier: '',
                  devicePk: '',
                })
              }
              disabled={Boolean(rule)}
            >
              <option value="threshold">阈值告警</option>
              <option value="event">事件告警</option>
              <option value="offline">离线告警</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="label">级别</label>
            <select
              className="input"
              value={form.level}
              onChange={(event) => setForm({ ...form, level: event.target.value as AlarmLevel })}
            >
              <option value="critical">紧急</option>
              <option value="major">重要</option>
              <option value="minor">一般</option>
              <option value="info">提示</option>
            </select>
          </div>
          <div>
            <label className="label">作用产品</label>
            <select
              className="input"
              value={form.productId}
              onChange={(event) =>
                setForm({ ...form, productId: event.target.value, devicePk: '', identifier: '' })
              }
            >
              <option value="">{form.ruleType === 'offline' ? '全部产品' : '请选择产品'}</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">作用设备（可选）</label>
            <select
              className="input"
              value={form.devicePk}
              onChange={(event) => setForm({ ...form, devicePk: event.target.value })}
            >
              <option value="">全部设备</option>
              {(devicesData?.list ?? []).map((device) => (
                <option key={device.id} value={device.id}>
                  {device.deviceName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {form.ruleType !== 'offline' && (
          <div>
            <label className="label">
              {form.ruleType === 'threshold' ? '监控属性' : '触发事件'}
            </label>
            <select
              className="input"
              value={form.identifier}
              onChange={(event) => setForm({ ...form, identifier: event.target.value })}
              required
            >
              <option value="">请选择</option>
              {identifierOptions.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}（{item.value}）
                </option>
              ))}
            </select>
          </div>
        )}

        {form.ruleType === 'threshold' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">比较运算符</label>
              <select
                className="input"
                value={form.operator}
                onChange={(event) => setForm({ ...form, operator: event.target.value })}
              >
                <option value=">">大于 &gt;</option>
                <option value=">=">大于等于 ≥</option>
                <option value="<">小于 &lt;</option>
                <option value="<=">小于等于 ≤</option>
                <option value="=">等于 =</option>
                <option value="!=">不等于 ≠</option>
              </select>
            </div>
            <div>
              <label className="label">阈值</label>
              <input
                className="input"
                type="number"
                value={form.threshold}
                onChange={(event) => setForm({ ...form, threshold: event.target.value })}
                placeholder="如：80"
                required
              />
            </div>
          </div>
        )}

        {form.ruleType === 'event' && (
          <div>
            <label className="label">事件级别过滤（可选）</label>
            <select
              className="input"
              value={form.eventLevelFilter}
              onChange={(event) => setForm({ ...form, eventLevelFilter: event.target.value })}
            >
              <option value="">任意级别</option>
              <option value="info">仅信息</option>
              <option value="warn">仅警告</option>
              <option value="error">仅错误</option>
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">收敛窗口（分钟）</label>
            <input
              className="input"
              type="number"
              min={0}
              max={1440}
              value={form.silenceMinutes}
              onChange={(event) => setForm({ ...form, silenceMinutes: event.target.value })}
            />
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              清除后 N 分钟内再次触发会重新打开同一条告警，不重复推送；0 表示关闭。
            </p>
          </div>
          <div className="flex items-end pb-1.5">
            <label className="flex items-center gap-2 text-[12px] text-slate-600">
              <input
                type="checkbox"
                className="accent-teal-600"
                checked={form.enabled}
                onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
              />
              启用规则
            </label>
          </div>
        </div>

        <div>
          <label className="label">描述</label>
          <input
            className="input"
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            placeholder="选填"
          />
        </div>

        <details className="rounded-xs border border-mist-200 bg-mist-50/40 px-3 py-2">
          <summary className="cursor-pointer select-none text-[12px] font-medium text-ink-900">
            高级配置（多条件 / 动作 / 作用域）
          </summary>
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="label">条件逻辑</label>
                <select
                  className="input"
                  value={form.conditionLogic}
                  onChange={(event) =>
                    setForm({ ...form, conditionLogic: event.target.value as 'AND' | 'OR' })
                  }
                >
                  <option value="AND">AND（全部满足）</option>
                  <option value="OR">OR（任一满足）</option>
                </select>
              </div>
              <div>
                <label className="label">设备分组</label>
                <select
                  className="input"
                  value={form.scopeGroupId}
                  onChange={(event) => setForm({ ...form, scopeGroupId: event.target.value })}
                >
                  <option value="">不限分组</option>
                  {(groupsData ?? []).map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">持续触发（秒）</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={86400}
                  value={form.forSeconds}
                  onChange={(event) => setForm({ ...form, forSeconds: event.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="label">
                标签作用域{' '}
                <span className="font-normal text-slate-400">（逗号分隔，任一命中）</span>
              </label>
              <input
                className="input"
                value={form.scopeTags}
                onChange={(event) => setForm({ ...form, scopeTags: event.target.value })}
                placeholder="车间A, 重点设备"
              />
            </div>
            {rule?.graph?.dag && (
              <div className="rounded-xs border border-amber-100 bg-amber-100/40 px-3 py-2 text-[11.5px] leading-relaxed text-amber-700">
                该规则已使用可视化编排。在这里增删或调整条件 /
                动作并保存，会清除连线编排并切换为线性执行；建议优先在「规则编排」中修改。
              </div>
            )}
            <div>
              <label className="label">条件数组（JSON）</label>
              <textarea
                className="input h-[92px] resize-y py-2 font-mono text-[11px]"
                value={form.conditionsJson}
                onChange={(event) => setForm({ ...form, conditionsJson: event.target.value })}
                spellCheck={false}
                placeholder='[{"identifier":"temperature","operator":">","value":30}]'
              />
              <p className="mt-1 text-[11px] text-slate-400">
                留空数组时使用上方的单条件；多个条件按「条件逻辑」组合。
              </p>
            </div>
            <div>
              <label className="label">动作数组（JSON）</label>
              <textarea
                className="input h-[120px] resize-y py-2 font-mono text-[11px]"
                value={form.actionsJson}
                onChange={(event) => setForm({ ...form, actionsJson: event.target.value })}
                spellCheck={false}
                placeholder='[{"type":"alarm"},{"type":"http","url":"https://example.com/hook"}]'
              />
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                支持 alarm / notify / http / mqtt / kafka / rabbitmq / command /
                transform；留空数组时默认触发告警。
              </p>
            </div>
          </div>
        </details>

        {error && (
          <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}

function RuleTestModal({ rule, onClose }: { rule: AlarmRuleItem | null; onClose: () => void }) {
  const [paramsText, setParamsText] = useState('{}');
  const [result, setResult] = useState<RuleTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!rule) return;
    setParamsText('{\n  \n}');
    setResult(null);
    setError(null);
  }, [rule]);

  async function run(): Promise<void> {
    if (!rule) return;
    let params: Record<string, unknown>;
    try {
      const parsed = JSON.parse(paramsText) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('必须为对象');
      }
      params = parsed as Record<string, unknown>;
    } catch (err) {
      setError(err instanceof Error ? `参数 JSON 不正确：${err.message}` : '参数 JSON 不正确');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<RuleTestResult>(`/alarm-rules/${rule.id}/test`, {
        method: 'POST',
        body: { params },
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '调试失败');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      open={Boolean(rule)}
      title={`规则调试 · ${rule?.name ?? ''}`}
      description="只评估条件并预览动作，不会创建告警或执行动作。"
      width="max-w-[680px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={loading}>
            关闭
          </button>
          <button className="btn btn-primary" onClick={() => void run()} disabled={loading}>
            {loading ? '评估中…' : '运行调试'}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="label">模拟上报参数（JSON）</label>
          <textarea
            className="input h-[120px] resize-y py-2 font-mono text-[11px]"
            value={paramsText}
            onChange={(event) => setParamsText(event.target.value)}
            spellCheck={false}
          />
          <p className="mt-1 text-[11px] text-slate-400">
            阈值规则按键值评估属性；事件规则可同时传入 eventId / eventLevel。
          </p>
        </div>

        {error && (
          <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            {error}
          </div>
        )}

        {result && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Badge tone={result.matched ? 'teal' : 'slate'}>
                {result.matched ? '条件命中' : '条件未命中'}
              </Badge>
              <span className="text-[11px] text-slate-400">逻辑：{result.conditionLogic}</span>
            </div>
            {result.conditions.length > 0 && (
              <div className="overflow-x-auto rounded-xs border border-mist-200">
                <table className="hairline-table">
                  <thead>
                    <tr>
                      <th>标识符</th>
                      <th>实际值</th>
                      <th>条件</th>
                      <th>结果</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.conditions.map((condition, index) => (
                      <tr key={`${condition.identifier}-${index}`}>
                        <td className="font-mono text-[11px]">{condition.identifier}</td>
                        <td className="font-mono text-[11px]">
                          {JSON.stringify(condition.actual)}
                        </td>
                        <td className="font-mono text-[11px]">
                          {condition.operator} {JSON.stringify(condition.expected)}
                        </td>
                        <td>
                          <Badge tone={condition.passed ? 'teal' : 'coral'}>
                            {condition.passed ? '通过' : '未通过'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div>
              <div className="mb-1 text-[11px] text-slate-400">命中后的动作预览</div>
              <pre className="max-h-[180px] overflow-auto rounded-xs bg-mist-50 px-3 py-2 font-mono text-[11px] text-slate-600">
                {JSON.stringify(result.actions, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

function parseDagReplay(detail: unknown): RuleDagNodeResult[] {
  if (!detail || typeof detail !== 'object') return [];
  const dag = (detail as { dag?: unknown }).dag;
  if (!Array.isArray(dag)) return [];
  return dag.filter(
    (item): item is RuleDagNodeResult =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as RuleDagNodeResult).id === 'string' &&
      typeof (item as RuleDagNodeResult).status === 'string',
  );
}

/** 执行回放：按执行顺序展示 DAG 节点状态、条件命中与耗时 */
function ExecutionDagReplay({ detail }: { detail: unknown }) {
  const nodes = parseDagReplay(detail);
  if (nodes.length === 0) return null;
  return (
    <div className="mt-1.5 rounded-xs border border-mist-200 bg-white px-2.5 py-2">
      <div className="mb-1.5 text-[11px] text-slate-400">DAG 执行回放</div>
      <div className="flex flex-wrap gap-1.5">
        {nodes.map((node) => {
          const label =
            node.type === 'condition' || node.type === 'condition-group'
              ? node.matched
                ? '命中'
                : '未命中'
              : node.status === 'failed'
                ? '失败'
                : node.status === 'skipped'
                  ? '跳过'
                  : '执行';
          return (
            <span
              key={node.id}
              title={node.error ?? undefined}
              className={clsx(
                'inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 font-mono text-[10.5px]',
                node.status === 'failed'
                  ? 'border-coral-100 bg-coral-100/40 text-coral-600'
                  : node.status === 'skipped'
                    ? 'border-mist-200 bg-mist-50 text-slate-500'
                    : node.type === 'action'
                      ? 'border-amber-100 bg-amber-100/40 text-amber-600'
                      : 'border-teal-100 bg-teal-50 text-teal-700',
              )}
            >
              <span>{node.id}</span>
              <span className="font-sans">{label}</span>
              {node.durationMs !== undefined && (
                <span className="text-[10px] opacity-70">{node.durationMs}ms</span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function RuleExecutionsModal({
  rule,
  onClose,
}: {
  rule: AlarmRuleItem | null;
  onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const pageSize = 20;
  useEffect(() => setPage(1), [rule?.id]);
  const { data, isLoading, error } = useSWR<Paginated<RuleExecutionItem>>(
    rule ? `/alarm-rules/${rule.id}/executions?page=${page}&pageSize=${pageSize}` : null,
    fetcher,
  );

  return (
    <Modal
      open={Boolean(rule)}
      title={`执行记录 · ${rule?.name ?? ''}`}
      description="记录命中后的动作执行结果（同一规则+设备 5 秒节流）。"
      width="max-w-[760px]"
      onClose={onClose}
      footer={
        <button className="btn btn-ghost" onClick={onClose}>
          关闭
        </button>
      }
    >
      {error ? (
        <p className="text-[12px] text-coral-600">加载失败：{error.message}</p>
      ) : isLoading ? (
        <p className="text-[12px] text-slate-400">正在加载执行记录…</p>
      ) : (data?.list.length ?? 0) === 0 ? (
        <p className="py-6 text-center text-[12px] text-slate-400">暂无执行记录</p>
      ) : (
        <div className="max-h-[420px] divide-y divide-mist-100 overflow-y-auto">
          {data?.list.map((execution) => (
            <div key={execution.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2 text-[12px]">
                <span className="data-num text-slate-600">{execution.createdAt}</span>
                <Badge tone="slate">{execution.triggerType}</Badge>
                <span className="text-slate-400">{execution.deviceId}</span>
              </div>
              <ExecutionDagReplay detail={execution.detail} />
              <pre className="mt-1.5 max-h-[140px] overflow-auto rounded-xs bg-mist-50 px-2.5 py-2 font-mono text-[11px] leading-relaxed text-slate-600">
                {JSON.stringify(
                  {
                    detail: execution.detail,
                    actions: execution.actions,
                    result: execution.actionResult,
                  },
                  null,
                  2,
                )}
              </pre>
            </div>
          ))}
        </div>
      )}
      {data && data.total > 0 && (
        <Pagination page={page} pageSize={pageSize} total={data.total} onChange={setPage} />
      )}
    </Modal>
  );
}

function RuleVersionsModal({
  rule,
  onClose,
  onRolledBack,
}: {
  rule: AlarmRuleItem | null;
  onClose: () => void;
  onRolledBack: () => void;
}) {
  const { data, isLoading, error, mutate } = useSWR<RuleVersionItem[]>(
    rule ? `/alarm-rules/${rule.id}/versions` : null,
    fetcher,
  );
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [rolling, setRolling] = useState(false);

  async function rollback(versionId: number): Promise<void> {
    if (!rule) return;
    setRolling(true);
    try {
      await apiRequest(`/alarm-rules/${rule.id}/rollback`, {
        method: 'POST',
        body: { versionId },
      });
      toast('规则已回滚');
      onRolledBack();
      onClose();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '回滚失败', 'error');
    } finally {
      setRolling(false);
    }
  }

  return (
    <Modal
      open={Boolean(rule)}
      title={`版本历史 · ${rule?.name ?? ''}`}
      description="每次保存都会生成版本快照；回滚会以所选版本更新规则并生成一个新版本。"
      width="max-w-[640px]"
      onClose={onClose}
      footer={
        <button className="btn btn-ghost" onClick={onClose}>
          关闭
        </button>
      }
    >
      {error ? (
        <p className="text-[12px] text-coral-600">加载失败：{error.message}</p>
      ) : isLoading ? (
        <p className="text-[12px] text-slate-400">正在加载版本…</p>
      ) : (data?.length ?? 0) === 0 ? (
        <p className="py-6 text-center text-[12px] text-slate-400">暂无版本记录</p>
      ) : (
        <div className="max-h-[420px] divide-y divide-mist-100 overflow-y-auto">
          {data?.map((version, index) => (
            <div
              key={version.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5"
            >
              <div>
                <div className="flex items-center gap-2 text-[12px] text-ink-900">
                  <Badge tone={index === 0 ? 'teal' : 'slate'}>v{version.version}</Badge>
                  <span>{version.snapshot.name || '未命名规则'}</span>
                </div>
                <div className="data-num mt-0.5 text-[11px] text-slate-400">
                  {version.createdAt}
                </div>
              </div>
              {confirmId === version.id ? (
                <div className="flex items-center gap-1">
                  <button
                    className="btn btn-primary h-7"
                    onClick={() => void rollback(version.id)}
                    disabled={rolling}
                  >
                    {rolling ? '回滚中…' : '确认回滚'}
                  </button>
                  <button className="btn btn-ghost h-7" onClick={() => setConfirmId(null)}>
                    取消
                  </button>
                </div>
              ) : (
                <button
                  className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50 disabled:text-slate-300"
                  onClick={() => setConfirmId(version.id)}
                  disabled={index === 0}
                  title={index === 0 ? '当前版本' : '回滚到此版本'}
                >
                  {index === 0 ? '当前版本' : '回滚'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function RuleStatsModal({ rule, onClose }: { rule: AlarmRuleItem | null; onClose: () => void }) {
  const { data, isLoading, error } = useSWR<RuleStats>(
    rule ? `/alarm-rules/${rule.id}/stats` : null,
    fetcher,
  );
  const trend = data?.executionsTrend ?? [];
  const max = Math.max(1, ...trend.map((point) => point.total));

  return (
    <Modal
      open={Boolean(rule)}
      title={`执行指标 · ${rule?.name ?? ''}`}
      description="命中次数、近 7 天执行趋势与动作成功/失败统计（基于最近 500 条执行记录）。"
      width="max-w-[640px]"
      onClose={onClose}
      footer={
        <button className="btn btn-ghost" onClick={onClose}>
          关闭
        </button>
      }
    >
      {error ? (
        <p className="text-[12px] text-coral-600">加载失败：{error.message}</p>
      ) : isLoading ? (
        <p className="text-[12px] text-slate-400">正在加载指标…</p>
      ) : data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xs border border-mist-200 px-3 py-2">
              <div className="text-[11px] text-slate-400">命中次数</div>
              <div className="data-num mt-1 text-[18px] font-medium text-ink-900">
                {data.hitCount}
              </div>
            </div>
            <div className="rounded-xs border border-mist-200 px-3 py-2">
              <div className="text-[11px] text-slate-400">执行记录</div>
              <div className="data-num mt-1 text-[18px] font-medium text-ink-900">
                {data.totalExecutions}
              </div>
            </div>
            <div className="rounded-xs border border-mist-200 px-3 py-2">
              <div className="text-[11px] text-slate-400">最近触发</div>
              <div className="mt-1.5 text-[12px] text-ink-900">{data.lastTriggeredAt ?? '—'}</div>
            </div>
          </div>

          <div>
            <div className="mb-2 text-[12px] text-slate-600">近 7 天执行次数</div>
            <div className="flex items-end gap-1.5">
              {trend.map((point) => (
                <div
                  key={point.date}
                  className="group flex flex-1 flex-col items-center gap-1"
                  title={`${point.date}：${point.total} 次`}
                >
                  <div className="flex h-16 w-full items-end">
                    <div
                      className="w-full rounded-t-[2px] bg-teal-500/75 group-hover:bg-teal-600"
                      style={{
                        height: `${
                          point.total === 0 ? 2 : Math.max(8, Math.round((point.total / max) * 100))
                        }%`,
                      }}
                    />
                  </div>
                  <span className="text-[10px] text-slate-400">{point.date.slice(5)}</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 text-[12px] text-slate-600">动作成功 / 失败 / 跳过</div>
            {data.actionStats.length === 0 ? (
              <p className="text-[12px] text-slate-400">暂无动作执行数据</p>
            ) : (
              <table className="hairline-table">
                <thead>
                  <tr>
                    <th>动作</th>
                    <th>成功</th>
                    <th>失败</th>
                    <th>跳过</th>
                  </tr>
                </thead>
                <tbody>
                  {data.actionStats.map((stat) => (
                    <tr key={stat.type}>
                      <td className="text-[12px]">{actionLabel[stat.type] ?? stat.type}</td>
                      <td className="data-num text-[12px] text-teal-700">{stat.ok}</td>
                      <td className="data-num text-[12px] text-coral-600">{stat.fail}</td>
                      <td className="data-num text-[12px] text-slate-400">{stat.skipped}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

export function AlarmRulesPage() {
  const canManage = usePermission()('alarm:manage');
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [ruleType, setRuleType] = useState('');
  const [enabled, setEnabled] = useState('');

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (keyword) query.set('keyword', keyword);
  if (ruleType) query.set('ruleType', ruleType);
  if (enabled) query.set('enabled', enabled);

  const { data, isLoading, error, mutate } = useSWR<Paginated<AlarmRuleItem>>(
    `/alarm-rules?${query.toString()}`,
    fetcher,
  );
  const { data: productsData } = useSWR<Paginated<ProductDetail>>(
    '/products?page=1&pageSize=200',
    fetcher,
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AlarmRuleItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AlarmRuleItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [testTarget, setTestTarget] = useState<AlarmRuleItem | null>(null);
  const [executionsTarget, setExecutionsTarget] = useState<AlarmRuleItem | null>(null);
  const [versionsTarget, setVersionsTarget] = useState<AlarmRuleItem | null>(null);
  const [statsTarget, setStatsTarget] = useState<AlarmRuleItem | null>(null);

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setKeyword(searchInput.trim());
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/alarm-rules/${deleteTarget.id}`, { method: 'DELETE' });
      toast('规则已删除');
      setDeleteTarget(null);
      void mutate();
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '删除失败', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-[12px] text-slate-400">
            <Link to="/alarms" className="hover:text-slate-600">
              告警中心
            </Link>
            <span>/</span>
            <span>告警规则</span>
          </div>
          <h1 className="mt-1.5 text-[20px] font-semibold tracking-tight text-ink-900">告警规则</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            阈值、事件与离线三类规则，命中后自动收敛到告警台账。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/alarms" className="btn btn-ghost">
            <ArrowLeft size={14} />
            返回台账
          </Link>
          {canManage && (
            <Link to="/alarms/designer" className="btn btn-ghost">
              可视化编排
            </Link>
          )}
          {canManage && (
            <button
              className="btn btn-primary"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus size={14} />
              新建规则
            </button>
          )}
        </div>
      </div>

      <div className="panel">
        <div className="flex flex-wrap items-center gap-2 border-b border-mist-200 px-4 py-3">
          <form className="flex items-center gap-2" onSubmit={submitSearch}>
            <div className="relative">
              <Search
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                className="input h-8 w-[220px] pl-8"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="搜索规则名称"
                aria-label="搜索告警规则"
              />
            </div>
            <button className="btn btn-ghost h-8" type="submit">
              搜索
            </button>
          </form>
          <select
            className="input h-8 w-[120px]"
            value={ruleType}
            onChange={(event) => {
              setRuleType(event.target.value);
              setPage(1);
            }}
            aria-label="筛选规则类型"
          >
            <option value="">全部类型</option>
            <option value="threshold">阈值</option>
            <option value="event">事件</option>
            <option value="offline">离线</option>
          </select>
          <select
            className="input h-8 w-[120px]"
            value={enabled}
            onChange={(event) => {
              setEnabled(event.target.value);
              setPage(1);
            }}
            aria-label="筛选规则状态"
          >
            <option value="">全部状态</option>
            <option value="1">启用</option>
            <option value="0">停用</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>规则</th>
                <th>类型</th>
                <th>级别</th>
                <th>作用范围</th>
                <th>触发条件</th>
                <th>动作</th>
                <th>状态</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    正在加载规则…
                  </td>
                </tr>
              )}
              {error && !isLoading && (
                <tr>
                  <td colSpan={8}>
                    <div className="flex items-center justify-center gap-3 py-10 text-[12px] text-coral-600">
                      规则加载失败：{error.message}
                      <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
                        重试
                      </button>
                    </div>
                  </td>
                </tr>
              )}
              {!isLoading && !error && (data?.list.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={8}>
                    <EmptyState
                      icon={<BellRing size={16} />}
                      title="暂无告警规则"
                      description="创建阈值、事件或离线规则，设备异常时自动生成告警。"
                      action={
                        canManage ? (
                          <button
                            className="btn btn-primary"
                            onClick={() => {
                              setEditing(null);
                              setFormOpen(true);
                            }}
                          >
                            <Plus size={14} />
                            新建规则
                          </button>
                        ) : undefined
                      }
                    />
                  </td>
                </tr>
              )}
              {data?.list.map((rule) => (
                <tr key={rule.id}>
                  <td>
                    <div className="text-[13px] font-medium text-ink-900">{rule.name}</div>
                    <div className="text-[11px] text-slate-400">{rule.description ?? '—'}</div>
                  </td>
                  <td>
                    <Badge tone={typeMeta[rule.ruleType]?.tone ?? 'slate'}>
                      {typeMeta[rule.ruleType]?.label ?? rule.ruleType}
                    </Badge>
                  </td>
                  <td>
                    <Badge tone={levelMeta[rule.level]?.tone ?? 'slate'}>
                      {levelMeta[rule.level]?.label ?? rule.level}
                    </Badge>
                  </td>
                  <td className="text-[12px] text-slate-600">
                    {rule.productName ?? '全部产品'}
                    {rule.deviceName ? ` / ${rule.deviceName}` : ''}
                  </td>
                  <td className="font-mono text-[12px] text-slate-600">{conditionText(rule)}</td>
                  <td className="text-[12px] text-slate-600">{actionText(rule)}</td>
                  <td>
                    <Badge tone={rule.enabled ? 'teal' : 'slate'}>
                      {rule.enabled ? '已启用' : '已停用'}
                    </Badge>
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      <button
                        className="rounded-xs px-2 py-1 text-[12px] text-slate-600 hover:bg-mist-50"
                        onClick={() => setTestTarget(rule)}
                      >
                        测试
                      </button>
                      <button
                        className="rounded-xs px-2 py-1 text-[12px] text-slate-600 hover:bg-mist-50"
                        onClick={() => setExecutionsTarget(rule)}
                      >
                        记录
                      </button>
                      <button
                        className="rounded-xs px-2 py-1 text-[12px] text-slate-600 hover:bg-mist-50"
                        onClick={() => setVersionsTarget(rule)}
                      >
                        版本
                      </button>
                      <button
                        className="rounded-xs px-2 py-1 text-[12px] text-slate-600 hover:bg-mist-50"
                        onClick={() => setStatsTarget(rule)}
                      >
                        指标
                      </button>
                      {canManage && (
                        <>
                          <Link
                            to={`/alarms/designer?ruleId=${rule.id}`}
                            className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                          >
                            编排
                          </Link>
                          <button
                            className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                            onClick={() => {
                              setEditing(rule);
                              setFormOpen(true);
                            }}
                          >
                            编辑
                          </button>
                          <button
                            className="rounded-xs px-2 py-1 text-[12px] text-coral-600 hover:bg-mist-50"
                            onClick={() => setDeleteTarget(rule)}
                          >
                            删除
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Pagination page={page} pageSize={PAGE_SIZE} total={data?.total ?? 0} onChange={setPage} />
      </div>

      <RuleFormModal
        open={formOpen}
        rule={editing}
        products={productsData?.list ?? []}
        onClose={() => setFormOpen(false)}
        onSaved={() => void mutate()}
      />

      <RuleTestModal rule={testTarget} onClose={() => setTestTarget(null)} />
      <RuleExecutionsModal rule={executionsTarget} onClose={() => setExecutionsTarget(null)} />
      <RuleVersionsModal
        rule={versionsTarget}
        onClose={() => setVersionsTarget(null)}
        onRolledBack={() => void mutate()}
      />
      <RuleStatsModal rule={statsTarget} onClose={() => setStatsTarget(null)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除告警规则"
        description={`确认删除「${deleteTarget?.name}」吗？历史告警记录会保留。`}
        confirmText="删除"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
