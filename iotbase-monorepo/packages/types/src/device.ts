import type { DeviceStatus } from './enums.js';

export interface DeviceItem {
  id: number;
  productId: number;
  productKey: string;
  productName: string;
  deviceId: string;
  deviceName: string;
  status: DeviceStatus;
  tags: string[];
  remark: string | null;
  firmwareVersion: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** 创建设备 / 重置密钥后仅返回一次的凭证 */
export interface DeviceCredential {
  device: DeviceItem;
  secret: string;
}

export interface DeviceShadow {
  desired: Record<string, unknown>;
  reported: Record<string, unknown>;
  version: number;
  updatedAt: string | null;
}

export interface CreateDeviceInput {
  productId: number;
  deviceName: string;
  tags?: string[];
  remark?: string | null;
}

export interface UpdateDeviceInput {
  deviceName?: string;
  remark?: string | null;
  tags?: string[];
}

export interface BatchCreateDeviceInput {
  productId: number;
  count: number;
  namePrefix?: string;
}

export interface BatchDeviceResult {
  devices: DeviceCredential[];
  count: number;
}
