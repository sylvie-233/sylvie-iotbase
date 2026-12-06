import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import useSWR from 'swr';
import { ArrowLeft, ChevronRight, Cpu, PencilLine, Power } from 'lucide-react';
import type { ProductDetail } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { useBranding } from '@/hooks/useBranding';
import { usePermission } from '@/components/auth/AuthProvider';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';
import { ProductFormModal } from '@/components/product/ProductFormModal';
import { ThingModelEditor } from '@/components/product/ThingModelEditor';

const statusMeta: Record<string, { label: string; tone: 'teal' | 'amber' | 'slate' }> = {
  dev: { label: '开发中', tone: 'amber' },
  published: { label: '已发布', tone: 'teal' },
  disabled: { label: '已停用', tone: 'slate' },
};

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const productId = Number(id);
  const navigate = useNavigate();
  const branding = useBranding();
  const canUpdate = usePermission()('product:update');
  const canDelete = usePermission()('product:delete');

  const {
    data: product,
    error,
    isLoading,
    mutate,
  } = useSWR<ProductDetail>(Number.isFinite(productId) ? `/products/${productId}` : null, fetcher);

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toggling, setToggling] = useState(false);

  async function toggleStatus() {
    if (!product) return;
    setToggling(true);
    try {
      const next = product.status === 'published' ? 'disabled' : 'published';
      await apiRequest(`/products/${productId}`, { method: 'PUT', body: { status: next } });
      toast(next === 'published' ? '产品已发布' : '产品已停用');
      setStatusOpen(false);
      void mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '操作失败', 'error');
    } finally {
      setToggling(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await apiRequest(`/products/${productId}`, { method: 'DELETE' });
      toast('产品已删除');
      navigate('/products', { replace: true });
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '删除失败', 'error');
    } finally {
      setDeleting(false);
    }
  }

  if (isLoading) {
    return (
      <div className="panel px-4 py-16 text-center text-[13px] text-slate-400">正在加载产品…</div>
    );
  }

  if (error || !product) {
    return (
      <div className="panel">
        <EmptyState
          icon={<Cpu size={16} />}
          title="产品不存在"
          description="该产品可能已被删除，或链接有误。"
          action={
            <Link to="/products" className="btn btn-ghost">
              返回产品列表
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-[12px] text-slate-400">
            <Link to="/products" className="hover:text-slate-600">
              产品与物模型
            </Link>
            <ChevronRight size={12} />
            <span>物模型</span>
          </div>
          <div className="mt-2 flex items-center gap-2.5">
            <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">
              {product.name}
            </h1>
            <Badge tone={statusMeta[product.status]?.tone ?? 'slate'}>
              {statusMeta[product.status]?.label ?? product.status}
            </Badge>
          </div>
          <div className="mt-1 font-mono text-[12px] text-slate-400">{product.productKey}</div>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/products" className="btn btn-ghost">
            <ArrowLeft size={14} />
            返回
          </Link>
          {canUpdate && (
            <>
              <button className="btn btn-ghost" onClick={() => setEditOpen(true)}>
                <PencilLine size={14} />
                编辑产品
              </button>
              <button className="btn btn-primary" onClick={() => setStatusOpen(true)}>
                <Power size={14} />
                {product.status === 'published' ? '停用产品' : '发布产品'}
              </button>
            </>
          )}
          {canDelete && (
            <button className="btn btn-ghost text-coral-600" onClick={() => setDeleteOpen(true)}>
              删除
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ThingModelEditor productId={productId} onSaved={() => void mutate()} />
        </div>

        <aside className="space-y-4">
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">产品信息</span>
            </div>
            <dl className="divide-y divide-mist-100 text-[12px]">
              {[
                ['ProductKey', product.productKey],
                ['分类', product.category ?? '未分类'],
                ['设备数', String(product.deviceCount)],
                ['创建时间', product.createdAt],
                ['更新时间', product.updatedAt],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between px-4 py-2.5">
                  <dt className="text-slate-400">{label}</dt>
                  <dd className="data-num text-ink-900">{value}</dd>
                </div>
              ))}
              {product.description && (
                <div className="px-4 py-2.5">
                  <dt className="mb-1 text-slate-400">描述</dt>
                  <dd className="leading-relaxed text-slate-600">{product.description}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">接入提示</span>
            </div>
            <div className="space-y-3 px-4 py-3 text-[12px] text-slate-600">
              <p className="leading-relaxed">设备创建时自动生成 DeviceId 与密钥，连接时使用：</p>
              <div className="space-y-1.5 rounded-xs bg-mist-50 p-3 font-mono text-[11px] text-slate-600">
                <div>broker: {branding.broker}</div>
                <div>clientId: &lt;deviceId&gt;</div>
                <div>username: {product.productKey}</div>
                <div>password: &lt;deviceSecret&gt;</div>
              </div>
              <p className="leading-relaxed text-slate-400">
                属性上报 Topic：
                <br />
                <span className="font-mono">
                  iot/{product.productKey}/&lt;deviceId&gt;/thing/property/post
                </span>
              </p>
            </div>
          </section>
        </aside>
      </div>

      <ProductFormModal
        open={editOpen}
        product={product}
        onClose={() => setEditOpen(false)}
        onSaved={() => void mutate()}
      />

      <ConfirmDialog
        open={statusOpen}
        title={product.status === 'published' ? '停用产品' : '发布产品'}
        description={
          product.status === 'published'
            ? `停用后「${product.name}」将无法注册新设备，已接入设备仍会保持连接。`
            : `发布后「${product.name}」可被设备接入使用。`
        }
        confirmText={product.status === 'published' ? '停用' : '发布'}
        danger={product.status === 'published'}
        loading={toggling}
        onConfirm={toggleStatus}
        onClose={() => setStatusOpen(false)}
      />

      <ConfirmDialog
        open={deleteOpen}
        title="删除产品"
        description={`确认删除「${product.name}」及其物模型吗？该操作不可恢复。`}
        confirmText="删除"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteOpen(false)}
      />
    </div>
  );
}
