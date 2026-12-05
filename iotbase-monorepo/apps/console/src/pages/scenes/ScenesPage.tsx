import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import useSWR from 'swr';
import { Cpu, Map, Plus, Trash2 } from 'lucide-react';
import type { SceneDetail, SceneListItem } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';

export function ScenesPage() {
  const navigate = useNavigate();
  const canManage = usePermission()('scene:manage');
  const { data, isLoading, error, mutate } = useSWR<SceneListItem[]>('/scenes', fetcher, {
    refreshInterval: 15_000,
  });
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SceneListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleCreate(event: FormEvent): Promise<void> {
    event.preventDefault();
    setCreating(true);
    try {
      const scene = await apiRequest<SceneDetail>('/scenes', {
        method: 'POST',
        body: { name: name.trim(), description: description.trim() || null },
      });
      toast('场景已创建');
      setCreateOpen(false);
      setName('');
      setDescription('');
      void mutate();
      navigate(`/scenes/${scene.id}`);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '创建失败', 'error');
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(): Promise<void> {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/scenes/${deleteTarget.id}`, { method: 'DELETE' });
      toast('场景已删除');
      setDeleteTarget(null);
      void mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '删除失败', 'error');
    } finally {
      setDeleting(false);
    }
  }

  const scenes = data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[20px] font-semibold tracking-tight text-ink-900">
            <Map size={18} className="text-teal-700" />
            数字孪生场景
          </h1>
          <p className="mt-1 text-[13px] text-slate-600">
            上传房间/厂区平面图，拖拽设备到平面图上，实时查看设备状态与遥测。支持保存多个场景。
          </p>
        </div>
        {canManage && (
          <button className="btn btn-primary" onClick={() => setCreateOpen(true)}>
            <Plus size={14} />
            新建场景
          </button>
        )}
      </div>

      {error ? (
        <div className="panel flex flex-col items-center gap-2 px-4 py-12 text-center">
          <p className="text-[13px] text-coral-600">场景加载失败：{error.message}</p>
          <button className="btn btn-ghost" onClick={() => void mutate()}>
            重试
          </button>
        </div>
      ) : isLoading && !data ? (
        <div className="panel px-4 py-12 text-center text-[13px] text-slate-400">
          正在加载场景…
        </div>
      ) : scenes.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Map size={16} />}
            title="还没有数字孪生场景"
            description="创建场景并上传平面图，把设备拖拽到房间/产线位置，即可在一块平面上查看设备实时状态。"
            action={
              canManage ? (
                <button className="btn btn-primary" onClick={() => setCreateOpen(true)}>
                  <Plus size={14} />
                  新建场景
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {scenes.map((scene) => (
            <section key={scene.id} className="panel overflow-hidden">
              <Link to={`/scenes/${scene.id}`} className="block">
                <div
                  className="relative flex h-[168px] items-center justify-center bg-mist-50"
                  style={
                    scene.thumbnailData
                      ? {
                          backgroundImage: `url(${scene.thumbnailData})`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        }
                      : {
                          backgroundImage:
                            'linear-gradient(#e3ecec 1px, transparent 1px), linear-gradient(90deg, #e3ecec 1px, transparent 1px)',
                          backgroundSize: '24px 24px',
                        }
                  }
                >
                  {!scene.thumbnailData && (
                    <div className="flex flex-col items-center gap-2 text-slate-400">
                      <Map size={26} />
                      <span className="text-[11px]">未上传平面图</span>
                    </div>
                  )}
                  <span className="absolute left-3 top-3">
                    <Badge tone="teal">
                      <Cpu size={10} />
                      {scene.deviceCount} 台设备
                    </Badge>
                  </span>
                </div>
              </Link>
              <div className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <Link
                    to={`/scenes/${scene.id}`}
                    className="truncate text-[14px] font-medium text-ink-900 hover:text-teal-700"
                  >
                    {scene.name}
                  </Link>
                  <div className="mt-0.5 truncate text-[11px] text-slate-400">
                    {scene.description || `更新于 ${scene.updatedAt}`}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Link
                    to={`/scenes/${scene.id}`}
                    className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                  >
                    打开
                  </Link>
                  {canManage && (
                    <button
                      className="rounded-xs p-1.5 text-slate-400 hover:bg-mist-50 hover:text-coral-600"
                      onClick={() => setDeleteTarget(scene)}
                      aria-label={`删除场景 ${scene.name}`}
                      title="删除"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            </section>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        title="新建数字孪生场景"
        description="创建后进入编辑页，可上传平面图并拖拽设备。"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setCreateOpen(false)} disabled={creating}>
              取消
            </button>
            <button className="btn btn-primary" form="scene-form" type="submit" disabled={creating}>
              {creating ? '创建中…' : '创建场景'}
            </button>
          </>
        }
      >
        <form id="scene-form" className="space-y-3.5" onSubmit={handleCreate}>
          <div>
            <label className="label">场景名称</label>
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="如：一号厂房 / 研发办公室"
              maxLength={64}
              required
            />
          </div>
          <div>
            <label className="label">描述</label>
            <textarea
              className="input h-[64px] resize-none py-2"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="选填"
              maxLength={255}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除场景"
        description={`确认删除「${deleteTarget?.name}」吗？场景中的设备节点会一并删除，设备本身不受影响。`}
        confirmText="删除"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
