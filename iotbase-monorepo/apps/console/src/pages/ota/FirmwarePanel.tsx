import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Download, Search, Trash2, UploadCloud } from 'lucide-react';
import type { FirmwareItem, Paginated, ProductDetail } from '@iotbase/types';
import { apiRequest, ApiError, fetcher, getToken } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';
import { formatBytes } from './meta';

interface FirmwareEnvelope {
  code: number;
  message: string;
  data: FirmwareItem;
}

async function uploadFirmware(form: FormData): Promise<FirmwareItem> {
  const token = getToken();
  const response = await fetch('/api/ota/firmwares', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  let envelope: FirmwareEnvelope | null = null;
  try {
    envelope = (await response.json()) as FirmwareEnvelope;
  } catch {
    throw new ApiError(`上传失败（HTTP ${response.status}）`, -1, response.status);
  }
  if (!response.ok || !envelope || envelope.code !== 200) {
    throw new ApiError(envelope?.message || '上传失败', envelope?.code ?? -1, response.status);
  }
  return envelope.data;
}

function UploadFirmwareModal({
  open,
  products,
  onClose,
  onUploaded,
}: {
  open: boolean;
  products: ProductDetail[];
  onClose: () => void;
  onUploaded: () => void;
}) {
  const [productId, setProductId] = useState('');
  const [version, setVersion] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProductId(String(products[0]?.id ?? ''));
    setVersion('');
    setTitle('');
    setDescription('');
    setFile(null);
    setError(null);
  }, [open, products]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!productId) {
      setError('请选择固件所属产品');
      return;
    }
    if (!file) {
      setError('请选择固件文件');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const form = new FormData();
      form.set('productId', productId);
      form.set('version', version.trim());
      form.set('title', title.trim());
      form.set('description', description.trim());
      form.set('file', file);
      await uploadFirmware(form);
      toast('固件已上传');
      onUploaded();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '上传失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="上传固件包"
      description="固件保存在 API 本地存储目录（OTA_STORAGE_DIR），设备通过带签名的下载 URL 获取。"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="firmware-form"
            type="submit"
            disabled={submitting}
          >
            {submitting ? '上传中…' : '上传固件'}
          </button>
        </>
      }
    >
      <form id="firmware-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div>
          <label className="label">所属产品</label>
          <select
            className="input"
            value={productId}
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
            <label className="label">版本号</label>
            <input
              className="input font-mono"
              value={version}
              onChange={(event) => setVersion(event.target.value)}
              placeholder="如：1.2.0"
              required
            />
          </div>
          <div>
            <label className="label">固件名称</label>
            <input
              className="input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="选填，默认按版本号生成"
            />
          </div>
        </div>
        <div>
          <label className="label">固件文件（≤ 64MB）</label>
          <input
            className="input h-9 py-1.5"
            type="file"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            required
          />
          {file && (
            <p className="mt-1 text-[11px] text-slate-400">
              {file.name} · {formatBytes(file.size)}
            </p>
          )}
        </div>
        <div>
          <label className="label">说明</label>
          <input
            className="input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="选填，如：修复传感器校准问题"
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

