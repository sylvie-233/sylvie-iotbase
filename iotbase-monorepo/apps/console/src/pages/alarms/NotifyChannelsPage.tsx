import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import useSWR from 'swr';
import { ArrowLeft, PencilLine, Plus, Send, Trash2, Webhook } from 'lucide-react';
import type { NotifyChannelInput, NotifyChannelItem, NotifyChannelType } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';

const typeMeta: Record<
  NotifyChannelType,
  { label: string; tone: 'teal' | 'amber' | 'blue' | 'slate'; hint: string; placeholder: string }
> = {
  generic: {
    label: '通用 Webhook',
    tone: 'teal',
    hint: 'POST JSON 到任意 http(s) 地址，适合自建网关或业务系统',
    placeholder: 'https://example.com/hooks/alarm',
  },
  wecom: {
    label: '企业微信',
    tone: 'blue',
    hint: '企业微信群机器人 Webhook',
    placeholder: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...',
  },
  dingtalk: {
    label: '钉钉',
    tone: 'amber',
    hint: '钉钉群自定义机器人 Webhook',
    placeholder: 'https://oapi.dingtalk.com/robot/send?access_token=...',
  },
  feishu: {
    label: '飞书',
    tone: 'slate',
    hint: '飞书群自定义机器人 Webhook',
    placeholder: 'https://open.feishu.cn/open-apis/bot/v2/hook/...',
  },
};

const CHANNEL_TYPES: NotifyChannelType[] = ['generic', 'wecom', 'dingtalk', 'feishu'];

