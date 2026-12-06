import { useEffect, useMemo, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { Search } from 'lucide-react';
import type { DeviceItem, FirmwareItem, OtaTaskDetail, Paginated } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/components/ui/Toast';

export function OtaTaskCreateModal({
  open,
  firmwares,
  onClose,
  onCreated,
}: {
  open: boolean;
  firmwares: FirmwareItem[];
  onClose: () => void;
  onCreated: (taskId: number) => void;
}) {
  const [firmwareId, setFirmwareId] = useState('');
  const [name, setName] = useState('');
  const [targetType, setTargetType] = useState<'product' | 'device'>('product');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFirmwareId(String(firmwares[0]?.id ?? ''));
    setName('');
    setTargetType('product');
    setSelected(new Set());
    setKeywordInput('');
    setKeyword('');
    setError(null);
  }, [open, firmwares]);

  const firmware = firmwares.find((item) => String(item.id) === firmwareId);

  const {
    data: devicesData,
    isLoading: devicesLoading,
    error: devicesError,
    mutate: mutateDevices,
  } = useSWR<Paginated<DeviceItem>>(
    open && firmware ? `/devices?productId=${firmware.productId}&pageSize=200` : null,
    fetcher,
  );
  const devices = useMemo(() => {
    const list = (devicesData?.list ?? []).filter((device) => device.status !== 'disabled');
    if (!keyword) return list;
    const lower = keyword.toLowerCase();
    return list.filter(
      (device) =>
        device.deviceName.toLowerCase().includes(lower) ||
        device.deviceId.toLowerCase().includes(lower),
    );
  }, [devicesData, keyword]);

  useEffect(() => {
    setSelected(new Set());
  }, [firmwareId]);

  function toggle(devicePk: number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(devicePk)) next.delete(devicePk);
      else next.add(devicePk);
      return next;
    });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!firmware) {
      setError('请选择固件');
      return;
    }
    if (targetType === 'device' && selected.size === 0) {
      setError('请至少选择一台设备');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const task = await apiRequest<OtaTaskDetail>('/ota/tasks', {
        method: 'POST',
        body: {
          name: name.trim() || undefined,
          firmwareId: firmware.id,
          targetType,
          deviceIds: targetType === 'device' ? [...selected] : undefined,
        },
      });
      toast(`升级任务已创建，共 ${task.totalDevices} 台设备`);
      onCreated(task.id);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '创建任务失败');
    } finally {
      setSubmitting(false);
    }
  }

  const totalDevices = devicesData?.total ?? 0;

  return (
    <Modal
      open={open}
      title="新建固件升级任务"
      description="在线设备会立即收到升级通知；离线设备在下次上线后自动补发。"
      width="max-w-[680px]"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="ota-task-form"
            type="submit"
            disabled={submitting || firmwares.length === 0}
          >
            {submitting ? '创建中…' : '创建并下发'}
          </button>
        </>
      }
    >
      <form id="ota-task-form" className="space-y-3.5" onSubmit={handleSubmit}>
        {firmwares.length === 0 ? (
          <EmptyState
            title="没有可用固件"
            description="请先在「固件包」标签页上传固件，再创建升级任务。"
          />
        ) : (
          <>
            <div>
              <label className="label">目标固件</label>
              <select
                className="input"
                value={firmwareId}
                onChange={(event) => setFirmwareId(event.target.value)}
              >
                {firmwares.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.productName} · v{item.version}（{item.title}）
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">任务名称</label>
              <input
                className="input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="选填，默认使用固件名称与版本"
              />
            </div>

            <div>
              <label className="label">下发范围</label>
              <div className="flex gap-3">
                <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
                  <input
                    type="radio"
                    className="accent-teal-600"
                    checked={targetType === 'product'}
                    onChange={() => setTargetType('product')}
                  />
                  产品全部设备
                </label>
                <label className="flex items-center gap-1.5 text-[12px] text-slate-600">
                  <input
                    type="radio"
                    className="accent-teal-600"
                    checked={targetType === 'device'}
                    onChange={() => setTargetType('device')}
                  />
                  指定设备
                </label>
              </div>
            </div>

            {targetType === 'device' && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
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
                        className="input h-8 w-[220px] pl-8"
                        value={keywordInput}
                        onChange={(event) => setKeywordInput(event.target.value)}
                        placeholder="搜索设备名称或 DeviceId"
                      />
                    </div>
                    <button className="btn btn-ghost h-8" type="submit">
                      搜索
                    </button>
                  </form>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <span>
                      已选 {selected.size} / {devices.length}
                      {totalDevices > devices.length
                        ? `（共 ${totalDevices} 台，最多加载 200 台）`
                        : ''}
                    </span>
                    <button
                      type="button"
                      className="text-teal-700 hover:text-teal-600"
                      onClick={() => setSelected(new Set(devices.map((device) => device.id)))}
                    >
                      全选
                    </button>
                    <button
                      type="button"
                      className="text-slate-500 hover:text-slate-700"
                      onClick={() => setSelected(new Set())}
                    >
                      清空
                    </button>
                  </div>
                </div>
                <div className="max-h-[240px] overflow-y-auto rounded-xs border border-mist-200">
                  {devicesError ? (
                    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                      <p className="text-[12px] text-coral-600">
                        设备加载失败：{devicesError.message}
                      </p>
                      <button className="btn btn-ghost h-7" onClick={() => void mutateDevices()}>
                        重试
                      </button>
                    </div>
                  ) : devicesLoading ? (
                    <div className="px-4 py-8 text-center text-[12px] text-slate-400">
                      正在加载设备…
                    </div>
                  ) : devices.length === 0 ? (
                    <div className="px-4 py-8 text-center text-[12px] text-slate-400">
                      该产品下没有可升级设备。
                    </div>
                  ) : (
                    <ul className="divide-y divide-mist-100">
                      {devices.map((device) => (
                        <li key={device.id}>
                          <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-mist-50">
                            <input
                              type="checkbox"
                              className="accent-teal-600"
                              checked={selected.has(device.id)}
                              onChange={() => toggle(device.id)}
                            />
                            <span className="text-[13px] text-ink-900">{device.deviceName}</span>
                            <span className="font-mono text-[11px] text-slate-400">
                              {device.deviceId}
                            </span>
                            <span className="ml-auto text-[11px] text-slate-400">
                              {device.firmwareVersion ?? '未上报版本'}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </>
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
