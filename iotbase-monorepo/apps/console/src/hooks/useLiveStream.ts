import { useEffect } from 'react';
import { mutate } from 'swr';
import type { DashboardOverview } from '@iotbase/types';
import { openEventStream } from '@/lib/stream';
import { useAuthStore } from '@/stores/auth';
import { useLiveStore } from '@/stores/live';

/**
 * 建立全局 SSE 连接，用实时事件触发相关 SWR 缓存刷新。
 * 控制台各页面保留低频轮询作为兜底，正常情况下由这里驱动更新。
 */
export function useLiveStream(): void {
  const token = useAuthStore((state) => state.token);

  useEffect(() => {
    if (!token) return;

    let timer: number | null = null;
    const pending = new Set<string>();

    const schedule = (prefixes: string[]) => {
      for (const prefix of prefixes) pending.add(prefix);
      if (timer !== null) return;
      timer = window.setTimeout(() => {
        const list = [...pending];
        pending.clear();
        timer = null;
        void mutate(
          (key) =>
            typeof key === 'string' && list.some((prefix) => key.startsWith(prefix)),
          undefined,
          { revalidate: true },
        );
      }, 200);
    };

    const close = openEventStream(token, {
      onStatus: (status) => useLiveStore.getState().setStatus(status),
      onEvent: (event, data) => {
        useLiveStore.getState().markEvent();
        if (event === 'dashboard' && data && typeof data === 'object') {
          // 服务端推送的完整快照直接写入缓存，避免再发一轮大盘请求
          void mutate('/dashboard/overview', data as DashboardOverview, { revalidate: false });
          return;
        }
        if (event === 'alarm.changed') {
          schedule(['/alarms']);
          return;
        }
        if (
          event === 'device.status' ||
          event === 'device.event' ||
          event === 'property.reported' ||
          event === 'command.reply'
        ) {
          schedule(['/devices', '/scenes']);
        }
      },
    });

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      close();
      useLiveStore.getState().setStatus('idle');
    };
  }, [token]);
}
