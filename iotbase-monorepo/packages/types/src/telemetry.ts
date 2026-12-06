import type { DeviceStatus } from './enums.js';

/** 单条遥测数据点 */
export interface TelemetryPoint {
  ts: string;
  value: number | null;
  strValue?: string | null;
}

export interface TelemetrySeries {
  deviceId: string;
  identifier: string;
  name: string;
  dataType: string;
  unit: string | null;
  points: TelemetryPoint[];
}

export interface LatestTelemetryItem {
  identifier: string;
  name: string;
  dataType: string;
  unit: string | null;
  value: unknown;
  ts: string | null;
}

export type TelemetryAggregate = 'avg' | 'max' | 'min' | 'first' | 'last' | 'sum';

/** 同产品设备按属性聚合值排行 */
export interface TelemetryRankingItem {
  devicePk: number;
  deviceId: string;
  deviceName: string;
  status: DeviceStatus;
  value: number;
}

/** 设备事件历史（物模型 event 上报） */
export interface DeviceEventItem {
  /** 事件发生时间（ISO8601，UTC） */
  ts: string;
  eventId: string;
  /** 物模型事件名称，未定义时回退为标识符 */
  name: string;
  level: string;
  payload: Record<string, unknown> | null;
}
