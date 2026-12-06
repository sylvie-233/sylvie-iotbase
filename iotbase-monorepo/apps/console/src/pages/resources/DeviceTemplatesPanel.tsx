import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import useSWR from 'swr';
import { Boxes, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type {
  DeviceTemplateDetail,
  DeviceTemplateSummary,
  Paginated,
  ProductDetail,
} from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

interface TemplateFormState {
  name: string;
  category: string;
  icon: string;
  description: string;
  tags: string;
}

function emptyForm(): TemplateFormState {
  return { name: '', category: '', icon: '', description: '', tags: '' };
}

function parseTags(value: string): string[] {
  return value
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 20);
}

function TemplateFormFields({
  form,
  onChange,
}: {
  form: TemplateFormState;
  onChange: (patch: Partial<TemplateFormState>) => void;
}) {
  return (
    <>
      <div>
        <label className="label">模板名称</label>
        <input
          className="input"
          value={form.name}
          onChange={(event) => onChange({ name: event.target.value })}
          placeholder="如：智能温湿度传感器"
          required
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">分类</label>
          <input
            className="input"
            value={form.category}
            onChange={(event) => onChange({ category: event.target.value })}
            placeholder="如：环境监测"
          />
        </div>
        <div>
          <label className="label">图标（emoji）</label>
          <input
            className="input"
            value={form.icon}
            onChange={(event) => onChange({ icon: event.target.value })}
            placeholder="如：🌡️"
            maxLength={32}
          />
        </div>
      </div>
      <div>
        <label className="label">描述</label>
        <input
          className="input"
          value={form.description}
          onChange={(event) => onChange({ description: event.target.value })}
          placeholder="选填"
        />
      </div>
      <div>
        <label className="label">默认标签（逗号分隔）</label>
        <input
          className="input"
          value={form.tags}
          onChange={(event) => onChange({ tags: event.target.value })}
          placeholder="如：环境, 室内"
        />
      </div>
    </>
  );
}

