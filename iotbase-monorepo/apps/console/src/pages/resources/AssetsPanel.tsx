import { useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Copy, ImagePlus, Palette, Search, Trash2 } from 'lucide-react';
import type { AssetItem } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

const ASSET_KINDS = [
  { value: 'icon', label: '图标' },
  { value: 'background', label: '背景' },
  { value: 'image', label: '图片' },
] as const;

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function UploadAssetModal({
  open,
  onClose,
  onUploaded,
}: {
  open: boolean;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState('icon');
  const [description, setDescription] = useState('');
  const [mimeType, setMimeType] = useState('');
  const [dataUrl, setDataUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setKind('icon');
    setDescription('');
    setMimeType('');
    setDataUrl('');
    setError(null);
  }, [open]);

  function handleFile(file: File | null) {
    setError(null);
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('请选择图片文件（PNG / JPEG / SVG 等）');
      return;
    }
    if (file.size > 512 * 1024) {
      setError('图片不能超过 512KB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDataUrl(String(reader.result ?? ''));
      setMimeType(file.type);
      if (!name) setName(file.name.replace(/\.[^.]+$/, ''));
    };
    reader.onerror = () => setError('读取图片失败');
    reader.readAsDataURL(file);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!dataUrl || !mimeType) {
      setError('请先选择图片');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest<AssetItem>('/assets', {
        method: 'POST',
        body: {
          name,
          kind,
          mimeType,
          dataUrl,
          description: description || null,
        },
      });
      toast('素材已上传');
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
      title="上传素材"
      description="图片压缩为 data URL 存入 MySQL，单张不超过 512KB，可复制后用于场景背景、文档等。"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button className="btn btn-primary" form="asset-form" type="submit" disabled={submitting}>
            {submitting ? '上传中…' : '上传'}
          </button>
        </>
      }
    >
      <form id="asset-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">素材名称</label>
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="如：温度传感器图标"
              required
            />
          </div>
          <div>
            <label className="label">类型</label>
            <select
              className="input"
              value={kind}
              onChange={(event) => setKind(event.target.value)}
            >
              {ASSET_KINDS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="label">选择图片</label>
          <input
            className="input h-9 py-1.5"
            type="file"
            accept="image/*"
            onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
          />
          {dataUrl && (
            <div className="mt-2 flex items-center gap-3 rounded-xs border border-mist-200 bg-mist-50 p-2">
              <img src={dataUrl} alt="预览" className="h-16 w-16 rounded-xs object-contain" />
              <div className="text-[11px] text-slate-500">
                <div>{mimeType}</div>
                <div>{formatSize(dataUrl.length)}</div>
              </div>
            </div>
          )}
        </div>
        <div>
          <label className="label">描述</label>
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

export function AssetsPanel({ canManage }: { canManage: boolean }) {
  const [kind, setKind] = useState('');
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');

  const query = kind ? `?kind=${encodeURIComponent(kind)}` : '';
  const { data, isLoading, error, mutate } = useSWR<AssetItem[]>(`/assets${query}`, fetcher);
  const assets = (data ?? []).filter((asset) =>
    keyword ? asset.name.toLowerCase().includes(keyword.toLowerCase()) : true,
  );

  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleting, setDeleting] = useState<AssetItem | null>(null);
  const [removing, setRemoving] = useState(false);

  async function handleCopy(asset: AssetItem) {
    try {
      await navigator.clipboard.writeText(asset.dataUrl);
      toast('素材 Data URL 已复制');
    } catch {
      toast('复制失败，请检查浏览器剪贴板权限', 'error');
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setRemoving(true);
    try {
      await apiRequest(`/assets/${deleting.id}`, { method: 'DELETE' });
      toast('素材已删除');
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
                placeholder="搜索素材名称"
              />
            </div>
            <button className="btn btn-ghost h-8" type="submit">
              搜索
            </button>
          </form>
          <select
            className="input h-8 w-[130px]"
            value={kind}
            onChange={(event) => setKind(event.target.value)}
            aria-label="素材类型"
          >
            <option value="">全部类型</option>
            {ASSET_KINDS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <span className="text-[11px] text-slate-400">共 {assets.length} 个素材</span>
          {canManage && (
            <button className="btn btn-primary ml-auto h-8" onClick={() => setUploadOpen(true)}>
              <ImagePlus size={14} />
              上传素材
            </button>
          )}
        </div>

        {error ? (
          <div className="flex items-center justify-between gap-3 px-4 py-6 text-[12px] text-coral-600">
            <span>素材加载失败：{error.message}</span>
            <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
              重试
            </button>
          </div>
        ) : isLoading && !data ? (
          <div className="px-4 py-10 text-center text-[12px] text-slate-400">正在加载素材…</div>
        ) : assets.length === 0 ? (
          <EmptyState
            icon={<Palette size={16} />}
            title="还没有素材"
            description="上传图标、背景或示意图，供场景、文档与界面配置复用。"
            action={
              canManage ? (
                <button className="btn btn-primary" onClick={() => setUploadOpen(true)}>
                  <ImagePlus size={14} />
                  上传素材
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {assets.map((asset) => (
              <div key={asset.id} className="panel overflow-hidden">
                <div className="flex h-32 items-center justify-center bg-mist-50 p-2">
                  <img
                    src={asset.dataUrl}
                    alt={asset.name}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="border-t border-mist-100 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-medium text-ink-900">
                      {asset.name}
                    </span>
                    <Badge tone="slate">
                      {ASSET_KINDS.find((item) => item.value === asset.kind)?.label ?? asset.kind}
                    </Badge>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {formatSize(asset.sizeBytes)} · {asset.createdAt}
                  </div>
                </div>
                <div className="flex items-center justify-end gap-1 border-t border-mist-100 px-2 py-1.5">
                  <button
                    className="rounded-xs px-2 py-1 text-[11px] text-teal-700 hover:bg-teal-50"
                    onClick={() => void handleCopy(asset)}
                  >
                    <Copy size={12} className="mr-1 inline" />
                    复制 Data URL
                  </button>
                  {canManage && (
                    <button
                      className="rounded-xs p-1.5 text-slate-400 hover:bg-coral-100/40 hover:text-coral-600"
                      onClick={() => setDeleting(asset)}
                      aria-label="删除素材"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <UploadAssetModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => void mutate()}
      />
      <ConfirmDialog
        open={deleting !== null}
        title="删除素材"
        description={`确认删除素材「${deleting?.name ?? ''}」？已复制到其他位置的 data URL 不受影响。`}
        confirmText="删除"
        danger
        loading={removing}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
