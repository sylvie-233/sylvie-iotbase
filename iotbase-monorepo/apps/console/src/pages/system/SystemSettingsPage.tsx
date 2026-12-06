import { useEffect, useMemo, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Plus, RotateCcw, Settings2 } from 'lucide-react';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';
import { clsx } from 'clsx';

type SettingType = 'string' | 'number' | 'boolean' | 'select' | 'json';

interface SettingOption {
  value: string;
  label: string;
}

interface SystemConfigItem {
  key: string;
  value: unknown;
  description: string | null;
  updatedAt: string;
  label: string;
  group: string;
  type: SettingType;
  defaultValue: unknown;
  options?: SettingOption[];
  min?: number;
  max?: number;
}

const GROUP_LABELS: Record<string, string> = {
  brand: '品牌与登录页',
  telemetry: '时序与保留',
  device: '设备与消息',
  feature: '功能开关',
  integration: '集成与通知',
  rate: '限流与熔断',
  advanced: '自定义配置',
};

function groupLabel(group: string): string {
  return GROUP_LABELS[group] ?? '自定义配置';
}

function toDraft(item: SystemConfigItem): string | boolean {
  if (item.type === 'boolean') return Boolean(item.value);
  if (item.type === 'json') return JSON.stringify(item.value ?? null, null, 2);
  return item.value === null || item.value === undefined ? '' : String(item.value);
}

function isDirty(item: SystemConfigItem, draft: string | boolean): boolean {
  if (item.type === 'boolean') return Boolean(draft) !== Boolean(item.value);
  if (item.type === 'json') {
    return String(draft) !== JSON.stringify(item.value ?? null, null, 2);
  }
  return String(draft) !== String(item.value ?? '');
}

