import type { OtaDeviceStatus, OtaTaskStatus } from '@iotbase/types';

export type Tone = 'teal' | 'amber' | 'coral' | 'slate' | 'blue';

export const TASK_STATUS_META: Record<OtaTaskStatus, { label: string; tone: Tone }> = {
  pending: { label: '等待中', tone: 'slate' },
  running: { label: '执行中', tone: 'blue' },
  success: { label: '成功', tone: 'teal' },
  failed: { label: '失败', tone: 'coral' },
  partial: { label: '部分成功', tone: 'amber' },
  canceled: { label: '已取消', tone: 'slate' },
};

export const DEVICE_STATUS_META: Record<OtaDeviceStatus, { label: string; tone: Tone }> = {
  pending: { label: '等待', tone: 'slate' },
  dispatched: { label: '已下发', tone: 'blue' },
  downloading: { label: '下载中', tone: 'blue' },
  installing: { label: '安装中', tone: 'amber' },
  success: { label: '成功', tone: 'teal' },
  failed: { label: '失败', tone: 'coral' },
  timeout: { label: '超时', tone: 'coral' },
  skipped: { label: '跳过', tone: 'slate' },
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function taskProgress(task: {
  totalDevices: number;
  successCount: number;
  failedCount: number;
  pendingCount: number;
}): number {
  if (task.totalDevices <= 0) return 0;
  const done = task.totalDevices - task.pendingCount;
  return Math.max(0, Math.min(100, Math.round((done / task.totalDevices) * 100)));
}
