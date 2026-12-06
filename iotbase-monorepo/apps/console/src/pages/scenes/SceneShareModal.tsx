import { useState } from 'react';
import useSWR from 'swr';
import { Clock3, Copy, ExternalLink, Link2, Plus, Trash2 } from 'lucide-react';
import type { SceneShareItem } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

const EXPIRY_OPTIONS = [
  { value: '0', label: '永久有效' },
  { value: '1', label: '1 小时' },
  { value: '24', label: '24 小时' },
  { value: '168', label: '7 天' },
  { value: '720', label: '30 天' },
];

function shareUrl(token: string): string {
  return `${window.location.origin}/share/scene/${token}`;
}

export function SceneShareModal({
  open,
  sceneId,
  sceneName,
  onClose,
}: {
  open: boolean;
  sceneId: number;
  sceneName: string;
  onClose: () => void;
}) {
  const {
    data: shares,
    isLoading,
    error,
    mutate,
  } = useSWR<SceneShareItem[]>(open ? `/scenes/${sceneId}/shares` : null, fetcher);
  const [name, setName] = useState('');
  const [expiry, setExpiry] = useState('0');
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<SceneShareItem | null>(null);
  const [removing, setRemoving] = useState(false);

  async function handleCreate(): Promise<void> {
    setCreating(true);
    try {
      const share = await apiRequest<SceneShareItem>(`/scenes/${sceneId}/shares`, {
        method: 'POST',
        body: {
          name: name.trim() || null,
          expiresInHours: Number(expiry) || 0,
        },
      });
      setName('');
      setExpiry('0');
      void mutate();
      try {
        await navigator.clipboard.writeText(shareUrl(share.token));
        toast('分享链接已创建并复制，只读大屏无需登录即可访问');
      } catch {
        toast('分享链接已创建，可在下方复制链接');
      }
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '创建分享失败', 'error');
    } finally {
      setCreating(false);
    }
  }

  async function handleCopy(share: SceneShareItem): Promise<void> {
    try {
      await navigator.clipboard.writeText(shareUrl(share.token));
      toast('分享链接已复制');
    } catch {
      toast('复制失败，请检查浏览器剪贴板权限', 'error');
    }
  }

  async function handleDelete(): Promise<void> {
    if (!deleting) return;
    setRemoving(true);
    try {
      await apiRequest(`/scenes/${sceneId}/shares/${deleting.id}`, { method: 'DELETE' });
      toast('分享链接已删除');
      setDeleting(null);
      void mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '删除失败', 'error');
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      <Modal
        open={open}
        title={`分享场景 · ${sceneName}`}
        description="生成只读大屏链接，无需登录即可查看平面图、设备状态、告警与遥测。"
        width="max-w-[640px]"
        onClose={onClose}
        footer={
          <button className="btn btn-ghost" onClick={onClose}>
            关闭
          </button>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xs border border-mist-200 bg-mist-50/50 p-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_140px_auto]">
              <div>
                <label className="label">名称（可选）</label>
                <input
                  className="input h-8"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="如：一楼值班大屏"
                  maxLength={64}
                />
              </div>
              <div>
                <label className="label">有效期</label>
                <select
                  className="input h-8"
                  value={expiry}
                  onChange={(event) => setExpiry(event.target.value)}
                >
                  {EXPIRY_OPTIONS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <button
                  className="btn btn-primary h-8"
                  onClick={() => void handleCreate()}
                  disabled={creating}
                >
                  <Plus size={13} />
                  {creating ? '创建中…' : '创建链接'}
                </button>
              </div>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              链接持有者只能查看，不能编辑场景；删除链接后立即失效。
            </p>
          </div>

          {error ? (
            <div className="text-center text-[12px] text-coral-600">
              分享链接加载失败：{error.message}
            </div>
          ) : isLoading && !shares ? (
            <div className="py-6 text-center text-[12px] text-slate-400">正在加载分享链接…</div>
          ) : (shares?.length ?? 0) === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <Link2 size={18} className="text-slate-300" />
              <p className="text-[12px] text-slate-400">还没有分享链接</p>
            </div>
          ) : (
            <ul className="divide-y divide-mist-100 rounded-xs border border-mist-200">
              {shares!.map((share) => (
                <li key={share.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] text-ink-900">
                        {share.name || '未命名分享'}
                      </span>
                      <span className="flex items-center gap-1 text-[10.5px] text-slate-400">
                        <Clock3 size={10} />
                        {share.expiresAt ? `至 ${share.expiresAt}` : '永久有效'}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10.5px] text-slate-400">
                      /share/scene/{share.token}
                    </div>
                  </div>
                  <button className="btn btn-ghost h-7" onClick={() => void handleCopy(share)}>
                    <Copy size={12} />
                    复制
                  </button>
                  <a
                    className="btn btn-ghost h-7"
                    href={shareUrl(share.token)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={12} />
                    打开
                  </a>
                  <button
                    className="rounded-xs p-1.5 text-slate-400 hover:bg-coral-100/40 hover:text-coral-600"
                    onClick={() => setDeleting(share)}
                    aria-label="删除分享链接"
                  >
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="删除分享链接"
        description={`确认删除「${deleting?.name || '未命名分享'}」？已打开的页面将无法继续刷新。`}
        confirmText="删除"
        danger
        loading={removing}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
