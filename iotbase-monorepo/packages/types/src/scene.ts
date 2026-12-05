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

/** 平面图绘制：墙体线段与房间矩形（百分比坐标 0-100） */
export interface SceneWall {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface SceneRoom {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
}

export interface SceneDrawing {
  walls: SceneWall[];
  rooms: SceneRoom[];
}

export interface SceneDetail extends SceneListItem {
  backgroundData: string | null;
  backgroundName: string | null;
  drawing: SceneDrawing | null;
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
  drawing?: SceneDrawing | null;
}

export interface SceneLayoutDevice {
  devicePk: number;
  x: number;
  y: number;
  label?: string | null;
  icon?: string | null;
}
