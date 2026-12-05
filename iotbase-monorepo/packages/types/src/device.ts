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
  /** 所属设备分组；null 表示未分组 */
  groupId: number | null;
  groupName: string | null;
  createdAt: string;
  updatedAt: string;
}

/** 设备分组（按业务/区域/产线划分，用于筛选与批量操作） */
export interface DeviceGroupItem {
  id: number;
  name: string;
  description: string | null;
  deviceCount: number;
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
  groupId?: number | null;
}

export interface UpdateDeviceInput {
  deviceName?: string;
  remark?: string | null;
  tags?: string[];
  groupId?: number | null;
}

export interface BatchCreateDeviceInput {
  productId: number;
  count: number;
  namePrefix?: string;
  groupId?: number | null;
}

export interface BatchDeviceResult {
  devices: DeviceCredential[];
  count: number;
}

/** CSV 导入行：productKey + 设备名 + 可选标签/分组（按名称解析） */
export interface DeviceImportRow {
  productKey: string;
  deviceName: string;
  tags?: string[];
  groupName?: string | null;
}

export interface DeviceImportFailure {
  /** 数据行序号（从 1 开始，不含表头） */
  row: number;
  deviceName: string;
  reason: string;
}

export interface DeviceImportResult {
  created: number;
  failures: DeviceImportFailure[];
  /** 成功的设备与一次性密钥，需立即保存 */
  devices: DeviceCredential[];
}
