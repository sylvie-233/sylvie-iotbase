import type { DeviceStatus } from './enums.js';

/** 场景列表项（不含完整平面图，带缩略图） */
export interface SceneListItem {
  id: number;
  name: string;
  description: string | null;
  thumbnailData: string | null;
  width: number;
  height: number;
  deviceCount: number;
  createdAt: string;
  updatedAt: string;
}

/** 场景内的设备节点（坐标为百分比 0-100） */
export interface SceneDeviceItem {
  devicePk: number;
  deviceId: string;
  deviceName: string;
  productName: string;
  productKey: string;
  status: DeviceStatus;
  lastSeenAt: string | null;
  x: number;
  y: number;
  label: string | null;
  icon: string | null;
}

export interface SceneDetail extends SceneListItem {
  backgroundData: string | null;
  backgroundName: string | null;
  devices: SceneDeviceItem[];
}

export interface SceneInput {
  name?: string;
  description?: string | null;
  backgroundData?: string | null;
  thumbnailData?: string | null;
  backgroundName?: string | null;
  width?: number;
  height?: number;
}

export interface SceneLayoutDevice {
  devicePk: number;
  x: number;
  y: number;
  label?: string | null;
  icon?: string | null;
}