function CreateTemplateModal({
  open,
  products,
  onClose,
  onCreated,
}: {
  open: boolean;
  products: ProductDetail[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [productId, setProductId] = useState('');
  const [form, setForm] = useState<TemplateFormState>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const first = products[0];
    setProductId(String(first?.id ?? ''));
    // 默认选中第一个产品时同步预填名称 / 分类 / 描述，避免用户被迫先切换产品
    setForm(
      first
        ? {
            ...emptyForm(),
            name: first.name,
            category: first.category ?? '',
            description: first.description ?? '',
          }
        : emptyForm(),
    );
    setError(null);
  }, [open, products]);

  function handleProductChange(value: string) {
    setProductId(value);
    const product = products.find((item) => String(item.id) === value);
    if (!product) return;
    setForm((current) => ({
      ...current,
      name: product.name,
      category: product.category ?? '',
      description: product.description ?? '',
    }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!productId) {
      setError('请选择产品');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest<DeviceTemplateDetail>('/device-templates', {
        method: 'POST',
        body: {
          name: form.name,
          productId: Number(productId),
          category: form.category || null,
          icon: form.icon || null,
          description: form.description || null,
          defaultTags: parseTags(form.tags),
        },
      });
      toast('设备模板已创建');
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '创建失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="从产品创建设备模板"
      description="将产品当前的物模型快照保存为模板，之后可一键创建同类型产品。"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="template-create-form"
            type="submit"
            disabled={submitting}
          >
            {submitting ? '创建中…' : '创建模板'}
          </button>
        </>
      }
    >
      <form id="template-create-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div>
          <label className="label">来源产品</label>
          <select
            className="input"
            value={productId}
            onChange={(event) => handleProductChange(event.target.value)}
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
        <TemplateFormFields
          form={form}
          onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
        />
        {error && (
          <div className="rounded-xs border border-coral-100 bg-coral-100/40 px-3 py-2 text-[12px] text-coral-600">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}

function EditTemplateModal({
  open,
  template,
  products,
  onClose,
  onSaved,
}: {
  open: boolean;
  template: DeviceTemplateSummary | null;
  products: ProductDetail[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<TemplateFormState>(emptyForm);
  const [syncProductId, setSyncProductId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !template) return;
    setForm({
      name: template.name,
      category: template.category ?? '',
      icon: template.icon ?? '',
      description: template.description ?? '',
      tags: template.defaultTags.join(', '),
    });
    setSyncProductId('');
    setError(null);
  }, [open, template]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!template) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest<DeviceTemplateDetail>(`/device-templates/${template.id}`, {
        method: 'PUT',
        body: {
          name: form.name,
          category: form.category || null,
          icon: form.icon || null,
          description: form.description || null,
          defaultTags: parseTags(form.tags),
          syncFromProductId: syncProductId ? Number(syncProductId) : undefined,
        },
      });
      toast('模板已更新');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title={`编辑模板 · ${template?.name ?? ''}`}
      description="可选择从某个产品重新同步物模型，模板名称需全局唯一。"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="template-edit-form"
            type="submit"
            disabled={submitting}
          >
            {submitting ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <form id="template-edit-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <TemplateFormFields
          form={form}
          onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
        />
        <div>
          <label className="label">同步物模型</label>
          <select
            className="input"
            value={syncProductId}
            onChange={(event) => setSyncProductId(event.target.value)}
          >
            <option value="">保持模板当前物模型</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                从「{product.name}」同步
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

function ApplyTemplateModal({
  open,
  template,
  onClose,
  onApplied,
}: {
  open: boolean;
  template: DeviceTemplateSummary | null;
  onClose: () => void;
  onApplied: (productId: number) => void;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !template) return;
    setName(template.name);
    setCategory(template.category ?? '');
    setDescription(template.description ?? '');
    setError(null);
  }, [open, template]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!template) return;
    setSubmitting(true);
    setError(null);
    try {
      const product = await apiRequest<ProductDetail>(`/device-templates/${template.id}/apply`, {
        method: 'POST',
        body: {
          name,
          category: category || null,
          description: description || null,
        },
      });
      toast('产品已创建');
      onApplied(product.id);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '创建产品失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title={`应用模板 · ${template?.name ?? ''}`}
      description="将模板物模型完整写入新创建的产品，可在产品详情中继续调整。"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="template-apply-form"
            type="submit"
            disabled={submitting}
          >
            {submitting ? '创建中…' : '创建产品'}
          </button>
        </>
      }
    >
      <form id="template-apply-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div>
          <label className="label">产品名称</label>
          <input
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </div>
        <div>
          <label className="label">分类</label>
          <input
            className="input"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            placeholder="选填"
          />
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

export function DeviceTemplatesPanel({
  products,
  canManage,
}: {
  products: ProductDetail[];
  canManage: boolean;
}) {
  const navigate = useNavigate();
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const query = new URLSearchParams({ pageSize: '200' });
  if (keyword) query.set('keyword', keyword);
  const { data, isLoading, error, mutate } = useSWR<Paginated<DeviceTemplateSummary>>(
    `/device-templates?${query.toString()}`,
    fetcher,
  );
  const templates = data?.list ?? [];

  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<DeviceTemplateSummary | null>(null);
  const [applying, setApplying] = useState<DeviceTemplateSummary | null>(null);
  const [deleting, setDeleting] = useState<DeviceTemplateSummary | null>(null);
  const [removing, setRemoving] = useState(false);

  async function handleDelete() {
    if (!deleting) return;
    setRemoving(true);
    try {
      await apiRequest(`/device-templates/${deleting.id}`, { method: 'DELETE' });
      toast('模板已删除');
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
                className="input h-8 w-[240px] pl-8"
                value={keywordInput}
                onChange={(event) => setKeywordInput(event.target.value)}
                placeholder="搜索模板名称、分类或描述"
              />
            </div>
            <button className="btn btn-ghost h-8" type="submit">
              搜索
            </button>
          </form>
          <span className="text-[11px] text-slate-400">共 {data?.total ?? 0} 个模板</span>
          {canManage && (
            <button className="btn btn-primary ml-auto h-8" onClick={() => setCreateOpen(true)}>
              <Plus size={14} />
              从产品创建
            </button>
          )}
        </div>

        {error ? (
          <div className="flex items-center justify-between gap-3 px-4 py-6 text-[12px] text-coral-600">
            <span>模板加载失败：{error.message}</span>
            <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
              重试
            </button>
          </div>
        ) : isLoading && !data ? (
          <div className="px-4 py-10 text-center text-[12px] text-slate-400">正在加载模板…</div>
        ) : templates.length === 0 ? (
          <EmptyState
            icon={<Boxes size={16} />}
            title="还没有设备模板"
            description="从现有产品保存物模型快照，即可一键创建同类型产品。"
            action={
              canManage ? (
                <button className="btn btn-primary" onClick={() => setCreateOpen(true)}>
                  <Plus size={14} />
                  从产品创建
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
            {templates.map((template) => (
              <div key={template.id} className="panel flex flex-col">
                <div className="flex items-start gap-3 p-4 pb-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-mist-200 bg-mist-50 text-[20px]">
                    {template.icon || '📦'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-[14px] font-semibold text-ink-900">
                        {template.name}
                      </h3>
                      {template.category && <Badge tone="blue">{template.category}</Badge>}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-slate-500">
                      {template.description || '暂无描述'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 border-t border-mist-100 px-4 py-2 text-[11px] text-slate-500">
                  <span>属性 {template.counts.property}</span>
                  <span>· 服务 {template.counts.service}</span>
                  <span>· 事件 {template.counts.event}</span>
                  {template.defaultTags.length > 0 && (
                    <span className="truncate">· 标签 {template.defaultTags.join(' / ')}</span>
                  )}
                </div>
                <div className="mt-auto flex items-center justify-between border-t border-mist-100 px-4 py-2">
                  <span className="text-[11px] text-slate-400">{template.updatedAt}</span>
                  <div className="flex items-center gap-1">
                    {canManage && (
                      <>
                        <button
                          className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                          onClick={() => setApplying(template)}
                        >
                          创建产品
                        </button>
                        <button
                          className="rounded-xs p-1.5 text-slate-400 hover:bg-mist-50 hover:text-ink-900"
                          onClick={() => setEditing(template)}
                          aria-label="编辑模板"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          className="rounded-xs p-1.5 text-slate-400 hover:bg-coral-100/40 hover:text-coral-600"
                          onClick={() => setDeleting(template)}
                          aria-label="删除模板"
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <CreateTemplateModal
        open={createOpen}
        products={products}
        onClose={() => setCreateOpen(false)}
        onCreated={() => void mutate()}
      />
      <EditTemplateModal
        open={editing !== null}
        template={editing}
        products={products}
        onClose={() => setEditing(null)}
        onSaved={() => void mutate()}
      />
      <ApplyTemplateModal
        open={applying !== null}
        template={applying}
        onClose={() => setApplying(null)}
        onApplied={(productId) => navigate(`/products/${productId}`)}
      />
      <ConfirmDialog
        open={deleting !== null}
        title="删除设备模板"
        description={`确认删除模板「${deleting?.name ?? ''}」？已创建的产品不受影响。`}
        confirmText="删除"
        danger
        loading={removing}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