export function FirmwarePanel({
  products,
  canManage,
}: {
  products: ProductDetail[];
  canManage: boolean;
}) {
  const [productId, setProductId] = useState('');
  const [status, setStatus] = useState('');
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');

  const query = new URLSearchParams({ pageSize: '200' });
  if (productId) query.set('productId', productId);
  if (status) query.set('status', status);
  if (keyword) query.set('keyword', keyword);

  const { data, isLoading, error, mutate } = useSWR<Paginated<FirmwareItem>>(
    `/ota/firmwares?${query.toString()}`,
    fetcher,
  );
  const firmwares = data?.list ?? [];

  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleting, setDeleting] = useState<FirmwareItem | null>(null);
  const [removing, setRemoving] = useState(false);

  async function handleDelete() {
    if (!deleting) return;
    setRemoving(true);
    try {
      await apiRequest(`/ota/firmwares/${deleting.id}`, { method: 'DELETE' });
      toast('固件已删除');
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
      <div className="panel">
        <div className="flex flex-wrap items-center gap-2 border-b border-mist-200 px-4 py-3">
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setKeyword(keywordInput.trim());
            }}
          >
            <div className="relative">
              <Search
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                className="input h-8 w-[220px] pl-8"
                value={keywordInput}
                onChange={(event) => setKeywordInput(event.target.value)}
                placeholder="搜索版本、名称或说明"
              />
            </div>
            <button className="btn btn-ghost h-8" type="submit">
              搜索
            </button>
          </form>
          <select
            className="input h-8 w-[180px]"
            value={productId}
            onChange={(event) => setProductId(event.target.value)}
            aria-label="筛选产品"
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
            onChange={(event) => setStatus(event.target.value)}
            aria-label="固件状态"
          >
            <option value="">全部状态</option>
            <option value="active">可用</option>
            <option value="archived">已归档</option>
          </select>
          <span className="text-[11px] text-slate-400">共 {data?.total ?? 0} 个固件</span>
          {canManage && (
            <button className="btn btn-primary ml-auto h-8" onClick={() => setUploadOpen(true)}>
              <UploadCloud size={14} />
              上传固件
            </button>
          )}
        </div>

        {error ? (
          <div className="flex items-center justify-between gap-3 px-4 py-6 text-[12px] text-coral-600">
            <span>固件加载失败：{error.message}</span>
            <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
              重试
            </button>
          </div>
        ) : isLoading && !data ? (
          <div className="px-4 py-10 text-center text-[12px] text-slate-400">正在加载固件…</div>
        ) : firmwares.length === 0 ? (
          <EmptyState
            icon={<UploadCloud size={16} />}
            title="还没有固件包"
            description="上传产品固件后即可创建升级任务，按产品或指定设备批量下发。"
            action={
              canManage ? (
                <button className="btn btn-primary" onClick={() => setUploadOpen(true)}>
                  <UploadCloud size={14} />
                  上传固件
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="hairline-table">
              <thead>
                <tr>
                  <th>版本 / 名称</th>
                  <th>产品</th>
                  <th>文件</th>
                  <th>SHA256</th>
                  <th>状态</th>
                  <th>创建时间</th>
                  <th className="text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {firmwares.map((firmware) => (
                  <tr key={firmware.id}>
                    <td>
                      <div className="font-mono text-[13px] text-ink-900">v{firmware.version}</div>
                      <div className="text-[11px] text-slate-500">{firmware.title}</div>
                    </td>
                    <td>
                      <div className="text-[12px] text-ink-900">{firmware.productName}</div>
                      <div className="font-mono text-[10.5px] text-slate-400">
                        {firmware.productKey}
                      </div>
                    </td>
                    <td>
                      <div className="max-w-[180px] truncate text-[12px] text-slate-600">
                        {firmware.fileName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {formatBytes(firmware.sizeBytes)}
                      </div>
                    </td>
                    <td>
                      <span
                        className="font-mono text-[11px] text-slate-500"
                        title={firmware.checksum}
                      >
                        {firmware.checksum.slice(0, 12)}…
                      </span>
                    </td>
                    <td>
                      <Badge tone={firmware.status === 'active' ? 'teal' : 'slate'}>
                        {firmware.status === 'active' ? '可用' : '已归档'}
                      </Badge>
                    </td>
                    <td className="data-num text-[11px] text-slate-600">{firmware.createdAt}</td>
                    <td>
                      <div className="flex items-center justify-end gap-1">
                        <button
                          className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                          onClick={() => window.open(firmware.downloadUrl, '_blank', 'noopener')}
                        >
                          <Download size={12} className="mr-1 inline" />
                          下载
                        </button>
                        {canManage && (
                          <button
                            className="rounded-xs p-1.5 text-slate-400 hover:bg-coral-100/40 hover:text-coral-600"
                            onClick={() => setDeleting(firmware)}
                            aria-label="删除固件"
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
      </div>

      <UploadFirmwareModal
        open={uploadOpen}
        products={products}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => void mutate()}
      />
      <ConfirmDialog
        open={deleting !== null}
        title="删除固件包"
        description={`确认删除固件 v${deleting?.version ?? ''}？已有升级任务引用时不允许删除。`}
        confirmText="删除"
        danger
        loading={removing}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
