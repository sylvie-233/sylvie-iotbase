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
  /** 墙体/房间绘制数据，列表用于生成缩略预览 */
  drawing: SceneDrawing | null;
  /** 建筑/楼层分组；同组场景可在详情页按楼层切换 */
  groupName: string | null;
  floorNo: number;
  createdAt: string;
  updatedAt: string;
}

/** 场景节点上展示的单个遥测值 */
export interface SceneTelemetryValue {
  identifier: string;
  name: string;
  unit: string | null;
  value: unknown;
}

/** 场景内设备的最新上报值（来自设备影子 reported） */
export interface SceneTelemetryItem {
  devicePk: number;
  updatedAt: string | null;
  values: SceneTelemetryValue[];
}

/** 同组楼层摘要 */
export interface SceneFloorItem {
  id: number;
  name: string;
  floorNo: number;
  deviceCount: number;
}

/** 场景内设备的未清除告警，用于平面图告警叠加 */
export interface SceneAlarmItem {
  id: number;
  devicePk: number;
  level: 'critical' | 'major' | 'minor' | 'info';
  status: 'active' | 'acknowledged';
  content: string;
  lastAt: string;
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
  devices: SceneDeviceItem[];
  /** 同组楼层（未分组时只包含当前场景） */
  floors: SceneFloorItem[];
}

export interface SceneInput {
  name?: string;
  description?: string | null;
  groupName?: string | null;
  floorNo?: number;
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

/** 场景只读分享链接 */
export interface SceneShareItem {
  id: number;
  sceneId: number;
  token: string;
  name: string | null;
  expiresAt: string | null;
  createdAt: string;
}

/** 公开分享页的初始场景数据（含完整平面图） */
export interface PublicScenePayload {
  share: {
    name: string | null;
    expiresAt: string | null;
    createdAt: string;
  };
  scene: SceneDetail;
}

/** 公开分享页轮询数据：告警、遥测与设备状态 */
export interface PublicSceneLive {
  alarms: SceneAlarmItem[];
  telemetry: SceneTelemetryItem[];
  devices: Array<{
    devicePk: number;
    status: DeviceStatus;
    lastSeenAt: string | null;
  }>;
}
