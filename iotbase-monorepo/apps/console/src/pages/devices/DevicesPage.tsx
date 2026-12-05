import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import { Cpu, ExternalLink, Plus, Search, Upload } from 'lucide-react';
import type {
  BatchDeviceResult,
  DeviceCredential,
  DeviceItem,
  Paginated,
  ProductDetail,
} from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';
import { DeviceFormModal } from '@/components/device/DeviceFormModal';
import { DeviceCredentialModal } from '@/components/device/DeviceCredentialModal';

const PAGE_SIZE = 20;

const statusMeta: Record<
  string,
  { label: string; tone: 'teal' | 'amber' | 'coral' | 'slate' }
> = {
  online: { label: '在线', tone: 'teal' },
  offline: { label: '离线', tone: 'slate' },
  inactive: { label: '未激活', tone: 'amber' },
  disabled: { label: '已停用', tone: 'coral' },
};

function BatchCreateModal({
  open,
  products,
  onClose,
  onCreated,
}: {
  open: boolean;
  products: ProductDetail[];
  onClose: () => void;
  onCreated: (credentials: DeviceCredential[]) => void;
}) {
  const [productId, setProductId] = useState('');
  const [count, setCount] = useState('5');
  const [prefix, setPrefix] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const result = await apiRequest<BatchDeviceResult>('/devices/batch', {
        method: 'POST',
        body: {
          productId: Number(productId || products[0]?.id),
          count: Number(count),
          namePrefix: prefix || undefined,
        },
      });
      toast(`已创建 ${result.count} 台设备`);
      onCreated(result.devices);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '批量创建失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="批量注册设备"
      description="一次最多注册 50 台设备，密钥在创建后一次性展示。"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button className="btn btn-primary" form="batch-form" type="submit" disabled={submitting}>
            {submitting ? '创建中…' : '创建'}
          </button>
        </>
      }
    >
      <form id="batch-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div>
          <label className="label">所属产品</label>
          <select
            className="input"
            value={productId || String(products[0]?.id ?? '')}
            onChange={(event) => setProductId(event.target.value)}
            required
          >
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}（{product.productKey}）
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">数量（1-50）</label>
            <input
              className="input"
              type="number"
              min={1}
              max={50}
              value={count}
              onChange={(event) => setCount(event.target.value)}
              required
            />
          </div>
          <div>
            <label className="label">名称前缀</label>
            <input
              className="input"
              value={prefix}
              onChange={(event) => setPrefix(event.target.value)}
              placeholder="如：车间A-传感器"
            />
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

