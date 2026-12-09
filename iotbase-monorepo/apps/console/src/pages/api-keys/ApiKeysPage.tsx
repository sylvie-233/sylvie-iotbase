import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Copy, KeyRound, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import type { ApiKeyCreateInput, ApiKeyItem, ApiKeyScope } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';
import { clsx } from 'clsx';

const SCOPE_LABELS: Record<ApiKeyScope, string> = {
  'dashboard:view': '查看平台概览',
  'product:view': '查看产品与物模型',
  'device:view': '查看设备',
  'device:command': '下发设备指令',
  'telemetry:view': '查看遥测',
  'telemetry:import': '导入遥测',
  'alarm:view': '查看告警',
  'alarm:manage': '确认 / 清除告警',
  'scene:view': '查看数字孪生',
  'scene:manage': '编辑数字孪生',
  'ota:view': '查看固件升级',
  'report:view': '查看运营报表',
  'webhook:view': '查看 Webhook',
  'resource:view': '查看资源库',
};

const SCOPE_GROUPS: Array<{ label: string; scopes: ApiKeyScope[] }> = [
  {
    label: '只读查询',
    scopes: [
      'dashboard:view',
      'product:view',
      'device:view',
      'telemetry:view',
      'alarm:view',
      'scene:view',
      'ota:view',
      'report:view',
      'webhook:view',
      'resource:view',
    ],
  },
  {
    label: '设备运维',
    scopes: ['device:command', 'telemetry:import', 'alarm:manage', 'scene:manage'],
  },
];

const MINUTE_OPTIONS = [
  { value: '0', label: '不限 / 分钟' },
  { value: '60', label: '60 次 / 分钟' },
  { value: '300', label: '300 次 / 分钟' },
  { value: '1200', label: '1200 次 / 分钟' },
];

const DAY_OPTIONS = [
  { value: '0', label: '不限 / 日' },
  { value: '1000', label: '1000 次 / 日' },
  { value: '10000', label: '10000 次 / 日' },
  { value: '100000', label: '100000 次 / 日' },
];

function quotaText(item: ApiKeyItem): string {
  const minute = item.ratePerMinute > 0 ? `${item.ratePerMinute}/分钟` : '不限/分钟';
  const day = item.ratePerDay > 0 ? `${item.ratePerDay}/日` : '不限/日';
  return `${minute} · ${day}`;
}

function CreateKeyModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (item: ApiKeyItem, key: string) => void;
}) {
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<ApiKeyScope[]>(SCOPE_GROUPS[0]!.scopes);
  const [ratePerMinute, setRatePerMinute] = useState('60');
  const [ratePerDay, setRatePerDay] = useState('10000');
  const [expiresInDays, setExpiresInDays] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setScopes(SCOPE_GROUPS[0]!.scopes);
    setRatePerMinute('60');
    setRatePerDay('10000');
    setExpiresInDays('0');
    setError(null);
  }, [open]);

  function toggleScope(scope: ApiKeyScope): void {
    setScopes((current) =>
      current.includes(scope) ? current.filter((item) => item !== scope) : [...current, scope],
    );
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (scopes.length === 0) {
      setError('请至少选择一个权限范围');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await apiRequest<{ item: ApiKeyItem; key: string }>('/api-keys', {
        method: 'POST',
        body: {
          name: name.trim(),
          scopes,
          ratePerMinute: Number(ratePerMinute) || 0,
          ratePerDay: Number(ratePerDay) || 0,
          expiresInDays: Number(expiresInDays) || 0,
        } satisfies ApiKeyCreateInput,
      });
      onCreated(result.item, result.key);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '创建失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="创建开放 API Key"
      description="外部系统用该 Key 调用 REST API；明文只在创建时显示一次。"
      width="max-w-[720px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="open-api-key-form"
            type="submit"
            disabled={submitting}
          >
            {submitting ? '创建中…' : '创建 Key'}
          </button>
        </>
      }
    >
      <form id="open-api-key-form" className="space-y-3.5" onSubmit={submit}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">名称</label>
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="如：MES 系统集成"
              maxLength={64}
              required
            />
          </div>
          <div>
            <label className="label">有效期</label>
            <select
              className="input"
              value={expiresInDays}
              onChange={(event) => setExpiresInDays(event.target.value)}
            >
              <option value="0">永久有效</option>
              <option value="7">7 天</option>
              <option value="30">30 天</option>
              <option value="90">90 天</option>
              <option value="365">365 天</option>
            </select>
          </div>
        </div>

        <div>
          <label className="label">权限范围</label>
          <div className="space-y-2 rounded-xs border border-mist-200 p-3">
            {SCOPE_GROUPS.map((group) => (
              <div key={group.label}>
                <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-500">
                  {group.label}
                  <button
                    type="button"
                    className="text-teal-700 hover:text-teal-600"
                    onClick={() =>
                      setScopes((current) => [...new Set([...current, ...group.scopes])])
                    }
                  >
                    全选
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {group.scopes.map((scope) => (
                    <label
                      key={scope}
                      className={clsx(
                        'flex cursor-pointer items-center gap-2 rounded-xs border px-2 py-1.5 text-[11.5px]',
                        scopes.includes(scope)
                          ? 'border-teal-300 bg-teal-50 text-teal-700'
                          : 'border-mist-200 text-slate-600',
                      )}
                    >
                      <input
                        type="checkbox"
                        className="checkbox"
                        checked={scopes.includes(scope)}
                        onChange={() => toggleScope(scope)}
                      />
                      <span className="truncate">{SCOPE_LABELS[scope]}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            只授予外部系统真正需要的权限；没有对应权限的接口会返回 403。
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">每分钟调用上限</label>
            <select
              className="input"
              value={ratePerMinute}
              onChange={(event) => setRatePerMinute(event.target.value)}
            >
              {MINUTE_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">每日调用上限</label>
            <select
              className="input"
              value={ratePerDay}
              onChange={(event) => setRatePerDay(event.target.value)}
            >
              {DAY_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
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

function CreatedKeyModal({
  result,
  onClose,
}: {
  result: { item: ApiKeyItem; key: string } | null;
  onClose: () => void;
}) {
  const endpoint = `${window.location.origin}/api/devices`;

  return (
    <Modal
      open={result !== null}
      title="API Key 已创建"
      description="请立即复制并妥善保存，关闭后将无法再次查看明文。"
      dismissible={false}
      onClose={onClose}
      footer={
        <button className="btn btn-primary" onClick={onClose}>
          我已保存
        </button>
      }
    >
      <div className="space-y-3">
        <div className="rounded-xs border border-amber-100 bg-amber-100/40 px-3 py-2 text-[12px] text-amber-700">
          该 Key 仅显示一次；如果丢失请撤销后重新创建。
        </div>
        <pre className="break-all rounded-xs bg-mist-50 px-3 py-2 font-mono text-[12px] text-ink-900">
          {result?.key}
        </pre>
        <button
          className="btn btn-ghost h-8"
          onClick={() => {
            if (!result) return;
            void navigator.clipboard
              .writeText(result.key)
              .then(() => toast('API Key 已复制'))
              .catch(() => toast('复制失败，请手动选择复制', 'error'));
          }}
        >
          <Copy size={13} />
          复制 Key
        </button>
        <div className="rounded-xs border border-mist-200 px-3 py-2 text-[11.5px] leading-relaxed text-slate-500">
          <div className="font-medium text-ink-900">调用示例</div>
          <pre className="mt-1 overflow-auto font-mono text-[10.5px]">{`curl -H "Authorization: Bearer ${
            result?.key ?? 'iotb_ak_...'
          }" ${endpoint}`}</pre>
          <div className="mt-1">
            也支持请求头 <span className="font-mono">X-API-Key: &lt;key&gt;</span>。
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function ApiKeysPage() {
  const canManage = usePermission()('apikey:manage');
  const { data, isLoading, error, mutate } = useSWR<ApiKeyItem[]>('/api-keys', fetcher);
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<{ item: ApiKeyItem; key: string } | null>(null);
  const [deleting, setDeleting] = useState<ApiKeyItem | null>(null);
  const [removing, setRemoving] = useState(false);

  async function remove(): Promise<void> {
    if (!deleting) return;
    setRemoving(true);
    try {
      await apiRequest(`/api-keys/${deleting.id}`, { method: 'DELETE' });
      toast('API Key 已撤销');
      setDeleting(null);
      void mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '撤销失败', 'error');
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[20px] font-semibold tracking-tight text-ink-900">
            <KeyRound size={18} className="text-teal-700" />
            开放 API Key
          </h1>
          <p className="mt-1 text-[13px] text-slate-600">
            为外部系统签发 REST API 凭证，按权限范围、调用配额和有效期限制访问。
          </p>
        </div>
        {canManage && (
          <button className="btn btn-primary" onClick={() => setOpen(true)}>
            <Plus size={14} />
            创建 API Key
          </button>
        )}
      </div>

      <div className="rounded-xs border border-mist-200 bg-mist-50/60 px-4 py-3 text-[11.5px] leading-relaxed text-slate-600">
        请求头使用 <span className="font-mono">Authorization: Bearer iotb_ak_...</span> 或{' '}
        <span className="font-mono">X-API-Key: iotb_ak_...</span>，无需登录 JWT。 Key 只保存 SHA-256
        哈希；超出每分钟 / 每日配额会返回 <span className="font-mono">429</span>。
      </div>

      {error ? (
        <div className="panel flex flex-col items-center gap-2 px-4 py-12 text-center">
          <p className="text-[13px] text-coral-600">API Key 加载失败：{error.message}</p>
          <button className="btn btn-ghost" onClick={() => void mutate()}>
            重试
          </button>
        </div>
      ) : isLoading && !data ? (
        <div className="panel px-4 py-12 text-center text-[13px] text-slate-400">
          正在加载 API Key…
        </div>
      ) : (data?.length ?? 0) === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<ShieldCheck size={16} />}
            title="还没有开放 API Key"
            description="创建 Key 后，外部系统即可按授权范围调用平台 REST API。"
            action={
              canManage ? (
                <button className="btn btn-primary" onClick={() => setOpen(true)}>
                  <Plus size={14} />
                  创建 API Key
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>Key 前缀</th>
                <th>权限范围</th>
                <th>调用配额</th>
                <th>有效期</th>
                <th>最近使用</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {data!.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="flex items-center gap-2 text-[13px] text-ink-900">
                      <KeyRound size={13} className="text-slate-400" />
                      {item.name}
                    </div>
                  </td>
                  <td className="font-mono text-[11px] text-slate-500">{item.keyPrefix}…</td>
                  <td>
                    <div className="flex max-w-[280px] flex-wrap gap-1">
                      {item.scopes.slice(0, 3).map((scope) => (
                        <Badge key={scope} tone="slate">
                          {SCOPE_LABELS[scope]}
                        </Badge>
                      ))}
                      {item.scopes.length > 3 && (
                        <Badge tone="blue">+{item.scopes.length - 3}</Badge>
                      )}
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-[11px] text-slate-500">
                    {quotaText(item)}
                  </td>
                  <td className="text-[11px] text-slate-500">{item.expiresAt ?? '永久'}</td>
                  <td className="text-[11px] text-slate-500">{item.lastUsedAt ?? '—'}</td>
                  <td>
                    <div className="flex justify-end">
                      {canManage && (
                        <button
                          className="rounded-xs p-1.5 text-slate-400 hover:bg-coral-100/40 hover:text-coral-600"
                          onClick={() => setDeleting(item)}
                          aria-label={`撤销 API Key ${item.name}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <CreateKeyModal
        open={open}
        onClose={() => setOpen(false)}
        onCreated={(item, key) => {
          setCreated({ item, key });
          void mutate();
        }}
      />
      <CreatedKeyModal result={created} onClose={() => setCreated(null)} />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="撤销 API Key"
        description={`确认撤销「${deleting?.name ?? ''}」？使用该 Key 的外部系统将立即无法访问。`}
        confirmText="撤销"
        danger
        loading={removing}
        onConfirm={() => void remove()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
