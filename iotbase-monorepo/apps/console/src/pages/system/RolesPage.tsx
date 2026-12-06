import { useEffect, useMemo, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Plus, ShieldCheck } from 'lucide-react';
import type { PermissionItem, RoleItem } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';

interface RoleFormState {
  code: string;
  name: string;
  description: string;
  permissions: string[];
}

const emptyForm: RoleFormState = { code: '', name: '', description: '', permissions: [] };

function RoleFormModal({
  open,
  role,
  permissions,
  onClose,
  onSaved,
}: {
  open: boolean;
  role: RoleItem | null;
  permissions: PermissionItem[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<RoleFormState>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const groups = useMemo(() => {
    const map = new Map<string, PermissionItem[]>();
    for (const permission of permissions) {
      const list = map.get(permission.groupName) ?? [];
      list.push(permission);
      map.set(permission.groupName, list);
    }
    return [...map.entries()];
  }, [permissions]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(
      role
        ? {
            code: role.code,
            name: role.name,
            description: role.description ?? '',
            permissions: role.permissions,
          }
        : emptyForm,
    );
  }, [open, role]);

  function togglePermission(code: string) {
    setForm((previous) => ({
      ...previous,
      permissions: previous.permissions.includes(code)
        ? previous.permissions.filter((item) => item !== code)
        : [...previous.permissions, code],
    }));
  }

  function toggleGroup(groupPermissions: PermissionItem[]) {
    const codes = groupPermissions.map((permission) => permission.code);
    const allSelected = codes.every((code) => form.permissions.includes(code));
    setForm((previous) => ({
      ...previous,
      permissions: allSelected
        ? previous.permissions.filter((code) => !codes.includes(code))
        : [...new Set([...previous.permissions, ...codes])],
    }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (role) {
        await apiRequest(`/roles/${role.id}`, {
          method: 'PUT',
          body: {
            name: form.name,
            description: form.description || null,
            permissions: form.permissions,
          },
        });
        toast('角色已更新');
      } else {
        await apiRequest('/roles', {
          method: 'POST',
          body: {
            code: form.code,
            name: form.name,
            description: form.description || null,
            permissions: form.permissions,
          },
        });
        toast('角色已创建');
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
      title={role ? `编辑角色 · ${role.name}` : '新建角色'}
      description="权限点决定成员能看到和操作的范围，修改后立即生效。"
      width="max-w-[620px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button className="btn btn-primary" form="role-form" type="submit" disabled={submitting}>
            {submitting ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <form id="role-form" className="space-y-4" onSubmit={handleSubmit}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">角色编码</label>
            <input
              className="input disabled:bg-mist-50 disabled:text-slate-400"
              value={form.code}
              onChange={(event) => setForm({ ...form, code: event.target.value })}
              disabled={Boolean(role)}
              placeholder="如 maintenance"
              required
            />
          </div>
          <div>
            <label className="label">角色名称</label>
            <input
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
          </div>
        </div>
        <div>
          <label className="label">描述</label>
          <input
            className="input"
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
            placeholder="选填"
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className="label mb-0">权限点</label>
            <span className="text-[11px] text-slate-400">
              已选 <span className="data-num text-ink-900">{form.permissions.length}</span> /{' '}
              {permissions.length}
            </span>
          </div>
          <div className="max-h-[320px] space-y-3 overflow-y-auto rounded-xs border border-mist-200 p-3">
            {groups.map(([groupName, groupPermissions]) => {
              const codes = groupPermissions.map((permission) => permission.code);
              const allSelected = codes.every((code) => form.permissions.includes(code));
              return (
                <div key={groupName}>
                  <label className="flex cursor-pointer items-center gap-2 pb-1.5">
                    <input
                      type="checkbox"
                      className="accent-teal-600"
                      checked={allSelected}
                      onChange={() => toggleGroup(groupPermissions)}
                    />
                    <span className="text-[12px] font-medium text-ink-900">{groupName}</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 pl-5">
                    {groupPermissions.map((permission) => (
                      <label
                        key={permission.code}
                        className="flex cursor-pointer items-start gap-1.5 text-[12px] text-slate-600"
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 accent-teal-600"
                          checked={form.permissions.includes(permission.code)}
                          onChange={() => togglePermission(permission.code)}
                        />
                        <span>
                          {permission.name}
                          <span className="ml-1 font-mono text-[10px] text-slate-400">
                            {permission.code}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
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

export function RolesPage() {
  const canManage = usePermission()('role:manage');
  const { data: roles, isLoading, error, mutate } = useSWR<RoleItem[]>('/roles', fetcher);
  const { data: permissions, error: permissionsError } = useSWR<PermissionItem[]>(
    '/permissions',
    fetcher,
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RoleItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RoleItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/roles/${deleteTarget.id}`, { method: 'DELETE' });
      toast('角色已删除');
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">角色权限</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            以角色为粒度分配权限点，用户通过角色获得操作能力。
          </p>
        </div>
        {canManage && (
          <button
            className="btn btn-primary"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus size={14} />
            新建角色
          </button>
        )}
      </div>

      {permissionsError && (
        <div className="panel px-4 py-3 text-[12px] text-amber-700">
          权限点加载失败：{permissionsError.message}，编辑角色时将无法调整权限。
        </div>
      )}

      <div className="panel">
        <div className="overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>角色</th>
                <th>编码</th>
                <th>权限点</th>
                <th>用户数</th>
                <th>类型</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    正在加载角色…
                  </td>
                </tr>
              )}
              {error && !isLoading && (
                <tr>
                  <td colSpan={6}>
                    <div className="flex items-center justify-center gap-3 py-10 text-[12px] text-coral-600">
                      角色加载失败：{error.message}
                      <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
                        重试
                      </button>
                    </div>
                  </td>
                </tr>
              )}
              {!isLoading && !error && (roles?.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={6}>
                    <EmptyState icon={<ShieldCheck size={16} />} title="暂无角色" />
                  </td>
                </tr>
              )}
              {roles?.map((role) => (
                <tr key={role.id}>
                  <td>
                    <div className="text-[13px] font-medium text-ink-900">{role.name}</div>
                    <div className="text-[11px] text-slate-400">{role.description ?? '—'}</div>
                  </td>
                  <td className="font-mono text-[12px] text-slate-600">{role.code}</td>
                  <td>
                    <span className="data-num text-[13px] text-ink-900">
                      {role.permissions.length}
                    </span>
                    <span className="ml-1 text-[11px] text-slate-400">项</span>
                  </td>
                  <td className="data-num text-[12px] text-slate-600">{role.userCount}</td>
                  <td>
                    <Badge tone={role.isBuiltin ? 'blue' : 'slate'}>
                      {role.isBuiltin ? '内置' : '自定义'}
                    </Badge>
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      {canManage && (
                        <>
                          <button
                            className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                            onClick={() => {
                              setEditing(role);
                              setFormOpen(true);
                            }}
                          >
                            编辑
                          </button>
                          {!role.isBuiltin && (
                            <button
                              className="rounded-xs px-2 py-1 text-[12px] text-coral-600 hover:bg-mist-50"
                              onClick={() => setDeleteTarget(role)}
                            >
                              删除
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <RoleFormModal
        open={formOpen}
        role={editing}
        permissions={permissions ?? []}
        onClose={() => setFormOpen(false)}
        onSaved={() => void mutate()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除角色"
        description={`确认删除角色「${deleteTarget?.name}」吗？该操作不可恢复。`}
        confirmText="删除"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
