import { formatDateTime } from '@iotbase/utils';
import { cache } from '../clients.js';

function dayKey(): string {
  return formatDateTime().slice(0, 10);
}

class MetricsService {
  /** 记录一条设备上行消息 */
  async recordMessage(deviceId: number): Promise<void> {
    const day = dayKey();
    const lastAt = formatDateTime();
    await Promise.all([
      cache.increment(`metrics:msg:day:${day}`, 1, 3 * 86400),
      cache.increment('metrics:msg:total', 1),
      cache.set(`device:last:${deviceId}`, lastAt, 86400),
    ]);
  }

  async todayMessages(): Promise<number> {
    const raw = await cache.get(`metrics:msg:day:${dayKey()}`);
    return Number(raw ?? 0) || 0;
  }

  async lastMessageAt(deviceId: number): Promise<string | null> {
    return cache.get(`device:last:${deviceId}`);
  }
}

export const metricsService = new MetricsService();
