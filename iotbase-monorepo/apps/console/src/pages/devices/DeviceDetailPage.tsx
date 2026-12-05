import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import type { ReactNode } from 'react';
import {
  Activity,
  ArrowLeft,
  ChevronRight,
  Copy,
  Cpu,
  Gauge,
  Info,
  KeyRound,
  Layers,
  LineChart,
  PencilLine,
  Power,
  Send,
} from 'lucide-react';
import { clsx } from 'clsx';
import type {
  DeviceCredential,
  DeviceEventItem,
  DeviceGroupItem,
  DeviceItem,
  DeviceShadow,
  Paginated,
  ProductDetail,
} from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';
import { DeviceFormModal } from '@/components/device/DeviceFormModal';
import { TelemetryPanel } from '@/components/device/TelemetryPanel';
import { CommandPanel } from '@/components/device/CommandPanel';
import { DeviceEventsPanel } from '@/components/device/DeviceEventsPanel';
import {
  DeviceCredentialModal,
  copyText,
} from '@/components/device/DeviceCredentialModal';

const statusMeta: Record<
  string,
  { label: string; tone: 'teal' | 'amber' | 'coral' | 'slate'; accent: string }
> = {
  online: { label: '在线', tone: 'teal', accent: 'text-teal-700' },
  offline: { label: '离线', tone: 'slate', accent: 'text-slate-500' },
  inactive: { label: '未激活', tone: 'amber', accent: 'text-amber-600' },
  disabled: { label: '已停用', tone: 'coral', accent: 'text-coral-600' },
};

type TabKey = 'overview' | 'telemetry' | 'events' | 'commands' | 'shadow' | 'info';

const TABS: Array<{ key: TabKey; label: string; icon: ReactNode }> = [
  { key: 'overview', label: '概览', icon: <Gauge size={14} /> },
  { key: 'telemetry', label: '遥测', icon: <LineChart size={14} /> },
  { key: 'events', label: '事件', icon: <Activity size={14} /> },
  { key: 'commands', label: '指令', icon: <Send size={14} /> },
  { key: 'shadow', label: '设备影子', icon: <Layers size={14} /> },
  { key: 'info', label: '设备信息', icon: <Info size={14} /> },
];

function JsonBlock({ value }: { value: Record<string, unknown> }) {
  const empty = Object.keys(value).length === 0;
  return (
    <pre className="min-h-[88px] overflow-auto rounded-xs bg-mist-50 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-slate-700">
      {empty ? '{\n  \n}' : JSON.stringify(value, null, 2)}
    </pre>
  );
}

function StatCard({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: ReactNode;
  hint: string;
  accent?: string;
}) {
  return (
    <div className="panel px-4 py-3">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className={clsx('mt-1 truncate text-[16px] font-semibold text-ink-900', accent)}>
        {value}
      </div>
      <div className="mt-0.5 truncate text-[11px] text-slate-400">{hint}</div>
    </div>
  );
}

function ShadowPanel({
  shadow,
  canUpdate,
  onEdit,
  compact = false,
}: {
  shadow: DeviceShadow | undefined;
  canUpdate: boolean;
  onEdit: () => void;
  compact?: boolean;
}) {
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <div className="panel-title">设备影子</div>
          <div className="mt-0.5 text-[11px] text-slate-400">
            版本 <span className="data-num">{shadow?.version ?? 0}</span> · 更新于{' '}
            {shadow?.updatedAt ?? '—'}
          </div>
        </div>
        {canUpdate && (
          <button className="btn btn-ghost h-7" onClick={onEdit}>
            设置期望值
          </button>
        )}
      </div>
      <div
        className={clsx(
          'grid grid-cols-1 gap-3 p-4',
          !compact && 'md:grid-cols-2',
        )}
      >
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-[12px] text-slate-600">
            <span className="status-dot bg-amber-500" />
            期望值（desired）
          </div>
          <JsonBlock value={shadow?.desired ?? {}} />
        </div>
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-[12px] text-slate-600">
            <span className="status-dot bg-teal-500" />
            上报值（reported）
          </div>
          <JsonBlock value={shadow?.reported ?? {}} />
        </div>
      </div>
    </section>
  );
}

