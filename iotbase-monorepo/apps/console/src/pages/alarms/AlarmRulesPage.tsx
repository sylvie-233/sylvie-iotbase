import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import useSWR from 'swr';
import { ArrowLeft, BellRing, Plus, Search } from 'lucide-react';
import type {
  AlarmLevel,
  AlarmRuleItem,
  AlarmRuleType,
  DeviceItem,
  Paginated,
  ProductDetail,
  ThingModel,
} from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';

const PAGE_SIZE = 20;

const levelMeta: Record<AlarmLevel, { label: string; tone: 'coral' | 'amber' | 'blue' | 'slate' }> = {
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
};

function conditionText(rule: AlarmRuleItem): string {
  if (rule.ruleType === 'threshold') {
    return `${rule.identifier} ${rule.operator} ${rule.threshold}`;
  }
  if (rule.ruleType === 'event') {
    return `事件 ${rule.identifier}${rule.eventLevelFilter ? `（${rule.eventLevelFilter}）` : ''}`;
  }
  return '设备离线即触发';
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

  const productId = Number(form.productId) || null;
  const needsModel = form.ruleType !== 'offline' && productId !== null;

  const { data: devicesData } = useSWR<Paginated<DeviceItem>>(
    open && productId ? `/devices?productId=${productId}&pageSize=200` : null,
    fetcher,
  );
  const { data: model } = useSWR<ThingModel>(
    open && needsModel ? `/products/${productId}/thing-model` : null,
    fetcher,
  );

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
    if (!open) return;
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

    const body = {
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
      silenceMinutes:
        form.silenceMinutes === '' ? 5 : Number(form.silenceMinutes),
      description: form.description || null,
    };

    setSubmitting(true);
    try {
      if (rule) {
        await apiRequest(`/alarm-rules/${rule.id}`, { method: 'PUT', body });
        toast('规则已更新');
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
      width="max-w-[620px]"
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
              onChange={(event) =>
                setForm({ ...form, level: event.target.value as AlarmLevel })
              }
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

        {error && (
          <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            {error}
          </div>
        )}
      </form>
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

  const { data, isLoading, mutate } = useSWR<Paginated<AlarmRuleItem>>(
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
      <div className="flex items-end justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-[12px] text-slate-400">
            <Link to="/alarms" className="hover:text-slate-600">
              告警中心
            </Link>
            <span>/</span>
            <span>告警规则</span>
          </div>
          <h1 className="mt-1.5 text-[20px] font-semibold tracking-tight text-ink-900">
            告警规则
          </h1>
          <p className="mt-1 text-[13px] text-slate-600">
            阈值、事件与离线三类规则，命中后自动收敛到告警台账。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/alarms" className="btn btn-ghost">
            <ArrowLeft size={14} />
            返回台账
          </Link>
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
                <th>状态</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    正在加载规则…
                  </td>
                </tr>
              )}
              {!isLoading && (data?.list.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={7}>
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
                    <div className="text-[11px] text-slate-400">
                      {rule.description ?? '—'}
                    </div>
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
                  <td className="font-mono text-[12px] text-slate-600">
                    {conditionText(rule)}
                  </td>
                  <td>
                    <Badge tone={rule.enabled ? 'teal' : 'slate'}>
                      {rule.enabled ? '已启用' : '已停用'}
                    </Badge>
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      {canManage && (
                        <>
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

        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={data?.total ?? 0}
          onChange={setPage}
        />
      </div>

      <RuleFormModal
        open={formOpen}
        rule={editing}
        products={productsData?.list ?? []}
        onClose={() => setFormOpen(false)}
        onSaved={() => void mutate()}
      />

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