function ConfigRow({ item, onSaved }: { item: SystemConfigItem; onSaved: () => void }) {
  const sourceValue = JSON.stringify(item.value);
  const [draft, setDraft] = useState<string | boolean>(() => toDraft(item));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(toDraft(item));
    setError(null);
    // item.value 序列化后作为依赖，避免 SWR 重新校验时用相同值覆盖正在编辑的草稿
  }, [item.key, item.type, sourceValue]);

  async function save(value: unknown) {
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/system/configs/${encodeURIComponent(item.key)}`, {
        method: 'PUT',
        body: { value },
      });
      toast('配置已保存');
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  }

  function handleSave() {
    if (item.type === 'number') {
      const number = Number(draft);
      if (!Number.isFinite(number)) {
        setError('请输入有效数字');
        return;
      }
      void save(number);
      return;
    }
    if (item.type === 'boolean') {
      void save(Boolean(draft));
      return;
    }
    if (item.type === 'json') {
      try {
        void save(JSON.parse(String(draft)));
      } catch {
        setError('配置值必须是合法 JSON');
      }
      return;
    }
    void save(String(draft));
  }

  const dirty = isDirty(item, draft);
  const canReset = item.defaultValue !== null && item.defaultValue !== undefined;

  return (
    <div className="flex flex-wrap items-start gap-3 px-4 py-3 hover:bg-mist-50/60">
      <div className="min-w-[200px] flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-medium text-ink-900">{item.label}</span>
          <span className="font-mono text-[10.5px] text-slate-400">{item.key}</span>
          {!item.updatedAt && <span className="text-[10.5px] text-amber-600">默认值</span>}
        </div>
        {item.description && (
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">{item.description}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {item.type === 'boolean' ? (
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(draft)}
            aria-label={item.label}
            className={clsx(
              'relative h-5 w-9 shrink-0 rounded-full transition-colors',
              draft ? 'bg-teal-600' : 'bg-mist-300',
            )}
            onClick={() => setDraft((current) => !current)}
          >
            <span
              className={clsx(
                'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-all',
                draft ? 'left-[18px]' : 'left-0.5',
              )}
            />
          </button>
        ) : item.type === 'select' ? (
          <select
            className="input h-8 w-[150px]"
            value={String(draft)}
            onChange={(event) => setDraft(event.target.value)}
          >
            {(item.options ?? []).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : item.type === 'number' ? (
          <input
            className="input h-8 w-[130px]"
            type="number"
            min={item.min}
            max={item.max}
            value={String(draft)}
            onChange={(event) => setDraft(event.target.value)}
          />
        ) : item.type === 'json' ? (
          <textarea
            className="input h-[76px] w-full max-w-[320px] resize-y py-1.5 font-mono text-[11px]"
            value={String(draft)}
            onChange={(event) => setDraft(event.target.value)}
            spellCheck={false}
          />
        ) : (
          <input
            className={clsx(
              'input h-8',
              item.key === 'alarm.webhook_url' ? 'w-full max-w-[320px]' : 'w-full max-w-[240px]',
            )}
            value={String(draft)}
            onChange={(event) => setDraft(event.target.value)}
          />
        )}

        {canReset && (
          <button
            className="rounded-xs border border-mist-200 px-2 py-1 text-[11px] text-slate-500 hover:border-mist-300 hover:text-ink-900 disabled:opacity-40"
            onClick={() => void save(item.defaultValue)}
            disabled={saving}
            title={`恢复默认值：${JSON.stringify(item.defaultValue)}`}
          >
            <RotateCcw size={11} className="mr-1 inline" />
            默认
          </button>
        )}
        <button className="btn btn-primary h-8" onClick={handleSave} disabled={!dirty || saving}>
          {saving ? '保存中…' : '保存'}
        </button>
      </div>

      {error && <div className="w-full text-right text-[11.5px] text-coral-600">{error}</div>}
    </div>
  );
}

function ConfigCreateModal({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [key, setKey] = useState('');
  const [valueText, setValueText] = useState('""');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setKey('');
    setValueText('""');
    setDescription('');
    setError(null);
  }, [open]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    let parsed: unknown;
    try {
      parsed = JSON.parse(valueText);
    } catch {
      setError('配置值必须是合法 JSON（字符串需带引号）');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest(`/system/configs/${encodeURIComponent(key)}`, {
        method: 'PUT',
        body: { value: parsed, description: description || null },
      });
      toast('配置已保存');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="新增自定义配置项"
      description="用于扩展未被注册表覆盖的参数，配置值使用 JSON 格式。"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="config-form"
            type="submit"
            disabled={submitting}
          >
            {submitting ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <form id="config-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div>
          <label className="label">配置键</label>
          <input
            className="input font-mono"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder="如：custom.feature_flag"
            required
          />
        </div>
        <div>
          <label className="label">配置值（JSON）</label>
          <textarea
            className="input h-[120px] resize-y py-2 font-mono text-[12px]"
            value={valueText}
            onChange={(event) => setValueText(event.target.value)}
            spellCheck={false}
          />
        </div>
        <div>
          <label className="label">说明</label>
          <input
            className="input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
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

export function SystemSettingsPage() {
  const canManage = usePermission()('system:manage');
  const { data, isLoading, error, mutate } = useSWR<SystemConfigItem[]>('/system/configs', fetcher);
  const [createOpen, setCreateOpen] = useState(false);

  const groups = useMemo(() => {
    const map = new Map<string, SystemConfigItem[]>();
    for (const item of data ?? []) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return [...map.entries()];
  }, [data]);

  if (!canManage) {
    return (
      <div className="panel">
        <EmptyState
          icon={<Settings2 size={16} />}
          title="没有权限"
          description="系统配置仅对拥有「系统配置」权限的角色开放。"
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">系统配置</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            维护品牌与登录页、遥测默认值、设备离线阈值、功能开关与集成参数。
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => setCreateOpen(true)}>
          <Plus size={14} />
          新增自定义配置
        </button>
      </div>

      {error ? (
        <div className="panel flex items-center justify-between gap-3 px-4 py-6 text-[12px] text-coral-600">
          <span>配置加载失败：{error.message}</span>
          <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
            重试
          </button>
        </div>
      ) : isLoading && !data ? (
        <div className="panel px-4 py-10 text-center text-[12px] text-slate-400">正在加载配置…</div>
      ) : groups.length === 0 ? (
        <div className="panel">
          <EmptyState icon={<Settings2 size={16} />} title="暂无配置项" />
        </div>
      ) : (
        groups.map(([group, items]) => (
          <section key={group} className="panel">
            <div className="panel-head">
              <div className="panel-title">{groupLabel(group)}</div>
              <span className="text-[11px] text-slate-400">{items.length} 项</span>
            </div>
            <div className="divide-y divide-mist-100">
              {items.map((item) => (
                <ConfigRow key={item.key} item={item} onSaved={() => void mutate()} />
              ))}
            </div>
          </section>
        ))
      )}

      <ConfigCreateModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={() => void mutate()}
      />
    </div>
  );
}
