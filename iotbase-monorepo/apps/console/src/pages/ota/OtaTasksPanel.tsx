import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { Plus, RotateCcw, Search, XCircle } from 'lucide-react';
import type { FirmwareItem, OtaTaskDetail, OtaTaskSummary, Paginated } from '@iotbase/types';
import { apiRequest, ApiError, fetcher } from '@/lib/api';
import { Badge, EmptyState } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { toast } from '@/components/ui/Toast';
import { OtaTaskCreateModal } from './OtaTaskCreateModal';
import { OtaTaskDetailModal } from './OtaTaskDetailModal';
import { TASK_STATUS_META, taskProgress } from './meta';

type TaskAction = 'retry' | 'rollback' | 'cancel';

const ACTION_TEXT: Record<TaskAction, { title: string; confirm: string; danger: boolean }> = {
  retry: { title: '重试失败设备', confirm: '重新下发', danger: false },
  rollback: { title: '创建回滚任务', confirm: '创建回滚', danger: false },
  cancel: { title: '取消升级任务', confirm: '取消任务', danger: true },
};

export function OtaTasksPanel({ canManage }: { canManage: boolean }) {
  const [status, setStatus] = useState('');
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');

  const query = new URLSearchParams({ pageSize: '50' });
  if (status) query.set('status', status);
  if (keyword) query.set('keyword', keyword);

  const { data, isLoading, error, mutate } = useSWR<Paginated<OtaTaskSummary>>(
    `/ota/tasks?${query.toString()}`,
    fetcher,
    { refreshInterval: 5000 },
  );
  const tasks = data?.list ?? [];

  const { data: firmwareData } = useSWR<Paginated<FirmwareItem>>(
    '/ota/firmwares?pageSize=200&status=active',
    fetcher,
  );
  // 保持引用稳定，避免创建任务弹窗的初始化 effect 反复重置表单
  const firmwares = useMemo(() => firmwareData?.list ?? [], [firmwareData]);

  // 回滚目标固件：包含已归档固件，便于选择历史版本
  const { data: allFirmwareData } = useSWR<Paginated<FirmwareItem>>(
    '/ota/firmwares?pageSize=200',
    fetcher,
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [action, setAction] = useState<{ type: TaskAction; task: OtaTaskSummary } | null>(null);
  const [rollbackFirmwareId, setRollbackFirmwareId] = useState('');
  const [acting, setActing] = useState(false);

  // 每次打开操作弹窗都重置回滚固件选择，避免带入上一个任务的产品固件
  useEffect(() => {
    setRollbackFirmwareId('');
  }, [action?.type, action?.task.id]);

  const rollbackOptions = useMemo(() => {
    if (!action || action.type !== 'rollback') return [];
    return (allFirmwareData?.list ?? []).filter(
      (item) => item.productId === action.task.productId && item.id !== action.task.firmwareId,
    );
  }, [allFirmwareData, action]);

  async function handleAction() {
    if (!action) return;
    setActing(true);
    try {
      if (action.type === 'retry') {
        await apiRequest<OtaTaskDetail>(`/ota/tasks/${action.task.id}/retry`, { method: 'POST' });
        toast('失败设备已重新下发');
      } else if (action.type === 'cancel') {
        await apiRequest<OtaTaskDetail>(`/ota/tasks/${action.task.id}/cancel`, { method: 'POST' });
        toast('任务已取消');
      } else {
        const task = await apiRequest<OtaTaskDetail>(`/ota/tasks/${action.task.id}/rollback`, {
          method: 'POST',
          body: rollbackFirmwareId ? { firmwareId: Number(rollbackFirmwareId) } : {},
        });
        toast('回滚任务已创建');
        setDetailId(task.id);
      }
      setAction(null);
      void mutate();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : '操作失败', 'error');
    } finally {
      setActing(false);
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
                className="input h-8 w-[220px] pl-8"
                value={keywordInput}
                onChange={(event) => setKeywordInput(event.target.value)}
                placeholder="搜索任务名称、版本或产品"
              />
            </div>
            <button className="btn btn-ghost h-8" type="submit">
              搜索
            </button>
          </form>
          <select
            className="input h-8 w-[130px]"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            aria-label="任务状态"
          >
            <option value="">全部状态</option>
            <option value="running">执行中</option>
            <option value="success">成功</option>
            <option value="partial">部分成功</option>
            <option value="failed">失败</option>
            <option value="canceled">已取消</option>
          </select>
          <span className="text-[11px] text-slate-400">共 {data?.total ?? 0} 个任务</span>
          {canManage && (
            <button className="btn btn-primary ml-auto h-8" onClick={() => setCreateOpen(true)}>
              <Plus size={14} />
              新建升级任务
            </button>
          )}
        </div>

        {error ? (
          <div className="flex items-center justify-between gap-3 px-4 py-6 text-[12px] text-coral-600">
            <span>任务加载失败：{error.message}</span>
            <button className="btn btn-ghost h-7" onClick={() => void mutate()}>
              重试
            </button>
          </div>
        ) : isLoading && !data ? (
          <div className="px-4 py-10 text-center text-[12px] text-slate-400">正在加载任务…</div>
        ) : tasks.length === 0 ? (
          <EmptyState
            icon={<RotateCcw size={16} />}
            title="还没有升级任务"
            description="选择固件后按产品或指定设备创建批次任务，实时跟踪设备升级进度。"
            action={
              canManage ? (
                <button className="btn btn-primary" onClick={() => setCreateOpen(true)}>
                  <Plus size={14} />
                  新建升级任务
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="hairline-table">
              <thead>
                <tr>
                  <th>任务</th>
                  <th>固件</th>
                  <th>范围</th>
                  <th>状态</th>
                  <th>进度</th>
                  <th>创建时间</th>
                  <th className="text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => {
                  const meta = TASK_STATUS_META[task.status];
                  const progress = taskProgress(task);
                  return (
                    <tr key={task.id}>
                      <td>
                        <button
                          className="text-left text-[13px] text-ink-900 hover:text-teal-700"
                          onClick={() => setDetailId(task.id)}
                        >
                          {task.name}
                        </button>
                        <div className="text-[11px] text-slate-400">#{task.id}</div>
                      </td>
                      <td>
                        <div className="font-mono text-[12px] text-ink-900">
                          v{task.firmwareVersion}
                        </div>
                        <div className="text-[11px] text-slate-400">{task.productName}</div>
                      </td>
                      <td className="text-[12px] text-slate-600">{task.targetDesc ?? '—'}</td>
                      <td>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        {task.rollbackTaskId && (
                          <div className="mt-1 text-[10.5px] text-amber-600">回滚任务</div>
                        )}
                      </td>
                      <td className="w-[170px]">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-mist-100">
                            <div
                              className="h-full rounded-full bg-teal-600"
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                          <span className="data-num text-[11px] text-slate-500">{progress}%</span>
                        </div>
                        <div className="mt-1 text-[10.5px] text-slate-400">
                          成功 {task.successCount} · 失败 {task.failedCount} · 待执行{' '}
                          {task.pendingCount} / {task.totalDevices}
                        </div>
                      </td>
                      <td className="data-num text-[11px] text-slate-600">{task.createdAt}</td>
                      <td>
                        <div className="flex items-center justify-end gap-1">
                          <button
                            className="rounded-xs px-2 py-1 text-[12px] text-teal-700 hover:bg-teal-50"
                            onClick={() => setDetailId(task.id)}
                          >
                            详情
                          </button>
                          {canManage && task.failedCount > 0 && task.status !== 'canceled' && (
                            <button
                              className="rounded-xs px-2 py-1 text-[12px] text-slate-600 hover:bg-mist-50"
                              onClick={() => setAction({ type: 'retry', task })}
                            >
                              重试
                            </button>
                          )}
                          {canManage && task.successCount > 0 && (
                            <button
                              className="rounded-xs px-2 py-1 text-[12px] text-amber-600 hover:bg-amber-100/40"
                              onClick={() => setAction({ type: 'rollback', task })}
                            >
                              回滚
                            </button>
                          )}
                          {canManage &&
                            (task.status === 'running' || task.status === 'pending') && (
                              <button
                                className="rounded-xs p-1.5 text-slate-400 hover:bg-coral-100/40 hover:text-coral-600"
                                onClick={() => setAction({ type: 'cancel', task })}
                                aria-label="取消任务"
                              >
                                <XCircle size={13} />
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <OtaTaskCreateModal
        open={createOpen}
        firmwares={firmwares}
        onClose={() => setCreateOpen(false)}
        onCreated={(taskId) => {
          void mutate();
          setDetailId(taskId);
        }}
      />

      <OtaTaskDetailModal taskId={detailId} onClose={() => setDetailId(null)} />

      <ConfirmDialog
        open={action !== null}
        title={action ? ACTION_TEXT[action.type].title : '确认操作'}
        description={
          action?.type === 'rollback' ? (
            <div className="space-y-2">
              <p>
                将基于「{action.task.name}
                」中升级成功的设备创建回滚任务。默认回到设备升级前记录的版本；
                若历史版本未记录，请手动选择同一产品的其他固件。
              </p>
              <select
                className="input h-8"
                value={rollbackFirmwareId}
                onChange={(event) => setRollbackFirmwareId(event.target.value)}
                aria-label="回滚目标固件"
              >
                <option value="">自动（设备升级前版本）</option>
                {rollbackOptions.map((item) => (
                  <option key={item.id} value={item.id}>
                    v{item.version} · {item.title}
                    {item.status !== 'active' ? '（已归档）' : ''}
                  </option>
                ))}
              </select>
              {rollbackOptions.length === 0 && (
                <p className="text-[11px] text-slate-400">
                  该产品没有其他固件记录，将使用设备升级前的版本。
                </p>
              )}
            </div>
          ) : (
            `确认对任务「${action?.task.name ?? ''}」执行该操作？`
          )
        }
        confirmText={action ? ACTION_TEXT[action.type].confirm : '确认'}
        danger={action ? ACTION_TEXT[action.type].danger : false}
        loading={acting}
        onConfirm={() => void handleAction()}
        onClose={() => {
          setAction(null);
          setRollbackFirmwareId('');
        }}
      />
    </div>
  );
}
