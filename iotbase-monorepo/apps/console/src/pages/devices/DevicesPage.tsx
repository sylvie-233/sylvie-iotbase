import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import { Cpu, Download, ExternalLink, FolderTree, Plus, Search, Upload, X } from 'lucide-react';
import type {
  BatchDeviceResult,
  DeviceCredential,
  DeviceGroupItem,
  DeviceItem,
  Paginated,
  ProductDetail,
} from '@iotbase/types';
import { apiRequest, ApiError, downloadFile, fetcher } from '@/lib/api';
import { emulatorUrl } from '@/lib/links';
import { useBranding } from '@/hooks/useBranding';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';
import { DeviceFormModal } from '@/components/device/DeviceFormModal';
import { DeviceImportModal } from '@/components/device/DeviceImportModal';
import { DeviceCredentialModal } from '@/components/device/DeviceCredentialModal';

const PAGE_SIZE = 20;

const statusMeta: Record<string, { label: string; tone: 'teal' | 'amber' | 'coral' | 'slate' }> = {
  online: { label: '在线', tone: 'teal' },
  offline: { label: '离线', tone: 'slate' },
  inactive: { label: '未激活', tone: 'amber' },
  disabled: { label: '已停用', tone: 'coral' },
};

function BatchCreateModal({
  open,
  products,
  groups,
  onClose,
  onCreated,
}: {
  open: boolean;
  products: ProductDetail[];
  groups: DeviceGroupItem[];
  onClose: () => void;
  onCreated: (credentials: DeviceCredential[]) => void;
}) {
  const [productId, setProductId] = useState('');
  const [count, setCount] = useState('5');
  const [prefix, setPrefix] = useState('');
  const [groupId, setGroupId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!productId && !products[0]?.id) {
      setError('请先创建产品');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await apiRequest<BatchDeviceResult>('/devices/batch', {
        method: 'POST',
        body: {
          productId: Number(productId || products[0]?.id),
          count: Number(count),
          namePrefix: prefix || undefined,
          groupId: groupId ? Number(groupId) : null,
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
            {products.length === 0 && <option value="">请先创建产品</option>}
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
        <div>
          <label className="label">设备分组</label>
          <select
            className="input"
            value={groupId}
            onChange={(event) => setGroupId(event.target.value)}
          >
            <option value="">未分组</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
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
  const branding = useBranding();
  const canUpdate = usePermission()('device:update');
  const canDelete = usePermission()('device:delete');
  const [searchParams, setSearchParams] = useSearchParams();

  // 全部筛选与页码由 URL 驱动，支持分享深链、刷新与浏览器前进后退
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const keyword = searchParams.get('keyword') ?? '';
  const productId = searchParams.get('productId') ?? '';
  const status = searchParams.get('status') ?? '';
  const groupId = searchParams.get('groupId') ?? '';
  const [searchInput, setSearchInput] = useState(keyword);
  useEffect(() => setSearchInput(keyword), [keyword]);

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (keyword) query.set('keyword', keyword);
  if (productId) query.set('productId', productId);
  if (status) query.set('status', status);
  if (groupId) query.set('groupId', groupId);

  const { data, isLoading, error, mutate } = useSWR<Paginated<DeviceItem>>(
    `/devices?${query.toString()}`,
    fetcher,
    // 在线状态与最近活跃需要随上报自动更新，避免用户误以为接入失败
    { refreshInterval: 60_000 },
  );
  const { data: productsData } = useSWR<Paginated<ProductDetail>>(
    '/products?page=1&pageSize=200',
    fetcher,
  );
  const { data: groupsData, mutate: mutateGroups } = useSWR<DeviceGroupItem[]>(
    '/device-groups',
    fetcher,
    { refreshInterval: 30_000 },
  );
  const products = productsData?.list ?? [];
  const groups = groupsData ?? [];
  const devices = data?.list ?? [];

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DeviceItem | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [credentials, setCredentials] = useState<DeviceCredential[]>([]);
  const [credentialOpen, setCredentialOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState<DeviceItem | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeviceItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [exporting, setExporting] = useState(false);

  const allSelected = devices.length > 0 && devices.every((item) => selected.has(item.id));

  function clearSelection(): void {
    setSelected(new Set());
  }

  function updateFilter(patch: Record<string, string | null>): void {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    // 修改筛选条件时回到第一页；翻页时保留 page
    if (!('page' in patch)) next.delete('page');
    setSearchParams(next, { replace: true });
    clearSelection();
  }

  // URL 变化（深链、筛选或翻页）时清空跨页选择
  const searchKey = searchParams.toString();
  useEffect(() => {
    setSelected(new Set());
  }, [searchKey]);

  function toggleAll(): void {
    setSelected(allSelected ? new Set() : new Set(devices.map((item) => item.id)));
  }

  function toggleOne(id: number): void {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    updateFilter({ keyword: searchInput.trim() || null });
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
      setSelected((current) => {
        const next = new Set(current);
        next.delete(deleteTarget.id);
        return next;
      });
      void mutate();
      void mutateGroups();
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '删除失败', 'error');
    } finally {
      setDeleting(false);
    }
  }

  async function handleAssignGroup() {
    setAssigning(true);
    try {
      const result = await apiRequest<{ updated: number }>('/devices/assign-group', {
        method: 'POST',
        body: {
          deviceIds: [...selected],
          groupId: assignTarget ? Number(assignTarget) : null,
        },
      });
      toast(`已更新 ${result.updated} 台设备的分组`);
      setAssignOpen(false);
      clearSelection();
      void mutate();
      void mutateGroups();
    } catch (error) {
      toast(error instanceof ApiError ? error.message : '设置分组失败', 'error');
    } finally {
      setAssigning(false);
    }
  }

  async function handleExport() {
    setExporting(true);
    try {
      const exportQuery: Record<string, string> = {};
      if (keyword) exportQuery.keyword = keyword;
      if (productId) exportQuery.productId = productId;
      if (status) exportQuery.status = status;
      if (groupId) exportQuery.groupId = groupId;
      await downloadFile('/devices/export', {
        query: exportQuery,
        fallbackName: 'devices.csv',
      });
      toast('设备清单 CSV 已开始下载');
    } catch (error) {
      toast(error instanceof Error ? error.message : '导出失败', 'error');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">设备管理</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            管理设备生命周期、分组与一机一密凭证，在线状态由 MQTT 接入实时维护。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {branding.features.emulator && (
            <a className="btn btn-ghost" href={emulatorUrl()} target="_blank" rel="noreferrer">
              设备模拟器
              <ExternalLink size={13} className="text-slate-400" />
            </a>
          )}
          <Link to="/device-groups" className="btn btn-ghost">
            <FolderTree size={14} />
            设备分组
          </Link>
          <button
            className="btn btn-ghost"
            onClick={() => void handleExport()}
            disabled={exporting}
          >
            <Download size={14} />
            {exporting ? '导出中…' : '导出'}
          </button>
          {canCreate && (
            <>
              <button className="btn btn-ghost" onClick={() => setImportOpen(true)}>
                <Upload size={14} />
                导入
              </button>
              <button className="btn btn-ghost" onClick={() => setBatchOpen(true)}>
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
            </>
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
                placeholder="搜索设备名称或 DeviceId"
                aria-label="搜索设备"
              />
            </div>
            <button className="btn btn-ghost h-8" type="submit">
              搜索
            </button>
          </form>
          <select
            className="input h-8 w-[180px]"
            value={productId}
            onChange={(event) => updateFilter({ productId: event.target.value || null })}
            aria-label="筛选所属产品"
          >
            <option value="">全部产品</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </select>
          <select
            className="input h-8 w-[160px]"
            value={groupId}
            onChange={(event) => updateFilter({ groupId: event.target.value || null })}
            aria-label="筛选设备分组"
          >
            <option value="">全部分组</option>
            <option value="-1">未分组</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}（{group.deviceCount}）
              </option>
            ))}
          </select>
          <select
            className="input h-8 w-[120px]"
            value={status}
            onChange={(event) => updateFilter({ status: event.target.value || null })}
            aria-label="筛选设备状态"
          >
            <option value="">全部状态</option>
            <option value="online">在线</option>
            <option value="offline">离线</option>
            <option value="inactive">未激活</option>
            <option value="disabled">已停用</option>
          </select>
        </div>

        {selected.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-100 bg-teal-50/50 px-4 py-2">
            <span className="text-[12px] text-teal-800">
              已选 <span className="data-num font-semibold">{selected.size}</span> 台设备
            </span>
            <div className="flex items-center gap-2">
              {canUpdate && (
                <button
                  className="btn btn-ghost h-7"
                  onClick={() => {
                    setAssignTarget('');
                    setAssignOpen(true);
                  }}
                >
                  <FolderTree size={13} />
                  设置分组
                </button>
              )}
              <button className="btn btn-ghost h-7" onClick={clearSelection}>
                <X size={13} />
                取消选择
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th className="w-10">
                  <input
                    type="checkbox"
                    className="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    aria-label="全选当前页设备"
                  />
                </th>
                <th>设备</th>
                <th>产品</th>
                <th>分组</th>
                <th>状态</th>
                <th className="hidden lg:table-cell">标签</th>
                <th className="hidden md:table-cell">最近活跃</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    正在加载设备…
                  </td>
                </tr>
              )}
              {error && !isLoading && (
                <tr>
                  <td colSpan={8}>
                    <div className="flex items-center justify-center gap-3 py-10 text-[12px] text-coral-600">
                      设备加载失败：{error.message}
                      <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
                        重试
                      </button>
                    </div>
                  </td>
                </tr>
              )}
              {!isLoading && !error && devices.length === 0 && (
                <tr>
                  <td colSpan={8}>
                    <EmptyState
                      icon={<Cpu size={16} />}
                      title="暂无设备"
                      description="注册第一台设备，使用 DeviceId 与密钥通过 MQTT 接入；也可以通过 CSV 批量导入。"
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
              {devices.map((item) => (
                <tr key={item.id} className={selected.has(item.id) ? 'bg-teal-50/40' : undefined}>
                  <td>
                    <input
                      type="checkbox"
                      className="checkbox"
                      checked={selected.has(item.id)}
                      onChange={() => toggleOne(item.id)}
                      aria-label={`选择设备 ${item.deviceName}`}
                    />
                  </td>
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
                    {item.groupName ? (
                      <Link
                        to={`/devices?groupId=${item.groupId}`}
                        className="inline-flex"
                        title="查看该分组设备"
                      >
                        <Badge tone="blue">
                          <FolderTree size={10} />
                          {item.groupName}
                        </Badge>
                      </Link>
                    ) : (
                      <span className="text-[11px] text-slate-300">未分组</span>
                    )}
                  </td>
                  <td>
                    <Badge tone={statusMeta[item.status]?.tone ?? 'slate'}>
                      {statusMeta[item.status]?.label ?? item.status}
                    </Badge>
                  </td>
                  <td className="hidden lg:table-cell">
                    <div className="flex max-w-[200px] flex-wrap gap-1">
                      {item.tags.length === 0 && (
                        <span className="text-[11px] text-slate-300">—</span>
                      )}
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
                  <td className="data-num hidden text-[12px] text-slate-600 md:table-cell">
                    {item.lastSeenAt ?? '—'}
                  </td>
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
          onChange={(next) => updateFilter({ page: next > 1 ? String(next) : null })}
        />
      </div>

      <DeviceFormModal
        open={formOpen}
        device={editing}
        products={products}
        groups={groups}
        onClose={() => setFormOpen(false)}
        onCreated={(credential) => {
          setCredentials([credential]);
          setCredentialOpen(true);
          void mutate();
          void mutateGroups();
        }}
        onSaved={() => {
          void mutate();
          void mutateGroups();
        }}
      />

      <BatchCreateModal
        open={batchOpen}
        products={products}
        groups={groups}
        onClose={() => setBatchOpen(false)}
        onCreated={(created) => {
          setCredentials(created);
          setCredentialOpen(true);
          void mutate();
          void mutateGroups();
        }}
      />

      <DeviceImportModal
        open={importOpen}
        products={products}
        groups={groups}
        onClose={() => setImportOpen(false)}
        onCreated={(created) => {
          setCredentials(created);
          setCredentialOpen(true);
        }}
        onImported={() => {
          void mutate();
          void mutateGroups();
        }}
      />

      <DeviceCredentialModal
        open={credentialOpen}
        credentials={credentials}
        onClose={() => setCredentialOpen(false)}
      />

      <Modal
        open={assignOpen}
        title="设置设备分组"
        description={`将选中的 ${selected.size} 台设备移动到目标分组；选择「未分组」可移出当前分组。`}
        onClose={() => setAssignOpen(false)}
        footer={
          <>
            <button
              className="btn btn-ghost"
              onClick={() => setAssignOpen(false)}
              disabled={assigning}
            >
              取消
            </button>
            <button
              className="btn btn-primary"
              onClick={() => void handleAssignGroup()}
              disabled={assigning}
            >
              {assigning ? '保存中…' : '保存'}
            </button>
          </>
        }
      >
        <label className="label">目标分组</label>
        <select
          className="input"
          value={assignTarget}
          onChange={(event) => setAssignTarget(event.target.value)}
        >
          <option value="">未分组（移出分组）</option>
          {groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>
      </Modal>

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
