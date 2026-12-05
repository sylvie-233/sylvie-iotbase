import type { AuthUser, DeviceItem } from '@iotbase/types';
import { randomId } from '@iotbase/utils';
import {
  events,
  PlatformEvents,
  type DeviceEventPayload,
  type PropertyReportedPayload,
  type ServiceReplyPayload,
  type SetReplyPayload,
} from '../events/bus.js';
import { moduleLogger } from '../utils/logger.js';
import { dashboardService } from './dashboard.service.js';

const log = moduleLogger('stream');

export interface StreamClientInput {
  user: AuthUser;
  send: (event: string, data: unknown) => Promise<void>;
}

interface StreamClient extends StreamClientInput {
  id: string;
}

/**
 * 实时事件流：把内部事件总线上的变化推送给控制台（SSE）。
 * 事件按权限点过滤；大盘快照做 800ms 去抖与 15s 周期兜底。
 */
class StreamService {
  private clients = new Map<string, StreamClient>();
  private initialized = false;
  private publishing = false;
  private dashboardDebounce: NodeJS.Timeout | null = null;
  private dashboardTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private lastPropertyAt = new Map<number, number>();

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    events.on(PlatformEvents.DEVICE_ONLINE, (device: DeviceItem) => {
      this.broadcast(
        'device.status',
        {
          id: device.id,
          deviceId: device.deviceId,
          status: 'online',
          lastSeenAt: device.lastSeenAt ?? null,
        },
        'device:view',
      );
      this.scheduleDashboard();
    });
    events.on(PlatformEvents.DEVICE_OFFLINE, (device: DeviceItem) => {
      this.broadcast(
        'device.status',
        {
          id: device.id,
          deviceId: device.deviceId,
          status: 'offline',
          lastSeenAt: device.lastSeenAt ?? null,
        },
        'device:view',
      );
      this.scheduleDashboard();
    });
    events.on(PlatformEvents.DEVICE_EVENT, (payload: DeviceEventPayload) => {
      this.broadcast(
        'device.event',
        {
          devicePk: payload.device.id,
          deviceId: payload.device.deviceId,
          eventId: payload.eventId,
          level: payload.level,
          ts: payload.ts,
        },
        'device:view',
      );
      this.scheduleDashboard();
    });
    events.on(PlatformEvents.PROPERTY_REPORTED, (payload: PropertyReportedPayload) => {
      // 属性上报频率高：同一设备最多 2 秒推送一次，避免刷屏与无谓刷新
      const now = Date.now();
      const last = this.lastPropertyAt.get(payload.device.id) ?? 0;
      if (now - last < 2_000) return;
      this.lastPropertyAt.set(payload.device.id, now);
      if (this.lastPropertyAt.size > 5_000) this.lastPropertyAt.clear();
      this.broadcast(
        'property.reported',
        {
          devicePk: payload.device.id,
          deviceId: payload.device.deviceId,
          params: payload.params,
          ts: payload.ts,
        },
        'device:view',
      );
    });
    events.on(PlatformEvents.ALARM_RAISED, (payload: unknown) => {
      this.broadcast('alarm.changed', { type: 'raised', ...(payload as object) }, 'alarm:view');
      this.scheduleDashboard();
    });
    events.on(PlatformEvents.ALARM_CLEARED, (payload: unknown) => {
      this.broadcast('alarm.changed', { type: 'cleared', ...(payload as object) }, 'alarm:view');
      this.scheduleDashboard();
    });
    events.on(PlatformEvents.SERVICE_REPLY, (payload: ServiceReplyPayload) => {
      this.broadcast(
        'command.reply',
        {
          devicePk: payload.device.id,
          serviceId: payload.serviceId,
          requestId: payload.requestId,
          code: payload.code,
        },
        'device:view',
      );
    });
    events.on(PlatformEvents.SET_REPLY, (payload: SetReplyPayload) => {
      this.broadcast(
        'command.reply',
        {
          devicePk: payload.device.id,
          serviceId: null,
          requestId: payload.requestId,
          code: payload.code,
        },
        'device:view',
      );
    });

    this.heartbeatTimer = setInterval(() => {
      this.broadcast('ping', { ts: Date.now() });
    }, 25_000);
    this.heartbeatTimer.unref?.();

    // 有客户端连接时周期性推送大盘快照，作为事件驱动更新的兜底
    this.dashboardTimer = setInterval(() => {
      if (this.clients.size > 0) void this.publishDashboard();
    }, 15_000);
    this.dashboardTimer.unref?.();
  }

  add(input: StreamClientInput): string {
    const id = randomId(12);
    this.clients.set(id, { ...input, id });
    this.scheduleDashboard();
    return id;
  }

  remove(id: string): void {
    this.clients.delete(id);
  }

  count(): number {
    return this.clients.size;
  }

  private allowed(user: AuthUser, permission: string): boolean {
    return user.isSuperAdmin || user.permissions.includes(permission);
  }

  private broadcast(event: string, data: unknown, permission?: string): void {
    for (const client of [...this.clients.values()]) {
      if (permission && !this.allowed(client.user, permission)) continue;
      void client.send(event, data).catch(() => {
        this.clients.delete(client.id);
      });
    }
  }

  private scheduleDashboard(): void {
    if (this.clients.size === 0 || this.dashboardDebounce) return;
    this.dashboardDebounce = setTimeout(() => {
      this.dashboardDebounce = null;
      void this.publishDashboard();
    }, 800);
    this.dashboardDebounce.unref?.();
  }

  private async publishDashboard(): Promise<void> {
    if (this.publishing || this.clients.size === 0) return;
    this.publishing = true;
    try {
      const overview = await dashboardService.overview();
      this.broadcast('dashboard', overview, 'dashboard:view');
    } catch (error) {
      log.warn({ err: error }, '实时大盘快照生成失败');
    } finally {
      this.publishing = false;
    }
  }
}

export const streamService = new StreamService();
