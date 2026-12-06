import { EventEmitter } from 'node:events';
import type { DeviceItem, OtaProgressPayload } from '@iotbase/types';

/** 平台内部事件总线（同进程），规则引擎 / 告警模块按需订阅 */
export const events = new EventEmitter();
events.setMaxListeners(50);

export const PlatformEvents = {
  PROPERTY_REPORTED: 'property.reported',
  DEVICE_EVENT: 'device.event',
  DEVICE_ONLINE: 'device.online',
  DEVICE_OFFLINE: 'device.offline',
  SERVICE_REPLY: 'service.reply',
  SET_REPLY: 'property.set_reply',
  ALARM_RAISED: 'alarm.raised',
  ALARM_CLEARED: 'alarm.cleared',
  OTA_PROGRESS: 'ota.progress',
} as const;

export interface OtaProgressEventPayload {
  device: DeviceItem;
  payload: OtaProgressPayload;
}

export interface PropertyReportedPayload {
  device: DeviceItem;
  params: Record<string, unknown>;
  ts: number;
}

export interface DeviceEventPayload {
  device: DeviceItem;
  eventId: string;
  params: Record<string, unknown>;
  level: string;
  ts: number;
}

export interface ServiceReplyPayload {
  device: DeviceItem;
  serviceId: string;
  requestId: string | null;
  code: number;
  data: unknown;
}

export interface SetReplyPayload {
  device: DeviceItem;
  requestId: string | null;
  code: number;
  data: unknown;
}
