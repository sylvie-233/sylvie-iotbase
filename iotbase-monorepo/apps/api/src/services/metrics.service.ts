import { formatDateTime } from '@iotbase/utils';
import { cache } from '../clients.js';

function dayKey(): string {
  return formatDateTime().slice(0, 10);
}

function hourKey(date: Date): string {
  return formatDateTime(date).slice(0, 13);
}

function minuteKey(date: Date): string {
  return String(Math.floor(date.getTime() / 60_000));
}

class MetricsService {
  /** 记录一条设备上行消息：日 / 小时 / 分钟三级桶 + 设备最后活跃 */
  async recordMessage(deviceId: number): Promise<void> {
    const now = new Date();
    const day = dayKey();
    const lastAt = formatDateTime(now);
    await Promise.all([
      cache.increment(`metrics:msg:day:${day}`, 1, 3 * 86400),
      cache.increment(`metrics:msg:hour:${hourKey(now)}`, 1, 26 * 3600),
      cache.increment(`metrics:msg:min:${minuteKey(now)}`, 1, 180),
      cache.increment('metrics:msg:total', 1),
      cache.set(`device:last:${deviceId}`, lastAt, 86400),
    ]);
  }

  async todayMessages(): Promise<number> {
    const raw = await cache.get(`metrics:msg:day:${dayKey()}`);
    return Number(raw ?? 0) || 0;
  }

  /** 近 N 小时消息量（按小时桶） */
  async hourlySeries(hours = 24): Promise<Array<{ time: string; count: number }>> {
    const now = new Date();
    const start = new Date(now.getTime() - (hours - 1) * 3600_000);
    start.setMinutes(0, 0, 0);
    const keys: Array<{ time: string; key: string }> = [];
    for (let index = 0; index < hours; index++) {
      const date = new Date(start.getTime() + index * 3600_000);
      keys.push({ time: formatDateTime(date).slice(11, 16), key: `metrics:msg:hour:${hourKey(date)}` });
    }
    const values = await Promise.all(keys.map((item) => cache.get(item.key)));
    return keys.map((item, index) => ({
      time: item.time,
      count: Number(values[index] ?? 0) || 0,
    }));
  }

  /** 当前分钟消息数（用于估算 TPS） */
  async lastMinuteCount(): Promise<number> {
    const raw = await cache.get(`metrics:msg:min:${minuteKey(new Date())}`);
    return Number(raw ?? 0) || 0;
  }

  async lastMessageAt(deviceId: number): Promise<string | null> {
    return cache.get(`device:last:${deviceId}`);
  }
}

export const metricsService = new MetricsService();