export function DevicesPage() {
  const canCreate = usePermission()('device:create');
  const canUpdate = usePermission()('device:update');
  const canDelete = usePermission()('device:delete');
  const [searchParams] = useSearchParams();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [productId, setProductId] = useState('');
  const [status, setStatus] = useState(searchParams.get('status') ?? '');

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (keyword) query.set('keyword', keyword);
  if (productId) query.set('productId', productId);
  if (status) query.set('status', status);

  const { data, isLoading, mutate } = useSWR<Paginated<DeviceItem>>(
    `/devices?${query.toString()}`,
    fetcher,
  );
  const { data: productsData } = useSWR<Paginated<ProductDetail>>(
    '/products?page=1&pageSize=200',
    fetcher,
  );
  const products = productsData?.list ?? [];

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DeviceItem | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [credentials, setCredentials] = useState<DeviceCredential[]>([]);
  const [credentialOpen, setCredentialOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState<DeviceItem | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeviceItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setKeyword(searchInput.trim());
  }

  async function handleToggleStatus() {
    if (!statusTarget) return;
    setStatusLoading(true);
    try {
      const next = statusTarget.status === 'disabled' ? 'inactive' : 'disabled';
      await apiRequest(`/devices/${statusTarget.id}/status`, {
        method: 'POST',
        body: { status: next },
      });
      toast(next === 'disabled' ? '设备已停用' : '设备已启用');
      setStatusTarget(null);
      void mutate();
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '操作失败', 'error');
    } finally {
      setStatusLoading(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/devices/${deleteTarget.id}`, { method: 'DELETE' });
      toast('设备已删除');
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
          <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">设备管理</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            管理设备生命周期与一机一密凭证，在线状态由 MQTT 接入实时维护。
          </p>
        </div>
        {canCreate && (
          <div className="flex items-center gap-2">
            <a
              className="btn btn-ghost"
              href="http://localhost:3002"
              target="_blank"
              rel="noreferrer"
            >
              设备模拟器
              <ExternalLink size={13} className="text-slate-400" />
            </a>
            <button className="btn btn-ghost" onClick={() => setBatchOpen(true)}>
              <Upload size={14} />
              批量注册
            </button>
            <button
              className="btn btn-primary"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus size={14} />
              注册设备
            </button>
          </div>
        )}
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
                placeholder="搜索设备名称或 DeviceId"
              />
            </div>
            <button className="btn btn-ghost h-8" type="submit">
              搜索
            </button>
          </form>
          <select
            className="input h-8 w-[200px]"
            value={productId}
            onChange={(event) => {
              setProductId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">全部产品</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </select>
          <select
            className="input h-8 w-[120px]"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">全部状态</option>
            <option value="online">在线</option>
            <option value="offline">离线</option>
            <option value="inactive">未激活</option>
            <option value="disabled">已停用</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>设备</th>
                <th>产品</th>
                <th>状态</th>
                <th>标签</th>
                <th>最近活跃</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    正在加载设备…
                  </td>
                </tr>
              )}
              {!isLoading && (data?.list.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      icon={<Cpu size={16} />}
                      title="暂无设备"
                      description="注册第一台设备，使用 DeviceId 与密钥通过 MQTT 接入。"
                      action={
                        canCreate ? (
                          <button
                            className="btn btn-primary"
                            onClick={() => {
                              setEditing(null);
                              setFormOpen(true);
                            }}
                          >
                            <Plus size={14} />
                            注册设备
                          </button>
                        ) : undefined
                      }
                    />
                  </td>
                </tr>
              )}
              {data?.list.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link
                      to={`/devices/${item.id}`}
                      className="text-[13px] font-medium text-ink-900 hover:text-teal-700"
                    >
                      {item.deviceName}
                    </Link>
                    <div className="font-mono text-[11px] text-slate-400">{item.deviceId}</div>
                  </td>
                  <td>
                    <div className="text-[12px] text-ink-900">{item.productName}</div>
                    <div className="font-mono text-[11px] text-slate-400">{item.productKey}</div>
                  </td>
                  <td>
                    <Badge tone={statusMeta[item.status]?.tone ?? 'slate'}>
                      {statusMeta[item.status]?.label ?? item.status}
                    </Badge>
                  </td>
                  <td>
                    <div className="flex max-w-[220px] flex-wrap gap-1">
                      {item.tags.length === 0 && <span className="text-[11px] text-slate-300">—</span>}
                      {item.tags.slice(0, 3).map((tag) => (
                        <Badge key={tag} tone="slate">
                          {tag}
                        </Badge>
                      ))}
                      {item.tags.length > 3 && (
                        <span className="text-[11px] text-slate-400">+{item.tags.length - 3}</span>
                      )}
                    </div>
                  </td>
                  <td className="data-num text-[12px] text-slate-600">{item.lastSeenAt ?? '—'}</td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      <Link
                        to={`/devices/${item.id}`}
                        className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                      >
                        详情
                      </Link>
                      {canUpdate && (
                        <button
                          className="rounded-xs px-2 py-1 text-[12px] text-slate-600 hover:bg-mist-50"
                          onClick={() => {
                            setEditing(item);
                            setFormOpen(true);
                          }}
                        >
                          编辑
                        </button>
                      )}
                      {canUpdate && (
                        <button
                          className={`rounded-xs px-2 py-1 text-[12px] hover:bg-mist-50 ${
                            item.status === 'disabled' ? 'text-teal-700' : 'text-amber-600'
                          }`}
                          onClick={() => setStatusTarget(item)}
                        >
                          {item.status === 'disabled' ? '启用' : '停用'}
                        </button>
                      )}
                      {canDelete && (
                        <button
                          className="rounded-xs px-2 py-1 text-[12px] text-coral-600 hover:bg-mist-50"
                          onClick={() => setDeleteTarget(item)}
                        >
                          删除
                        </button>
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

      <DeviceFormModal
        open={formOpen}
        device={editing}
        products={products}
        onClose={() => setFormOpen(false)}
        onCreated={(credential) => {
          setCredentials([credential]);
          setCredentialOpen(true);
          void mutate();
        }}
        onSaved={() => void mutate()}
      />

      <BatchCreateModal
        open={batchOpen}
        products={products}
        onClose={() => setBatchOpen(false)}
        onCreated={(created) => {
          setCredentials(created);
          setCredentialOpen(true);
          void mutate();
        }}
      />

      <DeviceCredentialModal
        open={credentialOpen}
        credentials={credentials}
        onClose={() => setCredentialOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.status === 'disabled' ? '启用设备' : '停用设备'}
        description={
          statusTarget?.status === 'disabled'
            ? `启用后「${statusTarget?.deviceName}」可重新连接平台。`
            : `停用后「${statusTarget?.deviceName}」将无法通过 MQTT 认证接入。`
        }
        confirmText={statusTarget?.status === 'disabled' ? '启用' : '停用'}
        danger={statusTarget?.status !== 'disabled'}
        loading={statusLoading}
        onConfirm={handleToggleStatus}
        onClose={() => setStatusTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除设备"
        description={`确认删除「${deleteTarget?.deviceName}」吗？设备影子会一并删除，该操作不可恢复。`}
        confirmText="删除"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