function ChannelFormModal({
  open,
  channel,
  onClose,
  onSaved,
}: {
  open: boolean;
  channel: NotifyChannelItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<NotifyChannelInput>({
    name: '',
    channelType: 'generic',
    webhookUrl: '',
    enabled: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm(
      channel
        ? {
            name: channel.name,
            channelType: channel.channelType,
            webhookUrl: channel.webhookUrl,
            enabled: channel.enabled,
          }
        : { name: '', channelType: 'generic', webhookUrl: '', enabled: true },
    );
    setError(null);
  }, [open, channel]);

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (channel) {
        await apiRequest(`/notify-channels/${channel.id}`, { method: 'PUT', body: form });
        toast('通知渠道已更新');
      } else {
        await apiRequest('/notify-channels', { method: 'POST', body: form });
        toast('通知渠道已创建');
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  const meta = typeMeta[form.channelType];

  return (
    <Modal
      open={open}
      title={channel ? `编辑通知渠道 · ${channel.name}` : '新建通知渠道'}
      description="新告警产生时（不包含收敛更新与静默窗口内的重新打开）会向所有启用的渠道发送通知。"
      onClose={onClose}
      width="max-w-[620px]"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button className="btn btn-primary" form="channel-form" type="submit" disabled={submitting}>
            {submitting ? '保存中…' : channel ? '保存' : '创建渠道'}
          </button>
        </>
      }
    >
      <form id="channel-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">渠道名称</label>
            <input
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="如：运维告警群"
              maxLength={64}
              required
            />
          </div>
          <div>
            <label className="label">渠道类型</label>
            <select
              className="input"
              value={form.channelType}
              onChange={(event) =>
                setForm({ ...form, channelType: event.target.value as NotifyChannelType })
              }
            >
              {CHANNEL_TYPES.map((type) => (
                <option key={type} value={type}>
                  {typeMeta[type].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="label">Webhook 地址</label>
          <input
            className="input font-mono text-[12px]"
            value={form.webhookUrl}
            onChange={(event) => setForm({ ...form, webhookUrl: event.target.value })}
            placeholder={meta.placeholder}
            maxLength={512}
            required
          />
          <p className="mt-1 text-[11px] text-slate-400">{meta.hint}</p>
        </div>

        <label className="flex items-center gap-2 text-[12px] text-slate-700">
          <input
            type="checkbox"
            className="checkbox"
            checked={form.enabled ?? true}
            onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
          />
          启用该渠道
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

export function NotifyChannelsPage() {
  const { data, isLoading, error, mutate } = useSWR<NotifyChannelItem[]>(
    '/notify-channels',
    fetcher,
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<NotifyChannelItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NotifyChannelItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);

  const channels = data ?? [];

  async function handleTest(channel: NotifyChannelItem): Promise<void> {
    setTestingId(channel.id);
    try {
      const result = await apiRequest<{ ok: boolean; status: number; message: string }>(
        `/notify-channels/${channel.id}/test`,
        { method: 'POST' },
      );
      if (result.ok) toast(`「${channel.name}」测试消息已发送`);
      else toast(`测试失败：${result.message}`, 'error');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '测试失败', 'error');
    } finally {
      setTestingId(null);
    }
  }

  async function handleDelete(): Promise<void> {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/notify-channels/${deleteTarget.id}`, { method: 'DELETE' });
      toast('通知渠道已删除');
      setDeleteTarget(null);
      void mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '删除失败', 'error');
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
            <span>通知渠道</span>
          </div>
          <h1 className="mt-1.5 text-[20px] font-semibold tracking-tight text-ink-900">
            通知渠道
          </h1>
          <p className="mt-1 text-[13px] text-slate-600">
            新告警会推送到所有启用的渠道，支持通用 Webhook、企业微信、钉钉与飞书群机器人。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/alarms" className="btn btn-ghost">
            <ArrowLeft size={14} />
            返回告警中心
          </Link>
          <button
            className="btn btn-primary"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus size={14} />
            新建渠道
          </button>
        </div>
      </div>

      <div className="rounded-xs border border-mist-200 bg-mist-50/60 px-4 py-3 text-[12px] leading-relaxed text-slate-600">
        系统配置中的 <span className="font-mono text-ink-900">alarm.webhook_url</span>{' '}
        仍会作为通用 Webhook 同时发送；此处配置的渠道与它互不影响。
      </div>

      {error ? (
        <div className="panel flex flex-col items-center gap-2 px-4 py-12 text-center">
          <p className="text-[13px] text-coral-600">通知渠道加载失败：{error.message}</p>
          <button className="btn btn-ghost" onClick={() => void mutate()}>
            重试
          </button>
        </div>
      ) : isLoading && !data ? (
        <div className="panel px-4 py-12 text-center text-[13px] text-slate-400">
          正在加载通知渠道…
        </div>
      ) : channels.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Webhook size={16} />}
            title="还没有通知渠道"
            description="创建企业微信 / 钉钉 / 飞书群机器人或通用 Webhook，新告警会自动推送。"
            action={
              <button
                className="btn btn-primary"
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                <Plus size={14} />
                新建渠道
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {channels.map((channel) => {
            const meta = typeMeta[channel.channelType] ?? typeMeta.generic;
            return (
              <section key={channel.id} className="panel p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xs border border-mist-200 bg-mist-50 text-slate-600">
                      <Webhook size={16} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[14px] font-medium text-ink-900">
                          {channel.name}
                        </span>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        <Badge tone={channel.enabled ? 'teal' : 'slate'}>
                          {channel.enabled ? '已启用' : '已停用'}
                        </Badge>
                      </div>
                      <div
                        className="mt-1 truncate font-mono text-[11px] text-slate-400"
                        title={channel.webhookUrl}
                      >
                        {channel.webhookUrl}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-mist-100 pt-3">
                  <span className="text-[11px] text-slate-400">
                    更新于 {channel.updatedAt}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      className="btn btn-ghost h-7"
                      onClick={() => void handleTest(channel)}
                      disabled={testingId === channel.id}
                      title="发送一条测试告警"
                    >
                      <Send size={13} />
                      {testingId === channel.id ? '发送中…' : '测试'}
                    </button>
                    <button
                      className="rounded-xs p-1.5 text-slate-500 hover:bg-mist-50 hover:text-ink-900"
                      onClick={() => {
                        setEditing(channel);
                        setFormOpen(true);
                      }}
                      aria-label={`编辑通知渠道 ${channel.name}`}
                      title="编辑"
                    >
                      <PencilLine size={14} />
                    </button>
                    <button
                      className="rounded-xs p-1.5 text-slate-500 hover:bg-mist-50 hover:text-coral-600"
                      onClick={() => setDeleteTarget(channel)}
                      aria-label={`删除通知渠道 ${channel.name}`}
                      title="删除"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <ChannelFormModal
        open={formOpen}
        channel={editing}
        onClose={() => setFormOpen(false)}
        onSaved={() => void mutate()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除通知渠道"
        description={`确认删除「${deleteTarget?.name}」吗？后续告警将不再推送到该渠道。`}
        confirmText="删除"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
