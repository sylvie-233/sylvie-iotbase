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
        // 只触发 revalidate，不传 data / options：传第三个参数会让 SWR 先把匹配
        // 缓存置为 undefined，导致设备详情等页面短暂卸载重建（表单输入被清空）。
        void mutate(
          (key) =>
            typeof key === 'string' && list.some((prefix) => key.startsWith(prefix)),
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
          // 数字孪生场景同时叠加告警，需要一起刷新
          schedule(['/alarms', '/scenes']);
          return;
        }
        if (
          event === 'device.status' ||
          event === 'device.event' ||
          event === 'property.reported' ||
          event === 'command.reply'
        ) {
          const payload = data as { devicePk?: number; id?: number } | null;
          const devicePk = payload?.devicePk ?? payload?.id;
          // 只刷新当前设备详情与设备列表，避免一次上报刷新全站所有设备缓存
          schedule(
            devicePk
              ? [`/devices/${devicePk}`, '/devices?', '/scenes']
              : ['/devices', '/scenes'],
          );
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