function BasicInfoPanel({ device }: { device: DeviceItem }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <span className="panel-title">基本信息</span>
      </div>
      <dl className="divide-y divide-mist-100 text-[12px]">
        {[
          ['所属产品', device.productName],
          ['ProductKey', device.productKey],
          ['设备分组', device.groupName ?? '未分组'],
          ['固件版本', device.firmwareVersion ?? '—'],
          ['最近活跃', device.lastSeenAt ?? '—'],
          ['创建时间', device.createdAt],
        ].map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <dt className="shrink-0 text-slate-400">{label}</dt>
            <dd className="truncate text-right text-ink-900">{value}</dd>
          </div>
        ))}
        <div className="px-4 py-2.5">
          <dt className="mb-1.5 text-slate-400">标签</dt>
          <dd className="flex flex-wrap gap-1">
            {device.tags.length === 0 ? (
              <span className="text-[11px] text-slate-300">—</span>
            ) : (
              device.tags.map((tag) => (
                <Badge key={tag} tone="slate">
                  {tag}
                </Badge>
              ))
            )}
          </dd>
        </div>
        {device.remark && (
          <div className="px-4 py-2.5">
            <dt className="mb-1 text-slate-400">备注</dt>
            <dd className="leading-relaxed text-slate-600">{device.remark}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

function CredentialsPanel({ device }: { device: DeviceItem }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <span className="panel-title">接入凭证</span>
      </div>
      <div className="space-y-2 px-4 py-3">
        {[
          ['clientId', device.deviceId],
          ['username', device.productKey],
          ['password', '••••••••（已隐藏）'],
        ].map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-2 text-[12px]">
            <span className="shrink-0 text-slate-400">{label}</span>
            <span className="break-all text-right font-mono text-ink-900">{value}</span>
            {label !== 'password' && (
              <button
                className="rounded-xs p-0.5 text-slate-400 hover:text-teal-700"
                onClick={() => void copyText(value)}
                aria-label={`复制 ${label}`}
              >
                <Copy size={12} />
              </button>
            )}
          </div>
        ))}
        <p className="pt-1 text-[11px] leading-relaxed text-slate-400">
          密钥遗失时请重置，重置后设备需使用新密钥重新连接。
        </p>
      </div>
    </section>
  );
}

