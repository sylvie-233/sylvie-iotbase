import { useEffect, useRef, useState, type FormEvent } from 'react';
import type {
  DeviceCredential,
  DeviceGroupItem,
  DeviceItem,
  ProductDetail,
} from '@iotbase/types';
import { apiRequest, ApiError } from '@/lib/api';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

interface DeviceFormState {
  productId: string;
  deviceName: string;
  tags: string;
  remark: string;
  groupId: string;
}

export function DeviceFormModal({
  open,
  device,
  products,
  groups = [],
  defaultProductId,
  onClose,
  onCreated,
  onSaved,
}: {
  open: boolean;
  device: DeviceItem | null;
  products: ProductDetail[];
  groups?: DeviceGroupItem[];
  defaultProductId?: number;
  onClose: () => void;
  onCreated?: (credential: DeviceCredential) => void;
  onSaved?: (device: DeviceItem) => void;
}) {
  const [form, setForm] = useState<DeviceFormState>({
    productId: '',
    deviceName: '',
    tags: '',
    remark: '',
    groupId: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initializedKey = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      initializedKey.current = null;
      return;
    }
    // 只在该弹窗新打开或切换编辑对象时初始化表单；实时刷新导致的 device 对象
    // 引用变化不应重置用户正在编辑的内容。
    const key = device
      ? `edit:${device.id}`
      : `new:${defaultProductId ?? ''}:${products[0]?.id ?? ''}`;
    if (initializedKey.current === key) return;
    initializedKey.current = key;
    setError(null);
    if (device) {
      setForm({
        productId: String(device.productId),
        deviceName: device.deviceName,
        tags: device.tags.join(', '),
        remark: device.remark ?? '',
        groupId: device.groupId ? String(device.groupId) : '',
      });
    } else {
      setForm({
        productId: defaultProductId ? String(defaultProductId) : String(products[0]?.id ?? ''),
        deviceName: '',
        tags: '',
        remark: '',
        groupId: '',
      });
    }
  }, [open, device, defaultProductId, products]);

  function parseTags(value: string): string[] {
    return value
      .split(/[,，]/)
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 20);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (device) {
        const updated = await apiRequest<DeviceItem>(`/devices/${device.id}`, {
          method: 'PUT',
          body: {
            deviceName: form.deviceName,
            tags: parseTags(form.tags),
            remark: form.remark || null,
            groupId: form.groupId ? Number(form.groupId) : null,
          },
        });
        toast('设备已更新');
        onSaved?.(updated);
      } else {
        const credential = await apiRequest<DeviceCredential>('/devices', {
          method: 'POST',
          body: {
            productId: Number(form.productId),
            deviceName: form.deviceName,
            tags: parseTags(form.tags),
            remark: form.remark || null,
            groupId: form.groupId ? Number(form.groupId) : null,
          },
        });
        onCreated?.(credential);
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
      title={device ? `编辑设备 · ${device.deviceName}` : '注册设备'}
      description={
        device
          ? '修改设备名称、标签与备注；设备凭证在详情页可重置。'
          : '注册成功后一次性返回 DeviceId 与 DeviceSecret，请立即保存。'
      }
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button className="btn btn-primary" form="device-form" type="submit" disabled={submitting}>
            {submitting ? '提交中…' : device ? '保存' : '注册设备'}
          </button>
        </>
      }
    >
      <form id="device-form" className="space-y-3.5" onSubmit={handleSubmit}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">所属产品</label>
            <select
              className="input disabled:bg-mist-50 disabled:text-slate-400"
              value={form.productId}
              onChange={(event) => setForm({ ...form, productId: event.target.value })}
              disabled={Boolean(device)}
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
          <div>
            <label className="label">设备名称</label>
            <input
              className="input"
              value={form.deviceName}
              onChange={(event) => setForm({ ...form, deviceName: event.target.value })}
              placeholder="如：一号楼-温湿度-01"
              required
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">设备分组</label>
            <select
              className="input"
              value={form.groupId}
              onChange={(event) => setForm({ ...form, groupId: event.target.value })}
            >
              <option value="">未分组</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">
              标签 <span className="font-normal text-slate-400">（逗号分隔）</span>
            </label>
            <input
              className="input"
              value={form.tags}
              onChange={(event) => setForm({ ...form, tags: event.target.value })}
              placeholder="车间A, 产线1"
            />
          </div>
        </div>
        <div>
          <label className="label">备注</label>
          <textarea
            className="input h-[64px] resize-none py-2"
            value={form.remark}
            onChange={(event) => setForm({ ...form, remark: event.target.value })}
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
