import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Plug, Plus, Server, Trash2, Wrench } from 'lucide-react';
import type { AiMcpServerInput, AiMcpServerItem, AiMcpTransport } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

interface McpForm {
  name: string;
  transport: AiMcpTransport;
  url: string;
  apiKey: string;
  headers: string;
  enabled: boolean;
}

function emptyForm(): McpForm {
  return {
    name: '',
    transport: 'http',
    url: '',
    apiKey: '',
    headers: '',
    enabled: true,
  };
}

function McpModal({
  open,
  server,
  onClose,
  onSaved,
}: {
  open: boolean;
  server: AiMcpServerItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<McpForm>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(
      server
        ? {
            name: server.name,
            transport: server.transport,
            url: server.url,
            apiKey: '',
            headers: Object.keys(server.headers).length
              ? JSON.stringify(server.headers, null, 2)
              : '',
            enabled: server.enabled,
          }
        : emptyForm(),
    );
  }, [open, server]);

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    let headers: Record<string, string> = {};
    if (form.headers.trim()) {
      try {
        const parsed = JSON.parse(form.headers) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('headers 必须是对象');
        }
        headers = Object.fromEntries(
          Object.entries(parsed).map(([key, value]) => [key, String(value)]),
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'headers JSON 不正确');
        return;
      }
    }
    setSubmitting(true);
    setError(null);
    try {
      const body: AiMcpServerInput = {
        name: form.name.trim(),
        transport: form.transport,
        url: form.url.trim(),
        apiKey: form.apiKey.trim() || undefined,
        headers,
        enabled: form.enabled,
      };
      if (server) {
        await apiRequest(`/ai/mcp-servers/${server.id}`, { method: 'PUT', body });
        toast('MCP 服务器已更新');
      } else {
        await apiRequest('/ai/mcp-servers', { method: 'POST', body });
        toast('MCP 服务器已创建');
      }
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
      title={server ? `编辑 MCP · ${server.name}` : '新增 MCP 服务器'}
      description="支持远程 SSE / Streamable HTTP MCP 服务；API Key 与自定义 Headers 加密保存。为保证安全，不执行本地 stdio 命令。"
      width="max-w-[600px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button className="btn btn-primary" form="mcp-form" type="submit" disabled={submitting}>
            {submitting ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <form id="mcp-form" className="space-y-3.5" onSubmit={submit}>
        <div className="grid grid-cols-[1fr_160px] gap-3">
          <div>
            <label className="label">名称</label>
            <input
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="如：内部工具 MCP"
              required
            />
          </div>
          <div>
            <label className="label">传输方式</label>
            <select
              className="input"
              value={form.transport}
              onChange={(event) =>
                setForm({ ...form, transport: event.target.value as AiMcpTransport })
              }
            >
              <option value="http">Streamable HTTP</option>
              <option value="sse">SSE</option>
            </select>
          </div>
        </div>
        <div>
          <label className="label">服务 URL</label>
          <input
            className="input font-mono text-[12px]"
            value={form.url}
            onChange={(event) => setForm({ ...form, url: event.target.value })}
            placeholder="https://mcp.example.com/mcp"
            required
          />
        </div>
        <div>
          <label className="label">API Key（可选）</label>
          <input
            className="input font-mono text-[12px]"
            type="password"
            value={form.apiKey}
            onChange={(event) => setForm({ ...form, apiKey: event.target.value })}
            placeholder={
              server?.apiKeyMasked ? `已保存 ${server.apiKeyMasked}，留空不修改` : 'Bearer Token'
            }
          />
        </div>
        <div>
          <label className="label">自定义 Headers（JSON，可选）</label>
          <textarea
            className="input h-[90px] resize-y py-2 font-mono text-[11px]"
            value={form.headers}
            onChange={(event) => setForm({ ...form, headers: event.target.value })}
            placeholder={'{\n  "X-API-Version": "1"\n}'}
            spellCheck={false}
          />
        </div>
        <label className="flex items-center gap-2 text-[12px] text-slate-600">
          <input
            type="checkbox"
            className="accent-teal-600"
            checked={form.enabled}
            onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
          />
          启用该 MCP 服务器
        </label>
        {error && (
          <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}

function McpToolsModal({
  server,
  onClose,
}: {
  server: AiMcpServerItem | null;
  onClose: () => void;
}) {
  const { data, error, isLoading } = useSWR<
    Array<{ name: string; description: string; inputSchema: Record<string, unknown> }>
  >(server ? `/ai/mcp-servers/${server.id}/tools` : null, fetcher);

  return (
    <Modal
      open={server !== null}
      title={`MCP 工具 · ${server?.name ?? ''}`}
      description="测试连接并列出远端 MCP 提供的工具；Agent 使用 MCP 工具时默认需要人工确认。"
      width="max-w-[680px]"
      onClose={onClose}
      footer={
        <button className="btn btn-ghost" onClick={onClose}>
          关闭
        </button>
      }
    >
      {error ? (
        <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
          连接失败：{error.message}
        </div>
      ) : isLoading ? (
        <div className="py-10 text-center text-[12px] text-slate-400">
          正在连接 MCP 服务器（最长 15 秒）…
        </div>
      ) : (data?.length ?? 0) === 0 ? (
        <div className="py-10 text-center text-[12px] text-slate-400">服务器未返回工具</div>
      ) : (
        <ul className="max-h-[420px] divide-y divide-mist-100 overflow-y-auto rounded-xs border border-mist-200">
          {data!.map((tool) => (
            <li key={tool.name} className="px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Wrench size={12} className="text-slate-400" />
                <span className="font-mono text-[12px] text-ink-900">{tool.name}</span>
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                {tool.description}
              </p>
              <pre className="mt-1 max-h-[100px] overflow-auto font-mono text-[10px] text-slate-400">
                {JSON.stringify(tool.inputSchema, null, 2)}
              </pre>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export function McpPanel() {
  const { data, isLoading, error, mutate } = useSWR<AiMcpServerItem[]>('/ai/mcp-servers', fetcher);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AiMcpServerItem | null>(null);
  const [testing, setTesting] = useState<AiMcpServerItem | null>(null);
  const [deleting, setDeleting] = useState<AiMcpServerItem | null>(null);
  const [removing, setRemoving] = useState(false);

  async function remove(): Promise<void> {
    if (!deleting) return;
    setRemoving(true);
    try {
      await apiRequest(`/ai/mcp-servers/${deleting.id}`, { method: 'DELETE' });
      toast('MCP 服务器已删除');
      setDeleting(null);
      void mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '删除失败', 'error');
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[12px] text-slate-500">
          接入远程 MCP 服务，把其工具暴露给 Agent；工具调用默认按高风险处理并需要确认。
        </p>
        <button
          className="btn btn-primary h-8"
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
        >
          <Plus size={14} />
          新增 MCP
        </button>
      </div>

      {error ? (
        <div className="panel px-4 py-6 text-center text-[12px] text-coral-600">
          MCP 加载失败：{error.message}
        </div>
      ) : isLoading && !data ? (
        <div className="panel px-4 py-10 text-center text-[12px] text-slate-400">正在加载 MCP…</div>
      ) : (data?.length ?? 0) === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Plug size={16} />}
            title="还没有 MCP 服务器"
            description="添加远程 SSE / Streamable HTTP MCP 服务，即可在 Agent 中使用其工具。"
            action={
              <button
                className="btn btn-primary"
                onClick={() => {
                  setEditing(null);
                  setOpen(true);
                }}
              >
                <Plus size={14} />
                新增 MCP
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data!.map((server) => (
            <div key={server.id} className="panel flex flex-col p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-mist-200 bg-mist-50 text-ink-700">
                  <Server size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[14px] font-semibold text-ink-900">
                      {server.name}
                    </span>
                    <Badge tone="blue">{server.transport.toUpperCase()}</Badge>
                    {!server.enabled && <Badge tone="slate">停用</Badge>}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10.5px] text-slate-400">
                    {server.url}
                  </div>
                  <div className="mt-1 text-[10.5px] text-slate-400">
                    Key {server.apiKeyMasked ?? '—'} · Headers {Object.keys(server.headers).length}
                  </div>
                </div>
              </div>
              <div className="mt-auto flex items-center justify-end gap-1 border-t border-mist-100 pt-2">
                <button
                  className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                  onClick={() => setTesting(server)}
                >
                  <Wrench size={12} className="mr-1 inline" />
                  测试工具
                </button>
                <button
                  className="rounded-xs px-2 py-1 text-[12px] text-slate-600 hover:bg-mist-50"
                  onClick={() => {
                    setEditing(server);
                    setOpen(true);
                  }}
                >
                  编辑
                </button>
                <button
                  className="rounded-xs p-1.5 text-slate-400 hover:bg-coral-100/40 hover:text-coral-600"
                  onClick={() => setDeleting(server)}
                  aria-label="删除 MCP"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <McpModal
        open={open}
        server={editing}
        onClose={() => setOpen(false)}
        onSaved={() => void mutate()}
      />
      <McpToolsModal server={testing} onClose={() => setTesting(null)} />
      <ConfirmDialog
        open={deleting !== null}
        title="删除 MCP 服务器"
        description={`确认删除「${deleting?.name ?? ''}」？使用它的 Agent 将不再加载对应工具。`}
        confirmText="删除"
        danger
        loading={removing}
        onConfirm={() => void remove()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