export function DeviceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const devicePk = Number(id);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const canUpdate = usePermission()('device:update');
  const canDelete = usePermission()('device:delete');

  const tabParam = searchParams.get('tab');
  const tab: TabKey = TABS.some((item) => item.key === tabParam)
    ? (tabParam as TabKey)
    : 'overview';

  function selectTab(next: TabKey): void {
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'overview') nextParams.delete('tab');
    else nextParams.set('tab', next);
    setSearchParams(nextParams, { replace: true });
  }

  const { data: device, isLoading, error, mutate } = useSWR<DeviceItem>(
    Number.isFinite(devicePk) ? `/devices/${devicePk}` : null,
    fetcher,
    // 在线状态 / 最近活跃由设备上报驱动，轮询才能在没有 MQTT 推送的控制台里实时更新
    { refreshInterval: 60_000 },
  );
  const { data: shadow, mutate: mutateShadow } = useSWR<DeviceShadow>(
    Number.isFinite(devicePk) ? `/devices/${devicePk}/shadow` : null,
    fetcher,
    { refreshInterval: 60_000 },
  );
  const { data: productsData } = useSWR<Paginated<ProductDetail>>(
    '/products?page=1&pageSize=200',
    fetcher,
  );
  const { data: eventStats } = useSWR<Paginated<DeviceEventItem>>(
    device ? `/devices/${devicePk}/events?page=1&pageSize=1&range=24h` : null,
    fetcher,
    { refreshInterval: 60_000 },
  );
  const { data: groupsData } = useSWR<DeviceGroupItem[]>('/device-groups', fetcher);

  const [editOpen, setEditOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [desiredOpen, setDesiredOpen] = useState(false);
  const [desiredText, setDesiredText] = useState('');
  const [desiredError, setDesiredError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [credentials, setCredentials] = useState<DeviceCredential | null>(null);
  const [resetOpen, setResetOpen] = useState(false);

  async function handleToggleStatus() {
    if (!device) return;
    setBusy(true);
    try {
      const next = device.status === 'disabled' ? 'inactive' : 'disabled';
      await apiRequest(`/devices/${devicePk}/status`, {
        method: 'POST',
        body: { status: next },
      });
      toast(next === 'disabled' ? '设备已停用' : '设备已启用');
      setStatusOpen(false);
      void mutate();
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '操作失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetSecret() {
    setBusy(true);
    try {
      const result = await apiRequest<DeviceCredential>(`/devices/${devicePk}/reset-secret`, {
        method: 'POST',
      });
      setCredentials(result);
      setResetOpen(false);
      toast('密钥已重置');
      void mutate();
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '重置失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    try {
      await apiRequest(`/devices/${devicePk}`, { method: 'DELETE' });
      toast('设备已删除');
      navigate('/devices', { replace: true });
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '删除失败', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveDesired() {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(desiredText) as Record<string, unknown>;
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error('JSON 必须为对象');
      }
    } catch (error) {
      setDesiredError(error instanceof Error ? error.message : 'JSON 格式不正确');
      return;
    }
    setBusy(true);
    setDesiredError(null);
    try {
      await apiRequest(`/devices/${devicePk}/shadow/desired`, {
        method: 'PUT',
        body: { desired: parsed },
      });
      toast('期望值已更新');
      setDesiredOpen(false);
      void mutateShadow();
    } catch (error) {
      setDesiredError(error instanceof ApiError ? error.message : '保存失败');
    } finally {
      setBusy(false);
    }
  }

  function openDesiredEditor(): void {
    setDesiredText(JSON.stringify(shadow?.desired ?? {}, null, 2));
    setDesiredError(null);
    setDesiredOpen(true);
  }

  if (isLoading) {
    return (
      <div className="panel px-4 py-16 text-center text-[13px] text-slate-400">
        正在加载设备…
      </div>
    );
  }

  if (!device) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <div className="panel">
        <EmptyState
          icon={<Cpu size={16} />}
          title={notFound ? '设备不存在' : '设备加载失败'}
          description={
            notFound
              ? '设备可能已被删除，或链接有误。'
              : error instanceof Error
                ? error.message
                : '请检查网络或稍后重试。'
          }
          action={
            notFound ? (
              <Link to="/devices" className="btn btn-ghost">
                返回设备列表
              </Link>
            ) : (
              <button className="btn btn-ghost" onClick={() => void mutate()}>
                重试
              </button>
            )
          }
        />
      </div>
    );
  }

  const status = statusMeta[device.status] ?? {
    label: device.status,
    tone: 'slate' as const,
    accent: 'text-slate-500',
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-[12px] text-slate-400">
            <Link to="/devices" className="hover:text-slate-600">
              设备管理
            </Link>
            <ChevronRight size={12} />
            <span>设备详情</span>
          </div>
          <div className="mt-2 flex items-center gap-2.5">
            <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">
              {device.deviceName}
            </h1>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="font-mono text-[12px] text-slate-400">{device.deviceId}</span>
            <button
              className="rounded-xs p-0.5 text-slate-400 hover:text-teal-700"
              onClick={() => void copyText(device.deviceId)}
              aria-label="复制 DeviceId"
            >
              <Copy size={12} />
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/devices" className="btn btn-ghost">
            <ArrowLeft size={14} />
            返回
          </Link>
          {canUpdate && (
            <>
              <button className="btn btn-ghost" onClick={() => setEditOpen(true)}>
                <PencilLine size={14} />
                编辑
              </button>
              <button className="btn btn-ghost" onClick={() => setResetOpen(true)}>
                <KeyRound size={14} />
                重置密钥
              </button>
              <button className="btn btn-primary" onClick={() => setStatusOpen(true)}>
                <Power size={14} />
                {device.status === 'disabled' ? '启用设备' : '停用设备'}
              </button>
            </>
          )}
          {canDelete && (
            <button className="btn btn-ghost text-coral-600" onClick={() => setDeleteOpen(true)}>
              删除
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label="连接状态"
          value={status.label}
          accent={status.accent}
          hint={device.lastSeenAt ? `最近活跃 ${device.lastSeenAt}` : '尚未上报'}
        />
        <StatCard
          label="近 24 小时事件"
          value={eventStats ? eventStats.total : '—'}
          hint="物模型事件上报"
        />
        <StatCard
          label="影子版本"
          value={shadow?.version ?? 0}
          hint={shadow?.updatedAt ? `更新于 ${shadow.updatedAt}` : '暂无影子数据'}
        />
        <StatCard
          label="所属产品"
          value={device.productName}
          hint={device.productKey}
        />
      </div>

      <div className="panel overflow-hidden">
        <div className="flex gap-1 overflow-x-auto px-2 py-1.5" role="tablist" aria-label="设备详情">
          {TABS.map((item) => (
            <button
              key={item.key}
              role="tab"
              aria-selected={tab === item.key}
              className={clsx(
                'flex shrink-0 items-center gap-1.5 rounded-xs px-3 py-1.5 text-[12.5px] transition-colors',
                tab === item.key
                  ? 'bg-ink-900 text-white'
                  : 'text-slate-600 hover:bg-mist-50 hover:text-ink-900',
              )}
              onClick={() => selectTab(item.key)}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <TelemetryPanel device={device} />
            <DeviceEventsPanel
              device={device}
              compact
              onViewAll={() => selectTab('events')}
            />
          </div>
          <aside className="space-y-4">
            <ShadowPanel shadow={shadow} canUpdate={canUpdate} onEdit={openDesiredEditor} compact />
            <BasicInfoPanel device={device} />
          </aside>
        </div>
      )}

      {tab === 'telemetry' && <TelemetryPanel device={device} />}

      {tab === 'events' && <DeviceEventsPanel device={device} />}

      {tab === 'commands' && <CommandPanel device={device} />}

      {tab === 'shadow' && (
        <ShadowPanel shadow={shadow} canUpdate={canUpdate} onEdit={openDesiredEditor} />
      )}

      {tab === 'info' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <BasicInfoPanel device={device} />
          <CredentialsPanel device={device} />
        </div>
      )}

      <DeviceFormModal
        open={editOpen}
        device={device}
        products={productsData?.list ?? []}
        groups={groupsData ?? []}
        onClose={() => setEditOpen(false)}
        onSaved={() => void mutate()}
      />

      <Modal
        open={desiredOpen}
        title="设置影子期望值"
        description="期望值会与现有内容合并；设备上线后将收到 property/set 指令。"
        onClose={() => setDesiredOpen(false)}
        width="max-w-[560px]"
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setDesiredOpen(false)}>
              取消
            </button>
            <button className="btn btn-primary" onClick={handleSaveDesired} disabled={busy}>
              {busy ? '保存中…' : '保存期望值'}
            </button>
          </>
        }
      >
        <textarea
          className="input h-[180px] resize-y py-2 font-mono text-[12px]"
          value={desiredText}
          onChange={(event) => setDesiredText(event.target.value)}
          spellCheck={false}
        />
        {desiredError && (
          <div className="mt-2 rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            {desiredError}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={statusOpen}
        title={device.status === 'disabled' ? '启用设备' : '停用设备'}
        description={
          device.status === 'disabled'
            ? '启用后设备可使用原凭证重新连接。'
            : '停用后设备将无法通过 MQTT 认证，在线连接会被断开。'
        }
        confirmText={device.status === 'disabled' ? '启用' : '停用'}
        danger={device.status !== 'disabled'}
        loading={busy}
        onConfirm={handleToggleStatus}
        onClose={() => setStatusOpen(false)}
      />

      <ConfirmDialog
        open={resetOpen}
        title="重置设备密钥"
        description="旧密钥立即失效，设备需使用新密钥重新连接。确认重置？"
        confirmText="重置密钥"
        danger
        loading={busy}
        onConfirm={handleResetSecret}
        onClose={() => setResetOpen(false)}
      />

      <ConfirmDialog
        open={deleteOpen}
        title="删除设备"
        description="设备与影子将被删除，该操作不可恢复。"
        confirmText="删除"
        danger
        loading={busy}
        onConfirm={handleDelete}
        onClose={() => setDeleteOpen(false)}
      />

      <DeviceCredentialModal
        open={Boolean(credentials)}
        credentials={credentials ? [credentials] : []}
        onClose={() => setCredentials(null)}
      />
    </div>
  );
}
