import type { ThingModel } from '@iotbase/types';

export type DeviceType =
  | 'light'
  | 'fan'
  | 'ac'
  | 'sensor'
  | 'meter'
  | 'smoke'
  | 'door'
  | 'curtain'
  | 'purifier'
  | 'lock'
  | 'generic';

export type DeviceStatus = 'idle' | 'connecting' | 'online' | 'offline' | 'error';

export interface VirtualDeviceConfig {
  /** 本地唯一键 = 平台 deviceId */
  key: string;
  name: string;
  type: DeviceType;
  productId: number;
  productKey: string;
  deviceId: string;
  secret: string;
  model: ThingModel;
  createdAt: number;
}

export interface TrafficEntry {
  id: string;
  at: number;
  dir: 'in' | 'out' | 'sys';
  topic: string;
  text: string;
}

export interface VirtualDevice extends VirtualDeviceConfig {
  status: DeviceStatus;
  state: Record<string, unknown>;
  lastReportAt: number | null;
  lastInboundAt: number | null;
  lastError: string | null;
  logs: TrafficEntry[];
  counters: { in: number; out: number };
}

export interface EmulatorSettings {
  brokerUrl: string;
  reportIntervalSec: number;
}

export interface PlatformSession {
  token: string | null;
  username: string | null;
  name: string | null;
}
