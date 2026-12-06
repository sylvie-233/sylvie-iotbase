import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ProductDetail, ProductStatus } from '@iotbase/types';
import { apiRequest, ApiError } from '@/lib/api';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

interface ProductFormState {
  name: string;
  productKey: string;
  category: string;
  description: string;
  status: ProductStatus;
}

const emptyForm: ProductFormState = {
  name: '',
  productKey: '',
  category: '',
  description: '',
  status: 'dev',
};

export function ProductFormModal({
  open,
  product,
  onClose,
  onSaved,
}: {
  open: boolean;
  product: ProductDetail | null;
  onClose: () => void;
  onSaved: (product: ProductDetail) => void;
}) {
  const [form, setForm] = useState<ProductFormState>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initializedKey = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      initializedKey.current = null;
      return;
    }
    // 只在本弹窗打开或切换产品时初始化，避免 SWR 后台重新校验重置正在输入的内容
    const key = product ? `edit:${product.id}` : 'create';
    if (initializedKey.current === key) return;
    initializedKey.current = key;
    setError(null);
    setForm(
      product
        ? {
            name: product.name,
            productKey: product.productKey,
            category: product.category ?? '',
            description: product.description ?? '',
            status: product.status,
          }
        : emptyForm,
    );
  }, [open, product]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (product) {
        const updated = await apiRequest<ProductDetail>(`/products/${product.id}`, {
          method: 'PUT',
          body: {
            name: form.name,
            category: form.category || null,
            description: form.description || null,
            status: form.status,
          },
        });
        toast('产品已更新');
        onSaved(updated);
      } else {
        const created = await apiRequest<ProductDetail>('/products', {
          method: 'POST',
          body: {
            name: form.name,
            productKey: form.productKey.trim() || undefined,
            category: form.category || null,
            description: form.description || null,
          },
        });
        toast('产品已创建');
        onSaved(created);
      }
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
      title={product ? `编辑产品 · ${product.name}` : '创建产品'}
      description={
        product
          ? '产品创建后 ProductKey 不可修改；修改状态可控制新设备是否允许注册。'
          : '产品是同类设备的集合，物模型在创建后于产品详情中定义。'
      }
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="product-form"
            type="submit"
            disabled={submitting}
          >
            {submitting ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <form id="product-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div>
          <label className="label">产品名称</label>
          <input
            className="input"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            placeholder="如：智能温湿度传感器"
            required
          />
        </div>
        <div>
          <label className="label">
            ProductKey
            {!product && <span className="ml-1 font-normal text-slate-400">（留空自动生成）</span>}
          </label>
          <input
            className="input font-mono disabled:bg-mist-50 disabled:text-slate-400"
            value={form.productKey}
            onChange={(event) => setForm({ ...form, productKey: event.target.value.toUpperCase() })}
            placeholder="8-32 位大写字母或数字"
            disabled={Boolean(product)}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">分类</label>
            <input
              className="input"
              value={form.category}
              onChange={(event) => setForm({ ...form, category: event.target.value })}
              placeholder="如：环境监测"
            />
          </div>
          <div>
            <label className="label">状态</label>
            <select
              className="input"
              value={form.status}
              onChange={(event) =>
                setForm({ ...form, status: event.target.value as ProductStatus })
              }
              disabled={!product}
            >
              <option value="dev">开发中</option>
              <option value="published">已发布</option>
              <option value="disabled">已停用</option>
            </select>
          </div>
        </div>
        <div>
          <label className="label">描述</label>
          <textarea
            className="input h-[72px] resize-none py-2"
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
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
