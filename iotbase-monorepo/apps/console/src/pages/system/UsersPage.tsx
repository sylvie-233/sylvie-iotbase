import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import { KeyRound, Plus, Search, UserRound } from 'lucide-react';
import type { Paginated, RoleItem, UserItem } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { useAuthStore, type AuthUser } from '@/stores/auth';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';

const PAGE_SIZE = 20;

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : '操作失败，请稍后重试';
}

interface RoleBrief {
  id: number;
  code: string;
  name: string;
}

interface UserFormState {
  username: string;
  password: string;
  name: string;
  email: string;
  phone: string;
  status: 0 | 1;
  roleIds: number[];
}

const emptyForm: UserFormState = {
  username: '',
  password: '',
  name: '',
  email: '',
  phone: '',
  status: 1,
  roleIds: [],
};

function UserFormModal({
  open,
  user,
  roles,
  isSuper,
  onClose,
  onSaved,
}: {
  open: boolean;
  user: UserItem | null;
  roles: RoleItem[];
  isSuper: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<UserFormState>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (user) {
      setForm({
        username: user.username,
        password: '',
        name: user.name,
        email: user.email ?? '',
        phone: user.phone ?? '',
        status: (user.status === 1 ? 1 : 0) as 0 | 1,
        roleIds: user.roles.map((role) => role.id),
      });
    } else {
      setForm(emptyForm);
    }
  }, [open, user]);

  function toggleRole(roleId: number) {
    setForm((previous) => ({
      ...previous,
      roleIds: previous.roleIds.includes(roleId)
        ? previous.roleIds.filter((id) => id !== roleId)
        : [...previous.roleIds, roleId],
    }));
  }

  // 非超管无法分配/移除 admin 角色：编辑已带 admin 的用户时保留原角色，不提交 roleIds
  const lockedAdminRoles = user?.roles.filter((role) => role.code === 'admin') ?? [];
  const keepRoles = !isSuper && lockedAdminRoles.length > 0;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (form.roleIds.length === 0) {
      setError('请至少选择一个角色');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (user) {
        await apiRequest(`/users/${user.id}`, {
          method: 'PUT',
          body: {
            name: form.name,
            email: form.email || null,
            phone: form.phone || null,
            status: form.status,
            ...(keepRoles ? {} : { roleIds: form.roleIds }),
          },
        });
        toast('用户已更新');
      } else {
        await apiRequest('/users', {
          method: 'POST',
          body: {
            username: form.username,
            password: form.password,
            name: form.name,
            email: form.email || undefined,
            phone: form.phone || undefined,
            roleIds: form.roleIds,
          },
        });
        toast('用户已创建');
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title={user ? `编辑用户 · ${user.username}` : '新建用户'}
      description={user ? '调整资料、状态与角色。' : '创建账号并分配角色，用户即可登录控制台。'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button className="btn btn-primary" form="user-form" type="submit" disabled={submitting}>
            {submitting ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <form id="user-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">用户名</label>
            <input
              className="input disabled:bg-mist-50 disabled:text-slate-400"
              value={form.username}
              onChange={(event) => setForm({ ...form, username: event.target.value })}
              disabled={Boolean(user)}
              placeholder="字母 / 数字 / 下划线"
              required
            />
          </div>
          <div>
            <label className="label">姓名</label>
            <input
              className="input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
          </div>
        </div>

        {!user && (
          <div>
            <label className="label">初始密码</label>
            <input
              className="input"
              type="password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              placeholder="至少 8 位"
              minLength={8}
              required
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">邮箱</label>
            <input
              className="input"
              type="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              placeholder="选填"
            />
          </div>
          <div>
            <label className="label">手机号</label>
            <input
              className="input"
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
              placeholder="选填"
            />
          </div>
        </div>

        <div>
          <label className="label">角色</label>
          <div className="grid grid-cols-2 gap-2">
            {lockedAdminRoles.map((role) => (
              <div
                key={role.id}
                className="flex items-start gap-2 rounded-xs border border-mist-200 bg-mist-50 px-3 py-2 opacity-80"
              >
                <span>
                  <span className="block text-[12px] font-medium text-ink-900">{role.name}</span>
                  <span className="block text-[11px] text-slate-400">仅超级管理员可调整该角色</span>
                </span>
              </div>
            ))}
            {roles.map((role) => (
              <label
                key={role.id}
                className={`flex cursor-pointer items-start gap-2 rounded-xs border px-3 py-2 transition-colors ${
                  form.roleIds.includes(role.id)
                    ? 'border-teal-500 bg-teal-50/60'
                    : 'border-mist-200 hover:border-mist-300'
                }`}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 accent-teal-600"
                  checked={form.roleIds.includes(role.id)}
                  disabled={keepRoles}
                  onChange={() => toggleRole(role.id)}
                />
                <span>
                  <span className="block text-[12px] font-medium text-ink-900">{role.name}</span>
                  <span className="block text-[11px] text-slate-400">{role.code}</span>
                </span>
              </label>
            ))}
            {roles.length === 0 && lockedAdminRoles.length === 0 && (
              <p className="col-span-2 text-[11.5px] text-coral-600">
                没有可选角色，请先在「角色权限」中创建角色。
              </p>
            )}
          </div>
          {keepRoles && (
            <p className="mt-1.5 text-[11px] text-slate-400">
              该用户已有管理员角色，非超级管理员无法调整角色；本次保存会保留原有角色。
            </p>
          )}
        </div>

        {user && (
          <div>
            <label className="label">账号状态</label>
            <div className="flex gap-2">
              {([1, 0] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  className={`btn ${form.status === status ? 'btn-primary' : 'btn-ghost'} flex-1`}
                  onClick={() => setForm({ ...form, status })}
                >
                  {status === 1 ? '启用' : '停用'}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}

export function UsersPage() {
  const currentUser = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const isSuper = Boolean(currentUser?.isSuperAdmin);
  const canManage = usePermission()('user:manage');
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const keyword = searchParams.get('keyword') ?? '';
  const status = searchParams.get('status') ?? '';
  const [searchInput, setSearchInput] = useState(keyword);
  useEffect(() => setSearchInput(keyword), [keyword]);

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (keyword) query.set('keyword', keyword);
  if (status) query.set('status', status);

  const { data, isLoading, error, mutate } = useSWR<Paginated<UserItem>>(
    `/users?${query.toString()}`,
    fetcher,
  );
  const { data: rolesData, error: rolesError } = useSWR<RoleItem[]>('/roles', fetcher);
  // 非超管不能分配 admin 角色，列表中直接隐藏，避免保存时 403
  const roles = (rolesData ?? []).filter((role) => isSuper || role.code !== 'admin');

  async function refreshSession(): Promise<void> {
    try {
      setUser(await apiRequest<AuthUser>('/auth/me'));
    } catch {
      // 会话刷新失败不阻断保存流程
    }
  }

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<UserItem | null>(null);
  const [resetTarget, setResetTarget] = useState<UserItem | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [toggleTarget, setToggleTarget] = useState<UserItem | null>(null);
  const [toggling, setToggling] = useState(false);

  function updateFilter(patch: Record<string, string | null>): void {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('page' in patch)) next.delete('page');
    setSearchParams(next, { replace: true });
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    updateFilter({ keyword: searchInput.trim() || null });
  }

  async function handleResetPassword() {
    if (!resetTarget) return;
    if (resetPassword.length < 8) {
      toast('新密码至少 8 位', 'error');
      return;
    }
    setResetSubmitting(true);
    try {
      await apiRequest(`/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: { password: resetPassword },
      });
      toast('密码已重置');
      setResetTarget(null);
      setResetPassword('');
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setResetSubmitting(false);
    }
  }

  async function handleToggleStatus() {
    if (!toggleTarget) return;
    setToggling(true);
    try {
      await apiRequest(`/users/${toggleTarget.id}`, {
        method: 'PUT',
        body: { status: toggleTarget.status === 1 ? 0 : 1 },
      });
      toast(toggleTarget.status === 1 ? '用户已停用' : '用户已启用');
      setToggleTarget(null);
      void mutate();
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setToggling(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">用户管理</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            维护平台账号与角色分配，账号停用后无法登录与访问 API。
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
            新建用户
          </button>
        )}
      </div>

      <div className="panel">
        <div className="flex flex-wrap items-center gap-3 border-b border-mist-200 px-4 py-3">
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
                placeholder="搜索用户名或姓名"
                aria-label="搜索用户"
              />
            </div>
            <button className="btn btn-ghost h-8" type="submit">
              搜索
            </button>
          </form>
          <select
            className="input h-8 w-[120px]"
            value={status}
            onChange={(event) => updateFilter({ status: event.target.value || null })}
            aria-label="筛选用户状态"
          >
            <option value="">全部状态</option>
            <option value="1">启用</option>
            <option value="0">停用</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>用户</th>
                <th>角色</th>
                <th>状态</th>
                <th>最近登录</th>
                <th>创建时间</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    正在加载用户…
                  </td>
                </tr>
              )}
              {error && !isLoading && (
                <tr>
                  <td colSpan={6}>
                    <div className="flex items-center justify-center gap-3 py-10 text-[12px] text-coral-600">
                      用户加载失败：{error.message}
                      <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
                        重试
                      </button>
                    </div>
                  </td>
                </tr>
              )}
              {!isLoading && !error && (data?.list.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      icon={<UserRound size={16} />}
                      title="没有找到用户"
                      description="调整搜索条件，或创建一个新的平台账号。"
                    />
                  </td>
                </tr>
              )}
              {data?.list.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-mist-100 text-[11px] font-medium text-slate-600">
                        {item.name.slice(0, 1)}
                      </span>
                      <div>
                        <div className="flex items-center gap-1.5 text-[13px] font-medium text-ink-900">
                          {item.name}
                          {item.isSuperAdmin && <Badge tone="blue">超管</Badge>}
                          {item.id === currentUser?.id && <Badge tone="teal">当前</Badge>}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {item.username}
                          {item.email ? ` · ${item.email}` : ''}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {item.roles.map((role) => (
                        <Badge key={role.id} tone="slate">
                          {role.name}
                        </Badge>
                      ))}
                    </div>
                  </td>
                  <td>
                    <Badge tone={item.status === 1 ? 'teal' : 'slate'}>
                      {item.status === 1 ? '启用' : '停用'}
                    </Badge>
                  </td>
                  <td className="data-num text-[12px] text-slate-600">{item.lastLoginAt ?? '—'}</td>
                  <td className="data-num text-[12px] text-slate-600">{item.createdAt}</td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      {canManage && !(item.isSuperAdmin && !isSuper) && (
                        <>
                          <button
                            className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                            onClick={() => {
                              setEditing(item);
                              setFormOpen(true);
                            }}
                          >
                            编辑
                          </button>
                          <button
                            className="rounded-xs px-2 py-1 text-[12px] text-slate-600 hover:bg-mist-50"
                            onClick={() => {
                              setResetTarget(item);
                              setResetPassword('');
                            }}
                          >
                            重置密码
                          </button>
                          {item.id !== currentUser?.id && (
                            <button
                              className={`rounded-xs px-2 py-1 text-[12px] hover:bg-mist-50 ${
                                item.status === 1 ? 'text-coral-600' : 'text-teal-700'
                              }`}
                              onClick={() => setToggleTarget(item)}
                            >
                              {item.status === 1 ? '停用' : '启用'}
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

        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={data?.total ?? 0}
          onChange={(next) => updateFilter({ page: next > 1 ? String(next) : null })}
        />
      </div>

      {rolesError && (
        <div className="panel px-4 py-3 text-[12px] text-amber-700">
          角色列表加载失败：{rolesError.message}，新建/编辑用户时将无法分配角色。
        </div>
      )}

      <UserFormModal
        open={formOpen}
        user={editing}
        roles={roles}
        isSuper={isSuper}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          const self = editing?.id === currentUser?.id;
          void mutate();
          if (self) void refreshSession();
        }}
      />

      <Modal
        open={Boolean(resetTarget)}
        title={`重置密码 · ${resetTarget?.name ?? ''}`}
        description="重置后请将新密码通过安全渠道告知用户。"
        onClose={() => setResetTarget(null)}
        width="max-w-[400px]"
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setResetTarget(null)}>
              取消
            </button>
            <button
              className="btn btn-primary"
              onClick={handleResetPassword}
              disabled={resetSubmitting}
            >
              {resetSubmitting ? '提交中…' : '重置密码'}
            </button>
          </>
        }
      >
        <label className="label">新密码</label>
        <div className="relative">
          <input
            className="input pl-8"
            type="password"
            value={resetPassword}
            onChange={(event) => setResetPassword(event.target.value)}
            placeholder="至少 8 位"
          />
          <KeyRound
            size={14}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.status === 1 ? '停用用户' : '启用用户'}
        description={
          toggleTarget?.status === 1
            ? `停用后「${toggleTarget?.name}」将立即无法登录，已签发的 Token 也会在缓存过期后失效。`
            : `确认重新启用「${toggleTarget?.name}」吗？`
        }
        confirmText={toggleTarget?.status === 1 ? '停用' : '启用'}
        danger={toggleTarget?.status === 1}
        loading={toggling}
        onConfirm={handleToggleStatus}
        onClose={() => setToggleTarget(null)}
      />
    </div>
  );
}
