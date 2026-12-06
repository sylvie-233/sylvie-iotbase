import { useEffect, useMemo, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Blocks, Download, Search, Trash2 } from 'lucide-react';
import type {
  Paginated,
  ProductDetail,
  ThingEvent,
  ThingModel,
  ThingPart,
  ThingPartBulkResult,
  ThingPartKind,
  ThingProperty,
  ThingService,
} from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

const KIND_META: Record<ThingPartKind, { label: string; tone: 'teal' | 'blue' | 'amber' }> = {
  property: { label: '属性', tone: 'teal' },
  service: { label: '服务', tone: 'blue' },
  event: { label: '事件', tone: 'amber' },
};

function partSummary(part: ThingPart): string {
  if (part.kind === 'property') {
    const definition = part.definition as ThingProperty;
    const unit = definition.specs?.unit;
    return `${definition.dataType} · ${definition.accessMode === 'rw' ? '读写' : '只读'}${unit ? ` · ${unit}` : ''}`;
  }
  if (part.kind === 'service') {
    const definition = part.definition as ThingService;
    return `${definition.callType === 'async' ? '异步' : '同步'} · 入参 ${definition.inputParams?.length ?? 0} · 出参 ${definition.outputParams?.length ?? 0}`;
  }
  const definition = part.definition as ThingEvent;
  return `${definition.eventLevel ?? 'info'} · 出参 ${definition.outputParams?.length ?? 0}`;
}

