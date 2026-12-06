import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Copy, KeyRound, Plug, Plus, Trash2 } from 'lucide-react';
import type { AiApiKeyCreateInput, AiApiKeyItem } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';
import { clsx } from 'clsx';

const SCOPE_GROUPS: Array<{ label: string; scopes: string[] }> = [
  {
    label: '只读（推荐）',
    scopes: ['product:view', 'device:view', 'telemetry:view', 'alarm:view', 'scene:view'],
  },
  { label: '设备运维', scopes: ['device:command'] },
  { label: '告警管理', scopes: ['alarm:manage'] },
];

function endpointUrl(): string {
  return `${window.location.origin}/api/mcp`;
}

function CreateKeyModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (item: AiApiKeyItem, key: string) => void;
}) {
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<string[]>(SCOPE_GROUPS[0]!.scopes);
  const [expiresInDays, setExpiresInDays] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setScopes(SCOPE_GROUPS[0]!.scopes);
    setExpiresInDays('0');
    setError(null);
  }, [open]);

  function toggleScope(scope: string): void {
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
      const result = await apiRequest<{ item: AiApiKeyItem; key: string }>('/ai/api-keys', {
        method: 'POST',
        body: {
          name: name.trim(),
          scopes,
          expiresInDays: Number(expiresInDays) || 0,
        } satisfies AiApiKeyCreateInput,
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
      title="创建 MCP API Key"
      description="外部 MCP 客户端通过该 Key 访问 /api/mcp；明文只在创建时显示一次。"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="api-key-form"
            type="submit"
            disabled={submitting}
          >
            {submitting ? '创建中…' : '创建并生成 Key'}
          </button>
        </>
      }
    >
      <form id="api-key-form" className="space-y-3.5" onSubmit={submit}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">名称</label>
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="如：运维 MCP 客户端"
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
          <label className="label">权限范围（工具按权限过滤）</label>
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
                <div className="flex flex-wrap gap-2">
                  {group.scopes.map((scope) => (
                    <label
                      key={scope}
                      className={clsx(
                        'flex cursor-pointer items-center gap-1 rounded-xs border px-2 py-1 text-[11px]',
                        scopes.includes(scope)
                          ? 'border-teal-300 bg-teal-50 text-teal-700'
                          : 'border-mist-200 text-slate-600',
                      )}
                    >
                      <input
                        type="checkbox"
                        className="accent-teal-600"
                        checked={scopes.includes(scope)}
                        onChange={() => toggleScope(scope)}
                      />
                      <span className="font-mono">{scope}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            没有对应权限点的工具不会出现在 tools/list 中；调用时也会再次校验。
          </p>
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
  result: { item: AiApiKeyItem; key: string } | null;
  onClose: () => void;
}) {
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
        <div className="rounded-xs border border-amber-200 bg-amber-100/40 px-3 py-2 text-[12px] text-amber-700">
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
          <div className="font-medium text-ink-900">MCP 客户端配置</div>
          <pre className="mt-1 overflow-auto font-mono text-[10.5px]">
            {`{
  "mcpServers": {
    "iotbase": {
      "type": "http",
      "url": "${endpointUrl()}",
      "headers": {
        "Authorization": "Bearer ${result?.key ?? 'iotb_sk_...'}"
      }
    }
  }
}`}
          </pre>
        </div>
      </div>
    </Modal>
  );
}

export function OpenMcpPanel() {
  const { data, isLoading, error, mutate } = useSWR<AiApiKeyItem[]>('/ai/api-keys', fetcher);
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<{ item: AiApiKeyItem; key: string } | null>(null);
  const [deleting, setDeleting] = useState<AiApiKeyItem | null>(null);
  const [removing, setRemoving] = useState(false);

  async function remove(): Promise<void> {
    if (!deleting) return;
    setRemoving(true);
    try {
      await apiRequest(`/ai/api-keys/${deleting.id}`, { method: 'DELETE' });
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
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="text-[12px] leading-relaxed text-slate-500">
          <p>把 IoTBase 内置工具作为 MCP Server 开放给外部 AI 客户端。</p>
          <p className="mt-0.5">
            端点 <span className="font-mono text-ink-900">{endpointUrl()}</span> · 传输 Streamable
            HTTP · 鉴权 <span className="font-mono">Authorization: Bearer &lt;key&gt;</span>
          </p>
        </div>
        <button className="btn btn-primary h-8" onClick={() => setOpen(true)}>
          <Plus size={14} />
          创建 API Key
        </button>
      </div>

      {error ? (
        <div className="panel px-4 py-6 text-center text-[12px] text-coral-600">
          API Key 加载失败：{error.message}
        </div>
      ) : isLoading && !data ? (
        <div className="panel px-4 py-10 text-center text-[12px] text-slate-400">
          正在加载 API Key…
        </div>
      ) : (data?.length ?? 0) === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Plug size={16} />}
            title="还没有开放 MCP API Key"
            description="创建 Key 后，Claude Desktop / 其他 MCP 客户端即可连接 IoTBase 工具。"
            action={
              <button className="btn btn-primary" onClick={() => setOpen(true)}>
                <Plus size={14} />
                创建 API Key
              </button>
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
                      {item.scopes.slice(0, 4).map((scope) => (
                        <Badge key={scope} tone="slate">
                          {scope}
                        </Badge>
                      ))}
                      {item.scopes.length > 4 && (
                        <Badge tone="blue">+{item.scopes.length - 4}</Badge>
                      )}
                    </div>
                  </td>
                  <td className="text-[11px] text-slate-500">{item.expiresAt ?? '永久'}</td>
                  <td className="text-[11px] text-slate-500">{item.lastUsedAt ?? '—'}</td>
                  <td>
                    <div className="flex justify-end">
                      <button
                        className="rounded-xs p-1.5 text-slate-400 hover:bg-coral-100/40 hover:text-coral-600"
                        onClick={() => setDeleting(item)}
                        aria-label="撤销 API Key"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="rounded-xs border border-mist-200 bg-white px-4 py-3 text-[11.5px] leading-relaxed text-slate-500">
        可用工具包括产品 / 设备 / 遥测 / 告警 / 场景查询，以及设备指令与规则创建（取决于 Key
        权限）。所有调用写入 AI 审计；MCP 客户端不经过控制台 JWT。
      </div>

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
        open={deleting !== null}
        title="撤销 API Key"
        description={`确认撤销「${deleting?.name ?? ''}」？使用该 Key 的 MCP 客户端将立即无法访问。`}
        confirmText="撤销"
        danger
        loading={removing}
        onConfirm={() => void remove()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
