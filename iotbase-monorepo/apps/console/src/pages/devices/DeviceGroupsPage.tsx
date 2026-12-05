import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import useSWR from 'swr';
import { ArrowLeft, FolderTree, PencilLine, Plus, Trash2 } from 'lucide-react';
import type { DeviceGroupItem } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';

function GroupFormModal({
  open,
  group,
  onClose,
  onSaved,
}: {
  open: boolean;
  group: DeviceGroupItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(group?.name ?? '');
    setDescription(group?.description ?? '');
    setError(null);
  }, [open, group]);

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (group) {
        await apiRequest(`/device-groups/${group.id}`, {
          method: 'PUT',
          body: { name: name.trim(), description: description.trim() || null },
        });
        toast('分组已更新');
      } else {
        await apiRequest('/device-groups', {
          method: 'POST',
          body: { name: name.trim(), description: description.trim() || null },
        });
        toast('分组已创建');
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
      title={group ? `编辑分组 · ${group.name}` : '新建设备分组'}
      description="分组用于按业务 / 区域 / 产线组织设备，可在设备列表中筛选与批量设置。"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button className="btn btn-primary" form="group-form" type="submit" disabled={submitting}>
            {submitting ? '保存中…' : group ? '保存' : '创建分组'}
          </button>
        </>
      }
    >
      <form id="group-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div>
          <label className="label">分组名称</label>
          <input
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="如：一号厂房 / 华东片区 / 研发测试"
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
            placeholder="选填，说明分组用途"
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

export function DeviceGroupsPage() {
  const canUpdate = usePermission()('device:update');
  const { data, isLoading, error, mutate } = useSWR<DeviceGroupItem[]>(
    '/device-groups',
    fetcher,
    { refreshInterval: 15_000 },
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DeviceGroupItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeviceGroupItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const groups = data ?? [];
  const groupedDevices = groups.reduce((sum, group) => sum + group.deviceCount, 0);

  async function handleDelete(): Promise<void> {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/device-groups/${deleteTarget.id}`, { method: 'DELETE' });
      toast('分组已删除，组内设备已变为未分组');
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
            <Link to="/devices" className="hover:text-slate-600">
              设备管理
            </Link>
            <span>/</span>
            <span>设备分组</span>
          </div>
          <h1 className="mt-1.5 text-[20px] font-semibold tracking-tight text-ink-900">
            设备分组
          </h1>
          <p className="mt-1 text-[13px] text-slate-600">
            按业务、区域或产线组织设备，用于筛选、批量设置分组与分组统计。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/devices" className="btn btn-ghost">
            <ArrowLeft size={14} />
            返回设备列表
          </Link>
          {canUpdate && (
            <button
              className="btn btn-primary"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus size={14} />
              新建分组
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="panel px-4 py-3">
          <div className="text-[11px] text-slate-400">分组数量</div>
          <div className="mt-1 text-[18px] font-semibold text-ink-900">{groups.length}</div>
          <div className="mt-0.5 text-[11px] text-slate-400">按业务/区域组织设备</div>
        </div>
        <div className="panel px-4 py-3">
          <div className="text-[11px] text-slate-400">已分组设备</div>
          <div className="mt-1 text-[18px] font-semibold text-ink-900">{groupedDevices}</div>
          <div className="mt-0.5 text-[11px] text-slate-400">可随时批量调整</div>
        </div>
      </div>

      {error ? (
        <div className="panel flex flex-col items-center gap-2 px-4 py-12 text-center">
          <p className="text-[13px] text-coral-600">分组加载失败：{error.message}</p>
          <button className="btn btn-ghost" onClick={() => void mutate()}>
            重试
          </button>
        </div>
      ) : isLoading && !data ? (
        <div className="panel px-4 py-12 text-center text-[13px] text-slate-400">
          正在加载分组…
        </div>
      ) : groups.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<FolderTree size={16} />}
            title="还没有设备分组"
            description="创建分组后，可在设备列表中按分组筛选，或选中多台设备批量设置分组。"
            action={
              canUpdate ? (
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus size={14} />
                  新建分组
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((group) => (
            <section key={group.id} className="panel flex flex-col p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xs border border-teal-100 bg-teal-50 text-teal-700">
                    <FolderTree size={16} />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium text-ink-900">
                      {group.name}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      更新于 {group.updatedAt}
                    </div>
                  </div>
                </div>
                <Badge tone={group.deviceCount > 0 ? 'teal' : 'slate'}>
                  {group.deviceCount} 台
                </Badge>
              </div>

              <p className="mt-3 line-clamp-2 min-h-8 text-[12px] leading-relaxed text-slate-600">
                {group.description || '未填写描述'}
              </p>

              <div className="mt-3 flex items-center justify-between border-t border-mist-100 pt-3">
                <Link
                  to={`/devices?groupId=${group.id}`}
                  className="text-[12px] font-medium text-teal-700 hover:text-teal-800"
                >
                  查看组内设备
                </Link>
                {canUpdate && (
                  <div className="flex items-center gap-1">
                    <button
                      className="rounded-xs p-1.5 text-slate-500 hover:bg-mist-50 hover:text-ink-900"
                      onClick={() => {
                        setEditing(group);
                        setFormOpen(true);
                      }}
                      aria-label={`编辑分组 ${group.name}`}
                      title="编辑"
                    >
                      <PencilLine size={14} />
                    </button>
                    <button
                      className="rounded-xs p-1.5 text-slate-500 hover:bg-mist-50 hover:text-coral-600"
                      onClick={() => setDeleteTarget(group)}
                      aria-label={`删除分组 ${group.name}`}
                      title="删除"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      <GroupFormModal
        open={formOpen}
        group={editing}
        onClose={() => setFormOpen(false)}
        onSaved={() => void mutate()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除设备分组"
        description={`确认删除「${deleteTarget?.name}」吗？组内 ${deleteTarget?.deviceCount ?? 0} 台设备会变为未分组，设备本身不会被删除。`}
        confirmText="删除分组"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
