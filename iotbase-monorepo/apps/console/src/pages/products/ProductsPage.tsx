import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import useSWR from 'swr';
import { Boxes, Plus, Search } from 'lucide-react';
import type { Paginated, ProductDetail } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Pagination } from '@/components/ui/Pagination';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';
import { ProductFormModal } from '@/components/product/ProductFormModal';

const PAGE_SIZE = 20;

const statusMeta: Record<string, { label: string; tone: 'teal' | 'amber' | 'slate' }> = {
  dev: { label: '开发中', tone: 'amber' },
  published: { label: '已发布', tone: 'teal' },
  disabled: { label: '已停用', tone: 'slate' },
};

export function ProductsPage() {
  const canCreate = usePermission()('product:create');
  const canUpdate = usePermission()('product:update');
  const canDelete = usePermission()('product:delete');

  const [searchParams, setSearchParams] = useSearchParams();
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const keyword = searchParams.get('keyword') ?? '';
  const status = searchParams.get('status') ?? '';
  const [searchInput, setSearchInput] = useState(keyword);
  useEffect(() => setSearchInput(keyword), [keyword]);

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (keyword) query.set('keyword', keyword);
  if (status) query.set('status', status);

  const { data, isLoading, error, mutate } = useSWR<Paginated<ProductDetail>>(
    `/products?${query.toString()}`,
    fetcher,
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProductDetail | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductDetail | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/products/${deleteTarget.id}`, { method: 'DELETE' });
      toast('产品已删除');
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
          <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">产品与物模型</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            产品是同类设备的集合，物模型定义属性、服务与事件的数据契约。
          </p>
        </div>
        {canCreate && (
          <button
            className="btn btn-primary"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus size={14} />
            创建产品
          </button>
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
                placeholder="搜索产品名称或 ProductKey"
                aria-label="搜索产品"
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
            aria-label="筛选产品状态"
          >
            <option value="">全部状态</option>
            <option value="dev">开发中</option>
            <option value="published">已发布</option>
            <option value="disabled">已停用</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="hairline-table">
            <thead>
              <tr>
                <th>产品</th>
                <th>ProductKey</th>
                <th>状态</th>
                <th>物模型</th>
                <th>设备数</th>
                <th>创建时间</th>
                <th className="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    正在加载产品…
                  </td>
                </tr>
              )}
              {error && !isLoading && (
                <tr>
                  <td colSpan={7}>
                    <div className="flex items-center justify-center gap-3 py-10 text-[12px] text-coral-600">
                      产品加载失败：{error.message}
                      <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
                        重试
                      </button>
                    </div>
                  </td>
                </tr>
              )}
              {!isLoading && !error && (data?.list.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      icon={<Boxes size={16} />}
                      title="还没有产品"
                      description="创建第一个产品，定义物模型后即可注册设备。"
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
                            创建产品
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
                      to={`/products/${item.id}`}
                      className="text-[13px] font-medium text-ink-900 hover:text-teal-700"
                    >
                      {item.name}
                    </Link>
                    <div className="text-[11px] text-slate-400">{item.category ?? '未分类'}</div>
                  </td>
                  <td className="font-mono text-[12px] text-slate-600">{item.productKey}</td>
                  <td>
                    <Badge tone={statusMeta[item.status]?.tone ?? 'slate'}>
                      {statusMeta[item.status]?.label ?? item.status}
                    </Badge>
                  </td>
                  <td className="text-[12px] text-slate-600">
                    <span className="data-num">{item.thingCounts.property}</span> 属性 ·{' '}
                    <span className="data-num">{item.thingCounts.service}</span> 服务 ·{' '}
                    <span className="data-num">{item.thingCounts.event}</span> 事件
                  </td>
                  <td className="data-num text-[12px] text-slate-600">{item.deviceCount}</td>
                  <td className="data-num text-[12px] text-slate-600">{item.createdAt}</td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      <Link
                        to={`/products/${item.id}`}
                        className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                      >
                        物模型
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

      <ProductFormModal
        open={formOpen}
        product={editing}
        onClose={() => setFormOpen(false)}
        onSaved={() => void mutate()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除产品"
        description={`确认删除产品「${deleteTarget?.name}」吗？产品下的物模型会一并删除，该操作不可恢复。`}
        confirmText="删除"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
