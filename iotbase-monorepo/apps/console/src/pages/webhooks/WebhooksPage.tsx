import { Fragment, useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import {
  Activity,
  BellRing,
  Edit3,
  FileClock,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Webhook,
} from 'lucide-react';
import type {
  Paginated,
  WebhookDeliveryItem,
  WebhookEvent,
  WebhookInput,
  WebhookItem,
  WebhookTestResult,
} from '@iotbase/types';
import { WEBHOOK_EVENTS } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { toast } from '@/components/ui/Toast';
import { clsx } from 'clsx';

const EVENT_LABELS: Record<WebhookEvent, string> = {
  'device.online': '设备上线',
  'device.offline': '设备离线',
  'device.event': '设备事件',
  'property.reported': '属性上报',
  'alarm.raised': '新告警',
  'alarm.cleared': '告警清除',
  'command.reply': '指令回执',
  'ota.progress': 'OTA 进度',
};

const EVENT_TONE: Record<WebhookEvent, 'teal' | 'amber' | 'coral' | 'slate' | 'blue'> = {
  'device.online': 'teal',
  'device.offline': 'slate',
  'device.event': 'blue',
  'property.reported': 'amber',
  'alarm.raised': 'coral',
  'alarm.cleared': 'teal',
  'command.reply': 'blue',
  'ota.progress': 'amber',
};

interface WebhookForm {
  name: string;
  url: string;
  secret: string;
  events: WebhookEvent[];
  enabled: boolean;
  description: string;
}

function emptyForm(): WebhookForm {
  return {
    name: '',
    url: '',
    secret: '',
    events: ['device.online', 'device.offline', 'alarm.raised', 'alarm.cleared'],
    enabled: true,
    description: '',
  };
}

function statusBadge(item: WebhookItem) {
  if (item.lastStatus === null) return <Badge tone="slate">尚未投递</Badge>;
  if (item.lastStatus >= 200 && item.lastStatus < 300) {
    return <Badge tone="teal">HTTP {item.lastStatus}</Badge>;
  }
  return <Badge tone="coral">HTTP {item.lastStatus}</Badge>;
}

function WebhookFormModal({
  open,
  webhook,
  onClose,
  onSaved,
}: {
  open: boolean;
  webhook: WebhookItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<WebhookForm>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(
      webhook
        ? {
            name: webhook.name,
            url: webhook.url,
            secret: '',
            events: webhook.events,
            enabled: webhook.enabled,
            description: webhook.description ?? '',
          }
        : emptyForm(),
    );
  }, [open, webhook]);

  function toggleEvent(event: WebhookEvent): void {
    setForm((current) => ({
      ...current,
      events: current.events.includes(event)
        ? current.events.filter((item) => item !== event)
        : [...current.events, event],
    }));
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (form.events.length === 0) {
      setError('请至少订阅一个事件');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const body: WebhookInput = {
        name: form.name.trim(),
        url: form.url.trim(),
        secret: form.secret.trim() || undefined,
        events: form.events,
        enabled: form.enabled,
        description: form.description.trim() || null,
      };
      if (webhook) {
        await apiRequest(`/webhooks/${webhook.id}`, { method: 'PUT', body });
        toast('Webhook 已更新');
      } else {
        await apiRequest('/webhooks', { method: 'POST', body });
        toast('Webhook 已创建');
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
      title={webhook ? `编辑 Webhook · ${webhook.name}` : '新建 Webhook'}
      description="平台会把订阅事件以 POST JSON 发送到该地址，并附带 HMAC 签名。"
      width="max-w-[680px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="webhook-form"
            type="submit"
            disabled={submitting}
          >
            {submitting ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <form id="webhook-form" className="space-y-3.5" onSubmit={submit}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">名称</label>
            <input
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="如：MES 系统事件订阅"
              required
              maxLength={64}
            />
          </div>
          <div>
            <label className="label">启用</label>
            <label className="flex h-8 items-center gap-2 text-[12px] text-slate-600">
              <input
                type="checkbox"
                className="checkbox"
                checked={form.enabled}
                onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
              />
              启用该 Webhook
            </label>
          </div>
        </div>

        <div>
          <label className="label">接收地址（URL）</label>
          <input
            className="input font-mono text-[12px]"
            value={form.url}
            onChange={(event) => setForm({ ...form, url: event.target.value })}
            placeholder="https://example.com/hooks/iotbase"
            required
            maxLength={512}
          />
        </div>

        <div>
          <label className="label">
            签名密钥 <span className="font-normal text-slate-400">（可选，HMAC-SHA256）</span>
          </label>
          <input
            className="input font-mono text-[12px]"
            type="password"
            value={form.secret}
            onChange={(event) => setForm({ ...form, secret: event.target.value })}
            placeholder={
              webhook
                ? webhook.secretMasked
                  ? `已配置 ${webhook.secretMasked}，留空表示保留`
                  : '留空表示不修改'
                : '留空表示不签名'
            }
            maxLength={128}
          />
          <p className="mt-1 text-[11px] text-slate-400">
            配置后，请求头会带 <span className="font-mono">X-IoTBase-Signature: sha256=...</span>
            ，接收端用相同密钥对原始请求体做 HMAC-SHA256 校验。
          </p>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="label mb-0">订阅事件</label>
            <button
              type="button"
              className="text-[11px] text-teal-700 hover:text-teal-600"
              onClick={() => setForm((current) => ({ ...current, events: [...WEBHOOK_EVENTS] }))}
            >
              全选
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 rounded-xs border border-mist-200 p-3">
            {WEBHOOK_EVENTS.map((event) => (
              <label
                key={event}
                className={clsx(
                  'flex cursor-pointer items-center gap-2 rounded-xs border px-2 py-1.5 text-[11.5px]',
                  form.events.includes(event)
                    ? 'border-teal-300 bg-teal-50 text-teal-700'
                    : 'border-mist-200 text-slate-600',
                )}
              >
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={form.events.includes(event)}
                  onChange={() => toggleEvent(event)}
                />
                <span>{EVENT_LABELS[event]}</span>
                <span className="ml-auto font-mono text-[10px] text-slate-400">{event}</span>
              </label>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            「属性上报」频率较高，订阅前请确认接收端能承受；失败会自动重试 2 次。
          </p>
        </div>

        <div>
          <label className="label">说明（可选）</label>
          <input
            className="input"
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            placeholder="用于备注接收方或用途"
            maxLength={255}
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

function DeliveriesModal({
  webhook,
  onClose,
}: {
  webhook: WebhookItem | null;
  onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [event, setEvent] = useState('');
  const [expanded, setExpanded] = useState<number | null>(null);
  const pageSize = 20;

  useEffect(() => {
    setPage(1);
    setExpanded(null);
  }, [webhook?.id, status, event]);

  const query = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  if (webhook) query.set('webhookId', String(webhook.id));
  if (status) query.set('status', status);
  if (event) query.set('event', event);

  const { data, isLoading, error, mutate } = useSWR<Paginated<WebhookDeliveryItem>>(
    webhook ? `/webhooks/deliveries?${query.toString()}` : null,
    fetcher,
  );

  return (
    <Modal
      open={Boolean(webhook)}
      title={`投递记录 · ${webhook?.name ?? ''}`}
      description="成功 / 失败的投递都会记录；失败自动重试 2 次。"
      width="max-w-[820px]"
      onClose={onClose}
      footer={
        <button className="btn btn-ghost" onClick={onClose}>
          关闭
        </button>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select
          className="input h-8 w-[130px]"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          aria-label="筛选投递状态"
        >
          <option value="">全部状态</option>
          <option value="success">成功</option>
          <option value="failed">失败</option>
        </select>
        <select
          className="input h-8 w-[150px]"
          value={event}
          onChange={(event) => setEvent(event.target.value)}
          aria-label="筛选事件"
        >
          <option value="">全部事件</option>
          {WEBHOOK_EVENTS.map((item) => (
            <option key={item} value={item}>
              {EVENT_LABELS[item]}
            </option>
          ))}
        </select>
        <button className="btn btn-ghost h-8" onClick={() => void mutate()} disabled={isLoading}>
          <RefreshCw size={13} className={isLoading ? 'animate-spin' : undefined} />
          刷新
        </button>
      </div>

      {error ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <p className="text-[12px] text-coral-600">投递记录加载失败：{error.message}</p>
          <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
            重试
          </button>
        </div>
      ) : isLoading && !data ? (
        <div className="py-10 text-center text-[12px] text-slate-400">正在加载投递记录…</div>
      ) : (data?.list.length ?? 0) === 0 ? (
        <div className="py-10 text-center text-[12px] text-slate-400">暂无投递记录</div>
      ) : (
        <div className="max-h-[440px] overflow-auto rounded-xs border border-mist-200">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>事件</th>
                <th>状态</th>
                <th>HTTP</th>
                <th>次数</th>
                <th>耗时</th>
                <th className="text-right">详情</th>
              </tr>
            </thead>
            <tbody>
              {data!.list.map((item) => (
                <Fragment key={item.id}>
                  <tr>
                    <td className="data-num whitespace-nowrap text-[11px] text-slate-600">
                      {item.createdAt}
                    </td>
                    <td className="font-mono text-[11px] text-slate-600">{item.event}</td>
                    <td>
                      <Badge tone={item.status === 'success' ? 'teal' : 'coral'}>
                        {item.status === 'success' ? '成功' : '失败'}
                      </Badge>
                    </td>
                    <td className="data-num text-[11px] text-slate-600">
                      {item.httpStatus ?? '—'}
                    </td>
                    <td className="data-num text-[11px] text-slate-600">{item.attempts}</td>
                    <td className="data-num text-[11px] text-slate-600">{item.durationMs}ms</td>
                    <td className="text-right">
                      <button
                        className="rounded-xs px-2 py-1 text-[11px] text-teal-700 hover:bg-teal-50"
                        onClick={() => setExpanded(expanded === item.id ? null : item.id)}
                      >
                        {expanded === item.id ? '收起' : '查看'}
                      </button>
                    </td>
                  </tr>
                  {expanded === item.id && (
                    <tr>
                      <td colSpan={7} className="bg-mist-50">
                        <pre className="max-h-[220px] overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-slate-600">
                          {JSON.stringify(
                            {
                              request: item.request,
                              response: item.response,
                              error: item.error,
                            },
                            null,
                            2,
                          )}
                        </pre>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.total > 0 && (
        <Pagination page={page} pageSize={pageSize} total={data.total} onChange={setPage} />
      )}
    </Modal>
  );
}

export function WebhooksPage() {
  const canManage = usePermission()('webhook:manage');
  const { data, isLoading, error, mutate } = useSWR<WebhookItem[]>('/webhooks', fetcher);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<WebhookItem | null>(null);
  const [deleting, setDeleting] = useState<WebhookItem | null>(null);
  const [removing, setRemoving] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [logsTarget, setLogsTarget] = useState<WebhookItem | null>(null);

  async function test(item: WebhookItem): Promise<void> {
    setTestingId(item.id);
    try {
      const result = await apiRequest<WebhookTestResult>(`/webhooks/${item.id}/test`, {
        method: 'POST',
      });
      if (result.ok) toast(`测试成功（HTTP ${result.status ?? 200}，${result.durationMs}ms）`);
      else toast(`测试失败：${result.message}`, 'error');
      void mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '测试失败', 'error');
    } finally {
      setTestingId(null);
    }
  }

  async function remove(): Promise<void> {
    if (!deleting) return;
    setRemoving(true);
    try {
      await apiRequest(`/webhooks/${deleting.id}`, { method: 'DELETE' });
      toast('Webhook 已删除');
      setDeleting(null);
      void mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '删除失败', 'error');
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[20px] font-semibold tracking-tight text-ink-900">
            <Webhook size={18} className="text-teal-700" />
            Webhook 管理
          </h1>
          <p className="mt-1 text-[13px] text-slate-600">
            把设备上下线、告警、指令回执等平台事件推送到外部系统，支持 HMAC 签名与投递记录。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button className="btn btn-ghost" onClick={() => void mutate()} disabled={isLoading}>
            <RefreshCw size={14} className={isLoading ? 'animate-spin' : undefined} />
            刷新
          </button>
          {canManage && (
            <button
              className="btn btn-primary"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus size={14} />
              新建 Webhook
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xs border border-mist-200 bg-mist-50/60 px-4 py-3 text-[11.5px] leading-relaxed text-slate-600">
        平台以 <span className="font-mono">POST application/json</span> 发送事件：
        <span className="mx-1 font-mono">{'{ id, event, occurredAt, data }'}</span>。
        配置密钥后请求头包含 <span className="font-mono">X-IoTBase-Signature: sha256=...</span>，
        接收端可用相同密钥校验请求体。失败最多重试 2 次，每次超时 5 秒。
      </div>

      {error ? (
        <div className="panel flex flex-col items-center gap-2 px-4 py-12 text-center">
          <p className="text-[13px] text-coral-600">Webhook 加载失败：{error.message}</p>
          <button className="btn btn-ghost" onClick={() => void mutate()}>
            重试
          </button>
        </div>
      ) : isLoading && !data ? (
        <div className="panel px-4 py-12 text-center text-[13px] text-slate-400">
          正在加载 Webhook…
        </div>
      ) : (data?.length ?? 0) === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Webhook size={16} />}
            title="还没有 Webhook"
            description="创建 Webhook 后，平台会把选中的事件推送到你的业务系统。"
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
                  新建 Webhook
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
                <th>接收地址</th>
                <th>订阅事件</th>
                <th>状态</th>
                <th>最近投递</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {data!.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="flex items-center gap-2 text-[13px] font-medium text-ink-900">
                      <Webhook size={13} className="text-slate-400" />
                      {item.name}
                      {!item.enabled && <Badge tone="slate">停用</Badge>}
                    </div>
                    <div className="mt-0.5 max-w-[240px] truncate text-[11px] text-slate-400">
                      {item.description ?? '—'}
                    </div>
                  </td>
                  <td className="max-w-[260px]">
                    <div className="truncate font-mono text-[11px] text-slate-600" title={item.url}>
                      {item.url}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {item.secretMasked ? `签名密钥 ${item.secretMasked}` : '未配置签名'}
                    </div>
                  </td>
                  <td>
                    <div className="flex max-w-[260px] flex-wrap gap-1">
                      {item.events.slice(0, 3).map((event) => (
                        <Badge key={event} tone={EVENT_TONE[event]}>
                          {EVENT_LABELS[event]}
                        </Badge>
                      ))}
                      {item.events.length > 3 && (
                        <Badge tone="slate">+{item.events.length - 3}</Badge>
                      )}
                    </div>
                  </td>
                  <td>{statusBadge(item)}</td>
                  <td className="data-num whitespace-nowrap text-[11px] text-slate-600">
                    {item.lastDeliveredAt ?? '—'}
                    {item.lastError && (
                      <div
                        className="max-w-[180px] truncate text-[10px] text-coral-600"
                        title={item.lastError}
                      >
                        {item.lastError}
                      </div>
                    )}
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      <button
                        className="rounded-xs px-2 py-1 text-[12px] text-slate-600 hover:bg-mist-50"
                        onClick={() => setLogsTarget(item)}
                      >
                        <FileClock size={12} className="mr-1 inline" />
                        记录
                      </button>
                      {canManage && (
                        <>
                          <button
                            className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50 disabled:opacity-50"
                            onClick={() => void test(item)}
                            disabled={testingId === item.id}
                          >
                            <Send size={12} className="mr-1 inline" />
                            {testingId === item.id ? '发送中…' : '测试'}
                          </button>
                          <button
                            className="rounded-xs p-1.5 text-slate-500 hover:bg-mist-50 hover:text-ink-900"
                            onClick={() => {
                              setEditing(item);
                              setFormOpen(true);
                            }}
                            aria-label={`编辑 Webhook ${item.name}`}
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            className="rounded-xs p-1.5 text-slate-500 hover:bg-mist-50 hover:text-coral-600"
                            onClick={() => setDeleting(item)}
                            aria-label={`删除 Webhook ${item.name}`}
                          >
                            <Trash2 size={13} />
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
      )}

      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
        <span className="flex items-center gap-1">
          <BellRing size={12} /> 告警事件适合接入工单 / 群通知
        </span>
        <span className="flex items-center gap-1">
          <Activity size={12} /> 属性上报频率高，建议只订阅关键设备
        </span>
      </div>

      <WebhookFormModal
        open={formOpen}
        webhook={editing}
        onClose={() => setFormOpen(false)}
        onSaved={() => void mutate()}
      />
      <DeliveriesModal webhook={logsTarget} onClose={() => setLogsTarget(null)} />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="删除 Webhook"
        description={`确认删除「${deleting?.name ?? ''}」？投递记录也会一并删除。`}
        confirmText="删除"
        danger
        loading={removing}
        onConfirm={() => void remove()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