function ExtractPartsModal({
  open,
  products,
  onClose,
  onImported,
}: {
  open: boolean;
  products: ProductDetail[];
  onClose: () => void;
  onImported: () => void;
}) {
  const [productId, setProductId] = useState('');
  const [category, setCategory] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    data: model,
    isLoading,
    error: modelError,
    mutate: mutateModel,
  } = useSWR<ThingModel>(open && productId ? `/products/${productId}/thing-model` : null, fetcher);

  useEffect(() => {
    if (!open) return;
    setProductId(String(products[0]?.id ?? ''));
    setCategory('');
    setSelected(new Set());
    setError(null);
    setNotice(null);
  }, [open, products]);

  useEffect(() => {
    setSelected(new Set());
  }, [productId]);

  const entries = useMemo(() => {
    if (!model) return [] as Array<{ key: string; kind: ThingPartKind; name: string }>;
    const list: Array<{ key: string; kind: ThingPartKind; name: string }> = [];
    for (const item of model.properties) {
      list.push({ key: `property:${item.identifier}`, kind: 'property', name: item.name });
    }
    for (const item of model.services) {
      list.push({ key: `service:${item.identifier}`, kind: 'service', name: item.name });
    }
    for (const item of model.events) {
      list.push({ key: `event:${item.identifier}`, kind: 'event', name: item.name });
    }
    return list;
  }, [model]);

  // 物模型加载完成后默认全选，便于整体提取为部件
  useEffect(() => {
    if (!model) return;
    setSelected(new Set(entries.map((item) => item.key)));
  }, [model, entries]);

  function toggle(key: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!model) return;
    const items = [];
    for (const element of model.properties) {
      if (!selected.has(`property:${element.identifier}`)) continue;
      items.push({
        name: element.name,
        kind: 'property' as const,
        category: category || null,
        description: element.description ?? null,
        definition: element,
      });
    }
    for (const element of model.services) {
      if (!selected.has(`service:${element.identifier}`)) continue;
      items.push({
        name: element.name,
        kind: 'service' as const,
        category: category || null,
        description: element.description ?? null,
        definition: element,
      });
    }
    for (const element of model.events) {
      if (!selected.has(`event:${element.identifier}`)) continue;
      items.push({
        name: element.name,
        kind: 'event' as const,
        category: category || null,
        description: element.description ?? null,
        definition: element,
      });
    }
    if (items.length === 0) {
      setError('请至少选择一个属性、服务或事件');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await apiRequest<ThingPartBulkResult>('/thing-parts/bulk', {
        method: 'POST',
        body: { items },
      });
      onImported();
      if (result.skipped.length > 0) {
        // 部分成功时保留弹窗，列出冲突/非法原因
        setNotice(
          `已导入 ${result.created.length} 个部件，跳过 ${result.skipped.length} 个：` +
            result.skipped
              .slice(0, 6)
              .map((item) => `${item.identifier}（${item.reason}）`)
              .join('；'),
        );
      } else {
        toast(`已导入 ${result.created.length} 个部件`);
        onClose();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '导入失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="从产品提取部件"
      description="选中产品物模型中的属性 / 服务 / 事件，保存为可跨产品复用的部件。"
      width="max-w-[680px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="extract-parts-form"
            type="submit"
            disabled={submitting || !model || selected.size === 0}
          >
            {submitting ? '导入中…' : `导入 ${selected.size} 个部件`}
          </button>
        </>
      }
    >
      <form id="extract-parts-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">来源产品</label>
            <select
              className="input"
              value={productId}
              onChange={(event) => setProductId(event.target.value)}
            >
              {products.length === 0 && <option value="">请先创建产品</option>}
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}（{product.productKey}）
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">部件分类</label>
            <input
              className="input"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              placeholder="选填，如：环境监测"
            />
          </div>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[12px] text-slate-500">
            已选 {selected.size} / {entries.length} 项
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              className="text-[12px] text-teal-700 hover:text-teal-600"
              onClick={() => setSelected(new Set(entries.map((item) => item.key)))}
            >
              全选
            </button>
            <button
              type="button"
              className="text-[12px] text-slate-500 hover:text-slate-700"
              onClick={() => setSelected(new Set())}
            >
              清空
            </button>
          </div>
        </div>

        <div className="max-h-[320px] overflow-y-auto rounded-xs border border-mist-200">
          {modelError ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
              <p className="text-[12px] text-coral-600">物模型加载失败：{modelError.message}</p>
              <button className="btn btn-ghost h-7" onClick={() => void mutateModel()}>
                重试
              </button>
            </div>
          ) : isLoading ? (
            <div className="px-4 py-8 text-center text-[12px] text-slate-400">正在加载物模型…</div>
          ) : entries.length === 0 ? (
            <div className="px-4 py-8 text-center text-[12px] text-slate-400">
              该产品尚未定义属性、服务或事件。
            </div>
          ) : (
            <ul className="divide-y divide-mist-100">
              {entries.map((entry) => (
                <li key={entry.key}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-mist-50">
                    <input
                      type="checkbox"
                      className="accent-teal-600"
                      checked={selected.has(entry.key)}
                      onChange={() => toggle(entry.key)}
                    />
                    <Badge tone={KIND_META[entry.kind].tone}>{KIND_META[entry.kind].label}</Badge>
                    <span className="text-[13px] text-ink-900">{entry.name}</span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {entry.key.slice(entry.key.indexOf(':') + 1)}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>

        {notice && (
          <div className="rounded-xs border border-amber-100 bg-amber-100/40 px-3 py-2 text-[12px] leading-relaxed text-amber-700">
            {notice}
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

export function ThingPartsPanel({
  products,
  canManage,
}: {
  products: ProductDetail[];
  canManage: boolean;
}) {
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [kind, setKind] = useState('');

  const query = new URLSearchParams({ pageSize: '200' });
  if (keyword) query.set('keyword', keyword);
  if (kind) query.set('kind', kind);

  const { data, isLoading, error, mutate } = useSWR<Paginated<ThingPart>>(
    `/thing-parts?${query.toString()}`,
    fetcher,
  );
  const parts = data?.list ?? [];

  const [extractOpen, setExtractOpen] = useState(false);
  const [deleting, setDeleting] = useState<ThingPart | null>(null);
  const [removing, setRemoving] = useState(false);

  async function handleDelete() {
    if (!deleting) return;
    setRemoving(true);
    try {
      await apiRequest(`/thing-parts/${deleting.id}`, { method: 'DELETE' });
      toast('部件已删除');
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
                placeholder="搜索部件名称、标识符或分类"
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
            aria-label="部件类型"
          >
            <option value="">全部类型</option>
            <option value="property">属性</option>
            <option value="service">服务</option>
            <option value="event">事件</option>
          </select>
          <span className="text-[11px] text-slate-400">共 {data?.total ?? 0} 个部件</span>
          {canManage && (
            <button className="btn btn-primary ml-auto h-8" onClick={() => setExtractOpen(true)}>
              <Download size={14} />
              从产品提取
            </button>
          )}
        </div>

        {error ? (
          <div className="flex items-center justify-between gap-3 px-4 py-6 text-[12px] text-coral-600">
            <span>部件加载失败：{error.message}</span>
            <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
              重试
            </button>
          </div>
        ) : isLoading && !data ? (
          <div className="px-4 py-10 text-center text-[12px] text-slate-400">正在加载部件…</div>
        ) : parts.length === 0 ? (
          <EmptyState
            icon={<Blocks size={16} />}
            title="部件库为空"
            description="从产品物模型中提取属性、服务或事件，保存为可复用的部件。"
            action={
              canManage ? (
                <button className="btn btn-primary" onClick={() => setExtractOpen(true)}>
                  <Download size={14} />
                  从产品提取
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="hairline-table">
              <thead>
                <tr>
                  <th>类型</th>
                  <th>名称 / 标识符</th>
                  <th>规格</th>
                  <th>分类</th>
                  <th>更新时间</th>
                  {canManage && <th className="text-right">操作</th>}
                </tr>
              </thead>
              <tbody>
                {parts.map((part) => (
                  <tr key={part.id}>
                    <td>
                      <Badge tone={KIND_META[part.kind].tone}>{KIND_META[part.kind].label}</Badge>
                    </td>
                    <td>
                      <div className="text-[13px] text-ink-900">{part.name}</div>
                      <div className="font-mono text-[11px] text-slate-400">{part.identifier}</div>
                    </td>
                    <td className="text-[12px] text-slate-600">{partSummary(part)}</td>
                    <td className="text-[12px] text-slate-600">{part.category ?? '—'}</td>
                    <td className="data-num text-[11px] text-slate-600">{part.updatedAt}</td>
                    {canManage && (
                      <td>
                        <div className="flex justify-end">
                          <button
                            className="rounded-xs p-1.5 text-slate-400 hover:bg-coral-100/40 hover:text-coral-600"
                            onClick={() => setDeleting(part)}
                            aria-label="删除部件"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ExtractPartsModal
        open={extractOpen}
        products={products}
        onClose={() => setExtractOpen(false)}
        onImported={() => void mutate()}
      />
      <ConfirmDialog
        open={deleting !== null}
        title="删除部件"
        description={`确认删除部件「${deleting?.name ?? ''}」？已导入到产品的物模型不受影响。`}
        confirmText="删除"
        danger
        loading={removing}
        onConfirm={() => void handleDelete()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
