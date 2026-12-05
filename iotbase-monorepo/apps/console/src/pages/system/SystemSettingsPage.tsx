import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Plus, Settings2 } from 'lucide-react';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

interface SystemConfigItem {
  key: string;
  value: unknown;
  description: string | null;
  updatedAt: string;
}

function ConfigEditModal({
  open,
  config,
  isNew,
  onClose,
  onSaved,
}: {
  open: boolean;
  config: SystemConfigItem | null;
  isNew: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [key, setKey] = useState('');
  const [valueText, setValueText] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setKey(config?.key ?? '');
    setValueText(config ? JSON.stringify(config.value, null, 2) : '""');
    setDescription(config?.description ?? '');
  }, [open, config]);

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
      title={isNew ? '新增配置项' : `编辑配置 · ${config?.key ?? ''}`}
      description="配置值使用 JSON 格式：字符串用英文双引号包裹，数字 / 布尔直接填写。"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button className="btn btn-primary" form="config-form" type="submit" disabled={submitting}>
            {submitting ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <form id="config-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div>
          <label className="label">配置键</label>
          <input
            className="input font-mono disabled:bg-mist-50 disabled:text-slate-400"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder="如：platform.name"
            disabled={!isNew}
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
  const { data, isLoading, mutate } = useSWR<SystemConfigItem[]>('/system/configs', fetcher);
  const [editing, setEditing] = useState<SystemConfigItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [open, setOpen] = useState(false);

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
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">系统配置</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            维护平台名称、时区、消息保留与设备离线判定等运行参数。
          </p>
        </div>
        <button
          className="btn btn-primary"
          onClick={() => {
            setEditing(null);
            setIsNew(true);
            setOpen(true);
          }}
        >
          <Plus size={14} />
          新增配置
        </button>
      </div>

      <div className="panel">
        <div className="overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>配置键</th>
                <th>说明</th>
                <th>当前值</th>
                <th>更新时间</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    正在加载配置…
                  </td>
                </tr>
              )}
              {!isLoading && (data?.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={5}>
                    <EmptyState icon={<Settings2 size={16} />} title="暂无配置项" />
                  </td>
                </tr>
              )}
              {data?.map((item) => (
                <tr key={item.key}>
                  <td className="font-mono text-[12px] text-ink-900">{item.key}</td>
                  <td className="text-[12px] text-slate-600">{item.description ?? '—'}</td>
                  <td>
                    <Badge tone="slate">
                      <span className="max-w-[320px] truncate font-mono">
                        {JSON.stringify(item.value)}
                      </span>
                    </Badge>
                  </td>
                  <td className="data-num text-[11px] text-slate-600">{item.updatedAt}</td>
                  <td>
                    <div className="flex justify-end">
                      <button
                        className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                        onClick={() => {
                          setEditing(item);
                          setIsNew(false);
                          setOpen(true);
                        }}
                      >
                        编辑
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ConfigEditModal
        open={open}
        config={editing}
        isNew={isNew}
        onClose={() => setOpen(false)}
        onSaved={() => void mutate()}
      />
    </div>
  );
}
