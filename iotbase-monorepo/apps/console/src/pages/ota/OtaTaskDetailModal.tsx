import useSWR from 'swr';
import type { OtaTaskDetail } from '@iotbase/types';
import { fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { DEVICE_STATUS_META, TASK_STATUS_META, taskProgress } from './meta';

export function OtaTaskDetailModal({
  taskId,
  onClose,
}: {
  taskId: number | null;
  onClose: () => void;
}) {
  const { data, error, isLoading } = useSWR<OtaTaskDetail>(
    taskId ? `/ota/tasks/${taskId}` : null,
    fetcher,
    { refreshInterval: taskId ? 3000 : 0, revalidateOnFocus: false },
  );

  const progress = data ? taskProgress(data) : 0;
  const running = data?.status === 'running' || data?.status === 'pending';

  return (
    <Modal
      open={taskId !== null}
      title={data ? `升级任务 · ${data.name}` : '升级任务'}
      description={
        data
          ? `${data.productName} · 固件 v${data.firmwareVersion} · ${data.targetDesc ?? ''}`
          : '正在加载任务详情…'
      }
      width="max-w-[900px]"
      onClose={onClose}
    >
      {error ? (
        <div className="py-8 text-center text-[12px] text-coral-600">
          任务加载失败：{error.message}
        </div>
      ) : isLoading && !data ? (
        <div className="py-10 text-center text-[12px] text-slate-400">正在加载任务详情…</div>
      ) : !data ? (
        <EmptyState title="任务不存在" />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={TASK_STATUS_META[data.status].tone}>
              {TASK_STATUS_META[data.status].label}
            </Badge>
            <span className="text-[12px] text-slate-500">
              成功 <span className="data-num text-teal-700">{data.successCount}</span> · 失败{' '}
              <span className="data-num text-coral-600">{data.failedCount}</span> · 待执行{' '}
              <span className="data-num text-slate-700">{data.pendingCount}</span> / 共{' '}
              <span className="data-num">{data.totalDevices}</span> 台
            </span>
            {data.rollbackTaskId && (
              <Badge tone="amber">回滚任务（原任务 #{data.rollbackTaskId}）</Badge>
            )}
          </div>

          <div className="h-2 overflow-hidden rounded-full bg-mist-100">
            <div
              className="h-full rounded-full bg-teal-600 transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>

          <div className="max-h-[420px] overflow-auto rounded-xs border border-mist-200">
            <table className="hairline-table">
              <thead className="sticky top-0 z-10 bg-white">
                <tr>
                  <th>设备</th>
                  <th>状态</th>
                  <th>进度</th>
                  <th>尝试</th>
                  <th>升级前版本</th>
                  <th>错误 / 时间</th>
                </tr>
              </thead>
              <tbody>
                {data.devices.map((device) => {
                  const meta = DEVICE_STATUS_META[device.status];
                  return (
                    <tr key={device.id}>
                      <td>
                        <div className="text-[13px] text-ink-900">{device.deviceName}</div>
                        <div className="font-mono text-[10.5px] text-slate-400">
                          {device.deviceId}
                        </div>
                      </td>
                      <td>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                      <td className="w-[140px]">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-mist-100">
                            <div
                              className="h-full rounded-full bg-teal-600"
                              style={{ width: `${device.progress}%` }}
                            />
                          </div>
                          <span className="data-num w-8 text-right text-[11px] text-slate-500">
                            {device.progress}%
                          </span>
                        </div>
                      </td>
                      <td className="data-num text-[12px] text-slate-600">{device.attempts}</td>
                      <td className="font-mono text-[11px] text-slate-500">
                        {device.previousVersion ?? '—'}
                      </td>
                      <td className="max-w-[220px]">
                        {device.error ? (
                          <div className="truncate text-[11px] text-coral-600" title={device.error}>
                            {device.error}
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-400">
                            {device.finishedAt ?? device.updatedAt}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>需要设备端通过 thing/ota/progress 上报进度</span>
            <span>{running ? '每 3 秒自动刷新' : '任务已结束'}</span>
          </div>
        </div>
      )}
    </Modal>
  );
}
